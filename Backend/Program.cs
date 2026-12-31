using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Net;
using System.Net.Mail;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading.RateLimiting;
using System.Security.Cryptography.X509Certificates;
using Finora.Api.Endpoints;
using Finora.Api.Hubs;
using Finora.Api.Services;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.FileProviders;
using Npgsql;
using NpgsqlTypes;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.ConfigureKestrel(options =>
{
    options.Limits.MaxRequestBodySize = 80 * 1024 * 1024;
});
var frontendRoot = Path.GetFullPath(Path.Combine(builder.Environment.ContentRootPath, ".."));
var serverUrls = builder.Configuration["Urls"] ?? "http://127.0.0.1:3001";
var connectionString = builder.Configuration.GetConnectionString("Finora")
    ?? throw new InvalidOperationException("ConnectionStrings:Finora is not configured.");
var lanAddress = builder.Configuration["Finora:LanAddress"];
var lanCertificatePath = builder.Configuration["Finora:LanCertificatePath"];
var lanKeyPath = builder.Configuration["Finora:LanKeyPath"];
var hasLanCertificate = !string.IsNullOrWhiteSpace(lanCertificatePath)
    && !string.IsNullOrWhiteSpace(lanKeyPath);
if ((!string.IsNullOrWhiteSpace(lanAddress) || !string.IsNullOrWhiteSpace(lanCertificatePath)
        || !string.IsNullOrWhiteSpace(lanKeyPath)) && (!hasLanCertificate || string.IsNullOrWhiteSpace(lanAddress)))
    throw new InvalidOperationException(
        "Finora:LanAddress, Finora:LanCertificatePath, and Finora:LanKeyPath must all be configured together.");
if (hasLanCertificate)
{
    if (!IPAddress.TryParse(lanAddress, out var address)
        || address.AddressFamily != System.Net.Sockets.AddressFamily.InterNetwork
        || !IsPrivateLanAddress(address))
        throw new InvalidOperationException("Finora:LanAddress must be an IPv4 address on a private LAN.");
    if (!File.Exists(lanCertificatePath) || !File.Exists(lanKeyPath))
        throw new FileNotFoundException("The configured LAN TLS certificate or private key was not found.");
    var certificate = X509Certificate2.CreateFromPemFile(lanCertificatePath, lanKeyPath);
    var localPort = new Uri(serverUrls).Port;
    builder.WebHost.ConfigureKestrel(options =>
    {
        options.ListenLocalhost(localPort);
        options.Listen(address, localPort, listenOptions => listenOptions.UseHttps(certificate));
    });
}
var allowedOrigins = builder.Configuration.GetSection("AllowedOrigins").Get<string[]>()
    ?? ["http://localhost:5500", "http://127.0.0.1:5500", "http://localhost:8765", "http://127.0.0.1:8765"];

var allowedOriginSet = new HashSet<string>(allowedOrigins, StringComparer.OrdinalIgnoreCase);
builder.Services.AddCors(options => options.AddPolicy("FinoraFrontend", policy =>
    policy.SetIsOriginAllowed(origin => allowedOriginSet.Contains(origin))
        .AllowAnyHeader()
        .AllowAnyMethod()
        .AllowCredentials()));
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("login", httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 10,
                Window = TimeSpan.FromMinutes(15),
                QueueLimit = 0,
                AutoReplenishment = true
            }));
});
builder.Services.AddScoped<IAccountService>(_ => new AccountService(connectionString));
builder.Services.AddSignalR();
builder.Services.Configure<SmtpEmailOptions>(options =>
{
    builder.Configuration.GetSection("Email:Smtp").Bind(options);
    if (string.IsNullOrWhiteSpace(options.Password))
        options.Password = builder.Configuration["Email:AppPassword"] ?? "";
});
builder.Services.AddSingleton<IEmailSender, SmtpEmailSender>();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddOpenApiDocument(options =>
{
    options.Title = "Finora API";
    options.Version = "v1";
});

var app = builder.Build();
app.UseCors("FinoraFrontend");
app.UseRateLimiter();

foreach (var relativePath in new[] { "Assets", "Admin", "Login" })
{
    app.UseStaticFiles(new StaticFileOptions
    {
        FileProvider = new PhysicalFileProvider(Path.Combine(frontendRoot, relativePath)),
        RequestPath = $"/{relativePath}"
    });
}

app.UseOpenApi();
app.UseSwaggerUi();
app.MapHub<NotificationsHub>("/api/v1/notifications-hub");

app.MapGet("/Index.html", () =>
    Results.File(Path.Combine(frontendRoot, "Index.html"), "text/html"));

app.MapGet("/", () => Results.Ok(new
{
    name = "Finora API",
    version = "1.0.0",
    endpoints = new[]
    {
        "GET /api/v1/health",
        "GET /api/v1/health/ready",
        "GET, POST /api/v1/companies",
        "GET, POST /api/v1/clients",
        "GET, POST /api/v1/products",
        "GET /api/v1/invoices",
        "GET /api/v1/invoices/{id}",
        "POST /api/v1/invoices"
    }
}));

var api = app.MapGroup("/api/v1");
api.MapPasswordResetEndpoints(connectionString);

api.AddEndpointFilter(async (context, next) =>
{
    var httpContext = context.HttpContext;
    var path = httpContext.Request.Path.Value ?? "";
    var method = httpContext.Request.Method;
    if ((path == "/api/v1/auth/bootstrap/status" && method == "GET")
        || (path == "/api/v1/auth/bootstrap" && method == "POST")
        || (path == "/api/v1/auth/login" && method == "POST")
        || (path == "/api/v1/auth/me" && method == "GET")
        || (path == "/api/v1/auth/password/forgot" && method == "POST")
        || path is "/api/v1/health" or "/api/v1/health/ready")
        return await next(context);

    var accountService = httpContext.RequestServices.GetRequiredService<IAccountService>();
    var user = await accountService.GetSessionAsync(
        AccountEndpoints.GetSessionToken(httpContext), httpContext.RequestAborted);
    if (user is null)
        return Results.Unauthorized();

    httpContext.Items["Finora.AuthenticatedUser"] = user;
    var isLogout = path == "/api/v1/auth/logout" && method == "POST";
    var isActivityRecord = path == "/api/v1/history/activity" && method == "POST";
    var isNotificationList = path == "/api/v1/notifications" && method == "GET";
    var pathSegments = path.Split('/', StringSplitOptions.RemoveEmptyEntries);
    var isNotificationRead = method == "POST" && pathSegments.Length == 5
        && pathSegments[0] == "api" && pathSegments[1] == "v1"
        && pathSegments[2] == "notifications" && pathSegments[4] == "read";
    var isNotificationRequest = isNotificationList || isNotificationRead
        || (path == "/api/v1/notifications/read-all" && method == "POST");
    var isClientDataRequest = method == "GET"
        && (path == "/api/v1/client-workspace" || path == "/api/v1/portal");
    var isClientProfileUpdate = method == "PUT" && path == "/api/v1/client-workspace/client";
    if (user.ClientId is not null && !isClientDataRequest && !isClientProfileUpdate
        && !isLogout && !isActivityRecord && !isNotificationRequest)
        return Results.Forbid();
    if (user.ClientId is null
        && (path.StartsWith("/api/v1/portal", StringComparison.Ordinal)
            || path.StartsWith("/api/v1/client-workspace", StringComparison.Ordinal)))
        return Results.Forbid();

    var requiredPermission = isLogout || isActivityRecord || isNotificationRequest
        ? null
        : GetRequiredPermission(method, path);
    if (!isLogout && !isActivityRecord && !isNotificationRequest && requiredPermission is null)
        return Results.Forbid();
    if (requiredPermission is not null)
    {
        var grantedPermissions = user.Permissions.ToHashSet(StringComparer.Ordinal);
        var hasPermission = requiredPermission.Split('|')
            .Any(permission => grantedPermissions.Contains(permission)
                || (permission.EndsWith(".view", StringComparison.Ordinal)
                    && grantedPermissions.Contains(permission[..^5] + ".manage")));
        if (!hasPermission)
            return Results.Json(
                new { error = new { code = "forbidden", message = "Your account is not permitted to access this resource." } },
                statusCode: StatusCodes.Status403Forbidden);
    }

    if (httpContext.Request.Method is not ("GET" or "HEAD" or "OPTIONS")
        && (!httpContext.Request.Headers.TryGetValue("X-Finora-Request", out var requestMarker)
            || requestMarker != "1"))
        return Results.Json(
            new { error = new { code = "csrf_validation_failed", message = "The request could not be verified." } },
            statusCode: StatusCodes.Status403Forbidden);

    var response = await next(context);
    var responseStatus = response is IStatusCodeHttpResult statusResult
        ? statusResult.StatusCode ?? StatusCodes.Status200OK
        : StatusCodes.Status200OK;
    if (isLogout && responseStatus is >= 200 and < 300)
    {
        await RecordHistoryEventAsync(
            connectionString, user, "auth.signed_out", "authentication", null,
            httpContext.RequestAborted);
    }
    else if (responseStatus is >= 200 and < 300
        && (method is "POST" or "PUT" or "PATCH" or "DELETE")
        && TryGetHistoryResource(path, user, out var resourceType, out var resourceId))
    {
        await RecordHistoryEventAsync(
            connectionString, user, GetHistoryAction(method), resourceType, resourceId,
            httpContext.RequestAborted);
    }

    return response;
});

api.MapGet("/health", () => Results.Ok(new { status = "ok", service = "finora-api" }));

api.MapGet("/health/ready", async (ILogger<Program> logger) =>
{
    try
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand("SELECT 1;", connection);
        await command.ExecuteScalarAsync();
        return Results.Ok(new { status = "ready", database = GetDatabaseName(connectionString) });
    }
    catch (NpgsqlException exception)
    {
        logger.LogError(exception, "PostgreSQL readiness check failed.");
        return Results.Json(
            new { error = new { code = "database_unavailable", message = "The database is not available." } },
            statusCode: StatusCodes.Status503ServiceUnavailable);
    }
});

