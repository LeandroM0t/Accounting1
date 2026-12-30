using MailKit;
using MailKit.Net.Smtp;
using MailKit.Security;
using MimeKit;

public class EmailService(IConfiguration config)
{
    public async Task SendAsync(string to, string subject, string body)
    {
        var user = config["Email:User"]
            ?? throw new InvalidOperationException("Email:User is not set");
        var password = config["Email:AppPassword"]
            ?? throw new InvalidOperationException("Email:AppPassword is not set");

        var message = new MimeMessage();
        message.From.Add(new MailboxAddress("Finora", user));
        message.To.Add(MailboxAddress.Parse(to));
        message.Subject = subject;
        message.Body = new TextPart("plain") { Text = body };

        using var client = new SmtpClient();
        await client.ConnectAsync("smtp.gmail.com", 587, SecureSocketOptions.StartTls);
        await client.AuthenticateAsync(user, password);
        await client.SendAsync(new SendRequest(message));
        await client.DisconnectAsync(true);
    }
}