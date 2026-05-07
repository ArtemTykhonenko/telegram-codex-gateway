param(
  [Parameter(Mandatory = $false)]
  [string]$LogDir = "D:\codex_agent\telegram-runtime\logs"
)

$pluginRoot = Split-Path -Parent $PSScriptRoot

New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

$stdout = Join-Path $LogDir "gateway.stdout.log"
$stderr = Join-Path $LogDir "gateway.stderr.log"

$existing = Get-CimInstance Win32_Process |
  Where-Object {
    $_.Name -eq "node.exe" -and
    $_.CommandLine -match "src/gateway.js"
  }

foreach ($proc in $existing) {
  Stop-Process -Id $proc.ProcessId -Force
}

$process = Start-Process `
  -FilePath "node" `
  -ArgumentList "src/gateway.js" `
  -WorkingDirectory $pluginRoot `
  -WindowStyle Hidden `
  -RedirectStandardOutput $stdout `
  -RedirectStandardError $stderr `
  -PassThru

Write-Output "Gateway started. PID: $($process.Id)"
Write-Output "stdout: $stdout"
Write-Output "stderr: $stderr"
