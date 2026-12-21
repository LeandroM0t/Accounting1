# Finora local preview API

The normal preview uses the Microsoft Access database at `Finora/finora_db.accdb`.
The ASP.NET Core API reads and writes that database through the Windows ACE OLE DB provider.
It serves the application and API on `http://localhost:3001`.

## Requirements

- Windows
- .NET 10 SDK
- Microsoft Access Database Engine (`Microsoft.ACE.OLEDB.12.0`)
- The checked-in `Finora/finora_db.accdb`

## Create or rebuild the Access database

From PowerShell:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
& "Finora/create_finora_db.ps1"
```

The script recreates `Finora/finora_db.accdb` from `Finora/finora_db_schema.sql`.

## Seed the master account

The master account is:

- Username: `leandro.magalhaes@finora.ao`
- Password: `Bl11d33Burst@2026$`

To recreate its secure PBKDF2 password hash in the database:

```powershell
dotnet run --project Finora/SeedMaster.csproj
```

The seed helper updates the existing master user and credential. It does not create a second
account.

## Run the preview

From the repository root:

```powershell
dotnet restore Backend/Finora.Api.csproj
dotnet build Backend/Finora.Api.csproj --no-restore
dotnet run --project Backend/Finora.Api.csproj --no-build
```

Open `http://localhost:3001/Login/login.html` and sign in with the master account.

The API uses `ConnectionStrings:Finora` from `Backend/appsettings.json`. The configured Access
database path is relative to the backend project:

```text
Provider=Microsoft.ACE.OLEDB.12.0;Data Source=../Finora/finora_db.accdb;Persist Security Info=False;
```

## Persistence and authorization

- Company, client, invoice, user, profile, workflow, and session data is stored in
  `finora_db.accdb`.
- Profile permissions are read from `profile_permissions`.
- Individual client permissions are read from `client_user_permissions`.
- API routes enforce the effective permissions for the authenticated session.
- Login sessions use opaque HttpOnly cookies.
- Passwords are stored as PBKDF2-SHA256 hashes.

The database schema includes `authorization_rules` and `authorization_audit` for test
authorization metadata. Runtime route authorization is enforced by the API.