api.MapGet("/messages", async (HttpContext httpContext, CancellationToken cancellationToken) =>
{
    var user = AccountEndpoints.GetAuthenticatedUser(httpContext);
    await using var connection = await OpenConnectionAsync(connectionString);
    await EnsureAttachmentTableAsync(connection, cancellationToken);
    await using var command = new NpgsqlCommand("""
        SELECT message_id, recipients, channel, subject, body, created_at, delivery_status
        FROM outbound_messages
        WHERE company_id = @companyId
        ORDER BY message_id DESC
        LIMIT 100;
        """, connection);
    command.Parameters.AddWithValue("companyId", user.CompanyId);
    await using var reader = await command.ExecuteReaderAsync(cancellationToken);
    var messages = new List<OutboundMessageResponse>();
    while (await reader.ReadAsync(cancellationToken))
    {
        var messageId = reader.GetInt64(0);
        var attachments = new List<OutboundMessageAttachmentResponse>();
        await using var attachmentsConnection = await OpenConnectionAsync(connectionString);
        await using var attachmentsCommand = new NpgsqlCommand("""
            SELECT attachment_id, file_name, content_type, size_bytes,
                   encode(content, 'base64')
            FROM outbound_message_attachments
            WHERE message_id = @messageId
            ORDER BY attachment_id;
            """, attachmentsConnection);
        attachmentsCommand.Parameters.AddWithValue("messageId", messageId);
        await using var attachmentsReader = await attachmentsCommand.ExecuteReaderAsync(cancellationToken);
        while (await attachmentsReader.ReadAsync(cancellationToken))
        {
            attachments.Add(new OutboundMessageAttachmentResponse(
                attachmentsReader.GetInt64(0),
                attachmentsReader.GetString(1),
                attachmentsReader.GetString(2),
                attachmentsReader.GetInt64(3),
                attachmentsReader.GetString(4)));
        }
        await attachmentsReader.CloseAsync();
        messages.Add(new OutboundMessageResponse(
            reader.GetInt64(0), reader.GetString(1), reader.GetString(2),
            reader.GetString(3), reader.GetString(4), reader.GetDateTime(5),
            reader.GetString(6), attachments));
    }

    return Results.Ok(new { data = messages });
}).WithSummary("List the latest messages recorded by the current company.");

api.MapPost("/messages", async Task<IResult> (
    OutboundMessageInput input,
    HttpContext httpContext,
    IEmailSender emailSender,
    IHubContext<NotificationsHub> notificationHub,
    ILogger<Program> logger,
    CancellationToken cancellationToken) =>
{
    var recipientsInput = input.Recipients?.Trim();
    var channel = input.Channel?.Trim();
    var subject = input.Subject?.Trim();
    var body = input.Body?.Trim();
    if (string.IsNullOrWhiteSpace(recipientsInput) || recipientsInput.Length > 800)
        return Invalid("recipients", "Enter recipients using at most 800 characters.");
    if (channel is not ("in-app" or "email"))
        return Invalid("channel", "Choose a supported message channel.");
    if (string.IsNullOrWhiteSpace(subject) || subject.Length > 120)
        return Invalid("subject", "Enter a subject using at most 120 characters.");
    if (string.IsNullOrWhiteSpace(body) || body.Length > 2000
        || body.Any(character => char.IsControl(character)
            && character is not '\n' and not '\r' and not '\t'))
        return Invalid("body", "Enter a message using at most 2000 characters.");
    if (subject.Any(char.IsControl))
        return Invalid("subject", "The subject contains unsupported characters.");
    var emailAttachments = new List<EmailAttachment>();
    if (channel == "email" && input.Attachments is not null)
    {
        if (input.Attachments.Count > 10)
            return Invalid("attachments", "A maximum of 10 attachments is allowed.");
        var totalBytes = 0;
        foreach (var attachment in input.Attachments)
        {
            if (string.IsNullOrWhiteSpace(attachment.Name)
                || attachment.Name.Length > 255
                || string.IsNullOrWhiteSpace(attachment.ContentType)
                || string.IsNullOrWhiteSpace(attachment.Base64)
                || attachment.Base64.Length > 14_000_000)
                return Invalid("attachments", "Only valid attachments up to 10 MB each are allowed.");
            try
            {
                var bytes = Convert.FromBase64String(attachment.Base64);
                totalBytes += bytes.Length;
                if (bytes.Length > 10 * 1024 * 1024)
                    return Invalid("attachments", "Only valid attachments up to 10 MB each are allowed.");
                emailAttachments.Add(new EmailAttachment(
                    attachment.Name, attachment.ContentType, attachment.Base64));
            }
            catch (FormatException)
            {
                return Invalid("attachments", "The image attachment is not valid base64 data.");
            }
        }
        if (totalBytes > 50 * 1024 * 1024)
            return Invalid("attachments", "The total attachment size cannot exceed 50 MB.");
    }

    var recipientEmails = recipientsInput.Split(',', StringSplitOptions.TrimEntries);
    if (recipientEmails.Length is < 1 or > 10
        || recipientEmails.Any(address => !ValidRequiredEmail(address)))
        return Invalid("recipients", "Enter up to 10 valid email addresses, separated by commas.");
    recipientEmails = recipientEmails.Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
    if (channel == "email" && !emailSender.IsConfigured)
        return Results.Json(
            new { error = new { code = "email_provider_not_configured", message = "Email delivery is not configured on the server." } },
            statusCode: StatusCodes.Status503ServiceUnavailable);

    var user = AccountEndpoints.GetAuthenticatedUser(httpContext);
    var recipientUserIds = new List<int>();
    await using var connection = await OpenConnectionAsync(connectionString);
    await EnsureAttachmentTableAsync(connection, cancellationToken);
    await using var transaction = await connection.BeginTransactionAsync(cancellationToken);

    if (channel == "in-app")
    {
        await using var recipientsCommand = new NpgsqlCommand("""
            SELECT user_id, lower(email)
            FROM app_users
            WHERE company_id = @companyId
              AND status = 'active'
              AND lower(email) = ANY(@recipients);
            """, connection, transaction);
        recipientsCommand.Parameters.AddWithValue("companyId", user.CompanyId);
        recipientsCommand.Parameters.AddWithValue(
            "recipients", NpgsqlDbType.Array | NpgsqlDbType.Varchar,
            recipientEmails.Select(address => address.ToLowerInvariant()).ToArray());
        await using var recipientsReader = await recipientsCommand.ExecuteReaderAsync(cancellationToken);
        var matchedEmails = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        while (await recipientsReader.ReadAsync(cancellationToken))
        {
            recipientUserIds.Add(recipientsReader.GetInt32(0));
            matchedEmails.Add(recipientsReader.GetString(1));
        }
        await recipientsReader.CloseAsync();
        if (matchedEmails.Count != recipientEmails.Length)
            return Results.Json(
                new { error = new { code = "in_app_recipient_not_found", message = "Every in-app recipient must be an active user in this company." } },
                statusCode: StatusCodes.Status422UnprocessableEntity);
    }

    await using var command = new NpgsqlCommand("""
        INSERT INTO outbound_messages
            (company_id, created_by_user_id, recipients, channel, subject, body, delivery_status)
        VALUES (@companyId, @userId, @recipients, @channel, @subject, @body, @deliveryStatus)
        RETURNING message_id, created_at;
        """, connection, transaction);
    command.Parameters.AddWithValue("companyId", user.CompanyId);
    command.Parameters.AddWithValue("userId", user.Id);
    command.Parameters.AddWithValue("recipients", string.Join(", ", recipientEmails));
    command.Parameters.AddWithValue("channel", channel);
    command.Parameters.AddWithValue("subject", subject);
    command.Parameters.AddWithValue("body", body);
    command.Parameters.AddWithValue("deliveryStatus", channel == "email" ? "queued" : "delivered");
    await using var reader = await command.ExecuteReaderAsync(cancellationToken);
    await reader.ReadAsync(cancellationToken);
    var message = new OutboundMessageResponse(
        reader.GetInt64(0), string.Join(", ", recipientEmails), channel, subject, body,
        reader.GetDateTime(1), channel == "email" ? "queued" : "delivered",
        []);
    await reader.CloseAsync();

    var savedAttachments = new List<OutboundMessageAttachmentResponse>();
    foreach (var attachment in emailAttachments)
    {
        var bytes = Convert.FromBase64String(attachment.Base64);
        await using var attachmentCommand = new NpgsqlCommand("""
            INSERT INTO outbound_message_attachments
                (message_id, file_name, content_type, size_bytes, content)
            VALUES (@messageId, @fileName, @contentType, @sizeBytes, @content)
            RETURNING attachment_id;
            """, connection, transaction);
        attachmentCommand.Parameters.AddWithValue("messageId", message.Id);
        attachmentCommand.Parameters.AddWithValue("fileName", attachment.Name);
        attachmentCommand.Parameters.AddWithValue("contentType", attachment.ContentType);
        attachmentCommand.Parameters.AddWithValue("sizeBytes", (long)bytes.Length);
        attachmentCommand.Parameters.AddWithValue("content", bytes);
        var attachmentId = (long)(await attachmentCommand.ExecuteScalarAsync(cancellationToken))!;
        savedAttachments.Add(new OutboundMessageAttachmentResponse(
            attachmentId, attachment.Name, attachment.ContentType, bytes.Length,
            attachment.Base64));
    }
    message = message with { Attachments = savedAttachments };

    var pendingNotifications = new List<(int RecipientUserId, InboxNotificationResponse Notification)>();
    if (channel == "in-app")
    {
        foreach (var recipientUserId in recipientUserIds)
        {
            await using var notificationCommand = new NpgsqlCommand("""
                INSERT INTO notifications (notification_id, user_id, subject, message)
                VALUES (@notificationId, @userId, @subject, @message)
                RETURNING created_at;
                """, connection, transaction);
            var notificationId = Guid.NewGuid().ToString("N");
            notificationCommand.Parameters.AddWithValue("notificationId", notificationId);
            notificationCommand.Parameters.AddWithValue("userId", recipientUserId);
            notificationCommand.Parameters.AddWithValue("subject", subject);
            notificationCommand.Parameters.AddWithValue("message", body);
            var createdAtValue = await notificationCommand.ExecuteScalarAsync(cancellationToken);
            if (createdAtValue is not DateTime createdAt)
                throw new InvalidOperationException("The saved notification did not return its creation time.");
            pendingNotifications.Add((
                recipientUserId,
                new InboxNotificationResponse(notificationId, subject, body, createdAt, null)));
        }
    }

    await transaction.CommitAsync(cancellationToken);
    foreach (var pendingNotification in pendingNotifications)
    {
        try
        {
            await notificationHub.Clients
                .Group(NotificationsHub.UserGroup(pendingNotification.RecipientUserId))
                .SendAsync(
                    NotificationsHub.NotificationCreatedEvent,
                    pendingNotification.Notification,
                    cancellationToken);
        }
        catch (Exception exception)
        {
            logger.LogWarning(
                exception,
                "Notification {NotificationId} was saved but could not be pushed to user {UserId}.",
                pendingNotification.Notification.Id,
                pendingNotification.RecipientUserId);
        }
    }

    if (channel == "email")
    {
        var sentCount = 0;
        try
        {
            foreach (var recipient in recipientEmails)
            {
                await emailSender.SendAsync(
                    recipient, subject, body, cancellationToken, emailAttachments);
                sentCount++;
            }
        }
        catch (SmtpException exception)
        {
            logger.LogError(exception, "SMTP delivery failed for outbound message {MessageId}.", message.Id);
            var status = sentCount == 0 ? "failed" : "partially_sent";
            await UpdateMessageDeliveryStatusAsync(
                connectionString, message.Id, status, cancellationToken);
            return Results.Json(
                new
                {
                    error = new
                    {
                        code = "email_delivery_failed",
                        message = sentCount == 0
                            ? "The email could not be delivered. Check the SMTP server configuration and try again."
                            : "The email was only delivered to some recipients. Check the message status before retrying."
                    },
                    deliveryStatus = status
                },
                statusCode: StatusCodes.Status502BadGateway);
        }

        await UpdateMessageDeliveryStatusAsync(
            connectionString, message.Id, "delivered", cancellationToken);
        message = message with { DeliveryStatus = "delivered" };
    }

    return Results.Ok(new { data = message, recipientCount = recipientEmails.Length });
}).WithSummary("Record a message for the current company.");

