using System.Data;
using System.Data.Common;
using System.Data.OleDb;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.FileProviders;

var builder = WebApplication.CreateBuilder(args);
var frontendRoot = Path.GetFullPath(Path.Combine(builder.Environment.ContentRootPath, ".."));
var connectionString = builder.Configuration.GetConnectionString("Finora")
    ?? throw new InvalidOperationException("ConnectionStrings:Finora is not configured.");
var serverUrls = builder.Configuration["Urls"] ?? "http://localhost:3001";

builder.Services.AddCors(options => options.AddPolicy("FinoraFrontend", policy =>
    policy.SetIsOriginAllowed(origin =>
        origin is "http://localhost:5500" or "http://127.0.0.1:5500"
            or "http://localhost:8765" or "http://127.0.0.1:8765"
            or "http://localhost:3001")
        .AllowAnyHeader()
        .AllowAnyMethod()
        .AllowCredentials()));

var app = builder.Build();
app.UseCors("FinoraFrontend");

foreach (var relativePath in new[] { "Assets", "Admin", "Login" })
{
    app.UseStaticFiles(new StaticFileOptions
    {
        FileProvider = new PhysicalFileProvider(Path.Combine(frontendRoot, relativePath)),
        RequestPath = $"/{relativePath}"
    });
}

app.MapGet("/", () => Results.Redirect("/Index.html"));
app.MapGet("/Index.html", () =>
    Results.File(Path.Combine(frontendRoot, "Index.html"), "text/html"));

var api = app.MapGroup("/api/v1");
api.MapGet("/health", () => Results.Ok(new { status = "ok", service = "finora-access-api" }));
api.MapGet("/health/ready", async () =>
{
    try
    {
        await using var connection = await OpenAsync(connectionString);
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT 1";
        await command.ExecuteScalarAsync();
        return Results.Ok(new { status = "ready", database = "finora_db" });
    }
    catch (OleDbException exception)
    {
        app.Logger.LogError(exception, "Microsoft Access readiness check failed.");
        return Results.Json(
            new { error = new { code = "database_unavailable", message = "The database is not available." } },
            statusCode: StatusCodes.Status503ServiceUnavailable);
    }
});

api.MapGet("/auth/bootstrap/status", () => Results.Ok(new { available = false }));
api.MapPost("/auth/login", async (HttpContext context, LoginInput input) =>
{
    var email = input.Email?.Trim() ?? "";
    var password = input.Password ?? "";
    if (email.Length == 0 || password.Length == 0)
        return Invalid("credentials", "Email and password are required.");

    await using var connection = await OpenAsync(connectionString);
    await using var command = connection.CreateCommand();
    command.CommandText = """
        SELECT TOP 2 u.user_id, c.password_hash
        FROM app_users AS u
        INNER JOIN user_credentials AS c ON c.user_id = u.user_id
        WHERE LCASE(u.email) = LCASE(?) AND u.status = 'active'
        ORDER BY u.user_id
        """;
    command.Parameters.AddWithValue("email", email);
    await using var reader = await command.ExecuteReaderAsync();
    if (!await reader.ReadAsync()) return Unauthorized();
    var userId = reader.GetInt32(0);
    var storedHash = reader.GetString(1);
    if (await reader.ReadAsync() || !VerifyPassword(password, storedHash))
        return Unauthorized();
    await reader.CloseAsync();

    var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
    var tokenHash = HashToken(token);
    await using var sessionCommand = connection.CreateCommand();
    sessionCommand.CommandText = """
        INSERT INTO auth_sessions (token_hash, user_id, expires_at, created_at, last_seen_at)
        VALUES (?, ?, ?, Now(), Now())
        """;
    sessionCommand.Parameters.Add("tokenHash", OleDbType.VarChar, 64).Value = tokenHash;
    sessionCommand.Parameters.Add("userId", OleDbType.Integer).Value = userId;
    sessionCommand.Parameters.Add("expiresAt", OleDbType.Date).Value = DateTime.Now.AddDays(7);
    await sessionCommand.ExecuteNonQueryAsync();

    context.Response.Cookies.Append("Finora.Session", token, new CookieOptions
    {
        HttpOnly = true,
        SameSite = SameSiteMode.Lax,
        IsEssential = true,
        Expires = DateTimeOffset.UtcNow.AddDays(7)
    });
    var user = await LoadUserAsync(connection, userId);
    return user is null ? Unauthorized() : Results.Ok(new { user });
});

api.MapGet("/auth/me", async (HttpContext context) =>
{
    var user = await AuthenticateAsync(context, connectionString);
    return user is null ? Results.Unauthorized() : Results.Ok(new { user });
});

api.MapPost("/auth/logout", async (HttpContext context) =>
{
    var token = context.Request.Cookies["Finora.Session"];
    if (!string.IsNullOrWhiteSpace(token))
    {
        await using var connection = await OpenAsync(connectionString);
        await using var command = connection.CreateCommand();
        command.CommandText = "DELETE FROM auth_sessions WHERE token_hash = ?";
        command.Parameters.AddWithValue("tokenHash", HashToken(token));
        await command.ExecuteNonQueryAsync();
    }
    context.Response.Cookies.Delete("Finora.Session");
    return Results.Ok(new { loggedOut = true });
});

api.MapGet("/companies", async (HttpContext context) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    await using var connection = await OpenAsync(connectionString);
    var companies = await ReadCompaniesAsync(connection, auth.CompanyId);
    return Results.Ok(new { data = companies });
});

api.MapPost("/companies", async (HttpContext context, CompanyInput input) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    if (!Has(auth, "companies.manage")) return Forbidden();
    if (!RequiredText(input.Name, 200, out var name)
        || !OptionalText(input.TaxNumber, 50, out var taxNumber)
        || !ValidEmail(input.Email, out var email)
        || !OptionalText(input.Phone, 30, out var phone)
        || !RequiredText(input.AdminFullName, 200, out var adminName)
        || !ValidEmail(input.AdminEmail, out var adminEmail)
        || !RequiredPassword(input.AdminPassword, out var adminPassword))
        return Invalid("company", "The company and administrator details are invalid.");

    await using var connection = await OpenAsync(connectionString);
    await using var transaction = connection.BeginTransaction();
    try
    {
        var companyId = await InsertAsync(connection, transaction, """
            INSERT INTO companies (name, parent_company_id, tax_number, email, phone, created_at)
            VALUES (?, ?, ?, ?, ?, Now())
            """, name, auth.CompanyId, taxNumber, email, phone);
        var profileId = await InsertAsync(connection, transaction, """
            INSERT INTO access_profiles (company_id, name, description, created_at, updated_at)
            VALUES (?, 'Master', 'Full control over all company modules.', Now(), Now())
            """, companyId);
        await ExecuteAsync(connection, transaction, """
            INSERT INTO profile_permissions (profile_id, permission_id)
            SELECT ?, permission_id FROM permissions
            """, profileId);
        var userId = await InsertAsync(connection, transaction, """
            INSERT INTO app_users (company_id, profile_id, full_name, email, status, created_at, updated_at)
            VALUES (?, ?, ?, ?, 'active', Now(), Now())
            """, companyId, profileId, adminName, adminEmail);
        await ExecuteAsync(connection, transaction, """
            INSERT INTO user_credentials (user_id, password_hash, changed_at)
            VALUES (?, ?, Now())
            """, userId, HashPassword(adminPassword));
        transaction.Commit();
        var company = await ReadCompanyAsync(connection, companyId);
        return company is null ? Results.StatusCode(500) : Results.Ok(new { data = company });
    }
    catch (OleDbException exception) when (exception.ErrorCode == -2147467259)
    {
        transaction.Rollback();
        return Results.Conflict(new { error = new { code = "duplicate_record", message = "The company name or administrator email already exists." } });
    }
});

api.MapPut("/companies/{id:int}", async (HttpContext context, int id, CompanyUpdateInput input) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    if (!Has(auth, "companies.manage")) return Forbidden();
    if (!RequiredText(input.Name, 200, out var name)
        || !OptionalText(input.TaxNumber, 50, out var taxNumber)
        || !ValidEmail(input.Email, out var email)
        || !OptionalText(input.Phone, 30, out var phone))
        return Invalid("company", "The company details are invalid.");
    await using var connection = await OpenAsync(connectionString);
    await using var command = connection.CreateCommand();
    command.CommandText = """
        UPDATE companies SET name=?, tax_number=?, email=?, phone=? WHERE company_id=? AND parent_company_id=?
        """;
    command.Parameters.AddWithValue("name", name);
    command.Parameters.AddWithValue("taxNumber", DbValue(taxNumber));
    command.Parameters.AddWithValue("email", DbValue(email));
    command.Parameters.AddWithValue("phone", DbValue(phone));
    command.Parameters.AddWithValue("id", id);
    command.Parameters.AddWithValue("parent", auth.CompanyId);
    if (await command.ExecuteNonQueryAsync() == 0) return Results.NotFound();
    var company = await ReadCompanyAsync(connection, id);
    return Results.Ok(new { data = company });
});

