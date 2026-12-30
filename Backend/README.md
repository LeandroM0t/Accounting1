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
  "Host=127.0.0.1;Port=5433;Database=finora_db;Username=finora_user;Password=<Bl11d33Burst@2026$>" \
  --project Backend/Finora.Api.csproj
```

The API reads `ConnectionStrings:Finora`, so an environment variable named
`ConnectionStrings__Finora` can be used instead. The environment value must contain the complete
connection string.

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