api.MapAccountEndpoints();

api.MapGet("/notifications", async (
    HttpContext httpContext,
    CancellationToken cancellationToken) =>
{
    var user = AccountEndpoints.GetAuthenticatedUser(httpContext);
    await using var connection = await OpenConnectionAsync(connectionString);
    await using var command = new NpgsqlCommand("""
        SELECT notification_id, subject, message, created_at, read_at
        FROM notifications
        WHERE user_id = @userId
        ORDER BY created_at DESC, notification_id;
        """, connection);
    command.Parameters.AddWithValue("userId", user.Id);
    await using var reader = await command.ExecuteReaderAsync(cancellationToken);
    var notifications = new List<InboxNotificationResponse>();
    while (await reader.ReadAsync(cancellationToken))
    {
        notifications.Add(new InboxNotificationResponse(
            reader.GetString(0), reader.GetString(1), reader.GetString(2),
            reader.GetDateTime(3), reader.IsDBNull(4) ? null : reader.GetDateTime(4)));
    }
    return Results.Ok(new { data = notifications });
});

api.MapPost("/notifications/read-all", async (
    HttpContext httpContext,
    CancellationToken cancellationToken) =>
{
    var user = AccountEndpoints.GetAuthenticatedUser(httpContext);
    await using var connection = await OpenConnectionAsync(connectionString);
    await using var command = new NpgsqlCommand("""
        UPDATE notifications
        SET read_at = COALESCE(read_at, CURRENT_TIMESTAMP)
        WHERE user_id = @userId;
        """, connection);
    command.Parameters.AddWithValue("userId", user.Id);
    await command.ExecuteNonQueryAsync(cancellationToken);
    return Results.NoContent();
});

api.MapPost("/notifications/{id}/read", async Task<IResult> (
    string id,
    HttpContext httpContext,
    CancellationToken cancellationToken) =>
{
    if (!RequiredText(id, 100, out var notificationId))
        return Invalid("id", "The notification ID is invalid.");

    var user = AccountEndpoints.GetAuthenticatedUser(httpContext);
    await using var connection = await OpenConnectionAsync(connectionString);
    await using var command = new NpgsqlCommand("""
        UPDATE notifications
        SET read_at = COALESCE(read_at, CURRENT_TIMESTAMP)
        WHERE notification_id = @notificationId AND user_id = @userId;
        """, connection);
    command.Parameters.AddWithValue("notificationId", notificationId);
    command.Parameters.AddWithValue("userId", user.Id);
    if (await command.ExecuteNonQueryAsync(cancellationToken) == 0)
        return Results.NotFound();
    return Results.NoContent();
});

api.MapGet("/history", async (
    HttpRequest request,
    HttpContext httpContext,
    CancellationToken cancellationToken) =>
{
    var takeText = request.Query["take"].FirstOrDefault();
    var take = string.IsNullOrWhiteSpace(takeText) ? 50 : int.TryParse(takeText, out var parsedTake)
        ? parsedTake
        : 0;
    if (take is < 1 or > 100)
        return Invalid("take", "take must be an integer from 1 to 100.");

    var beforeText = request.Query["before"].FirstOrDefault();
    long? beforeId = null;
    if (beforeText is not null)
    {
        if (!long.TryParse(beforeText, out var parsedBefore) || parsedBefore < 1)
            return Invalid("before", "before must be a positive history ID.");
        beforeId = parsedBefore;
    }

    var user = AccountEndpoints.GetAuthenticatedUser(httpContext);
    await using var connection = await OpenConnectionAsync(connectionString);
    await using var command = new NpgsqlCommand("""
        SELECT history_id, actor_user_id, actor_name, action, resource_type,
               resource_id, result, occurred_at
        FROM history_events
        WHERE company_id = @companyId
          AND (@beforeId IS NULL OR history_id < @beforeId)
        ORDER BY history_id DESC
        LIMIT @limit;
        """, connection);
    command.Parameters.AddWithValue("companyId", user.CompanyId);
    var beforeParameter = command.Parameters.Add("beforeId", NpgsqlDbType.Bigint);
    beforeParameter.Value = beforeId.HasValue ? beforeId.Value : DBNull.Value;
    command.Parameters.AddWithValue("limit", take + 1);
    await using var reader = await command.ExecuteReaderAsync(cancellationToken);
    var events = new List<HistoryEventResponse>();
    while (await reader.ReadAsync(cancellationToken))
    {
        events.Add(new HistoryEventResponse(
            reader.GetInt64(0),
            reader.IsDBNull(1) ? null : reader.GetInt32(1),
            reader.GetString(2),
            reader.GetString(3),
            reader.GetString(4),
            NullableString(reader, 5),
            reader.GetString(6),
            reader.GetDateTime(7)));
    }

    var hasMore = events.Count > take;
    if (hasMore) events.RemoveAt(events.Count - 1);
    return Results.Ok(new
    {
        data = events,
        hasMore,
        nextCursor = hasMore && events.Count > 0 ? (long?)events[^1].Id : null,
        canClear = user.ClientId is null && user.IsMaster
    });
});

api.MapDelete("/history", async (
    HttpContext httpContext,
    CancellationToken cancellationToken) =>
{
    var user = AccountEndpoints.GetAuthenticatedUser(httpContext);
    if (user.ClientId is not null || !user.IsMaster)
        return Results.Forbid();

    await using var connection = await OpenConnectionAsync(connectionString);
    await using var command = new NpgsqlCommand(
        "DELETE FROM history_events WHERE company_id = @companyId;",
        connection);
    command.Parameters.AddWithValue("companyId", user.CompanyId);
    await command.ExecuteNonQueryAsync(cancellationToken);
    return Results.NoContent();
}).WithSummary("Clear company activity history; restricted to the Master profile.");

api.MapPost("/history/activity", async (
    HistoryActivityInput input,
    HttpContext httpContext,
    CancellationToken cancellationToken) =>
{
    string action;
    string resourceType;
    string? resourceId;
    if (input.Page is not null && input.Action is null
        && RequiredText(input.Page, 64, out var page)
        && page.All(character => char.IsAsciiLetterOrDigit(character) || character == '-'))
    {
        action = "page.viewed";
        resourceType = "pages";
        resourceId = page;
    }
    else if (input.Page is null && input.Action is (
        "notification.read" or "notifications.marked_read" or "notification.archived"
        or "notification.restored" or "notifications.deleted"))
    {
        action = input.Action;
        resourceType = "notifications";
        resourceId = null;
    }
    else
    {
        return Invalid("activity", "The activity type or page identifier is invalid.");
    }

    await RecordHistoryEventAsync(
        connectionString,
        AccountEndpoints.GetAuthenticatedUser(httpContext),
        action,
        resourceType,
        resourceId,
        cancellationToken);
    return Results.NoContent();
});

