using System.Data.OleDb;
using System.Security.Cryptography;
using System.Text;

const string databasePath = @"D:\My apps\My app\Accounting\Finora\finora_db.accdb";
const string email = "leandro.magalhaes@finora.ao";
const string password = "Bl11d33Burst@2026$";

var connectionString = $"Provider=Microsoft.ACE.OLEDB.12.0;Data Source={databasePath}";
await using var connection = new OleDbConnection(connectionString);
await connection.OpenAsync();

await using var updateUser = connection.CreateCommand();
updateUser.CommandText = """
    UPDATE app_users SET full_name=?, email=?, profile_id=?, status='active', updated_at=Now()
    WHERE user_id=1
    """;
updateUser.Parameters.AddWithValue("fullName", "Leandro Magalhães");
updateUser.Parameters.AddWithValue("email", email);
updateUser.Parameters.AddWithValue("profileId", 1);
if (await updateUser.ExecuteNonQueryAsync() != 1)
    throw new InvalidOperationException("The seeded test administrator was not found.");

await using var updateCredential = connection.CreateCommand();
updateCredential.CommandText = """
    UPDATE user_credentials SET password_hash=?, changed_at=Now() WHERE user_id=1
    """;
updateCredential.Parameters.AddWithValue("passwordHash", HashPassword(password));
if (await updateCredential.ExecuteNonQueryAsync() != 1)
    throw new InvalidOperationException("The seeded test credential was not found.");

Console.WriteLine($"Master account ready: {email}");

static string HashPassword(string password)
{
    const int iterations = 310_000;
    var salt = RandomNumberGenerator.GetBytes(16);
    var hash = Rfc2898DeriveBytes.Pbkdf2(
        password, salt, iterations, HashAlgorithmName.SHA256, 32);
    return $"pbkdf2-sha256${iterations}${Convert.ToBase64String(salt)}${Convert.ToBase64String(hash)}";
}