api.MapDelete("/companies/{id:int}", async (HttpContext context, int id) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    if (!Has(auth, "companies.manage")) return Forbidden();
    await using var connection = await OpenAsync(connectionString);
    if (await ScalarAsync(connection, "SELECT COUNT(*) FROM companies WHERE parent_company_id=?", id) > 0
        || await ScalarAsync(connection, "SELECT COUNT(*) FROM clients WHERE company_id=?", id) > 0
        || await ScalarAsync(connection, "SELECT COUNT(*) FROM app_users WHERE company_id=?", id) > 0)
        return Results.Conflict(new { error = new { code = "related_record", message = "The company still has related records." } });
    await using var command = connection.CreateCommand();
    command.CommandText = "DELETE FROM companies WHERE company_id=? AND parent_company_id=?";
    command.Parameters.AddWithValue("id", id);
    command.Parameters.AddWithValue("parent", auth.CompanyId);
    return await command.ExecuteNonQueryAsync() == 0 ? Results.NotFound() : Results.NoContent();
});

api.MapGet("/clients", async (HttpContext context) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    await using var connection = await OpenAsync(connectionString);
    var clients = await ReadClientsAsync(connection, auth.CompanyId);
    return Results.Ok(new { data = clients });
});

api.MapPost("/clients", async (HttpContext context, ClientInput input) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    if (!Has(auth, "clients.manage")) return Forbidden();
    if (!TryClient(input, out var client)) return Invalid("client", "The client details are invalid.");
    await using var connection = await OpenAsync(connectionString);
    var id = await InsertAsync(connection, null, """
        INSERT INTO clients (company_id, name, email, phone, tax_number, client_type, status, city, address, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, Now())
        """, auth.CompanyId, client.Name, DbValue(client.Email), DbValue(client.Phone),
        DbValue(client.TaxNumber), client.Type, client.Status, DbValue(client.City), DbValue(client.Address));
    var saved = await ReadClientAsync(connection, id);
    return Results.Ok(new { data = saved });
});

api.MapPut("/clients/{id:int}", async (HttpContext context, int id, ClientInput input) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    if (!Has(auth, "clients.manage")) return Forbidden();
    if (!TryClient(input, out var client)) return Invalid("client", "The client details are invalid.");
    await using var connection = await OpenAsync(connectionString);
    await using var command = connection.CreateCommand();
    command.CommandText = """
        UPDATE clients SET name=?, email=?, phone=?, tax_number=?, client_type=?, status=?, city=?, address=? 
        WHERE client_id=? AND company_id=?
        """;
    command.Parameters.AddWithValue("name", client.Name);
    command.Parameters.AddWithValue("email", DbValue(client.Email));
    command.Parameters.AddWithValue("phone", DbValue(client.Phone));
    command.Parameters.AddWithValue("taxNumber", DbValue(client.TaxNumber));
    command.Parameters.AddWithValue("type", client.Type);
    command.Parameters.AddWithValue("status", client.Status);
    command.Parameters.AddWithValue("city", DbValue(client.City));
    command.Parameters.AddWithValue("address", DbValue(client.Address));
    command.Parameters.AddWithValue("id", id);
    command.Parameters.AddWithValue("company", auth.CompanyId);
    if (await command.ExecuteNonQueryAsync() == 0) return Results.NotFound();
    return Results.Ok(new { data = await ReadClientAsync(connection, id) });
});

api.MapDelete("/clients/{id:int}", async (HttpContext context, int id) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    if (!Has(auth, "clients.manage")) return Forbidden();
    await using var connection = await OpenAsync(connectionString);
    if (await ScalarAsync(connection, "SELECT COUNT(*) FROM invoices WHERE client_id=?", id) > 0
        || await ScalarAsync(connection, "SELECT COUNT(*) FROM payments WHERE client_id=?", id) > 0
        || await ScalarAsync(connection, "SELECT COUNT(*) FROM subscriptions WHERE client_id=?", id) > 0
        || await ScalarAsync(connection, "SELECT COUNT(*) FROM app_users WHERE client_id=?", id) > 0)
        return Results.Conflict(new { error = new { code = "related_record", message = "The client still has related records." } });
    await using var command = connection.CreateCommand();
    command.CommandText = "DELETE FROM clients WHERE client_id=? AND company_id=?";
    command.Parameters.AddWithValue("id", id);
    command.Parameters.AddWithValue("company", auth.CompanyId);
    return await command.ExecuteNonQueryAsync() == 0 ? Results.NotFound() : Results.NoContent();
});

api.MapGet("/permissions", async (HttpContext context) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    await using var connection = await OpenAsync(connectionString);
    var data = await ReadPermissionsAsync(connection);
    return Results.Ok(new { data });
});

api.MapGet("/profiles", async (HttpContext context) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    await using var connection = await OpenAsync(connectionString);
    var data = await ReadProfilesAsync(connection, auth.CompanyId);
    return Results.Ok(new { data });
});

api.MapPost("/profiles", async (HttpContext context, ProfileInput input) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    if (!Has(auth, "profiles.manage")) return Forbidden();
    if (!RequiredText(input.Name, 100, out var name)
        || !OptionalText(input.Description, 1000, out var description)
        || input.Permissions is null)
        return Invalid("profile", "The profile details are invalid.");
    await using var connection = await OpenAsync(connectionString);
    await using var transaction = connection.BeginTransaction();
    var id = await InsertAsync(connection, transaction, """
        INSERT INTO access_profiles (company_id, name, description, created_at, updated_at)
        VALUES (?, ?, ?, Now(), Now())
        """, auth.CompanyId, name, DbValue(description));
    await SetProfilePermissionsAsync(connection, transaction, id, input.Permissions);
    transaction.Commit();
    return Results.Ok(new { data = await ReadProfileAsync(connection, id) });
});

api.MapPut("/profiles/{id:int}", async (HttpContext context, int id, ProfileInput input) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    if (!Has(auth, "profiles.manage")) return Forbidden();
    if (!RequiredText(input.Name, 100, out var name)
        || !OptionalText(input.Description, 1000, out var description)
        || input.Permissions is null)
        return Invalid("profile", "The profile details are invalid.");
    await using var connection = await OpenAsync(connectionString);
    await using var transaction = connection.BeginTransaction();
    await ExecuteAsync(connection, transaction,
        "UPDATE access_profiles SET name=?, description=?, updated_at=Now() WHERE profile_id=? AND company_id=?",
        name, DbValue(description), id, auth.CompanyId);
    await ExecuteAsync(connection, transaction,
        "DELETE FROM profile_permissions WHERE profile_id=?", id);
    await SetProfilePermissionsAsync(connection, transaction, id, input.Permissions);
    transaction.Commit();
    return Results.Ok(new { data = await ReadProfileAsync(connection, id) });
});

api.MapDelete("/profiles/{id:int}", async (HttpContext context, int id, int? replacementProfileId) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    if (!Has(auth, "profiles.manage")) return Forbidden();
    await using var connection = await OpenAsync(connectionString);
    await using var transaction = connection.BeginTransaction();
    if (replacementProfileId is not null)
        await ExecuteAsync(connection, transaction,
            "UPDATE app_users SET profile_id=? WHERE profile_id=? AND company_id=?",
            replacementProfileId, id, auth.CompanyId);
    await ExecuteAsync(connection, transaction,
        "DELETE FROM access_profiles WHERE profile_id=? AND company_id=?", id, auth.CompanyId);
    transaction.Commit();
    return Results.NoContent();
});

api.MapGet("/users", async (HttpContext context) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    await using var connection = await OpenAsync(connectionString);
    var data = await ReadUsersAsync(connection, auth.CompanyId);
    return Results.Ok(new { data });
});

api.MapPost("/users", async (HttpContext context, UserInput input) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    if (!Has(auth, "users.manage")) return Forbidden();
    if (!TryUser(input, out var user)) return Invalid("user", "The user details are invalid.");
    await using var connection = await OpenAsync(connectionString);
    await using var transaction = connection.BeginTransaction();
    var id = await InsertAsync(connection, transaction, """
        INSERT INTO app_users (company_id, profile_id, full_name, email, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'active', Now(), Now())
        """, auth.CompanyId, user.ProfileId, user.FullName, user.Email);
    await ExecuteAsync(connection, transaction,
        "INSERT INTO user_credentials (user_id, password_hash, changed_at) VALUES (?, ?, Now())",
        id, HashPassword(user.Password));
    transaction.Commit();
    return Results.Ok(new { data = await ReadUserAsync(connection, id) });
});