api.MapPost("/history/workflows", async (
    HistoryWorkflowInput input,
    HttpContext httpContext,
    CancellationToken cancellationToken) =>
{
    if (input.Action is not (
        "workflow.created" or "workflow.updated" or "workflow.activated" or
        "workflow.paused" or "workflow.deleted" or "workflow.tested" or
        "workflow.executed" or "workflow.task.completed"))
        return Invalid("action", "The workflow history action is invalid.");
    if (!RequiredText(input.ResourceId, 100, out var resourceId))
        return Invalid("resourceId", "resourceId is required and must be 100 characters or fewer.");

    var user = AccountEndpoints.GetAuthenticatedUser(httpContext);
    var resourceType = input.Action == "workflow.task.completed" ? "workflow_tasks" : "workflows";
    await using var connection = await OpenConnectionAsync(connectionString);
    await using var command = new NpgsqlCommand("""
        INSERT INTO history_events
            (company_id, actor_user_id, actor_name, action, resource_type, resource_id, result)
        VALUES
            (@companyId, @actorUserId, @actorName, @action, @resourceType, @resourceId, 'success');
        """, connection);
    command.Parameters.AddWithValue("companyId", user.CompanyId);
    command.Parameters.AddWithValue("actorUserId", user.Id);
    command.Parameters.AddWithValue("actorName", user.FullName);
    command.Parameters.AddWithValue("action", input.Action);
    command.Parameters.AddWithValue("resourceType", resourceType);
    command.Parameters.AddWithValue("resourceId", resourceId);
    await command.ExecuteNonQueryAsync(cancellationToken);
    return Results.StatusCode(StatusCodes.Status201Created);
});

api.MapGet("/workflows", async (
    HttpContext httpContext,
    CancellationToken cancellationToken) =>
{
    var user = AccountEndpoints.GetAuthenticatedUser(httpContext);
    await using var connection = await OpenConnectionAsync(connectionString);
    await using var command = new NpgsqlCommand("""
        SELECT state::text
        FROM workflow_states
        WHERE company_id = @companyId;
        """, connection);
    command.Parameters.AddWithValue("companyId", user.CompanyId);
    var storedState = await command.ExecuteScalarAsync(cancellationToken) as string
        ?? """{"workflows":[],"runs":[],"tasks":[],"notifications":[]}""";
    using var stateDocument = JsonDocument.Parse(storedState);
    return Results.Ok(new { data = stateDocument.RootElement.Clone() });
}).WithSummary("Get the authenticated company's workflow state.");

api.MapPut("/workflows", async (
    JsonElement state,
    HttpContext httpContext,
    CancellationToken cancellationToken) =>
{
    if (state.ValueKind != JsonValueKind.Object || state.GetRawText().Length > 1_000_000)
        return Invalid("state", "Workflow state must be an object no larger than 1 MB.");
    foreach (var name in new[] { "workflows", "runs", "tasks", "notifications" })
    {
        if (!state.TryGetProperty(name, out var collection)
            || collection.ValueKind != JsonValueKind.Array
            || collection.GetArrayLength() > 5_000)
            return Invalid("state", $"Workflow state must contain an array named {name} with at most 5,000 entries.");
    }

    var user = AccountEndpoints.GetAuthenticatedUser(httpContext);
    await using var connection = await OpenConnectionAsync(connectionString);
    await using var command = new NpgsqlCommand("""
        INSERT INTO workflow_states (company_id, state, updated_at)
        VALUES (@companyId, @state, CURRENT_TIMESTAMP)
        ON CONFLICT (company_id) DO UPDATE
        SET state = EXCLUDED.state, updated_at = CURRENT_TIMESTAMP;
        """, connection);
    command.Parameters.AddWithValue("companyId", user.CompanyId);
    command.Parameters.Add(new NpgsqlParameter("state", NpgsqlDbType.Jsonb)
    {
        Value = state.GetRawText()
    });
    await command.ExecuteNonQueryAsync(cancellationToken);
    return Results.NoContent();
}).WithSummary("Save the authenticated company's workflow state.");

api.MapGet("/companies", async (HttpContext httpContext) =>
{
    await using var connection = await OpenConnectionAsync(connectionString);
    await using var command = new NpgsqlCommand("""
        WITH RECURSIVE company_hierarchy AS (
            SELECT company_id, parent_company_id, name, tax_number, email, phone, created_at, 0 AS depth
            FROM companies
            WHERE company_id = @companyId
            UNION ALL
            SELECT child.company_id, child.parent_company_id, child.name,
                   child.tax_number, child.email, child.phone, child.created_at, parent.depth + 1
            FROM companies AS child
            INNER JOIN company_hierarchy AS parent
                ON child.parent_company_id = parent.company_id
        )
        SELECT company_id, parent_company_id, name, tax_number, email, phone, created_at, depth
        FROM company_hierarchy
        ORDER BY depth, name;
        """, connection);
    command.Parameters.AddWithValue(
        "companyId", AccountEndpoints.GetAuthenticatedUser(httpContext).CompanyId);
    await using var reader = await command.ExecuteReaderAsync();
    var companies = new List<CompanyResponse>();
    while (await reader.ReadAsync())
    {
        companies.Add(new CompanyResponse(
            reader.GetInt32(0),
            reader.IsDBNull(1) ? null : reader.GetInt32(1),
            reader.GetString(2),
            NullableString(reader, 3),
            NullableString(reader, 4),
            NullableString(reader, 5),
            reader.GetDateTime(6),
            reader.GetInt32(7)));
    }
    return Results.Ok(new { data = companies });
});

api.MapPost("/companies", async Task<IResult> (
    CompanyInput input,
    HttpContext httpContext,
    IAccountService accounts,
    CancellationToken cancellationToken) =>
{
    if (!RequiredText(input.Name, 200, out var name))
        return Invalid("name", "name is required and must be 200 characters or fewer.");
    if (!RequiredText(input.AdminFullName, 200, out var adminFullName)
        || !ValidEmail(input.AdminEmail)
        || input.AdminPassword is not { Length: >= 8 and <= 256 })
        return Invalid("administrator", "Administrator name, valid email, and a password of at least 8 characters are required.");
    if (!OptionalText(input.TaxNumber, 50, out var taxNumber)
        || !OptionalText(input.Phone, 30, out var phone)
        || !ValidEmail(input.Email))
        return Invalid("contact", "Tax number, phone, or email is invalid.");

    try
    {
        var company = await accounts.CreateChildCompanyAsync(
            AccountEndpoints.GetAuthenticatedUser(httpContext).CompanyId,
            new CompanyRegistrationRequest(
                name, taxNumber, input.Email?.Trim(), phone,
                adminFullName, input.AdminEmail!.Trim(), input.AdminPassword!),
            cancellationToken);
        return Results.Created($"/api/v1/companies/{company.Id}", new { data = company });
    }
    catch (DuplicateCompanyException)
    {
        return Results.Conflict(new
        {
            error = new
            {
                code = "duplicate_company",
                message = "A company with this name or tax number already exists."
            }
        });
    }
    catch (DuplicateUserEmailException)
    {
        return Results.Conflict(new
        {
            error = new
            {
                code = "duplicate_user",
                message = "A user with this email already exists."
            }
        });
    }
    catch (PostgresException exception) when (exception.SqlState == PostgresErrorCodes.UniqueViolation)
    {
        return Results.Conflict(new
        {
            error = new
            {
                code = "duplicate_record",
                message = "The company name or administrator email is already in use."
            }
        });
    }
});

api.MapPut("/companies/{id:int}", async Task<IResult> (
    int id,
    CompanyUpdateInput input,
    HttpContext httpContext,
    CancellationToken cancellationToken) =>
{
    if (id < 1 || !RequiredText(input.Name, 200, out var name))
        return Invalid("name", "A valid company ID and name are required.");
    if (!OptionalText(input.TaxNumber, 50, out var taxNumber)
        || !OptionalText(input.Phone, 30, out var phone)
        || !ValidEmail(input.Email))
        return Invalid("contact", "Tax number, phone, or email is invalid.");

    await using var connection = await OpenConnectionAsync(connectionString);
    var companyId = AccountEndpoints.GetAuthenticatedUser(httpContext).CompanyId;
    await using (var scopeCommand = new NpgsqlCommand("""
        WITH RECURSIVE company_hierarchy AS (
            SELECT company_id FROM companies WHERE company_id = @companyId
            UNION ALL
            SELECT child.company_id
            FROM companies AS child
            INNER JOIN company_hierarchy AS parent ON child.parent_company_id = parent.company_id
        )
        SELECT EXISTS (SELECT 1 FROM company_hierarchy WHERE company_id = @id);
        """, connection))
    {
        scopeCommand.Parameters.AddWithValue("companyId", companyId);
        scopeCommand.Parameters.AddWithValue("id", id);
        if (!(bool)(await scopeCommand.ExecuteScalarAsync(cancellationToken))!)
            return Results.NotFound();
    }

    await using (var duplicateCommand = new NpgsqlCommand("""
        SELECT EXISTS (
            SELECT 1 FROM companies
            WHERE company_id <> @id
              AND (lower(btrim(name)) = lower(btrim(@name))
                   OR (@taxNumber IS NOT NULL AND tax_number IS NOT NULL
                       AND lower(btrim(tax_number)) = lower(btrim(@taxNumber))))
        );
        """, connection))
    {
        duplicateCommand.Parameters.AddWithValue("id", id);
        duplicateCommand.Parameters.AddWithValue("name", name);
        duplicateCommand.Parameters.AddWithValue("taxNumber", (object?)taxNumber ?? DBNull.Value);
        if ((bool)(await duplicateCommand.ExecuteScalarAsync(cancellationToken))!)
            return Results.Conflict(new
            {
                error = new
                {
                    code = "duplicate_company",
                    message = "A company with this name or tax number already exists."
                }
            });
    }

    await using var command = new NpgsqlCommand("""
        UPDATE companies
        SET name = @name, tax_number = @taxNumber, email = @email, phone = @phone
        WHERE company_id = @id;
        """, connection);
    command.Parameters.AddWithValue("id", id);
    command.Parameters.AddWithValue("name", name);
    command.Parameters.AddWithValue("taxNumber", (object?)taxNumber ?? DBNull.Value);
    command.Parameters.AddWithValue("email", (object?)input.Email?.Trim() ?? DBNull.Value);
    command.Parameters.AddWithValue("phone", (object?)phone ?? DBNull.Value);
    try
    {
        return await command.ExecuteNonQueryAsync(cancellationToken) == 1
            ? Results.NoContent()
            : Results.NotFound();
    }
    catch (PostgresException exception) when (exception.SqlState == PostgresErrorCodes.UniqueViolation)
    {
        return Results.Conflict(new
        {
            error = new
            {
                code = "duplicate_company",
                message = "A company with this name or tax number already exists."
            }
        });
    }
}).WithSummary("Update a company in the authenticated company hierarchy.");

