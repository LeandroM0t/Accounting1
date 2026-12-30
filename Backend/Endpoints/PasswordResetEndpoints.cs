using System.Security.Cryptography;
using System.Text;
using Npgsql;

namespace Finora.Api.Services;

public record ForgotPasswordInput(string? Email);

public static class PasswordResetEndpoints
{
    public static void MapPasswordResetEndpoints(this RouteGroupBuilder api, string connectionString)
    {
        api.MapPost("/auth/password/forgot", async (
            ForgotPasswordInput input, IEmailSender emailSender,
            IConfiguration config, ILoggerFactory loggers) =>
        {
            var email = input.Email?.Trim().ToLowerInvariant() ?? "";
            var baseUrl = config["App:FrontendUrl"] ?? "http://localhost:4200";
            var logger = loggers.CreateLogger("PasswordReset");

            // Runs in the background, so the reply is the same whether or not the account exists.
            _ = Task.Run(async () =>
            {
                try
                {
                    var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
                    var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

                    await using var connection = new NpgsqlConnection(connectionString);
                    await connection.OpenAsync();

                    // At most one link every 2 minutes per user; each link lasts 30 minutes.
                    await using var command = new NpgsqlCommand("""
                        WITH target AS (
                            SELECT u.user_id FROM app_users u
                            WHERE lower(u.email) = @email AND u.status = 'active'
                              AND NOT EXISTS (
                                  SELECT 1 FROM password_reset_tokens t
                                  WHERE t.user_id = u.user_id
                                    AND t.expires_at > now() + interval '28 minutes')
                            LIMIT 1
                        ), removed AS (
                            DELETE FROM password_reset_tokens
                            WHERE user_id IN (SELECT user_id FROM target)
                        )
                        INSERT INTO password_reset_tokens (token_hash, user_id, expires_at)
                        SELECT @hash, user_id, now() + interval '30 minutes' FROM target;
                        """, connection);
                    command.Parameters.AddWithValue("email", email);
                    command.Parameters.AddWithValue("hash", hash);

                    if (await command.ExecuteNonQueryAsync() == 1)
                        await emailSender.SendAsync(email, "Reset your Finora password",
                            $"Open this link within 30 minutes to choose a new password:\n\n{baseUrl}/reset-password?token={token}\n\nIf you didn't ask for this, ignore this email.",
                            CancellationToken.None);
                }
                catch (Exception exception)
                {
                    logger.LogError(exception, "Password reset email failed.");
                }
            });

            return Results.Ok(new { message = "If that account exists, a reset link has been sent." });
        });
    }
}