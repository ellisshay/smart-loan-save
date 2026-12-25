# Builds the schema of the TEST Supabase project from this repository:
# supabase/migrations (Lovable history), then drizzle/migrations 0000-0018, then after-migrations.sql.
# Does NOT run drizzle/manual/staff_require_aal2.sql (that comes after staff enrol TOTP).
#
#   $env:TEST_DB_URL = "<connection string of the TEST project: Project Settings > Database>"
#   powershell -ExecutionPolicy Bypass -File scripts\test-env\apply-migrations.ps1
param([string]$Psql = "psql")
$ErrorActionPreference = 'Stop'
$url = $env:TEST_DB_URL
if (-not $url) { throw "Set TEST_DB_URL to the TEST project's connection string first." }
foreach ($m in 'galdnzngimxthzzjqkjc', '4b849b81-37df-4d9a-a81a-3227ac0be891') {
  if ($url -match $m) { throw "Refusing: TEST_DB_URL points at the LIVE project." }
}
$root = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$files = @()
$files += Get-ChildItem -LiteralPath (Join-Path $root "supabase\migrations") -Filter *.sql | Sort-Object Name
$files += Get-ChildItem -LiteralPath (Join-Path $root "drizzle\migrations") -Filter *.sql | Sort-Object Name
$files += Get-Item -LiteralPath (Join-Path $PSScriptRoot "after-migrations.sql")

# Second guard, inside the database: a project with real users is not a test project.
$users = & $Psql $url -qtA -c "select count(*) from auth.users where email not like '%@example.test'"
if ($LASTEXITCODE -ne 0) { throw "Could not connect with TEST_DB_URL." }
if ([int]$users -gt 0) { throw "Refusing: this database has $users user(s) outside @example.test." }

# psql on Windows cannot open paths with Hebrew characters: run byte-identical copies from TEMP.
$tmp = Join-Path $env:TEMP "easymorte_test_migrations"; New-Item -ItemType Directory -Force $tmp | Out-Null
$n = 0
foreach ($f in $files) {
  $copy = Join-Path $tmp $f.Name; Copy-Item -LiteralPath $f.FullName -Destination $copy -Force
  Write-Host "-> $($f.Name)"
  & $Psql $url -q -v ON_ERROR_STOP=1 -f $copy
  if ($LASTEXITCODE -ne 0) { throw "Stopped at $($f.Name). Nothing after it was applied." }
  $n++
}
Write-Host "Applied $n files. Next: node scripts/test-env/seed.mjs"