api.MapDelete("/companies/{id:int}", async Task<IResult> (
    int id,
    HttpContext httpContext,
    CancellationToken cancellationToken) =>
{
    if (id < 1) return Invalid("id", "The company ID must be positive.");
    await using var connection = await OpenConnectionAsync(connectionString);
    var companyId = AccountEndpoints.GetAuthenticatedUser(httpContext).CompanyId;

    await using (var scopeCommand = new NpgsqlCommand("""
        WITH RECURSIVE company_hierarchy AS (
            SELECT company_id FROM companies WHERE company_id = @companyId
            UNION ALL
            SELECT child.company_id
            FROM companies AS child
            INNER JOIN company_hierarchy AS parent ON child.parent_company_id = parent.company_id
        )
        SELECT EXISTS (SELECT 1 FROM company_hierarchy WHERE company_id = @id);
        """, connection))
    {
        scopeCommand.Parameters.AddWithValue("companyId", companyId);
        scopeCommand.Parameters.AddWithValue("id", id);
        if (!(bool)(await scopeCommand.ExecuteScalarAsync(cancellationToken))!)
            return Results.NotFound();
    }
    if (id == companyId)
        return Results.Conflict(new
        {
            error = new
            {
                code = "company_protected",
                message = "The active company cannot be deleted."
            }
        });

    await using var command = new NpgsqlCommand("""
        DELETE FROM companies AS company
        WHERE company.company_id = @id
          AND NOT EXISTS (SELECT 1 FROM companies child WHERE child.parent_company_id = company.company_id)
          AND NOT EXISTS (SELECT 1 FROM app_users WHERE company_id = company.company_id)
          AND NOT EXISTS (SELECT 1 FROM clients WHERE company_id = company.company_id)
          AND NOT EXISTS (SELECT 1 FROM products WHERE company_id = company.company_id)
          AND NOT EXISTS (SELECT 1 FROM invoices WHERE company_id = company.company_id)
          AND NOT EXISTS (SELECT 1 FROM subscriptions WHERE company_id = company.company_id)
          AND NOT EXISTS (SELECT 1 FROM logistics_shipments WHERE company_id = company.company_id)
          AND NOT EXISTS (SELECT 1 FROM agt_submissions WHERE company_id = company.company_id)
          AND NOT EXISTS (SELECT 1 FROM workflows WHERE company_id = company.company_id);
        """, connection);
    command.Parameters.AddWithValue("id", id);
    if (await command.ExecuteNonQueryAsync(cancellationToken) == 1)
        return Results.NoContent();
    return Results.Conflict(new
    {
        error = new
        {
            code = "company_has_records",
            message = "Delete or move this subsidiary's users, records, and child companies before deleting it."
        }
    });
}).WithSummary("Delete an empty subsidiary company without removing associated business data.");

api.MapGet("/clients", async (HttpContext httpContext) =>
{
    await using var connection = await OpenConnectionAsync(connectionString);
    await using var command = new NpgsqlCommand("""
        SELECT client_id, name, email, phone, tax_number, client_type, status, city, address, created_at
        FROM clients
        WHERE company_id = @companyId
        ORDER BY name;
        """, connection);
    command.Parameters.AddWithValue(
        "companyId", AccountEndpoints.GetAuthenticatedUser(httpContext).CompanyId);
    await using var reader = await command.ExecuteReaderAsync();
    var clients = new List<ClientResponse>();
    while (await reader.ReadAsync())
    {
        clients.Add(new ClientResponse(
            reader.GetInt32(0), reader.GetString(1), NullableString(reader, 2),
            NullableString(reader, 3), NullableString(reader, 4), reader.GetString(5),
            reader.GetString(6), NullableString(reader, 7), NullableString(reader, 8),
            reader.GetDateTime(9)));
    }
    return Results.Ok(new { data = clients });
});

api.MapPost("/clients", async Task<IResult> (
    ClientInput input,
    HttpContext httpContext,
    CancellationToken cancellationToken) =>
{
    if (!RequiredText(input.Name, 200, out var name))
        return Invalid("name", "name is required and must be 200 characters or fewer.");
    if (!OptionalText(input.Phone, 30, out var phone)
        || !RequiredText(input.TaxNumber, 50, out var taxNumber)
        || !OptionalText(input.City, 100, out var city)
        || !OptionalText(input.Address, 300, out var address)
        || !ValidEmail(input.Email))
        return Invalid("contact", "A tax number, valid phone, city, address, or email is required.");
    var clientType = input.Type?.Trim();
    var clientStatus = input.Status?.Trim();
    if (clientType is not ("Particular" or "Empresa" or "Estado"))
        return Invalid("type", "The client type is invalid.");
    if (clientStatus is not ("Activo" or "Inactivo"))
        return Invalid("status", "The client status is invalid.");

    await using var connection = await OpenConnectionAsync(connectionString);
    var companyId = AccountEndpoints.GetAuthenticatedUser(httpContext).CompanyId;
    await using (var duplicateCommand = new NpgsqlCommand("""
        SELECT EXISTS (
            SELECT 1 FROM clients
            WHERE company_id = @companyId
              AND lower(btrim(tax_number)) = lower(btrim(@taxNumber))
        );
        """, connection))
    {
        duplicateCommand.Parameters.AddWithValue("companyId", companyId);
        duplicateCommand.Parameters.AddWithValue("taxNumber", taxNumber);
        if ((bool)(await duplicateCommand.ExecuteScalarAsync(cancellationToken))!)
        {
            return Results.Conflict(new
            {
                error = new
                {
                    code = "duplicate_client",
                    message = "A client with this tax number already exists in the company."
                }
            });
        }
    }
    await using var command = new NpgsqlCommand("""
        INSERT INTO clients
            (company_id, name, email, phone, tax_number, client_type, status, city, address)
        VALUES (@companyId, @name, @email, @phone, @taxNumber, @clientType, @status, @city, @address)
        RETURNING client_id, name, email, phone, tax_number, client_type, status, city, address, created_at;
        """, connection);
    command.Parameters.AddWithValue("companyId", companyId);
    command.Parameters.AddWithValue("name", name);
    AddNullable(command, "email", NpgsqlDbType.Varchar, input.Email?.Trim());
    AddNullable(command, "phone", NpgsqlDbType.Varchar, phone);
    AddNullable(command, "taxNumber", NpgsqlDbType.Varchar, taxNumber);
    command.Parameters.AddWithValue("clientType", clientType);
    command.Parameters.AddWithValue("status", clientStatus);
    AddNullable(command, "city", NpgsqlDbType.Varchar, city);
    AddNullable(command, "address", NpgsqlDbType.Varchar, address);
    await using var reader = await command.ExecuteReaderAsync();
    await reader.ReadAsync();
    var client = new ClientResponse(
        reader.GetInt32(0), reader.GetString(1), NullableString(reader, 2),
        NullableString(reader, 3), NullableString(reader, 4), reader.GetString(5),
        reader.GetString(6), NullableString(reader, 7), NullableString(reader, 8),
        reader.GetDateTime(9));
    return Results.Json(new { data = client }, statusCode: StatusCodes.Status201Created);
});

api.MapPut("/clients/{id:int}", async Task<IResult> (
    int id,
    ClientInput input,
    HttpContext httpContext,
    CancellationToken cancellationToken) =>
{
    if (id < 1 || !RequiredText(input.Name, 200, out var name))
        return Invalid("name", "A valid client ID and name are required.");
    if (!OptionalText(input.Phone, 30, out var phone)
        || !RequiredText(input.TaxNumber, 50, out var taxNumber)
        || !OptionalText(input.City, 100, out var city)
        || !OptionalText(input.Address, 300, out var address)
        || !ValidEmail(input.Email))
        return Invalid("contact", "Tax number, phone, city, address, or email is invalid.");
    var clientType = input.Type?.Trim();
    var clientStatus = input.Status?.Trim();
    if (clientType is not ("Particular" or "Empresa" or "Estado"))
        return Invalid("type", "The client type is invalid.");
    if (clientStatus is not ("Activo" or "Inactivo"))
        return Invalid("status", "The client status is invalid.");

    await using var connection = await OpenConnectionAsync(connectionString);
    var companyId = AccountEndpoints.GetAuthenticatedUser(httpContext).CompanyId;
    await using (var duplicateCommand = new NpgsqlCommand("""
        SELECT EXISTS (
            SELECT 1 FROM clients
            WHERE company_id = @companyId AND client_id <> @id
              AND lower(btrim(tax_number)) = lower(btrim(@taxNumber))
        );
        """, connection))
    {
        duplicateCommand.Parameters.AddWithValue("companyId", companyId);
        duplicateCommand.Parameters.AddWithValue("id", id);
        duplicateCommand.Parameters.AddWithValue("taxNumber", taxNumber);
        if ((bool)(await duplicateCommand.ExecuteScalarAsync(cancellationToken))!)
            return Results.Conflict(new
            {
                error = new
                {
                    code = "duplicate_client",
                    message = "A client with this tax number already exists in the company."
                }
            });
    }

    await using var command = new NpgsqlCommand("""
        UPDATE clients
        SET name = @name, email = @email, phone = @phone, tax_number = @taxNumber,
            client_type = @clientType, status = @status, city = @city, address = @address
        WHERE client_id = @id AND company_id = @companyId
        RETURNING client_id, name, email, phone, tax_number, client_type, status, city, address, created_at;
        """, connection);
    command.Parameters.AddWithValue("id", id);
    command.Parameters.AddWithValue("companyId", companyId);
    command.Parameters.AddWithValue("name", name);
    AddNullable(command, "email", NpgsqlDbType.Varchar, input.Email?.Trim());
    AddNullable(command, "phone", NpgsqlDbType.Varchar, phone);
    AddNullable(command, "taxNumber", NpgsqlDbType.Varchar, taxNumber);
    command.Parameters.AddWithValue("clientType", clientType);
    command.Parameters.AddWithValue("status", clientStatus);
    AddNullable(command, "city", NpgsqlDbType.Varchar, city);
    AddNullable(command, "address", NpgsqlDbType.Varchar, address);
    await using var reader = await command.ExecuteReaderAsync(cancellationToken);
    if (!await reader.ReadAsync(cancellationToken))
        return Results.NotFound();
    var client = new ClientResponse(
        reader.GetInt32(0), reader.GetString(1), NullableString(reader, 2),
        NullableString(reader, 3), NullableString(reader, 4), reader.GetString(5),
        reader.GetString(6), NullableString(reader, 7), NullableString(reader, 8),
        reader.GetDateTime(9));
    return Results.Ok(new { data = client });
}).WithSummary("Update a client belonging to the authenticated company.");

