$ErrorActionPreference = "Stop"

$databaseFolder = $PSScriptRoot
$databasePath = Join-Path $databaseFolder "finora_db.accdb"
$schemaPath = Join-Path $databaseFolder "finora_db_schema.sql"

if (-not (Test-Path $schemaPath)) {
    throw "Schema file not found: $schemaPath"
}

if (Test-Path $databasePath) {
    Remove-Item $databasePath
}

$catalog = New-Object -ComObject ADOX.Catalog
$catalog.Create("Provider=Microsoft.ACE.OLEDB.12.0;Data Source=$databasePath")

$connection = New-Object -ComObject ADODB.Connection
$connection.Open("Provider=Microsoft.ACE.OLEDB.12.0;Data Source=$databasePath")

try {
    $schema = Get-Content $schemaPath -Raw
    $statements = $schema -split ";"
    for ($index = 0; $index -lt $statements.Count; $index++) {
        $statement = $statements[$index]
        $sql = $statement.Trim()
        if ($sql.Length -eq 0) {
            continue
        }
        try {
            $connection.Execute($sql) | Out-Null
        }
        catch {
            throw "Failed at statement $($index + 1):`n$sql`n$($_.Exception.Message)"
        }
    }
}
finally {
    $connection.Close()
}

Write-Output "Created $databasePath"