api.MapPut("/users/{id:int}", async (HttpContext context, int id, UserInput input) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    if (!Has(auth, "users.manage")) return Forbidden();
    if (!TryUser(input, out var user, passwordOptional: true))
        return Invalid("user", "The user details are invalid.");
    await using var connection = await OpenAsync(connectionString);
    await using var transaction = connection.BeginTransaction();
    await ExecuteAsync(connection, transaction,
        "UPDATE app_users SET profile_id=?, full_name=?, email=?, updated_at=Now() WHERE user_id=? AND company_id=?",
        user.ProfileId, user.FullName, user.Email, id, auth.CompanyId);
    if (!string.IsNullOrWhiteSpace(user.Password))
        await ExecuteAsync(connection, transaction,
            "UPDATE user_credentials SET password_hash=?, changed_at=Now() WHERE user_id=?",
            HashPassword(user.Password), id);
    transaction.Commit();
    return Results.Ok(new { data = await ReadUserAsync(connection, id) });
});

api.MapDelete("/users/{id:int}", async (HttpContext context, int id) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    if (!Has(auth, "users.manage")) return Forbidden();
    if (auth.Id == id) return Results.Conflict(new { error = new { code = "current_user", message = "The current user cannot be deleted." } });
    await using var connection = await OpenAsync(connectionString);
    await using var command = connection.CreateCommand();
    command.CommandText = "DELETE FROM app_users WHERE user_id=? AND company_id=? AND client_id IS NULL";
    command.Parameters.AddWithValue("id", id);
    command.Parameters.AddWithValue("company", auth.CompanyId);
    return await command.ExecuteNonQueryAsync() == 0 ? Results.NotFound() : Results.NoContent();
});

api.MapGet("/client-users", async (HttpContext context) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    await using var connection = await OpenAsync(connectionString);
    var data = await ReadClientUsersAsync(connection, auth.CompanyId);
    return Results.Ok(new { data });
});

api.MapGet("/client-users/clients", async (HttpContext context) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    await using var connection = await OpenAsync(connectionString);
    var data = await ReadClientsAsync(connection, auth.CompanyId);
    return Results.Ok(new { data = data.Select(x => new { x.Id, x.Name }) });
});

api.MapGet("/client-users/permission-options", () =>
    Results.Ok(new
    {
        data = ClientPermissionCatalog().Select(x => new { code = x.Code, description = x.Description })
    }));

api.MapGet("/client-users/{id:int}", async (HttpContext context, int id) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    await using var connection = await OpenAsync(connectionString);
    var data = await ReadClientUserDetailsAsync(connection, id, auth.CompanyId);
    return data is null ? Results.NotFound() : Results.Ok(new { data });
});

api.MapPost("/client-users", async (HttpContext context, ClientUserInput input) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    if (!Has(auth, "client_users.manage")) return Forbidden();
    if (!TryClientUser(input, out var user)) return Invalid("user", "The client user details are invalid.");
    await using var connection = await OpenAsync(connectionString);
    await using var transaction = connection.BeginTransaction();
    var id = await InsertAsync(connection, transaction, """
        INSERT INTO app_users (company_id, client_id, full_name, email, personal_tax_number, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, Now(), Now())
        """, auth.CompanyId, user.ClientId, user.FullName, user.Email,
        DbValue(user.PersonalTaxNumber), user.Status);
    await ExecuteAsync(connection, transaction,
        "INSERT INTO user_credentials (user_id, password_hash, changed_at) VALUES (?, ?, Now())",
        id, HashPassword(user.Password));
    await SetClientPermissionsAsync(connection, transaction, id, user.Permissions);
    transaction.Commit();
    return Results.Ok(new { data = await ReadClientUserAsync(connection, id) });
});

api.MapPut("/client-users/{id:int}", async (HttpContext context, int id, ClientUserInput input) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    if (!Has(auth, "client_users.manage")) return Forbidden();
    if (!TryClientUser(input, out var user, passwordOptional: true))
        return Invalid("user", "The client user details are invalid.");
    await using var connection = await OpenAsync(connectionString);
    await using var transaction = connection.BeginTransaction();
    await ExecuteAsync(connection, transaction, """
        UPDATE app_users SET client_id=?, full_name=?, email=?, personal_tax_number=?, status=?, updated_at=Now()
        WHERE user_id=? AND company_id=? AND client_id IS NOT NULL
        """, user.ClientId, user.FullName, user.Email, DbValue(user.PersonalTaxNumber),
        user.Status, id, auth.CompanyId);
    if (!string.IsNullOrWhiteSpace(user.Password))
        await ExecuteAsync(connection, transaction,
            "UPDATE user_credentials SET password_hash=?, changed_at=Now() WHERE user_id=?",
            HashPassword(user.Password), id);
    await ExecuteAsync(connection, transaction,
        "DELETE FROM client_user_permissions WHERE user_id=?", id);
    await SetClientPermissionsAsync(connection, transaction, id, user.Permissions);
    transaction.Commit();
    return Results.Ok(new { data = await ReadClientUserAsync(connection, id) });
});

api.MapDelete("/client-users/{id:int}", async (HttpContext context, int id) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    if (!Has(auth, "client_users.manage")) return Forbidden();
    await using var connection = await OpenAsync(connectionString);
    await using var command = connection.CreateCommand();
    command.CommandText = "DELETE FROM app_users WHERE user_id=? AND company_id=? AND client_id IS NOT NULL";
    command.Parameters.AddWithValue("id", id);
    command.Parameters.AddWithValue("company", auth.CompanyId);
    return await command.ExecuteNonQueryAsync() == 0 ? Results.NotFound() : Results.NoContent();
});

api.MapGet("/client-workspace", async (HttpContext context) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    if (auth.ClientId is null) return Forbidden();
    await using var connection = await OpenAsync(connectionString);
    var data = await ReadClientUserDetailsAsync(connection, auth.Id, auth.CompanyId);
    return data is null ? Results.NotFound() : Results.Ok(new { data });
});

api.MapPut("/client-workspace/client", async (HttpContext context, ClientInput input) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    if (auth.ClientId is null || !Has(auth, "clients.manage")) return Forbidden();
    if (!TryClient(input, out var client)) return Invalid("client", "The client details are invalid.");
    await using var connection = await OpenAsync(connectionString);
    await using var command = connection.CreateCommand();
    command.CommandText = """
        UPDATE clients SET name=?, email=?, phone=?, tax_number=?, client_type=?, status=?, city=?, address=? 
        WHERE client_id=? AND company_id=?
        """;
    command.Parameters.AddWithValue("name", client.Name);
    command.Parameters.AddWithValue("email", DbValue(client.Email));
    command.Parameters.AddWithValue("phone", DbValue(client.Phone));
    command.Parameters.AddWithValue("taxNumber", DbValue(client.TaxNumber));
    command.Parameters.AddWithValue("type", client.Type);
    command.Parameters.AddWithValue("status", client.Status);
    command.Parameters.AddWithValue("city", DbValue(client.City));
    command.Parameters.AddWithValue("address", DbValue(client.Address));
    command.Parameters.AddWithValue("id", auth.ClientId);
    command.Parameters.AddWithValue("company", auth.CompanyId);
    await command.ExecuteNonQueryAsync();
    return Results.Ok(new { data = await ReadClientAsync(connection, auth.ClientId.Value) });
});

api.MapGet("/history", async (HttpContext context, int take = 50, long? before = null) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    if (take is < 1 or > 100) return Invalid("take", "take must be from 1 to 100.");
    await using var connection = await OpenAsync(connectionString);
    var data = await ReadHistoryAsync(connection, auth.CompanyId, take, before);
    var nextCursor = data.Count == take ? (long?)data[^1].Id : null;
    return Results.Ok(new { data, hasMore = data.Count == take, nextCursor });
});

api.MapPost("/history/workflows", async (HttpContext context, HistoryWorkflowInput input) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    if (!RequiredText(input.Action, 40, out var action))
        return Invalid("action", "The history action is invalid.");
    await using var connection = await OpenAsync(connectionString);
    await using var command = connection.CreateCommand();
    command.CommandText = """
        INSERT INTO history_events (company_id, actor_user_id, actor_name, [action], resource_type, resource_id, result, occurred_at)
        VALUES (?, ?, ?, ?, 'workflows', ?, 'success', Now())
        """;
    command.Parameters.AddWithValue("company", auth.CompanyId);
    command.Parameters.AddWithValue("actor", auth.Id);
    command.Parameters.AddWithValue("actorName", auth.FullName);
    command.Parameters.AddWithValue("action", action);
    command.Parameters.AddWithValue("resource", DbValue(input.ResourceId));
    await command.ExecuteNonQueryAsync();
    return Results.Ok(new { recorded = true });
});

api.MapGet("/workflows", async (HttpContext context) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    await using var connection = await OpenAsync(connectionString);
    var state = await ReadAppStateAsync(connection, auth.CompanyId, "workflows");
    var emptyState = JsonSerializer.SerializeToElement(new
    {
        workflows = Array.Empty<object>(),
        runs = Array.Empty<object>(),
        tasks = Array.Empty<object>(),
        notifications = Array.Empty<object>()
    });
    return Results.Ok(new { data = state ?? emptyState });
});