api.MapDelete("/clients/{id:int}", async Task<IResult> (
    int id,
    HttpContext httpContext,
    CancellationToken cancellationToken) =>
{
    if (id < 1) return Invalid("id", "The client ID must be positive.");
    await using var connection = await OpenConnectionAsync(connectionString);
    var companyId = AccountEndpoints.GetAuthenticatedUser(httpContext).CompanyId;
    await using var command = new NpgsqlCommand("""
        DELETE FROM clients AS client
        WHERE client.client_id = @id AND client.company_id = @companyId
          AND NOT EXISTS (SELECT 1 FROM app_users WHERE client_id = client.client_id)
          AND NOT EXISTS (SELECT 1 FROM invoices WHERE client_id = client.client_id)
          AND NOT EXISTS (SELECT 1 FROM payments WHERE client_id = client.client_id)
          AND NOT EXISTS (SELECT 1 FROM subscriptions WHERE client_id = client.client_id)
          AND NOT EXISTS (SELECT 1 FROM logistics_shipments WHERE client_id = client.client_id);
        """, connection);
    command.Parameters.AddWithValue("id", id);
    command.Parameters.AddWithValue("companyId", companyId);
    if (await command.ExecuteNonQueryAsync(cancellationToken) == 1)
        return Results.NoContent();

    await using var existsCommand = new NpgsqlCommand("""
        SELECT EXISTS (SELECT 1 FROM clients WHERE client_id = @id AND company_id = @companyId);
        """, connection);
    existsCommand.Parameters.AddWithValue("id", id);
    existsCommand.Parameters.AddWithValue("companyId", companyId);
    if (!(bool)(await existsCommand.ExecuteScalarAsync(cancellationToken))!)
        return Results.NotFound();
    return Results.Conflict(new
    {
        error = new
        {
            code = "client_has_records",
            message = "This client has users, invoices, subscriptions, payments, or shipments and cannot be deleted."
        }
    });
}).WithSummary("Delete a client only when no accounts or business records depend on it.");

api.MapGet("/products", async (HttpContext httpContext) =>
{
    await using var connection = await OpenConnectionAsync(connectionString);
    await using var command = new NpgsqlCommand("""
        SELECT product_id, name, description, unit_price, currency, is_active, created_at
        FROM products
        WHERE company_id = @companyId
        ORDER BY name;
        """, connection);
    command.Parameters.AddWithValue(
        "companyId", AccountEndpoints.GetAuthenticatedUser(httpContext).CompanyId);
    await using var reader = await command.ExecuteReaderAsync();
    var products = new List<ProductResponse>();
    while (await reader.ReadAsync())
    {
        products.Add(new ProductResponse(
            reader.GetInt32(0), reader.GetString(1), NullableString(reader, 2),
            reader.GetDecimal(3), reader.GetString(4).Trim(), reader.GetBoolean(5),
            reader.GetDateTime(6)));
    }
    return Results.Ok(new { data = products });
});

api.MapPost("/products", async Task<IResult> (ProductInput input, HttpContext httpContext) =>
{
    if (!RequiredText(input.Name, 200, out var name))
        return Invalid("name", "name is required and must be 200 characters or fewer.");
    if (!OptionalText(input.Description, 1000, out var description))
        return Invalid("description", "description must be 1000 characters or fewer.");
    if (input.UnitPrice is null or < 0
        || !HasTwoDecimalPlaces(input.UnitPrice.Value)
        || !ValidCurrency(input.Currency, out var currency))
        return Invalid("price", "unitPrice must be non-negative with at most two decimals, and currency must be a three-letter code.");

    await using var connection = await OpenConnectionAsync(connectionString);
    await using var command = new NpgsqlCommand("""
        INSERT INTO products (company_id, name, description, unit_price, currency, is_active)
        VALUES (@companyId, @name, @description, @unitPrice, @currency, @isActive)
        RETURNING product_id, name, description, unit_price, currency, is_active, created_at;
        """, connection);
    command.Parameters.AddWithValue(
        "companyId", AccountEndpoints.GetAuthenticatedUser(httpContext).CompanyId);
    command.Parameters.AddWithValue("name", name);
    AddNullable(command, "description", NpgsqlDbType.Varchar, description);
    command.Parameters.AddWithValue("unitPrice", RoundMoney(input.UnitPrice.Value));
    command.Parameters["@unitPrice"].Precision = 18;
    command.Parameters["@unitPrice"].Scale = 2;
    command.Parameters.AddWithValue("currency", currency);
    command.Parameters.AddWithValue("isActive", input.IsActive ?? true);
    await using var reader = await command.ExecuteReaderAsync();
    await reader.ReadAsync();
    var product = new ProductResponse(
        reader.GetInt32(0), reader.GetString(1), NullableString(reader, 2),
        reader.GetDecimal(3), reader.GetString(4).Trim(), reader.GetBoolean(5),
        reader.GetDateTime(6));
    return Results.Json(new { data = product }, statusCode: StatusCodes.Status201Created);
});

api.MapGet("/invoices", async (HttpRequest request, HttpContext httpContext) =>
{
    var takeText = request.Query["take"].FirstOrDefault();
    var take = string.IsNullOrWhiteSpace(takeText) ? 100 : int.TryParse(takeText, out var parsedTake)
        ? parsedTake
        : 0;
    if (take is < 1 or > 500)
        return Invalid("take", "take must be an integer from 1 to 500.");

    var status = request.Query["status"].FirstOrDefault();
    if (status is not null && !ValidStatus(status))
        return Invalid("status", "status must be Pago, Pendente, Vencido, or Rascunho.");

    await using var connection = await OpenConnectionAsync(connectionString);
    await using var command = new NpgsqlCommand("""
        SELECT
            i.invoice_id, i.invoice_number, i.company_id, co.name,
            i.client_id, cl.name, cl.email, i.issue_date, i.due_date, i.status,
            i.currency, i.subtotal, i.tax_rate, i.discount, i.total, i.created_at
        FROM invoices AS i
        INNER JOIN clients AS cl ON cl.client_id = i.client_id
        LEFT JOIN companies AS co ON co.company_id = i.company_id
        WHERE i.company_id = @companyId
          AND (@status IS NULL OR i.status = @status)
        ORDER BY i.issue_date DESC, i.invoice_id DESC
        LIMIT @take;
        """, connection);
    command.Parameters.AddWithValue("take", take);
    command.Parameters.AddWithValue(
        "companyId", AccountEndpoints.GetAuthenticatedUser(httpContext).CompanyId);
    AddNullable(command, "status", NpgsqlDbType.Varchar, status);
    await using var reader = await command.ExecuteReaderAsync();
    var invoices = new List<InvoiceResponse>();
    while (await reader.ReadAsync())
        invoices.Add(ReadInvoice(reader));
    return Results.Ok(new { data = invoices });
});

api.MapGet("/invoices/{id:int}", async Task<IResult> (int id, HttpContext httpContext) =>
{
    if (id < 1) return Invalid("id", "id must be a positive integer.");
    await using var connection = await OpenConnectionAsync(connectionString);
    await using var command = new NpgsqlCommand("""
        SELECT i.invoice_id, i.invoice_number, i.company_id, co.name,
               i.client_id, cl.name, cl.email, i.issue_date, i.due_date, i.status,
               i.currency, i.subtotal, i.tax_rate, i.discount, i.total, i.created_at
        FROM invoices AS i
        INNER JOIN clients AS cl ON cl.client_id = i.client_id
        LEFT JOIN companies AS co ON co.company_id = i.company_id
        WHERE i.invoice_id = @id AND i.company_id = @companyId;
        """, connection);
    command.Parameters.AddWithValue("id", id);
    command.Parameters.AddWithValue(
        "companyId", AccountEndpoints.GetAuthenticatedUser(httpContext).CompanyId);
    await using var reader = await command.ExecuteReaderAsync();
    if (!await reader.ReadAsync())
        return Results.NotFound(new { error = new { code = "invoice_not_found", message = "Invoice not found." } });
    var invoice = ReadInvoice(reader);
    await reader.CloseAsync();

    await using var itemsCommand = new NpgsqlCommand("""
        SELECT invoice_item_id, product_id, description, quantity, unit_price, line_total
        FROM invoice_items
        WHERE invoice_id = @id
        ORDER BY invoice_item_id;
        """, connection);
    itemsCommand.Parameters.AddWithValue("id", id);
    await using var itemsReader = await itemsCommand.ExecuteReaderAsync();
    var items = new List<InvoiceItemResponse>();
    while (await itemsReader.ReadAsync())
    {
        items.Add(new InvoiceItemResponse(
            itemsReader.GetInt32(0),
            itemsReader.IsDBNull(1) ? null : itemsReader.GetInt32(1),
            itemsReader.GetString(2), itemsReader.GetDecimal(3),
            itemsReader.GetDecimal(4), itemsReader.GetDecimal(5)));
    }
    return Results.Ok(new { data = invoice with { Items = items } });
});

