$ErrorActionPreference = 'Stop'

$backupDir = Join-Path $PSScriptRoot '..\backups'
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null

$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupFile = Join-Path $backupDir "elitetrack-$timestamp.tar.gz"

docker compose exec -T backend tar czf - -C /app/Obj3/data elitetrack.db elitetrack.db-wal elitetrack.db-shm > $backupFile

if ($LASTEXITCODE -ne 0) {
  throw "SQLite backup failed."
}

Write-Host "Backup created: $backupFile"