api.MapPut("/workflows", async (HttpContext context, JsonElement input) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    if (!Has(auth, "workflows.manage")) return Forbidden();
    await using var connection = await OpenAsync(connectionString);
    var json = input.GetRawText();
    await using var command = connection.CreateCommand();
    command.CommandText = """
        UPDATE app_state SET json_data=?, updated_at=Now()
        WHERE company_id=? AND state_key='workflows'
        """;
    command.Parameters.AddWithValue("json", json);
    command.Parameters.AddWithValue("company", auth.CompanyId);
    if (await command.ExecuteNonQueryAsync() == 0)
    {
        command.Parameters.Clear();
        command.CommandText = """
            INSERT INTO app_state (company_id, state_key, json_data, updated_at)
            VALUES (?, 'workflows', ?, Now())
            """;
        command.Parameters.AddWithValue("company", auth.CompanyId);
        command.Parameters.AddWithValue("json", json);
        await command.ExecuteNonQueryAsync();
    }
    return Results.Ok(new { saved = true });
});

api.MapGet("/products", async (HttpContext context) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    await using var connection = await OpenAsync(connectionString);
    var data = await ReadProductsAsync(connection, auth.CompanyId);
    return Results.Ok(new { data });
});

api.MapPost("/products", async (HttpContext context, ProductInput input) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    if (!Has(auth, "products.manage")) return Forbidden();
    if (!RequiredText(input.Name, 200, out var name)
        || !OptionalText(input.Description, 1000, out var description)
        || input.UnitPrice is null || input.UnitPrice < 0
        || !ValidCurrency(input.Currency, out var currency))
        return Invalid("product", "The product details are invalid.");
    await using var connection = await OpenAsync(connectionString);
    var id = await InsertAsync(connection, null, """
        INSERT INTO products (company_id, name, description, unit_price, [currency], is_active, created_at)
        VALUES (?, ?, ?, ?, ?, ?, Now())
        """, auth.CompanyId, name, DbValue(description), input.UnitPrice, currency,
        input.IsActive ?? true);
    return Results.Ok(new { data = await ReadProductAsync(connection, id) });
});

api.MapGet("/invoices", async (HttpContext context) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    await using var connection = await OpenAsync(connectionString);
    var data = await ReadInvoicesAsync(connection, auth.CompanyId);
    return Results.Ok(new { data });
});

api.MapPost("/invoices", async (HttpContext context) =>
{
    var auth = await AuthenticateAsync(context, connectionString);
    if (auth is null) return Results.Unauthorized();
    if (!Has(auth, "invoices.manage")) return Forbidden();
    var input = await context.Request.ReadFromJsonAsync<JsonElement>();
    if (!TryReadInvoice(input, out var parsed)
        || !TryInvoice(parsed, out var invoice))
        return Invalid("invoice", "The invoice details are invalid.");
    await using var connection = await OpenAsync(connectionString);
    await using var transaction = connection.BeginTransaction();
    var subtotal = invoice.Items.Sum(x => x.Quantity * x.UnitPrice);
    var tax = subtotal * invoice.TaxRate / 100m;
    var total = subtotal + tax - invoice.Discount;
    var id = await InsertAsync(connection, transaction, """
        INSERT INTO invoices (invoice_number, company_id, client_id, issue_date, due_date, status,
            [currency], subtotal, tax_rate, discount, total, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, Now())
        """, invoice.InvoiceNumber, auth.CompanyId, invoice.ClientId, invoice.IssueDate,
        invoice.DueDate, invoice.Status, invoice.Currency, subtotal, invoice.TaxRate,
        invoice.Discount, total);
    foreach (var item in invoice.Items)
    {
        await ExecuteAsync(connection, transaction, """
            INSERT INTO invoice_items (invoice_id, product_id, description, quantity, unit_price, line_total)
            VALUES (?, ?, ?, ?, ?, ?)
            """, id, DbValue(item.ProductId), item.Description, item.Quantity,
            item.UnitPrice, item.Quantity * item.UnitPrice);
    }
    transaction.Commit();
    return Results.Ok(new { data = await ReadInvoiceAsync(connection, id) });
});

app.Run(serverUrls);

static async Task<OleDbConnection> OpenAsync(string connectionString)
{
    var connection = new OleDbConnection(connectionString);
    await connection.OpenAsync();
    return connection;
}

static async Task<AuthenticatedUser?> AuthenticateAsync(HttpContext context, string connectionString)
{
    var token = context.Request.Cookies["Finora.Session"];
    if (string.IsNullOrWhiteSpace(token)) return null;
    await using var connection = await OpenAsync(connectionString);
    await using var command = connection.CreateCommand();
    command.CommandText = "SELECT TOP 1 user_id FROM auth_sessions WHERE token_hash=? AND expires_at>?";
    command.Parameters.Add("tokenHash", OleDbType.VarChar, 64).Value = HashToken(token);
    command.Parameters.Add("expiresAt", OleDbType.Date).Value = DateTime.Now;
    var value = await command.ExecuteScalarAsync();
    if (value is null) return null;
    return await LoadUserAsync(connection, Convert.ToInt32(value));
}

static async Task<AuthenticatedUser?> LoadUserAsync(OleDbConnection connection, int userId)
{
    await using var command = connection.CreateCommand();
    command.CommandText = """
        SELECT TOP 1 u.user_id, u.full_name, u.email, u.company_id, u.client_id, u.profile_id, p.name, c.name
        FROM (app_users AS u
        LEFT JOIN access_profiles AS p ON p.profile_id=u.profile_id)
        INNER JOIN companies AS c ON c.company_id=u.company_id
        WHERE u.user_id=? AND u.status='active'
        """;
    command.Parameters.AddWithValue("userId", userId);
    await using var reader = await command.ExecuteReaderAsync();
    if (!await reader.ReadAsync()) return null;
    var permissions = await ReadPermissionsForUserAsync(connection, userId,
        reader.IsDBNull(5) ? null : reader.GetInt32(5));
    return new AuthenticatedUser(
        reader.GetInt32(0), reader.GetString(1), reader.GetString(2),
        reader.GetInt32(3), reader.IsDBNull(4) ? null : reader.GetInt32(4),
        reader.IsDBNull(5) ? null : reader.GetInt32(5),
        reader.IsDBNull(6) ? null : reader.GetString(6),
        reader.GetString(7), permissions);
}

static async Task<HashSet<string>> ReadPermissionsForUserAsync(
    OleDbConnection connection, int userId, int? profileId)
{
    var permissions = new HashSet<string>(StringComparer.Ordinal);
    if (profileId is not null)
    {
        await using var profileCommand = connection.CreateCommand();
        profileCommand.CommandText = """
            SELECT p.code FROM profile_permissions AS pp
            INNER JOIN permissions AS p ON p.permission_id=pp.permission_id
            WHERE pp.profile_id=?
            """;
        profileCommand.Parameters.AddWithValue("profile", profileId);
        await using var profileReader = await profileCommand.ExecuteReaderAsync();
        while (await profileReader.ReadAsync()) permissions.Add(profileReader.GetString(0));
    }
    await using var directCommand = connection.CreateCommand();
    directCommand.CommandText = """
        SELECT p.code FROM client_user_permissions AS cp
        INNER JOIN permissions AS p ON p.permission_id=cp.permission_id
        WHERE cp.user_id=?
        """;
    directCommand.Parameters.AddWithValue("user", userId);
    await using var directReader = await directCommand.ExecuteReaderAsync();
    while (await directReader.ReadAsync()) permissions.Add(directReader.GetString(0));
    return permissions;
}

static async Task<List<CompanyResponse>> ReadCompaniesAsync(OleDbConnection connection, int companyId)
{
    var result = new List<CompanyResponse>();
    await using var command = connection.CreateCommand();
    command.CommandText = """
        SELECT company_id, parent_company_id, name, tax_number, email, phone, created_at
        FROM companies ORDER BY company_id
        """;
    await using var reader = await command.ExecuteReaderAsync();
    while (await reader.ReadAsync())
        result.Add(new CompanyResponse(reader.GetInt32(0),
            reader.IsDBNull(1) ? null : reader.GetInt32(1), reader.GetString(2),
            NullString(reader, 3), NullString(reader, 4), NullString(reader, 5),
            reader.GetDateTime(6), 0));
    var depths = new Dictionary<int, int>();
    foreach (var company in result)
        depths[company.Id] = Depth(company.Id, result, depths);
    return result.Select(x => x with { HierarchyDepth = depths[x.Id] }).ToList();
}

