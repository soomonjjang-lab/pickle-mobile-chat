$ErrorActionPreference = 'Continue'
$log1 = 'C:\cdp-prof\cf.log'
$log2 = 'C:\cdp-prof\bojang\cf2.log'
Get-Process cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 2
Remove-Item $log1, $log2 -ErrorAction SilentlyContinue
Start-Process 'C:\cdp-prof\cloudflared.exe' -ArgumentList 'tunnel','--url','http://127.0.0.1:8799','--logfile',$log1,'--loglevel','info','--no-autoupdate' -WindowStyle Hidden
Start-Process 'C:\cdp-prof\cloudflared.exe' -ArgumentList 'tunnel','--url','http://127.0.0.1:8798','--logfile',$log2,'--loglevel','info','--no-autoupdate' -WindowStyle Hidden
Start-Sleep -Seconds 28
$one = Select-String -Path $log1 -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -ErrorAction SilentlyContinue | Select-Object -First 1
$two = Select-String -Path $log2 -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -ErrorAction SilentlyContinue | Select-Object -First 1
'AGENT=' + $(if ($one) { $one.Matches[0].Value } else { 'NONE' })
'BOJANG=' + $(if ($two) { $two.Matches[0].Value } else { 'NONE' })
