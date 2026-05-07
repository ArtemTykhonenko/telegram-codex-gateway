$existing = Get-CimInstance Win32_Process |
  Where-Object {
    $_.Name -eq "node.exe" -and
    $_.CommandLine -match "src/gateway.js"
  }

if (-not $existing) {
  Write-Output "Gateway is not running."
  exit 0
}

foreach ($proc in $existing) {
  Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue
  Write-Output "Stopped gateway PID $($proc.ProcessId)"
}