static int Depth(int id, List<CompanyResponse> companies, Dictionary<int, int> depths)
{
    if (depths.TryGetValue(id, out var depth)) return depth;
    var company = companies.First(x => x.Id == id);
    var value = company.ParentCompanyId is null ? 0 : Depth(company.ParentCompanyId.Value, companies, depths) + 1;
    depths[id] = value;
    return value;
}

static async Task<CompanyResponse?> ReadCompanyAsync(OleDbConnection connection, int id)
{
    var companies = await ReadCompaniesAsync(connection, 0);
    return companies.FirstOrDefault(x => x.Id == id);
}

static async Task<List<ClientResponse>> ReadClientsAsync(OleDbConnection connection, int companyId)
{
    var result = new List<ClientResponse>();
    await using var command = connection.CreateCommand();
    command.CommandText = """
        SELECT client_id, name, email, phone, tax_number, client_type, status, city, address, created_at
        FROM clients WHERE company_id=? ORDER BY client_id DESC
        """;
    command.Parameters.AddWithValue("company", companyId);
    await using var reader = await command.ExecuteReaderAsync();
    while (await reader.ReadAsync())
        result.Add(new ClientResponse(reader.GetInt32(0), reader.GetString(1),
            NullString(reader, 2), NullString(reader, 3), NullString(reader, 4),
            reader.GetString(5), reader.GetString(6), NullString(reader, 7),
            NullString(reader, 8), reader.GetDateTime(9)));
    return result;
}

static async Task<ClientResponse?> ReadClientAsync(OleDbConnection connection, int id)
{
    await using var command = connection.CreateCommand();
    command.CommandText = """
        SELECT client_id, name, email, phone, tax_number, client_type, status, city, address, created_at
        FROM clients WHERE client_id=?
        """;
    command.Parameters.AddWithValue("id", id);
    await using var reader = await command.ExecuteReaderAsync();
    return await reader.ReadAsync()
        ? new ClientResponse(reader.GetInt32(0), reader.GetString(1),
            NullString(reader, 2), NullString(reader, 3), NullString(reader, 4),
            reader.GetString(5), reader.GetString(6), NullString(reader, 7),
            NullString(reader, 8), reader.GetDateTime(9))
        : null;
}

static async Task<List<PermissionResponse>> ReadPermissionsAsync(OleDbConnection connection)
{
    var result = new List<PermissionResponse>();
    await using var command = connection.CreateCommand();
    command.CommandText = "SELECT code, description FROM permissions ORDER BY permission_id";
    await using var reader = await command.ExecuteReaderAsync();
    while (await reader.ReadAsync())
        result.Add(new PermissionResponse(reader.GetString(0), reader.GetString(1)));
    return result;
}

static async Task<List<ProfileResponse>> ReadProfilesAsync(OleDbConnection connection, int companyId)
{
    var result = new List<ProfileResponse>();
    await using var command = connection.CreateCommand();
    command.CommandText = "SELECT profile_id, name, description FROM access_profiles WHERE company_id=? ORDER BY profile_id";
    command.Parameters.AddWithValue("company", companyId);
    await using var reader = await command.ExecuteReaderAsync();
    while (await reader.ReadAsync())
    {
        var permissions = await ReadProfilePermissionCodesAsync(connection, reader.GetInt32(0));
        result.Add(new ProfileResponse(reader.GetInt32(0), reader.GetString(1),
            NullString(reader, 2) ?? "", permissions));
    }
    return result;
}

static async Task<ProfileResponse?> ReadProfileAsync(OleDbConnection connection, int id)
{
    await using var command = connection.CreateCommand();
    command.CommandText = "SELECT profile_id, name, description FROM access_profiles WHERE profile_id=?";
    command.Parameters.AddWithValue("id", id);
    await using var reader = await command.ExecuteReaderAsync();
    if (!await reader.ReadAsync()) return null;
    var permissions = await ReadProfilePermissionCodesAsync(connection, id);
    return new ProfileResponse(id, reader.GetString(1), NullString(reader, 2) ?? "", permissions);
}

static async Task<string[]> ReadProfilePermissionCodesAsync(OleDbConnection connection, int profileId)
{
    var result = new List<string>();
    await using var command = connection.CreateCommand();
    command.CommandText = """
        SELECT p.code FROM profile_permissions AS pp
        INNER JOIN permissions AS p ON p.permission_id=pp.permission_id
        WHERE pp.profile_id=? ORDER BY p.permission_id
        """;
    command.Parameters.AddWithValue("profile", profileId);
    await using var reader = await command.ExecuteReaderAsync();
    while (await reader.ReadAsync()) result.Add(reader.GetString(0));
    return result.ToArray();
}

static async Task SetProfilePermissionsAsync(
    OleDbConnection connection, OleDbTransaction transaction, int profileId, IEnumerable<string> codes)
{
    foreach (var code in codes.Distinct(StringComparer.Ordinal))
    {
        var permissionId = await ScalarAsyncTransaction(connection, transaction,
            "SELECT permission_id FROM permissions WHERE code=?", code);
        if (permissionId > 0)
            await ExecuteAsync(connection, transaction,
                "INSERT INTO profile_permissions (profile_id, permission_id) VALUES (?, ?)",
                profileId, permissionId);
    }
}

static async Task<List<UserResponse>> ReadUsersAsync(OleDbConnection connection, int companyId)
{
    var result = new List<UserResponse>();
    await using var command = connection.CreateCommand();
    command.CommandText = """
        SELECT u.user_id, u.full_name, u.email, u.status, u.profile_id, p.name,
            u.created_at, u.last_activity_at
        FROM app_users AS u LEFT JOIN access_profiles AS p ON p.profile_id=u.profile_id
        WHERE u.company_id=? AND u.client_id IS NULL ORDER BY u.user_id
        """;
    command.Parameters.AddWithValue("company", companyId);
    await using var reader = await command.ExecuteReaderAsync();
    while (await reader.ReadAsync())
        result.Add(new UserResponse(reader.GetInt32(0), reader.GetString(1), reader.GetString(2),
            reader.GetString(3), reader.IsDBNull(4) ? null : reader.GetInt32(4),
            NullString(reader, 5), reader.GetDateTime(6),
            reader.IsDBNull(7) ? null : reader.GetDateTime(7)));
    return result;
}

static async Task<UserResponse?> ReadUserAsync(OleDbConnection connection, int id)
{
    await using var command = connection.CreateCommand();
    command.CommandText = """
        SELECT u.user_id, u.full_name, u.email, u.status, u.profile_id, p.name,
            u.created_at, u.last_activity_at
        FROM app_users AS u LEFT JOIN access_profiles AS p ON p.profile_id=u.profile_id
        WHERE u.user_id=? AND u.client_id IS NULL
        """;
    command.Parameters.AddWithValue("id", id);
    await using var reader = await command.ExecuteReaderAsync();
    return await reader.ReadAsync()
        ? new UserResponse(reader.GetInt32(0), reader.GetString(1), reader.GetString(2),
            reader.GetString(3), reader.IsDBNull(4) ? null : reader.GetInt32(4),
            NullString(reader, 5), reader.GetDateTime(6),
            reader.IsDBNull(7) ? null : reader.GetDateTime(7))
        : null;
}

static async Task<List<ClientUserResponse>> ReadClientUsersAsync(OleDbConnection connection, int companyId)
{
    var result = new List<ClientUserResponse>();
    await using var command = connection.CreateCommand();
    command.CommandText = """
        SELECT u.user_id, u.full_name, u.email, u.personal_tax_number, u.status,
            u.client_id, c.name, u.created_at
        FROM app_users AS u INNER JOIN clients AS c ON c.client_id=u.client_id
        WHERE u.company_id=? AND u.client_id IS NOT NULL ORDER BY u.user_id
        """;
    command.Parameters.AddWithValue("company", companyId);
    await using var reader = await command.ExecuteReaderAsync();
    while (await reader.ReadAsync())
    {
        var permissions = await ReadDirectPermissionsAsync(connection, reader.GetInt32(0));
        result.Add(new ClientUserResponse(reader.GetInt32(0), reader.GetString(1),
            reader.GetString(2), NullString(reader, 3), reader.GetString(4),
            reader.GetInt32(5), reader.GetString(6), reader.GetDateTime(7), permissions));
    }
    return result;
}

static async Task<ClientUserResponse?> ReadClientUserAsync(OleDbConnection connection, int id)
{
    await using var command = connection.CreateCommand();
    command.CommandText = """
        SELECT u.user_id, u.full_name, u.email, u.personal_tax_number, u.status,
            u.client_id, c.name, u.created_at
        FROM app_users AS u INNER JOIN clients AS c ON c.client_id=u.client_id
        WHERE u.user_id=? AND u.client_id IS NOT NULL
        """;
    command.Parameters.AddWithValue("id", id);
    await using var reader = await command.ExecuteReaderAsync();
    if (!await reader.ReadAsync()) return null;
    var permissions = await ReadDirectPermissionsAsync(connection, id);
    return new ClientUserResponse(reader.GetInt32(0), reader.GetString(1), reader.GetString(2),
        NullString(reader, 3), reader.GetString(4), reader.GetInt32(5),
        reader.GetString(6), reader.GetDateTime(7), permissions);
}

