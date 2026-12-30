# Finora PostgreSQL API

The default API uses PostgreSQL through Npgsql and serves the existing application on
`http://localhost:3001`.

## Requirements

- .NET 10 SDK
- PostgreSQL reachable at `127.0.0.1:5433`
- Database `finora_db` and role `finora_user`

The non-secret connection settings are in `appsettings.json`. Set the password locally with
.NET user-secrets; do not put credentials in the repository:

```bash
dotnet user-secrets set "ConnectionStrings:Finora" \
  "Host=127.0.0.1;Port=5433;Database=finora_db;Username=finora_user;Password=<YOUR_POSTGRES_PASSWORD>" \
  --project Backend/Finora.Api.csproj
```

The API reads `ConnectionStrings:Finora`, so an environment variable named
`ConnectionStrings__Finora` can be used instead. The environment value must contain the complete
connection string.

## Outgoing email and in-app messages

The notification center can send messages through Gmail SMTP (STARTTLS on port 587) or deliver
them to active Finora users in the same company. SMTP credentials are read only by the API from
configuration; never put the app password in source control, frontend code, or a checked-in `.env`
file. Configure the following environment variables for the API process:

```text
Email__Smtp__Username=<Gmail account>
Email__Smtp__Password=<Gmail app password>
Email__Smtp__From=<verified sender address>
```

For existing setups that store the app password as `Email__AppPassword`, the API uses it
when `Email__Smtp__Password` is unset.
The SMTP host, port, and TLS setting default to Gmail's `smtp.gmail.com:587` with STARTTLS. The
password must be a Google App Password, entered without display-only spaces. Restart the API after
changing configuration. Email recipients are limited to 10 validated addresses per message and
are sent individually; the outbox records queued, delivered, failed, or partial delivery status.
Existing message records retain a `recorded` status because their delivery was not verified.
In-app recipients must be active user accounts in the sender's company. Their messages are stored
in the recipient's notification inbox.

Apply the updated `schema.sql` to an existing database before using delivery status or inbox
notifications. It adds the notification subject and outbox delivery fields without removing
existing notification history.

## Run

From the repository root:

```bash
dotnet restore Backend/Finora.Api.csproj
dotnet build Backend/Finora.Api.csproj --no-restore
dotnet run --project Backend/Finora.Api.csproj
```

Open `http://localhost:3001/Login/login.html`. The database readiness endpoint is
`GET http://localhost:3001/api/v1/health/ready`.

The API expects the Finora PostgreSQL schema in `schema.sql`. Check the target database's schema
before applying that script; it creates and updates tables and permission data, and should only be
run when those changes are intended.

## Persistence and authorization

- Company, client, invoice, user, profile, workflow, and session data is stored in PostgreSQL.
- Profile permissions are read from `profile_permissions`.
- Individual client permissions are read from `client_user_permissions`.
- API routes enforce the effective permissions for the authenticated session.
- Login sessions use opaque HttpOnly cookies.
- Passwords are stored as PBKDF2-SHA256 hashes.
- Messages submitted in the notification center are recorded in `outbound_messages`; email delivery uses the configured SMTP provider, and in-app delivery creates a notification for each matching active user.
- For an existing database, apply the updated `schema.sql` before using the message outbox; it adds the message and notification fields and grants message permissions to Master, Administrator, and Gestora profiles.
