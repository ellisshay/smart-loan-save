# Builds the schema of the TEST Supabase project from this repository, in dependency order:
#   1. before-migrations.sql   refuses if pg_cron or pg_net is enabled; inert cron/net stand-ins
#   2. supabase/migrations      (Lovable history), by name, except files marked "-- Depends on drizzle NNNN"
#   3. drizzle/migrations       0000 onwards, by name
#   4. the marked files         by name (today: the launch migration, which must replace drizzle 0015's
#                               readiness rule: only a verified document counts, not one in review)
#   5. after-migrations.sql     removes leftovers and fails if anything still points at the live project
#   6. check-setup.sql          checks the result, inside a transaction that is rolled back
# This is the order the live database gets them in: drizzle 0015-0018 were applied before the launch file.
# Does NOT run drizzle/manual/staff_require_aal2.sql (that comes after staff enrol TOTP).
#
#   $env:TEST_DB_URL = "<connection string of the TEST project: Project Settings > Database>"
#   powershell -ExecutionPolicy Bypass -File scripts\test-env\apply-migrations.ps1
#
# -InjectFailureAfter <file name> stops with an error right after that file, as a failing next migration
# would. It exists to prove that a setup that stops halfway leaves no job and no call to the live project.
param([string]$Psql = "psql", [string]$InjectFailureAfter = "")
$ErrorActionPreference = 'Stop'
$liveMarkers = 'galdnzngimxthzzjqkjc', '4b849b81-37df-4d9a-a81a-3227ac0be891'
$url = $env:TEST_DB_URL
if (-not $url) { throw "Set TEST_DB_URL to the TEST project's connection string first." }
foreach ($m in $liveMarkers) {
  if ($url -match $m) { throw "Refusing: TEST_DB_URL points at the LIVE project." }
}
$root = Resolve-Path (Join-Path $PSScriptRoot "..\..")

# ---- the order ---------------------------------------------------------------------------------
$supabase = @(Get-ChildItem -LiteralPath (Join-Path $root "supabase\migrations") -Filter *.sql | Sort-Object Name)
$drizzle = @(Get-ChildItem -LiteralPath (Join-Path $root "drizzle\migrations") -Filter *.sql | Sort-Object Name)
$early = @(); $late = @()
foreach ($f in $supabase) {
  $dep = Select-String -LiteralPath $f.FullName -Pattern '^--\s*Depends on drizzle (\d{4})' | Select-Object -First 1
  if (-not $dep) { $early += $f; continue }
  $needed = $dep.Matches[0].Groups[1].Value
  if (-not ($drizzle | Where-Object { $_.Name -like "$needed*" })) { throw "$($f.Name) depends on drizzle $needed, which is not in drizzle/migrations." }
  $late += $f
}
$files = @(Get-Item -LiteralPath (Join-Path $PSScriptRoot "before-migrations.sql")) + $early + $drizzle + $late +
         @(Get-Item -LiteralPath (Join-Path $PSScriptRoot "after-migrations.sql"))

# ---- copies that cannot reach the live project ------------------------------------------------------
# psql on Windows cannot open paths with Hebrew characters, so it runs copies from TEMP. In the copies:
# the CREATE EXTENSION lines for pg_cron / pg_net are removed (the stand-ins replace them), and the live
# project's address becomes one that does not exist (.invalid never resolves). The repository is unchanged.
$tmp = Join-Path $env:TEMP "easymorte_test_migrations"
if (Test-Path $tmp) { Remove-Item -Recurse -Force $tmp }
New-Item -ItemType Directory -Force $tmp | Out-Null
$enc = New-Object Text.UTF8Encoding($false)
$copies = @()
foreach ($f in $files) {
  $sql = [IO.File]::ReadAllText($f.FullName)
  $sql = [regex]::Replace($sql, '(?im)^\s*create\s+extension\s+(if\s+not\s+exists\s+)?"?(pg_cron|pg_net)"?[^;]*;', '-- test-env: $2 is not enabled here (before-migrations.sql)')
  foreach ($m in $liveMarkers) { $sql = [regex]::Replace($sql, "(?i)https?://$([regex]::Escape($m))[a-z0-9.\-]*", 'https://blocked-live-project.invalid') }
  $copy = Join-Path $tmp $f.Name
  [IO.File]::WriteAllText($copy, $sql, $enc)
  $copies += [pscustomobject]@{ Name = $f.Name; Path = $copy; Sql = $sql }
}
# Checked for every file before the first one runs: nothing left that enables a scheduler or names the live project.
foreach ($c in $copies) {
  if ($c.Sql -match '(?im)^\s*create\s+extension\b[^;]*\b(pg_cron|pg_net)\b') { throw "Refusing: $($c.Name) still enables pg_cron or pg_net." }
  foreach ($m in $liveMarkers) {
    if ($c.Name -ne 'after-migrations.sql' -and $c.Sql -match [regex]::Escape($m)) { throw "Refusing: $($c.Name) still names the live project ($m)." }
  }
}

# ---- second guard, inside the database: a project with real users is not a test project ---------------
$users = & $Psql $url -qtA -c "select count(*) from auth.users where email not like '%@example.test'"
if ($LASTEXITCODE -ne 0) { throw "Could not connect with TEST_DB_URL." }
if ([int]$users -gt 0) { throw "Refusing: this database has $users user(s) outside @example.test." }

$n = 0
foreach ($c in $copies) {
  Write-Host "-> $($c.Name)"
  & $Psql $url -q -v ON_ERROR_STOP=1 -f $c.Path
  if ($LASTEXITCODE -ne 0) { throw "Stopped at $($c.Name). Nothing after it was applied." }
  $n++
  if ($InjectFailureAfter -and $c.Name -eq $InjectFailureAfter) { throw "Injected failure after $($c.Name). Nothing after it was applied." }
}
$check = Join-Path $PSScriptRoot "check-setup.sql"
$checkCopy = Join-Path $tmp "check-setup.sql"; Copy-Item -LiteralPath $check -Destination $checkCopy -Force
Write-Host "-> check-setup.sql (rolled back)"
& $Psql $url -q -v ON_ERROR_STOP=1 -f $checkCopy
if ($LASTEXITCODE -ne 0) { throw "The schema was built, but check-setup.sql failed. Do not seed or test on it." }
Write-Host "Applied $n files and the checks passed. Next: node scripts/test-env/seed.mjs"
