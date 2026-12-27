# Deploys every edge function to the TEST project only.
# supabase/config.toml names the LIVE project, so never run "supabase functions deploy" without --project-ref.
#
#   powershell -ExecutionPolicy Bypass -File scripts\test-env\deploy-functions.ps1 -ProjectRef <test-ref>
param([Parameter(Mandatory)][string]$ProjectRef)
$ErrorActionPreference = 'Stop'
if ($ProjectRef -notmatch '^[a-z0-9]{20}$') { throw "ProjectRef must be the 20-character ref of the TEST project." }
if ($ProjectRef -eq 'galdnzngimxthzzjqkjc') { throw "Refusing: that is the LIVE project." }
$root = Resolve-Path (Join-Path $PSScriptRoot "..\..")
Push-Location $root
try {
  Get-ChildItem supabase\functions -Directory | Where-Object { $_.Name -notlike '_*' } | ForEach-Object {
    Write-Host "-> $($_.Name)"
    supabase functions deploy $_.Name --project-ref $ProjectRef
    if ($LASTEXITCODE -ne 0) { throw "Deploy of $($_.Name) failed." }
  }
} finally { Pop-Location }