static async Task<string[]> ReadDirectPermissionsAsync(OleDbConnection connection, int userId)
{
    var result = new List<string>();
    await using var command = connection.CreateCommand();
    command.CommandText = """
        SELECT p.code FROM client_user_permissions AS cp
        INNER JOIN permissions AS p ON p.permission_id=cp.permission_id
        WHERE cp.user_id=? ORDER BY p.permission_id
        """;
    command.Parameters.AddWithValue("user", userId);
    await using var reader = await command.ExecuteReaderAsync();
    while (await reader.ReadAsync()) result.Add(reader.GetString(0));
    return result.ToArray();
}

static async Task SetClientPermissionsAsync(
    OleDbConnection connection, OleDbTransaction transaction, int userId, IEnumerable<string> codes)
{
    foreach (var code in codes.Distinct(StringComparer.Ordinal)
        .Where(x => ClientPermissionCatalog().Any(y => y.Code == x)))
    {
        var permissionId = await ScalarAsyncTransaction(connection, transaction,
            "SELECT permission_id FROM permissions WHERE code=?", code);
        if (permissionId > 0)
            await ExecuteAsync(connection, transaction,
                "INSERT INTO client_user_permissions (user_id, permission_id) VALUES (?, ?)",
                userId, permissionId);
    }
}

static async Task<ClientWorkspaceResponse?> ReadClientUserDetailsAsync(
    OleDbConnection connection, int userId, int companyId)
{
    var user = await ReadClientUserAsync(connection, userId);
    if (user is null) return null;
    var client = await ReadClientAsync(connection, user.ClientId);
    if (client is null) return null;
    var invoices = await ReadInvoicesAsync(connection, companyId, user.ClientId);
    var subscriptions = await ReadSubscriptionsAsync(connection, companyId, user.ClientId);
    var payments = await ReadPaymentsAsync(connection, companyId, user.ClientId);
    return new ClientWorkspaceResponse(user, client, invoices, subscriptions, payments);
}

static async Task<List<HistoryEventResponse>> ReadHistoryAsync(
    OleDbConnection connection, int companyId, int take, long? before)
{
    var result = new List<HistoryEventResponse>();
    await using var command = connection.CreateCommand();
    command.CommandText = before is null
        ? "SELECT TOP 50 history_id, actor_user_id, actor_name, [action], resource_type, resource_id, result, occurred_at FROM history_events WHERE company_id=? ORDER BY history_id DESC"
        : "SELECT TOP 50 history_id, actor_user_id, actor_name, [action], resource_type, resource_id, result, occurred_at FROM history_events WHERE company_id=? AND history_id<? ORDER BY history_id DESC";
    command.Parameters.AddWithValue("company", companyId);
    if (before is not null) command.Parameters.AddWithValue("before", before);
    await using var reader = await command.ExecuteReaderAsync();
    while (await reader.ReadAsync())
        result.Add(new HistoryEventResponse(reader.GetInt64(0),
            reader.IsDBNull(1) ? null : reader.GetInt32(1), reader.GetString(2),
            reader.GetString(3), reader.GetString(4), NullString(reader, 5),
            reader.GetString(6), reader.GetDateTime(7)));
    return result;
}

static async Task<JsonElement?> ReadAppStateAsync(OleDbConnection connection, int companyId, string key)
{
    await using var command = connection.CreateCommand();
    command.CommandText = "SELECT TOP 1 json_data FROM app_state WHERE company_id=? AND state_key=?";
    command.Parameters.AddWithValue("company", companyId);
    command.Parameters.AddWithValue("key", key);
    var value = await command.ExecuteScalarAsync();
    if (value is null) return null;
    using var document = JsonDocument.Parse(Convert.ToString(value)!);
    return document.RootElement.Clone();
}

static async Task<List<ProductResponse>> ReadProductsAsync(OleDbConnection connection, int companyId)
{
    var result = new List<ProductResponse>();
    await using var command = connection.CreateCommand();
    command.CommandText = """
        SELECT product_id, name, description, unit_price, [currency], is_active, created_at
        FROM products WHERE company_id=? ORDER BY product_id
        """;
    command.Parameters.AddWithValue("company", companyId);
    await using var reader = await command.ExecuteReaderAsync();
    while (await reader.ReadAsync())
        result.Add(new ProductResponse(reader.GetInt32(0), reader.GetString(1),
            NullString(reader, 2), ReadDecimal(reader, 3), reader.GetString(4),
            reader.GetBoolean(5), reader.GetDateTime(6)));
    return result;
}

static async Task<ProductResponse?> ReadProductAsync(OleDbConnection connection, int id)
{
    await using var command = connection.CreateCommand();
    command.CommandText = """
        SELECT product_id, name, description, unit_price, [currency], is_active, created_at
        FROM products WHERE product_id=?
        """;
    command.Parameters.AddWithValue("id", id);
    await using var reader = await command.ExecuteReaderAsync();
    return await reader.ReadAsync()
        ? new ProductResponse(reader.GetInt32(0), reader.GetString(1),
            NullString(reader, 2), ReadDecimal(reader, 3), reader.GetString(4),
            reader.GetBoolean(5), reader.GetDateTime(6))
        : null;
}

static async Task<List<InvoiceResponse>> ReadInvoicesAsync(
    OleDbConnection connection, int companyId, int? clientId = null)
{
    var result = new List<InvoiceResponse>();
    await using var command = connection.CreateCommand();
    command.CommandText = clientId is null
        ? """
            SELECT i.invoice_id, i.invoice_number, i.company_id, co.name, i.client_id,
                c.name, c.email, i.issue_date, i.due_date, i.status, i.[currency],
                i.subtotal, i.tax_rate, i.discount, i.total, i.created_at
            FROM (invoices AS i INNER JOIN clients AS c ON c.client_id=i.client_id)
            INNER JOIN companies AS co ON co.company_id=i.company_id
            WHERE i.company_id=? ORDER BY i.invoice_id DESC
            """
        : """
            SELECT i.invoice_id, i.invoice_number, i.company_id, co.name, i.client_id,
                c.name, c.email, i.issue_date, i.due_date, i.status, i.[currency],
                i.subtotal, i.tax_rate, i.discount, i.total, i.created_at
            FROM (invoices AS i INNER JOIN clients AS c ON c.client_id=i.client_id)
            INNER JOIN companies AS co ON co.company_id=i.company_id
            WHERE i.company_id=? AND i.client_id=? ORDER BY i.invoice_id DESC
            """;
    command.Parameters.AddWithValue("company", companyId);
    if (clientId is not null) command.Parameters.AddWithValue("client", clientId);
    await using var reader = await command.ExecuteReaderAsync();
    while (await reader.ReadAsync())
    {
        var invoiceId = reader.GetInt32(0);
        var items = await ReadInvoiceItemsAsync(connection, invoiceId);
        result.Add(new InvoiceResponse(invoiceId, reader.GetString(1),
            reader.IsDBNull(2) ? null : reader.GetInt32(2), NullString(reader, 3),
            reader.GetInt32(4), NullString(reader, 5), NullString(reader, 6),
            reader.GetDateTime(7), reader.GetDateTime(8), reader.GetString(9),
            reader.GetString(10), ReadDecimal(reader, 11), ReadDecimal(reader, 12),
            ReadDecimal(reader, 13), ReadDecimal(reader, 14), reader.GetDateTime(15), items));
    }
    return result;
}

static async Task<InvoiceResponse?> ReadInvoiceAsync(OleDbConnection connection, int id)
{
    await using var command = connection.CreateCommand();
    command.CommandText = """
        SELECT i.invoice_id, i.invoice_number, i.company_id, co.name, i.client_id,
            c.name, c.email, i.issue_date, i.due_date, i.status, i.[currency],
            i.subtotal, i.tax_rate, i.discount, i.total, i.created_at
        FROM (invoices AS i INNER JOIN clients AS c ON c.client_id=i.client_id)
        INNER JOIN companies AS co ON co.company_id=i.company_id
        WHERE i.invoice_id=?
        """;
    command.Parameters.AddWithValue("id", id);
    await using var reader = await command.ExecuteReaderAsync();
    if (!await reader.ReadAsync()) return null;
    var items = await ReadInvoiceItemsAsync(connection, id);
    return new InvoiceResponse(reader.GetInt32(0), reader.GetString(1),
        reader.IsDBNull(2) ? null : reader.GetInt32(2), NullString(reader, 3),
        reader.GetInt32(4), NullString(reader, 5), NullString(reader, 6),
        reader.GetDateTime(7), reader.GetDateTime(8), reader.GetString(9),
        reader.GetString(10), ReadDecimal(reader, 11), ReadDecimal(reader, 12),
        ReadDecimal(reader, 13), ReadDecimal(reader, 14), reader.GetDateTime(15), items);
}

