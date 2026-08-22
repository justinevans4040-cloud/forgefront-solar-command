$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host "Node.js is required for live sync and communications. The HTML can still run in local-only mode." -ForegroundColor Yellow
  Read-Host "Press Enter"
  exit 1
}
Start-Process powershell -ArgumentList '-NoExit','-Command',"Set-Location '$Root'; node .\DCE_V3_server.js"
Start-Sleep -Seconds 1
Start-Process 'http://localhost:8787'
