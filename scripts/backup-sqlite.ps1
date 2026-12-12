$ErrorActionPreference = 'Stop'

$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$backupDir = Join-Path $root 'backups'
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null

$timestamp = Get-Date -Format 'yyyyMMdd-HHmmssfff'
$backupFile = Join-Path $backupDir "elitetrack-$timestamp.db"
$containerSnapshotPath = "/tmp/elitetrack-$timestamp.db"
$escapedSnapshotPath = $containerSnapshotPath.Replace("'", "''")

$snapshotScript = @"
import { DatabaseSync } from 'node:sqlite';

const snapshotPath = '$escapedSnapshotPath';
const source = new DatabaseSync(process.env.DATABASE_PATH);
try {
  source.exec(`VACUUM INTO '${escapedSnapshotPath}'`);
} finally {
  source.close();
}

const snapshot = new DatabaseSync(snapshotPath, { readOnly: true });
try {
  const result = snapshot.prepare('PRAGMA integrity_check').get();
  if (result.integrity_check !== 'ok') {
    throw new Error(`SQLite integrity check failed: ${result.integrity_check}`);
  }
} finally {
  snapshot.close();
}
"@

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw 'Docker is required to create a backup from the running backend container.'
}

try {
  & docker compose exec -T backend node --input-type=module -e $snapshotScript
  if ($LASTEXITCODE -ne 0) {
    throw 'SQLite snapshot creation or integrity check failed.'
  }

  & docker compose cp "backend:$containerSnapshotPath" $backupFile
  if ($LASTEXITCODE -ne 0) {
    throw 'Copying the SQLite snapshot from the backend container failed.'
  }

  $backup = Get-Item -LiteralPath $backupFile -ErrorAction Stop
  if ($backup.Length -eq 0) {
    throw 'The SQLite backup file is empty.'
  }

  Write-Host "Integrity-checked SQLite snapshot created: $backupFile"
} finally {
  & docker compose exec -T backend rm -f -- $containerSnapshotPath
  if ($LASTEXITCODE -ne 0) {
    Write-Warning "Could not remove temporary snapshot $containerSnapshotPath from the backend container."
  }
}