static async Task<List<InvoiceItemResponse>> ReadInvoiceItemsAsync(
    OleDbConnection connection, int invoiceId)
{
    var result = new List<InvoiceItemResponse>();
    await using var command = connection.CreateCommand();
    command.CommandText = """
        SELECT invoice_item_id, product_id, description, quantity, unit_price, line_total
        FROM invoice_items WHERE invoice_id=? ORDER BY invoice_item_id
        """;
    command.Parameters.AddWithValue("invoice", invoiceId);
    await using var reader = await command.ExecuteReaderAsync();
    while (await reader.ReadAsync())
        result.Add(new InvoiceItemResponse(reader.GetInt32(0),
            reader.IsDBNull(1) ? null : reader.GetInt32(1), reader.GetString(2),
            ReadDecimal(reader, 3), ReadDecimal(reader, 4), ReadDecimal(reader, 5)));
    return result;
}

static async Task<List<SubscriptionResponse>> ReadSubscriptionsAsync(
    OleDbConnection connection, int companyId, int clientId)
{
    var result = new List<SubscriptionResponse>();
    await using var command = connection.CreateCommand();
    command.CommandText = """
        SELECT subscription_id, name, amount, [currency], billing_interval, status,
            started_at, next_billing_at, ended_at
        FROM subscriptions WHERE company_id=? AND client_id=? ORDER BY subscription_id
        """;
    command.Parameters.AddWithValue("company", companyId);
    command.Parameters.AddWithValue("client", clientId);
    await using var reader = await command.ExecuteReaderAsync();
    while (await reader.ReadAsync())
        result.Add(new SubscriptionResponse(reader.GetInt32(0), reader.GetString(1),
            ReadDecimal(reader, 2), reader.GetString(3), reader.GetString(4),
            reader.GetString(5), reader.GetDateTime(6),
            reader.IsDBNull(7) ? null : reader.GetDateTime(7),
            reader.IsDBNull(8) ? null : reader.GetDateTime(8)));
    return result;
}

static async Task<List<PaymentResponse>> ReadPaymentsAsync(
    OleDbConnection connection, int companyId, int clientId)
{
    var result = new List<PaymentResponse>();
    await using var command = connection.CreateCommand();
    command.CommandText = """
        SELECT p.payment_id, i.invoice_number, s.name, p.amount, p.[currency], p.method,
            p.reference, p.status, p.paid_at, p.created_at
        FROM (payments AS p LEFT JOIN invoices AS i ON i.invoice_id=p.invoice_id)
        LEFT JOIN subscriptions AS s ON s.subscription_id=p.subscription_id
        WHERE p.client_id=? ORDER BY p.payment_id
        """;
    command.Parameters.AddWithValue("client", clientId);
    await using var reader = await command.ExecuteReaderAsync();
    while (await reader.ReadAsync())
        result.Add(new PaymentResponse(reader.GetInt32(0), NullString(reader, 1),
            NullString(reader, 2), ReadDecimal(reader, 3), reader.GetString(4),
            NullString(reader, 5), NullString(reader, 6), reader.GetString(7),
            reader.IsDBNull(8) ? null : reader.GetDateTime(8), reader.GetDateTime(9)));
    return result;
}

static async Task<int> InsertAsync(
    OleDbConnection connection, OleDbTransaction? transaction, string sql, params object[] values)
{
    await using var command = connection.CreateCommand();
    command.Transaction = transaction;
    command.CommandText = sql;
    foreach (var value in values) command.Parameters.AddWithValue("value", value);
    await command.ExecuteNonQueryAsync();
    command.Parameters.Clear();
    command.CommandText = "SELECT @@IDENTITY";
    return Convert.ToInt32(await command.ExecuteScalarAsync());
}

static async Task ExecuteAsync(
    OleDbConnection connection, OleDbTransaction? transaction, string sql, params object[] values)
{
    await using var command = connection.CreateCommand();
    command.Transaction = transaction;
    command.CommandText = sql;
    foreach (var value in values) command.Parameters.AddWithValue("value", value);
    await command.ExecuteNonQueryAsync();
}

static async Task<int> ScalarAsync(
    OleDbConnection connection, string sql, params object[] values)
{
    await using var command = connection.CreateCommand();
    command.CommandText = sql;
    foreach (var value in values) command.Parameters.AddWithValue("value", value);
    return Convert.ToInt32(await command.ExecuteScalarAsync());
}

static async Task<int> ScalarAsyncTransaction(
    OleDbConnection connection, OleDbTransaction transaction, string sql, params object[] values)
{
    await using var command = connection.CreateCommand();
    command.Transaction = transaction;
    command.CommandText = sql;
    foreach (var value in values) command.Parameters.AddWithValue("value", value);
    return Convert.ToInt32(await command.ExecuteScalarAsync());
}

static bool Has(AuthenticatedUser user, string permission) =>
    user.Permissions.Contains(permission)
    || (permission.EndsWith(".view", StringComparison.Ordinal)
        && user.Permissions.Contains(permission[..^5] + ".manage"));

static IResult Forbidden() => Results.Json(
    new { error = new { code = "forbidden", message = "The account is not permitted to access this resource." } },
    statusCode: StatusCodes.Status403Forbidden);

static IResult Invalid(string field, string message) => Results.Json(
    new { error = new { code = "invalid_input", field, message } },
    statusCode: StatusCodes.Status400BadRequest);

static IResult Unauthorized() => Results.Json(
    new { error = new { code = "unauthorized", message = "Invalid email or password." } },
    statusCode: StatusCodes.Status401Unauthorized);

static string HashToken(string token) =>
    Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

static string HashPassword(string password)
{
    const int iterations = 310_000;
    var salt = RandomNumberGenerator.GetBytes(16);
    var hash = Rfc2898DeriveBytes.Pbkdf2(
        password, salt, iterations, HashAlgorithmName.SHA256, 32);
    return $"pbkdf2-sha256${iterations}${Convert.ToBase64String(salt)}${Convert.ToBase64String(hash)}";
}

static bool VerifyPassword(string password, string storedHash)
{
    var parts = storedHash.Split('$');
    if (parts.Length != 4 || parts[0] != "pbkdf2-sha256"
        || !int.TryParse(parts[1], out var iterations))
        return false;
    try
    {
        var salt = Convert.FromBase64String(parts[2]);
        var expected = Convert.FromBase64String(parts[3]);
        var actual = Rfc2898DeriveBytes.Pbkdf2(
            password, salt, iterations, HashAlgorithmName.SHA256, expected.Length);
        return CryptographicOperations.FixedTimeEquals(actual, expected);
    }
    catch (FormatException)
    {
        return false;
    }
}

static object DbValue(object? value) => value ?? DBNull.Value;

static string? NullString(DbDataReader reader, int ordinal) =>
    reader.IsDBNull(ordinal) ? null : reader.GetString(ordinal);

static decimal ReadDecimal(DbDataReader reader, int ordinal) =>
    Convert.ToDecimal(reader.GetValue(ordinal));

static bool RequiredText(string? value, int maxLength, out string result)
{
    result = value?.Trim() ?? "";
    return result.Length > 0 && result.Length <= maxLength;
}

static bool OptionalText(string? value, int maxLength, out string? result)
{
    result = string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    return result is null || result.Length <= maxLength;
}

static bool ValidEmail(string? value, out string? result)
{
    result = string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    return result is null || result.Length <= 254;
}

static bool RequiredPassword(string? value, out string result)
{
    result = value ?? "";
    return result.Length >= 8;
}

static bool ValidCurrency(string? value, out string currency)
{
    currency = string.IsNullOrWhiteSpace(value) ? "AOA" : value.Trim().ToUpperInvariant();
    return currency.Length == 3 && currency.All(char.IsLetter);
}

static bool TryClient(ClientInput input, out ClientData client)
{
    client = default;
    if (!RequiredText(input.Name, 200, out var name)
        || !OptionalText(input.Email, 254, out var email)
        || !OptionalText(input.Phone, 30, out var phone)
        || !OptionalText(input.TaxNumber, 50, out var taxNumber)
        || !RequiredText(input.Type, 20, out var type)
        || !RequiredText(input.Status, 20, out var status)
        || !OptionalText(input.City, 100, out var city)
        || !OptionalText(input.Address, 300, out var address))
        return false;
    client = new ClientData(name, email, phone, taxNumber, type, status, city, address);
    return true;
}

static bool TryUser(UserInput input, out UserData user, bool passwordOptional = false)
{
    user = default;
    if (!RequiredText(input.FullName, 200, out var fullName)
        || !RequiredText(input.Email, 254, out var email)
        || input.ProfileId is null)
        return false;
    var password = input.Password ?? "";
    if (!passwordOptional && password.Length < 8) return false;
    user = new UserData(fullName, email, input.ProfileId.Value, password);
    return true;
}