api.MapPost("/invoices", async Task<IResult> (InvoiceInput input, HttpContext httpContext) =>
{
    if (!RequiredText(input.InvoiceNumber, 50, out var invoiceNumber))
        return Invalid("invoiceNumber", "invoiceNumber is required and must be 50 characters or fewer.");
    if (input.ClientId < 1 || input.CompanyId is < 1)
        return Invalid("clientId", "clientId and companyId must be positive IDs.");
    if (!TryDate(input.IssueDate, out var issueDate) || !TryDate(input.DueDate, out var dueDate)
        || dueDate < issueDate)
        return Invalid("dates", "issueDate and dueDate must use YYYY-MM-DD and dueDate cannot precede issueDate.");
    if (!ValidStatus(input.Status ?? "Pendente"))
        return Invalid("status", "status must be Pago, Pendente, Vencido, or Rascunho.");
    if (!ValidCurrency(input.Currency, out var currency))
        return Invalid("currency", "currency must be a three-letter code.");
    if (input.TaxRate is < 0 or > 100
        || input.Discount is < 0
        || (input.TaxRate is not null && !HasTwoDecimalPlaces(input.TaxRate.Value))
        || (input.Discount is not null && !HasTwoDecimalPlaces(input.Discount.Value)))
        return Invalid("amounts", "taxRate must be from 0 to 100, discount cannot be negative, and both must have at most two decimals.");
    if (input.Items is null or { Count: < 1 or > 100 })
        return Invalid("items", "items must contain between 1 and 100 entries.");

    var items = new List<InvoiceItemInput>();
    foreach (var item in input.Items)
    {
        if (item.ProductId is < 1 || !RequiredText(item.Description, 500, out var description)
            || item.Quantity is null or <= 0 || item.UnitPrice is null or < 0
            || (item.Quantity is not null && !HasTwoDecimalPlaces(item.Quantity.Value))
            || (item.UnitPrice is not null && !HasTwoDecimalPlaces(item.UnitPrice.Value)))
            return Invalid("items", "Each item needs a description, positive quantity, and non-negative unitPrice, with at most two decimals.");
        items.Add(item with { Description = description });
    }

    var taxRate = input.TaxRate ?? 0;
    var subtotal = RoundMoney(items.Sum(item => item.Quantity!.Value * item.UnitPrice!.Value));
    var tax = RoundMoney(subtotal * taxRate / 100);
    var discount = RoundMoney(input.Discount ?? 0);
    if (discount > subtotal + tax)
        return Invalid("discount", "discount cannot exceed subtotal plus tax.");
    var total = RoundMoney(subtotal + tax - discount);

    await using var connection = await OpenConnectionAsync(connectionString);
    var authenticatedUser = AccountEndpoints.GetAuthenticatedUser(httpContext);
    var companyId = authenticatedUser.CompanyId;
    await using (var ownershipCommand = new NpgsqlCommand("""
        SELECT EXISTS (
            SELECT 1 FROM clients
            WHERE client_id = @clientId AND company_id = @companyId
        );
        """, connection))
    {
        ownershipCommand.Parameters.AddWithValue("clientId", input.ClientId);
        ownershipCommand.Parameters.AddWithValue("companyId", companyId);
        if (!(bool)(await ownershipCommand.ExecuteScalarAsync())!)
            return Invalid("clientId", "clientId must belong to the authenticated company.");
    }

    var productIds = items.Where(item => item.ProductId is not null)
        .Select(item => item.ProductId!.Value).Distinct().ToArray();
    if (productIds.Length > 0)
    {
        await using var productOwnershipCommand = new NpgsqlCommand("""
            SELECT count(DISTINCT product_id)
            FROM products
            WHERE company_id = @companyId AND product_id = ANY(@productIds);
            """, connection);
        productOwnershipCommand.Parameters.AddWithValue("companyId", companyId);
        productOwnershipCommand.Parameters.AddWithValue("productIds", productIds);
        var ownedProductCount = (long)(await productOwnershipCommand.ExecuteScalarAsync())!;
        if (ownedProductCount != productIds.Length)
            return Invalid("items", "Every referenced product must belong to the authenticated company.");
    }

    await using var transaction = await connection.BeginTransactionAsync();
    try
    {
        await using var command = new NpgsqlCommand("""
            INSERT INTO invoices
                (invoice_number, company_id, client_id, issue_date, due_date, status,
                 currency, subtotal, tax_rate, discount, total)
            VALUES
                (@invoiceNumber, @companyId, @clientId, @issueDate, @dueDate, @status,
                 @currency, @subtotal, @taxRate, @discount, @total)
            RETURNING invoice_id, invoice_number, company_id, client_id, issue_date, due_date,
                      status, currency, subtotal, tax_rate, discount, total, created_at;
            """, connection, transaction);
        command.Parameters.AddWithValue("invoiceNumber", invoiceNumber);
        command.Parameters.AddWithValue("companyId", companyId);
        command.Parameters.AddWithValue("clientId", input.ClientId);
        command.Parameters.AddWithValue("issueDate", issueDate);
        command.Parameters.AddWithValue("dueDate", dueDate);
        command.Parameters.AddWithValue("status", input.Status ?? "Pendente");
        command.Parameters.AddWithValue("currency", currency);
        AddDecimal(command, "subtotal", subtotal, 18, 2);
        AddDecimal(command, "taxRate", taxRate, 5, 2);
        AddDecimal(command, "discount", discount, 18, 2);
        AddDecimal(command, "total", total, 18, 2);
        await using var reader = await command.ExecuteReaderAsync();
        await reader.ReadAsync();
        var savedInvoice = new InvoiceResponse(
            reader.GetInt32(0), reader.GetString(1),
            reader.IsDBNull(2) ? null : reader.GetInt32(2), null,
            reader.GetInt32(3), null, null, reader.GetDateTime(4), reader.GetDateTime(5),
            reader.GetString(6), reader.GetString(7).Trim(), reader.GetDecimal(8),
            reader.GetDecimal(9), reader.GetDecimal(10), reader.GetDecimal(11),
            reader.GetDateTime(12), []);
        await reader.CloseAsync();

        var savedItems = new List<InvoiceItemResponse>();
        foreach (var item in items)
        {
            var lineTotal = RoundMoney(item.Quantity!.Value * item.UnitPrice!.Value);
            await using var itemCommand = new NpgsqlCommand("""
                INSERT INTO invoice_items
                    (invoice_id, product_id, description, quantity, unit_price, line_total)
                VALUES (@invoiceId, @productId, @description, @quantity, @unitPrice, @lineTotal)
                RETURNING invoice_item_id;
                """, connection, transaction);
            itemCommand.Parameters.AddWithValue("invoiceId", savedInvoice.Id);
            itemCommand.Parameters.Add(new NpgsqlParameter("productId", NpgsqlDbType.Integer)
            {
                Value = item.ProductId is null ? DBNull.Value : item.ProductId.Value
            });
            itemCommand.Parameters.AddWithValue("description", item.Description!);
            AddDecimal(itemCommand, "quantity", item.Quantity.Value, 18, 2);
            AddDecimal(itemCommand, "unitPrice", item.UnitPrice.Value, 18, 2);
            AddDecimal(itemCommand, "lineTotal", lineTotal, 18, 2);
            var itemId = (int)(await itemCommand.ExecuteScalarAsync())!;
            savedItems.Add(new InvoiceItemResponse(
                itemId, item.ProductId, item.Description!, item.Quantity.Value,
                item.UnitPrice.Value, lineTotal));
        }

        await transaction.CommitAsync();
        return Results.Created(
            $"/api/v1/invoices/{savedInvoice.Id}",
            new { data = savedInvoice with { Items = savedItems } });
    }
    catch (PostgresException exception) when (
        exception.SqlState is PostgresErrorCodes.UniqueViolation or PostgresErrorCodes.ForeignKeyViolation)
    {
        await transaction.RollbackAsync();
        return Results.Conflict(new
        {
            error = new
            {
                code = exception.SqlState == PostgresErrorCodes.UniqueViolation
                    ? "duplicate_record"
                    : "related_record",
                message = "The invoice number or a referenced company, client, or product is invalid."
            }
        });
    }
});

if (hasLanCertificate)
    app.Run();
else
    app.Run(serverUrls);

static bool IsPrivateLanAddress(IPAddress address)
{
    var bytes = address.GetAddressBytes();
    return bytes[0] == 10
        || (bytes[0] == 172 && bytes[1] is >= 16 and <= 31)
        || (bytes[0] == 192 && bytes[1] == 168);
}

static async Task<NpgsqlConnection> OpenConnectionAsync(string connectionString)
{
    var connection = new NpgsqlConnection(connectionString);
    await connection.OpenAsync();
    return connection;
}

static async Task EnsureAttachmentTableAsync(
    NpgsqlConnection connection,
    CancellationToken cancellationToken)
{
    await using var command = new NpgsqlCommand("""
        CREATE TABLE IF NOT EXISTS outbound_message_attachments (
            attachment_id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
            message_id bigint NOT NULL REFERENCES outbound_messages (message_id) ON DELETE CASCADE,
            file_name varchar(255) NOT NULL,
            content_type varchar(255) NOT NULL,
            size_bytes bigint NOT NULL CHECK (size_bytes >= 0),
            content bytea NOT NULL
        );
        """, connection);
    await command.ExecuteNonQueryAsync(cancellationToken);
}

static string? GetDatabaseName(string connectionString) =>
    new NpgsqlConnectionStringBuilder(connectionString).Database;

