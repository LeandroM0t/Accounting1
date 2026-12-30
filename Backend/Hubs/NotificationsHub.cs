using Finora.Api.Services;
using Microsoft.AspNetCore.SignalR;

namespace Finora.Api.Hubs;

public sealed class NotificationsHub(
    IAccountService accounts,
    IConfiguration configuration) : Hub
{
    public const string NotificationCreatedEvent = "NotificationCreated";

    public static string UserGroup(int userId) => $"user:{userId}";

    public override async Task OnConnectedAsync()
    {
        var httpContext = Context.GetHttpContext();
        var origin = httpContext?.Request.Headers["Origin"].ToString();
        var allowedOrigins = configuration.GetSection("AllowedOrigins").Get<string[]>()
            ?? ["http://localhost:5500", "http://127.0.0.1:5500",
                "http://localhost:8765", "http://127.0.0.1:8765"];
        if (string.IsNullOrWhiteSpace(origin)
            || !allowedOrigins.Contains(origin, StringComparer.OrdinalIgnoreCase))
        {
            Context.Abort();
            return;
        }

        var token = httpContext?.Request.Cookies["finora_session"];
        var user = await accounts.GetSessionAsync(token, Context.ConnectionAborted);
        if (user is null)
        {
            Context.Abort();
            return;
        }

        await Groups.AddToGroupAsync(Context.ConnectionId, UserGroup(user.Id));
        await base.OnConnectedAsync();
    }
}