static bool TryClientUser(ClientUserInput input, out ClientUserData user, bool passwordOptional = false)
{
    user = default;
    if (!RequiredText(input.FullName, 200, out var fullName)
        || !RequiredText(input.Email, 254, out var email)
        || input.ClientId is null
        || input.Permissions is null
        || !RequiredText(input.Status, 20, out var status))
        return false;
    var password = input.Password ?? "";
    if (!passwordOptional && password.Length < 8) return false;
    user = new ClientUserData(input.ClientId.Value, fullName, email,
        input.PersonalTaxNumber, password, status, input.Permissions);
    return true;
}

static bool TryReadInvoice(JsonElement input, out InvoiceInput result)
{
    result = default!;
    try
    {
        if (!input.TryGetProperty("invoiceNumber", out var numberElement)
            || !input.TryGetProperty("clientId", out var clientElement)
            || !input.TryGetProperty("issueDate", out var issueElement)
            || !input.TryGetProperty("dueDate", out var dueElement)
            || !input.TryGetProperty("status", out var statusElement)
            || !input.TryGetProperty("currency", out var currencyElement)
            || !input.TryGetProperty("items", out var itemsElement)
            || itemsElement.ValueKind != JsonValueKind.Array)
            return false;

        var items = new List<InvoiceItemInput>();
        foreach (var item in itemsElement.EnumerateArray())
        {
            if (!item.TryGetProperty("description", out var descriptionElement)
                || !item.TryGetProperty("quantity", out var quantityElement)
                || !item.TryGetProperty("unitPrice", out var unitPriceElement))
                return false;
            int? productId = null;
            if (item.TryGetProperty("productId", out var productElement)
                && productElement.ValueKind == JsonValueKind.Number)
                productId = productElement.GetInt32();
            items.Add(new InvoiceItemInput(productId, descriptionElement.GetString(),
                quantityElement.GetDecimal(), unitPriceElement.GetDecimal()));
        }

        decimal? taxRate = null;
        if (input.TryGetProperty("taxRate", out var taxElement)
            && taxElement.ValueKind == JsonValueKind.Number)
            taxRate = taxElement.GetDecimal();
        decimal? discount = null;
        if (input.TryGetProperty("discount", out var discountElement)
            && discountElement.ValueKind == JsonValueKind.Number)
            discount = discountElement.GetDecimal();

        result = new InvoiceInput(numberElement.GetString(), clientElement.GetInt32(),
            issueElement.GetString(), dueElement.GetString(), statusElement.GetString(),
            currencyElement.GetString(), taxRate, discount, items);
        return true;
    }
    catch (InvalidOperationException)
    {
        return false;
    }
}

static bool TryInvoice(InvoiceInput input, out InvoiceData invoice)
{
    invoice = default;
    if (!RequiredText(input.InvoiceNumber, 50, out var number)
        || input.ClientId <= 0
        || input.Items is null || input.Items.Count == 0
        || !DateTime.TryParseExact(input.IssueDate, "yyyy-MM-dd",
            CultureInfo.InvariantCulture, DateTimeStyles.None, out var issueDate)
        || !DateTime.TryParseExact(input.DueDate, "yyyy-MM-dd",
            CultureInfo.InvariantCulture, DateTimeStyles.None, out var dueDate)
        || dueDate < issueDate
        || !RequiredText(input.Status, 20, out var status)
        || !ValidCurrency(input.Currency, out var currency))
        return false;
    var items = new List<InvoiceItemData>();
    foreach (var item in input.Items)
    {
        if (!RequiredText(item.Description, 500, out var description)
            || item.Quantity is null || item.Quantity <= 0
            || item.UnitPrice is null || item.UnitPrice < 0)
            return false;
        items.Add(new InvoiceItemData(item.ProductId, description,
            item.Quantity.Value, item.UnitPrice.Value));
    }

    invoice = new InvoiceData(number, input.ClientId, issueDate, dueDate, status,
        currency, input.TaxRate ?? 0m, input.Discount ?? 0m, items);
    return true;
}

static (string Code, string Description)[] ClientPermissionCatalog() =>
[
    ("dashboard.view", "Aceder ao painel"),
    ("clients.view", "Consultar os dados do cliente"),
    ("clients.manage", "Actualizar os dados do próprio cliente"),
    ("invoices.view", "Consultar facturas"),
    ("payments.view", "Consultar pagamentos"),
    ("subscriptions.view", "Consultar subscrições"),
    ("portal.view", "Aceder ao portal do cliente")
];

record LoginInput(string? Email, string? Password);
record CompanyInput(string? Name, string? TaxNumber, string? Email, string? Phone,
    string? AdminFullName, string? AdminEmail, string? AdminPassword);
record CompanyUpdateInput(string? Name, string? TaxNumber, string? Email, string? Phone);
record ClientInput(string? Name, string? Email, string? Phone, string? TaxNumber,
    string? Type, string? Status, string? City, string? Address);
record ProfileInput(string? Name, string? Description, string[]? Permissions);
record UserInput(string? FullName, string? Email, string? Password, int? ProfileId);
record ClientUserInput(int? ClientId, string? FullName, string? PersonalTaxNumber,
    string? Email, string? Password, string? Status, string[]? Permissions);
record HistoryWorkflowInput(string? Action, string? ResourceId);
record ProductInput(string? Name, string? Description, decimal? UnitPrice, string? Currency, bool? IsActive);
record InvoiceInput(string? InvoiceNumber, int ClientId, string? IssueDate, string? DueDate,
    string? Status, string? Currency, decimal? TaxRate, decimal? Discount,
    List<InvoiceItemInput>? Items);
record InvoiceItemInput(int? ProductId, string? Description, decimal? Quantity, decimal? UnitPrice);

public record AuthenticatedUser(int Id, string FullName, string Email, int CompanyId,
    int? ClientId, int? ProfileId, string? ProfileName, string CompanyName,
    HashSet<string> Permissions);
record CompanyResponse(int Id, int? ParentCompanyId, string Name, string? TaxNumber,
    string? Email, string? Phone, DateTime CreatedAt, int HierarchyDepth);
record ClientResponse(int Id, string Name, string? Email, string? Phone, string? TaxNumber,
    string Type, string Status, string? City, string? Address, DateTime CreatedAt);
record PermissionResponse(string Code, string Description);
record ProfileResponse(int Id, string Name, string Description, string[] Permissions);
record UserResponse(int Id, string FullName, string Email, string Status,
    int? ProfileId, string? ProfileName, DateTime CreatedAt, DateTime? LastActivityAt);
record ClientUserResponse(int Id, string FullName, string Email, string? PersonalTaxNumber,
    string Status, int ClientId, string ClientName, DateTime CreatedAt, string[] Permissions);
record HistoryEventResponse(long Id, int? ActorUserId, string ActorName, string Action,
    string ResourceType, string? ResourceId, string Result, DateTime OccurredAt);
record ProductResponse(int Id, string Name, string? Description, decimal UnitPrice,
    string Currency, bool IsActive, DateTime CreatedAt);
record InvoiceItemResponse(int Id, int? ProductId, string Description,
    decimal Quantity, decimal UnitPrice, decimal LineTotal);
record InvoiceResponse(int Id, string InvoiceNumber, int? CompanyId, string? CompanyName,
    int ClientId, string? ClientName, string? ClientEmail, DateTime IssueDate,
    DateTime DueDate, string Status, string Currency, decimal Subtotal,
    decimal TaxRate, decimal Discount, decimal Total, DateTime CreatedAt,
    List<InvoiceItemResponse> Items);
record SubscriptionResponse(int Id, string Name, decimal Amount, string Currency,
    string BillingInterval, string Status, DateTime StartedAt,
    DateTime? NextBillingAt, DateTime? EndedAt);
record PaymentResponse(int Id, string? InvoiceNumber, string? SubscriptionName,
    decimal Amount, string Currency, string? Method, string? Reference,
    string Status, DateTime? PaidAt, DateTime CreatedAt);
record ClientWorkspaceResponse(ClientUserResponse User, ClientResponse Client,
    List<InvoiceResponse> Invoices, List<SubscriptionResponse> Subscriptions,
    List<PaymentResponse> Payments);

record ClientData(string Name, string? Email, string? Phone, string? TaxNumber,
    string Type, string Status, string? City, string? Address);
record UserData(string FullName, string Email, int ProfileId, string Password);
record ClientUserData(int ClientId, string FullName, string Email,
    string? PersonalTaxNumber, string Password, string Status, string[] Permissions);
record InvoiceData(string InvoiceNumber, int ClientId, DateTime IssueDate,
    DateTime DueDate, string Status, string Currency, decimal TaxRate,
    decimal Discount, List<InvoiceItemData> Items);
record InvoiceItemData(int? ProductId, string Description, decimal Quantity, decimal UnitPrice);