static string? GetRequiredPermission(string method, string path)
{
    var isRead = method is "GET" or "HEAD";
    var action = isRead ? "view" : "manage";
    if (path.StartsWith("/api/v1/messages", StringComparison.Ordinal))
        return $"notifications.{action}";
    if (path.StartsWith("/api/v1/history/workflows", StringComparison.Ordinal))
        return "workflows.manage";
    if (path.StartsWith("/api/v1/history", StringComparison.Ordinal))
        return "history.view";
    if (path.StartsWith("/api/v1/portal", StringComparison.Ordinal))
        return "portal.view";
    if (path == "/api/v1/client-workspace")
        return "dashboard.view|clients.view|clients.manage|invoices.view|payments.view|subscriptions.view|portal.view";
    if (path == "/api/v1/client-workspace/client")
        return "clients.manage";
    if (path.StartsWith("/api/v1/client-users/clients", StringComparison.Ordinal))
        return "client_users.manage";
    if (path.StartsWith("/api/v1/client-users", StringComparison.Ordinal))
        return $"client_users.{action}";
    if (path.StartsWith("/api/v1/users", StringComparison.Ordinal))
        return $"users.{action}";
    if (path.StartsWith("/api/v1/profiles", StringComparison.Ordinal)
        || path.StartsWith("/api/v1/permissions", StringComparison.Ordinal))
        return isRead ? "users.view|profiles.manage" : "profiles.manage";
    if (path.StartsWith("/api/v1/companies", StringComparison.Ordinal))
        return $"companies.{action}";
    if (path.StartsWith("/api/v1/clients", StringComparison.Ordinal))
        return $"clients.{action}";
    if (path.StartsWith("/api/v1/products", StringComparison.Ordinal))
        return $"products.{action}";
    if (path.StartsWith("/api/v1/invoices", StringComparison.Ordinal))
        return $"invoices.{action}";
    return null;
}

static bool ValidRequiredEmail(string value) =>
    value.Length <= 254
    && new EmailAddressAttribute().IsValid(value)
    && MailAddress.TryCreate(value, out var parsed)
    && string.Equals(parsed.Address, value, StringComparison.OrdinalIgnoreCase);

static async Task UpdateMessageDeliveryStatusAsync(
    string connectionString,
    long messageId,
    string status,
    CancellationToken cancellationToken)
{
    await using var connection = await OpenConnectionAsync(connectionString);
    await using var command = new NpgsqlCommand("""
        UPDATE outbound_messages
        SET delivery_status = @status,
            delivered_at = CASE WHEN @status = 'delivered' THEN CURRENT_TIMESTAMP ELSE NULL END
        WHERE message_id = @messageId;
        """, connection);
    command.Parameters.AddWithValue("status", status);
    command.Parameters.AddWithValue("messageId", messageId);
    await command.ExecuteNonQueryAsync(cancellationToken);
}

static bool TryGetHistoryResource(
    string path, AuthenticatedUser user, out string resourceType, out string? resourceId)
{
    if (path == "/api/v1/client-workspace/client")
    {
        resourceType = "clients";
        resourceId = user.ClientId?.ToString(CultureInfo.InvariantCulture);
        return true;
    }

    var segments = path.Split('/', StringSplitOptions.RemoveEmptyEntries);
    resourceType = segments.Length > 2 ? segments[2] : "";
    resourceId = segments.Length > 3 ? segments[3] : null;
    return resourceType is "companies" or "clients" or "products" or "invoices"
        or "users" or "profiles" or "client-users" or "messages";
}

static string GetHistoryAction(string method) => method switch
{
    "POST" => "created",
    "PUT" or "PATCH" => "updated",
    "DELETE" => "deleted",
    _ => throw new ArgumentOutOfRangeException(nameof(method), method, "Unsupported history action.")
};

static async Task RecordHistoryEventAsync(
    string connectionString,
    AuthenticatedUser user,
    string action,
    string resourceType,
    string? resourceId,
    CancellationToken cancellationToken)
{
    await using var connection = await OpenConnectionAsync(connectionString);
    await using var command = new NpgsqlCommand("""
        INSERT INTO history_events
            (company_id, actor_user_id, actor_name, action, resource_type, resource_id, result)
        VALUES
            (@companyId, @actorUserId, @actorName, @action, @resourceType, @resourceId, 'success');
        """, connection);
    command.Parameters.AddWithValue("companyId", user.CompanyId);
    command.Parameters.AddWithValue("actorUserId", user.Id);
    command.Parameters.AddWithValue("actorName", user.FullName);
    command.Parameters.AddWithValue("action", action);
    command.Parameters.AddWithValue("resourceType", resourceType);
    AddNullable(command, "resourceId", NpgsqlDbType.Varchar, resourceId);
    await command.ExecuteNonQueryAsync(cancellationToken);
}

static string? NullableString(NpgsqlDataReader reader, int ordinal) =>
    reader.IsDBNull(ordinal) ? null : reader.GetString(ordinal);

static void AddNullable(
    NpgsqlCommand command,
    string name,
    NpgsqlDbType type,
    string? value)
{
    var parameter = command.Parameters.Add(name, type);
    parameter.Value = value is null ? DBNull.Value : value;
}

static void AddDecimal(NpgsqlCommand command, string name, decimal value, byte precision, byte scale)
{
    var parameter = command.Parameters.Add(name, NpgsqlDbType.Numeric);
    parameter.Precision = precision;
    parameter.Scale = scale;
    parameter.Value = RoundMoney(value);
}

static decimal RoundMoney(decimal value) => decimal.Round(value, 2, MidpointRounding.AwayFromZero);

static bool HasTwoDecimalPlaces(decimal value) => decimal.Round(value, 2) == value;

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

static bool ValidEmail(string? value) =>
    string.IsNullOrWhiteSpace(value)
    || (value.Length <= 254 && new EmailAddressAttribute().IsValid(value.Trim()));

static bool ValidCurrency(string? value, out string currency)
{
    currency = string.IsNullOrWhiteSpace(value) ? "AOA" : value.Trim().ToUpperInvariant();
    return Regex.IsMatch(currency, "^[A-Z]{3}$", RegexOptions.CultureInvariant);
}

static bool ValidStatus(string value) =>
    value is "Pago" or "Pendente" or "Vencido" or "Rascunho";

static bool TryDate(string? value, out DateTime date) =>
    DateTime.TryParseExact(
        value,
        "yyyy-MM-dd",
        CultureInfo.InvariantCulture,
        DateTimeStyles.None,
        out date);

static IResult Invalid(string field, string message) =>
    Results.ValidationProblem(new Dictionary<string, string[]> { [field] = [message] });

static InvoiceResponse ReadInvoice(NpgsqlDataReader reader) =>
    new(
        reader.GetInt32(0), reader.GetString(1),
        reader.IsDBNull(2) ? null : reader.GetInt32(2), NullableString(reader, 3),
        reader.GetInt32(4), NullableString(reader, 5), NullableString(reader, 6),
        reader.GetDateTime(7), reader.GetDateTime(8), reader.GetString(9),
        reader.GetString(10).Trim(), reader.GetDecimal(11), reader.GetDecimal(12),
        reader.GetDecimal(13), reader.GetDecimal(14), reader.GetDateTime(15), []);

record CompanyInput(
    string? Name, string? TaxNumber, string? Email, string? Phone,
    string? AdminFullName, string? AdminEmail, string? AdminPassword);
/// <summary>Fields that can be changed when updating a company.</summary>
internal sealed record CompanyUpdateInput(
    string? Name, string? TaxNumber, string? Email, string? Phone);
record CompanyResponse(
    int Id, int? ParentCompanyId, string Name, string? TaxNumber, string? Email,
    string? Phone, DateTime CreatedAt, int HierarchyDepth);
record ClientInput(
    string? Name, string? Email, string? Phone, string? TaxNumber,
    string? Type, string? Status, string? City, string? Address);
record ClientResponse(
    int Id, string Name, string? Email, string? Phone, string? TaxNumber,
    string Type, string Status, string? City, string? Address, DateTime CreatedAt);
record ProductInput(string? Name, string? Description, decimal? UnitPrice, string? Currency, bool? IsActive);
record ProductResponse(
    int Id, string Name, string? Description, decimal UnitPrice,
    string Currency, bool IsActive, DateTime CreatedAt);
record InvoiceInput(
    string? InvoiceNumber, int ClientId, int? CompanyId, string? IssueDate,
    string? DueDate, string? Status, string? Currency, decimal? TaxRate,
    decimal? Discount, List<InvoiceItemInput>? Items);
record InvoiceItemInput(int? ProductId, string? Description, decimal? Quantity, decimal? UnitPrice);
record InvoiceItemResponse(
    int Id, int? ProductId, string Description, decimal Quantity, decimal UnitPrice, decimal LineTotal);
record InvoiceResponse(
    int Id, string InvoiceNumber, int? CompanyId, string? CompanyName,
    int ClientId, string? ClientName, string? ClientEmail, DateTime IssueDate,
    DateTime DueDate, string Status, string Currency, decimal Subtotal,
    decimal TaxRate, decimal Discount, decimal Total, DateTime CreatedAt,
    List<InvoiceItemResponse> Items);
record HistoryWorkflowInput(string? Action, string? ResourceId);
record HistoryActivityInput(string? Page, string? Action);
record HistoryEventResponse(
    long Id, int? ActorUserId, string ActorName, string Action,
    string ResourceType, string? ResourceId, string Result, DateTime OccurredAt);
record OutboundMessageInput(
    string? Recipients,
    string? Channel,
    string? Subject,
    string? Body,
    List<EmailAttachmentInput>? Attachments);
record EmailAttachmentInput(string? Name, string? ContentType, string? Base64);
record OutboundMessageAttachmentResponse(
    long Id, string Name, string ContentType, long SizeBytes, string Base64);
record OutboundMessageResponse(
    long Id, string Recipients, string Channel, string Subject, string Body, DateTime CreatedAt,
    string DeliveryStatus, List<OutboundMessageAttachmentResponse> Attachments);
record InboxNotificationResponse(
    string Id, string Subject, string Message, DateTime CreatedAt, DateTime? ReadAt);
