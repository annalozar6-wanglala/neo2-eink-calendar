param(
  [string]$SourceFile = (Join-Path $PSScriptRoot '..\web\dist-single\neo2-calendar.html')
)

$ErrorActionPreference = 'Stop'
$resolved = Resolve-Path $SourceFile -ErrorAction Stop
Write-Host "Preparing to deploy: $resolved" -ForegroundColor Cyan

try {
  $shell = New-Object -ComObject Shell.Application
  $computer = $shell.NameSpace(17) # ssfDRIVES (This PC)
  $neo = $computer.Items() | Where-Object { $_.Name -match 'Neo\s*2|iReader' } | Select-Object -First 1

  if (-not $neo) {
    throw 'Neo 2 MTP device not detected under This PC.'
  }

  $internal = $neo.GetFolder.Items() | Where-Object { $_.Name -match '内部共享存储空间|Internal' } | Select-Object -First 1
  if (-not $internal) {
    throw 'Internal shared storage not accessible (make sure Neo 2 screen is unlocked & USB mode is File Transfer).'
  }

  $download = $internal.GetFolder.Items() | Where-Object { $_.Name -eq 'Download' } | Select-Object -First 1
  if (-not $download) {
    throw 'Download folder not found inside Neo 2 internal storage.'
  }

  Write-Host "Copying to: $($neo.Name)\$($internal.Name)\Download ..." -ForegroundColor Green
  $download.GetFolder.CopyHere($resolved.Path, 16) # 16 = Yes to All
  Write-Host 'Done! Open Download/neo2-calendar.html on your Neo 2 or use `npm --prefix web run preview:lan`.' -ForegroundColor Green
} catch {
  Write-Warning "Automatic MTP copy did not complete: $($_.Exception.Message)"
  Write-Host ''
  Write-Host 'Manual fallback (Windows File Explorer):' -ForegroundColor Yellow
  Write-Host "  1. Source file : $($resolved.Path)"
  Write-Host '  2. Target path : 此电脑 -> Neo 2 -> 内部共享存储空间 -> Download'
  Write-Host '  3. Recommended : Run `npm --prefix web run preview:lan` and open the printed http://<LAN-IP>:4173/ URL in Neo 2 browser.'
  exit 1
}
