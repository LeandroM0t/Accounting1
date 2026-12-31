using System.Net;
using System.Net.Mail;
using Microsoft.Extensions.Options;

namespace Finora.Api.Services;

public sealed class SmtpEmailOptions
{
    public string Host { get; set; } = "";
    public int Port { get; set; } = 587;
    public bool EnableSsl { get; set; } = true;
    public string Username { get; set; } = "";
    public string Password { get; set; } = "";
    public string From { get; set; } = "";

    public bool IsConfigured =>
        !string.IsNullOrWhiteSpace(Host)
        && Port is > 0 and <= 65535
        && EnableSsl
        && !string.IsNullOrWhiteSpace(Username)
        && !string.IsNullOrWhiteSpace(Password)
        && MailAddress.TryCreate(From, out _);
}

public sealed record EmailAttachment(string Name, string ContentType, string Base64);

public interface IEmailSender
{
    bool IsConfigured { get; }
    Task SendAsync(
        string recipient,
        string subject,
        string body,
        CancellationToken cancellationToken,
        IReadOnlyList<EmailAttachment>? attachments = null);
}

public sealed class SmtpEmailSender(IOptions<SmtpEmailOptions> options) : IEmailSender
{
    private readonly SmtpEmailOptions _options = options.Value;

    public bool IsConfigured => _options.IsConfigured;

    public async Task SendAsync(
        string recipient,
        string subject,
        string body,
        CancellationToken cancellationToken,
        IReadOnlyList<EmailAttachment>? attachments = null)
    {
        using var message = new MailMessage
        {
            From = new MailAddress(_options.From, "Finora"),
            Subject = subject,
            Body = body,
            IsBodyHtml = false
        };
        message.To.Add(new MailAddress(recipient));
        if (attachments is not null)
        {
            foreach (var attachment in attachments)
            {
                var bytes = Convert.FromBase64String(attachment.Base64);
                var stream = new MemoryStream(bytes, writable: false);
                message.Attachments.Add(new Attachment(stream, attachment.Name, attachment.ContentType));
            }
        }

        using var client = new SmtpClient(_options.Host, _options.Port)
        {
            EnableSsl = _options.EnableSsl,
            UseDefaultCredentials = false,
            Credentials = new NetworkCredential(_options.Username, _options.Password),
            Timeout = 20000
        };
        await client.SendMailAsync(message, cancellationToken);
    }
}
