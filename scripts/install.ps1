$ErrorActionPreference = "Stop"

$RepoDir = Resolve-Path (Join-Path $PSScriptRoot "..")
$TargetDir = Join-Path $HOME ".gemini\config\plugins\ai-trust-bottle"

New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null
foreach ($sub in @("assets", "sidecars", "skills")) {
  $dest = Join-Path $TargetDir $sub
  if (Test-Path $dest) { Remove-Item -Recurse -Force $dest }
  Copy-Item -Recurse -Force (Join-Path $RepoDir $sub) $dest
}
Copy-Item -Force (Join-Path $RepoDir "plugin.json") (Join-Path $TargetDir "plugin.json")

Write-Host "Installed AI Trust Bottle to $TargetDir"
Write-Host "Enable 'AI Trust Bottle' in Antigravity Customizations (or restart Antigravity) to activate."
