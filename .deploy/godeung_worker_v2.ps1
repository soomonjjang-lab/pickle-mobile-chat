param([string]$JobFile, [switch]$Preflight)

# KB손보 고등(가입설계동의) 서류 준비 워커 — v2
#   · 신규고객 취급자코드(7자리)를 동의서출력 팝업에서 직접 바꿔 출력한다.
#   · 타 설계사 코드면 2단계: 4523312(박) 먼저 → 입력받은 코드(설계사 성) 순서로 출력·서명.
#   · 팩스는 config(fax_enabled) 가 켜져 있을 때만. 기본은 '발송 대기'로 끝낸다.
# 주민등록번호는 표준입력(stdin)으로만 받고 파일·로그에 남기지 않는다.

$ErrorActionPreference = 'Continue'
. C:\cdp-prof\pickle_cdp.ps1
Add-Type -AssemblyName System.Windows.Forms, UIAutomationClient, UIAutomationTypes

$job = Get-Content -LiteralPath $JobFile -Raw -Encoding UTF8 | ConvertFrom-Json
$logPath = 'C:\cdp-prof\bojang\worker.log'
$token = [string]$job.token
$agentCode = ([string]$job.agentCode) -replace '[^0-9]', ''
$designerName = [string]$job.designerName
$surname = ''
if ($designerName.Length -ge 1) { $surname = $designerName.Substring(0, 1) }
if (-not $agentCode) { $agentCode = '4523312' }
$outDir = [string]$job.outDir
if (-not $outDir) { $outDir = 'C:\Users\soomo\OneDrive\Desktop\고등_PDF' }

$custName = ''
$rrn = ''
$b6in = ''
$gin = ''
try {
  $stdinRaw = ''
  if ([Console]::IsInputRedirected) { $stdinRaw = [Console]::In.ReadToEnd() }
  if ($stdinRaw) {
    $sec = $stdinRaw | ConvertFrom-Json
    $nb = [string]$sec.n
    if ($nb) { $custName = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($nb)).Trim() }
    $rrn = ([string]$sec.r) -replace '[^0-9]', ''
    $b6in = ([string]$sec.b) -replace '[^0-9]', ''
    $gin = ([string]$sec.g) -replace '[^0-9]', ''
  }
} catch { }
$stdinRaw = $null
$sec = $null

function L($m) {
  $t = $token
  if ($t.Length -gt 8) { $t = $t.Substring(0, 8) }
  Add-Content -LiteralPath $logPath -Value ((Get-Date).ToString('HH:mm:ss') + ' [GD ' + $t + '] ' + $m) -Encoding UTF8
}

# 진행 단계를 tmp\{token}.progress.json 에 남긴다(서버 /status 가 읽어 실시간 문구로 보여줌)
function Progress($step, $msg) {
  try {
    $dir = 'C:\cdp-prof\bojang\tmp'
    if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $o = @{ step = $step; msg = $msg; ts = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() }
    [IO.File]::WriteAllText((Join-Path $dir ($token + '.progress.json')), ($o | ConvertTo-Json -Compress), (New-Object System.Text.UTF8Encoding($false)))
  } catch { }
}

function Finish($code, $msg, $extra) {
  $o = @{ ok = ($code -eq 'OK' -or $code -eq 'PREFLIGHT_OK'); code = $code; msg = $msg }
  if ($extra) { foreach ($k in $extra.Keys) { $o[$k] = $extra[$k] } }
  [IO.File]::WriteAllText($job.resultPath, ($o | ConvertTo-Json -Compress), (New-Object System.Text.UTF8Encoding($false)))
  L ($code + ' ' + $msg)
  try { Remove-Item -LiteralPath (Join-Path 'C:\cdp-prof\bojang\tmp' ($token + '.progress.json')) -Force -ErrorAction SilentlyContinue } catch { }
  exit
}

# ---------- 주민등록번호 → 생년월일/성별 (13자리는 여기서 버린다) ----------
$birth6 = ''
$sex = ''
if ($rrn.Length -eq 13) {
  $birth6 = $rrn.Substring(0, 6)
  $gin = $rrn.Substring(6, 1)
} elseif ($b6in.Length -eq 6 -and $gin.Length -ge 1) {
  $birth6 = $b6in
}
if ($birth6.Length -ne 6 -or $gin.Length -lt 1) { Finish 'BAD_RRN' '주민등록번호 13자리를 확인해 주세요.' $null }
if (-not $custName) { Finish 'NO_NAME' '고객 이름이 없습니다.' $null }
L ('START name=' + $custName + ' code=' + $agentCode + ' designer=' + $designerName + ' rrn13=' + $(if ($rrn.Length -eq 13) { 'yes' } else { 'no' }))

trap {
  $msg = $_.Exception.Message
  try { Finish 'WORKER_CRASH' $msg $null } catch { exit }
}

# ---------- CDP helpers ----------
function JsRun([string]$expr, [string]$match = 'kbinsure') {
  $r = Cdp-Eval $match $expr
  if (-not $r.ok) { return $null }
  return $r.value
}

function JsEl([string]$suffix, [string]$match = 'kbinsure') {
  $e = "(function(){var d=document.getElementById('mainIframe').contentDocument;var els=[].slice.call(d.querySelectorAll('[id]'));var hit=null;for(var i=0;i<els.length;i++){var id=els[i].id;if(id.slice(-" + $suffix.Length + ")==='" + $suffix + "'){hit=els[i];break;}}if(!hit)return 'NF';var r=hit.getBoundingClientRect();return JSON.stringify({x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2),w:Math.round(r.width),h:Math.round(r.height)});})()"
  $r = JsRun $e $match
  if (-not $r) { return $null }
  if ($r -eq 'NF') { return $null }
  try { return ($r | ConvertFrom-Json) } catch { return $null }
}

function ClickSuffix([string]$suffix, [string]$match = 'kbinsure') {
  $t = JsRun ("(function(){var d=document.getElementById('mainIframe').contentDocument;var els=[].slice.call(d.querySelectorAll('[id]'));for(var i=0;i<els.length;i++){if(els[i].id.slice(-" + $suffix.Length + ")==='" + $suffix + "'){try{els[i].click();return 'CLICKED';}catch(e){return 'ERR';}}}return 'NF';})()") $match
  return $t
}

function WaitSuffix([string]$suffix, [int]$timeoutSec, [string]$match = 'kbinsure') {
  $end = (Get-Date).AddSeconds($timeoutSec)
  while ((Get-Date) -lt $end) {
    if (JsEl $suffix $match) { return $true }
    Start-Sleep -Milliseconds 700
  }
  return $false
}

# 동의서출력 팝업(CU01_0109P) 안의 입력칸을 먼저 찾고, 없으면 상위 팝업(case8_Div00) 것으로 대체
function PopupField([string]$name) {
  $js = "(function(){var d=document.getElementById('mainIframe').contentDocument;var els=[].slice.call(d.querySelectorAll('[id]'));var a=null,b=null;for(var i=0;i<els.length;i++){var id=els[i].id;if(id.indexOf('POPUP_CU01_0109P')>=0&&id.slice(-" + (1 + $name.Length) + ")==='_" + $name + "'){a=els[i];}if(id.slice(-" + (20 + $name.Length) + ")==='switch1_case8_Div00_" + $name + "'){b=els[i];}}return a?a:(b?b:null);})()"
  return $js
}

function SetField([string]$name, [string]$val) {
  $v = $val.Replace('\', '\\').Replace("'", "\'")
  $e = "(function(){var d=document.getElementById('mainIframe').contentDocument;var els=[].slice.call(d.querySelectorAll('[id]'));var a=null,b=null;for(var i=0;i<els.length;i++){var id=els[i].id;if(id.indexOf('POPUP_CU01_0109P')>=0&&id.slice(-" + (1 + $name.Length) + ")==='_" + $name + "'){a=els[i];}if(id.slice(-" + (20 + $name.Length) + ")==='switch1_case8_Div00_" + $name + "'){b=els[i];}}var el=a?a:b;if(!el)return 'NF';el.focus();el.value='" + $v + "';try{el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));el.dispatchEvent(new KeyboardEvent('keyup',{bubbles:true}));}catch(e){}try{el.blur();}catch(e){}return el.value;})()"
  return JsRun $e
}

function GetField([string]$name) {
  $e = "(function(){var d=document.getElementById('mainIframe').contentDocument;var els=[].slice.call(d.querySelectorAll('[id]'));var a=null,b=null;for(var i=0;i<els.length;i++){var id=els[i].id;if(id.indexOf('POPUP_CU01_0109P')>=0&&id.slice(-" + (1 + $name.Length) + ")==='_" + $name + "'){a=els[i];}if(id.slice(-" + (20 + $name.Length) + ")==='switch1_case8_Div00_" + $name + "'){b=els[i];}}var el=a?a:b;if(!el)return 'NF';return el.value;})()"
  return JsRun $e
}

function ClickOutput() {
  $e = "(function(){var d=document.getElementById('mainIframe').contentDocument;var els=[].slice.call(d.querySelectorAll('[id]'));var a=null,b=null;for(var i=0;i<els.length;i++){var id=els[i].id;if(id.indexOf('POPUP_CU01_0109P')>=0&&/_btnCnfm00$/.test(id)){a=els[i];}if(id.slice(-24)==='switch1_case8_Div00_btnCnfm00'){b=els[i];}}var el=a?a:b;if(!el)return 'NF';try{el.click();return 'CLICKED';}catch(e){return 'ERR:'+e.message;}})()"
  return JsRun $e
}

function TabSelected() {
  $e = "(function(){var d=document.getElementById('mainIframe').contentDocument;var els=[].slice.call(d.querySelectorAll('[id]'));for(var i=0;i<els.length;i++){if(/switch1_tab_switch1_case8$/.test(els[i].id)){return els[i].className;}}return 'NF';})()"
  return JsRun $e
}

function EnsureRadio([string]$suffix) {
  $e = "(function(){var d=document.getElementById('mainIframe').contentDocument;var els=[].slice.call(d.querySelectorAll('input'));for(var i=0;i<els.length;i++){if(els[i].id.slice(-" + $suffix.Length + ")==='" + $suffix + "'){if(els[i].checked)return 'ON';try{els[i].click();}catch(e){return 'ERR';}return els[i].checked?'CLICKED_ON':'CLICKED_OFF';}}return 'NF';})()"
  return JsRun $e
}

function HandleDialog() {
  $t = Cdp-Target 'kbinsure'
  if (-not $t) { return $false }
  $res = Cdp-Call $t.webSocketDebuggerUrl 'Page.handleJavaScriptDialog' @{ accept = $true }
  if ($res.result) { return $true }
  return $false
}

function DialogText() {
  $e = "(function(){var d=document.getElementById('mainIframe').contentDocument;var ws=[].slice.call(d.querySelectorAll('[id*=POPUP_],[class*=w2window]'));for(var i=0;i<ws.length;i++){var r=ws[i].getBoundingClientRect();if(r.width>250&&r.width<900&&r.height>60&&r.height<400){var t=(ws[i].innerText||'').replace(/\s+/g,' ').trim();if(t&&t.length<200&&/(입력하세요|선택하세요|없습니다|실패|확인)/.test(t))return t;}}return '';})()"
  return JsRun $e
}

function DismissAlerts() {
  $e = "(function(){var d=document.getElementById('mainIframe').contentDocument;var ws=[].slice.call(d.querySelectorAll('[class*=w2window]'));var n=0;for(var i=0;i<ws.length;i++){var r=ws[i].getBoundingClientRect();if(r.width<150||r.height<50)continue;var bs=ws[i].querySelectorAll('input[type=button],button');for(var j=0;j<bs.length;j++){var t=(bs[j].value||bs[j].innerText||'').trim();if(t==='\uD655\uC778'){try{bs[j].click();n++;}catch(e){}break;}}}return n;})()"
  return JsRun $e
}

function FillCustomer() {
  $a = SetField 'iptCustIdno' $script:rrnHold
  Start-Sleep -Milliseconds 400
  $b = SetField 'iptCustNm' $script:custHold
  Start-Sleep -Milliseconds 400
  $id = GetField 'iptCustIdno'
  $nm = GetField 'iptCustNm'
  return @{ id = [string]$id; nm = [string]$nm; a = $a; b = $b }
}

function ClosePopup() {
  $e = "(function(){var d=document.getElementById('mainIframe').contentDocument;var els=[].slice.call(d.querySelectorAll('[id]'));for(var i=0;i<els.length;i++){if(/POPUP_CU01_0104P.*_close$/.test(els[i].id)){try{els[i].click();return 'CLOSED';}catch(e){return 'ERR';}}}return 'NF';})()"
  return JsRun $e
}

function Front() {
  $t = Cdp-Target 'kbinsure'
  if ($t) { Cdp-Call $t.webSocketDebuggerUrl 'Page.bringToFront' @{} | Out-Null }
  $sh = New-Object -ComObject WScript.Shell
  $p = Get-Process chrome -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -like '*KB*' } | Select-Object -First 1
  if ($p) { [void]$sh.AppActivate($p.Id) }
  Start-Sleep -Milliseconds 500
}

# ---------- 오즈 뷰어 PDF 저장 ----------
function Save-Oz([string]$outPath) {
  $dir = Split-Path -Parent $outPath
  if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  if (Test-Path -LiteralPath $outPath) { Remove-Item -LiteralPath $outPath -Force }

  $src = @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class W32g {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr hWndParent, EnumProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll", CharSet=CharSet.Auto)] public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
  [DllImport("user32.dll", CharSet=CharSet.Auto)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll", CharSet=CharSet.Auto)] public static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, string lParam);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
}
"@
  if (-not ('W32g' -as [type])) { Add-Type -TypeDefinition $src }

  $oz = @()
  for ($i = 0; $i -lt 40; $i++) {
    $oz = @(Get-Process ozcviewer -ErrorAction SilentlyContinue)
    if ($oz.Count -gt 0) { break }
    Start-Sleep -Milliseconds 800
  }
  if ($oz.Count -eq 0) { return @{ ok = $false; code = 'OZ_TIMEOUT'; msg = '리포트 화면이 열리지 않았습니다.' } }
  L 'OZ_STARTED'
  Start-Sleep -Milliseconds 1500
  $p = $oz[0]
  [void][W32g]::ShowWindow($p.MainWindowHandle, 3)
  [void][W32g]::SetForegroundWindow($p.MainWindowHandle)
  Start-Sleep -Milliseconds 700

  $root = [System.Windows.Automation.AutomationElement]::RootElement
  $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, '저장')

  function Find-SaveDlg {
    $all = $root.FindAll([System.Windows.Automation.TreeScope]::Children, $cond)
    foreach ($d in $all) {
      try { if ($d.Current.NativeWindowHandle -ne 0) { return $d } } catch { }
    }
    try {
      $ozEl = [System.Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
      if ($ozEl) {
        $sub = $ozEl.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)
        foreach ($d in $sub) {
          try { if ($d.Current.NativeWindowHandle -ne 0) { return $d } } catch { }
        }
      }
    } catch { }
    return $null
  }

  function Force-FG([IntPtr]$h) {
    [void][W32g]::ShowWindow($h, 3)
    $fg = [W32g]::GetForegroundWindow()
    $p1 = [uint32]0; $p2 = [uint32]0
    $t1 = [W32g]::GetWindowThreadProcessId($fg, [ref]$p1)
    $t2 = [W32g]::GetWindowThreadProcessId($h, [ref]$p2)
    if ($t1 -ne $t2) { [void][W32g]::AttachThreadInput($t1, $t2, $true) }
    [void][W32g]::BringWindowToTop($h)
    [void][W32g]::SetForegroundWindow($h)
    if ($t1 -ne $t2) { [void][W32g]::AttachThreadInput($t1, $t2, $false) }
  }

  Start-Sleep -Seconds 12
  $dlg = Find-SaveDlg
  for ($try = 0; $try -lt 12 -and (-not $dlg); $try++) {
    Force-FG $p.MainWindowHandle
    Start-Sleep -Milliseconds 400
    [System.Windows.Forms.SendKeys]::SendWait('^s')
    Start-Sleep -Milliseconds 1000
    [System.Windows.Forms.SendKeys]::SendWait('a')
    Start-Sleep -Milliseconds 1200
    for ($i = 0; $i -lt 6; $i++) {
      $dlg = Find-SaveDlg
      if ($dlg) { break }
      Start-Sleep -Milliseconds 500
    }
  }
  if (-not $dlg) {
    Get-Process ozcviewer -ErrorAction SilentlyContinue | Stop-Process -Force
    return @{ ok = $false; code = 'SAVE_DLG_MISSING'; msg = '리포트 저장 창을 찾지 못했습니다.' }
  }
  L 'SAVE_DLG_FOUND'
  $hwnd = [IntPtr]$dlg.Current.NativeWindowHandle
  $script:edits = @()
  $script:okBtn = [IntPtr]::Zero
  $cb = [W32g+EnumProc]{
    param($h, $lp)
    $cn = New-Object System.Text.StringBuilder 256
    $wt = New-Object System.Text.StringBuilder 256
    [void][W32g]::GetClassName($h, $cn, 256)
    [void][W32g]::GetWindowText($h, $wt, 256)
    if ($cn.ToString() -eq 'Edit') { $script:edits += $h }
    if ($cn.ToString() -eq 'Button' -and ($wt.ToString() -eq '확인' -or $wt.ToString() -like '저장*')) { $script:okBtn = $h }
    return $true
  }
  [void][W32g]::EnumChildWindows($hwnd, $cb, [IntPtr]::Zero)
  L ('edits=' + $script:edits.Count + ' ok=' + $script:okBtn)
  if ($script:edits.Count -eq 0 -or $script:okBtn -eq [IntPtr]::Zero) {
    Get-Process ozcviewer -ErrorAction SilentlyContinue | Stop-Process -Force
    return @{ ok = $false; code = 'SAVE_DLG_CHILD'; msg = '리포트 저장 창 입력란을 찾지 못했습니다.' }
  }
  $edit = $script:edits[$script:edits.Count - 1]
  [void][W32g]::SendMessage($edit, 0x000C, [IntPtr]::Zero, $outPath)
  Start-Sleep -Milliseconds 600
  [void][W32g]::SendMessage($script:okBtn, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero)
  $last = -1
  $stable = 0
  for ($i = 0; $i -lt 90; $i++) {
    Start-Sleep -Milliseconds 500
    if (Test-Path -LiteralPath $outPath) {
      $len = (Get-Item -LiteralPath $outPath).Length
      if ($len -eq $last -and $len -gt 10000) { $stable++ } else { $stable = 0 }
      $last = $len
      if ($stable -ge 4) { break }
    }
  }
  Get-Process ozcviewer -ErrorAction SilentlyContinue | Stop-Process -Force
  Start-Sleep -Milliseconds 800
  if (Test-Path -LiteralPath $outPath) {
    $len = (Get-Item -LiteralPath $outPath).Length
    $tail = ''
    try {
      $fs = [IO.File]::OpenRead($outPath)
      $fs.Seek([Math]::Max(0, $len - 4096), 'Begin') | Out-Null
      $buf = New-Object byte[] 4096
      $n = $fs.Read($buf, 0, 4096)
      $fs.Close()
      $tail = [Text.Encoding]::ASCII.GetString($buf, 0, $n)
    } catch { }
    if ($tail -notmatch '%%EOF') {
      return @{ ok = $false; code = 'PDF_TRUNCATED'; msg = ('PDF incomplete: ' + $len) }
    }
    if ($len -gt 10000) { return @{ ok = $true; code = 'OK'; msg = ('PDF ' + $len) } }
    return @{ ok = $false; code = 'PDF_SMALL'; msg = ('PDF too small: ' + $len) }
  }
  return @{ ok = $false; code = 'PDF_MISSING'; msg = 'PDF 저장에 실패했습니다.' }
}

# ---------- 한 차례 출력 + 서명 ----------
function EnsurePopup() {
  # 동의서출력 팝업이 닫혔으면 다시 연다 (1차 저장 뒤 2차 출력 전에 대비)
  $v = GetField 'iptEmpNo'
  if ($v -ne 'NF') { return $true }
  L 'POPUP_REOPEN'
  Front
  $t = Cdp-Target 'kbinsure'
  if (-not $t) { return $false }
  Cdp-Call $t.webSocketDebuggerUrl 'Page.reload' @{} | Out-Null
  Start-Sleep -Seconds 8
  for ($a = 0; $a -lt 2; $a++) {
    $p2 = JsEl '_lnbFrame_generatorGA1Tier_0_menuNm'
    if (-not $p2) { Start-Sleep -Seconds 2; continue }
    Cdp-ClickAt 'kbinsure' ([int]$p2.x) ([int]$p2.y) | Out-Null
    if (WaitSuffix 'switch1_case8_tabHTML' 25) { break }
  }
  ClickSuffix 'switch1_case8_tabHTML' | Out-Null
  Start-Sleep -Seconds 3
  for ($w = 0; $w -lt 15; $w++) {
    if ((GetField 'iptEmpNo') -ne 'NF') { break }
    Start-Sleep -Milliseconds 800
  }
  if ((GetField 'iptEmpNo') -eq 'NF') { return $false }
  DismissAlerts | Out-Null
  $f = FillCustomer
  L ('REOPEN_FILL idlen=' + $f.id.Length + ' nm=' + $f.nm)
  return $true
}

function DoPass([string]$code, [string]$mark, [string]$outPath) {
  DismissAlerts | Out-Null
  $now = GetField 'iptEmpNo'
  L ('CODE target=' + $code + ' current=' + $now)
  if ($now -eq 'NF') {
    if (-not (EnsurePopup)) { return @{ ok = $false; code = 'GODEUNG_POPUP'; msg = '동의서출력 화면이 닫혀 다시 열지 못했습니다.' } }
    $now = GetField 'iptEmpNo'
    L ('CODE after_reopen=' + $now)
  }
  if ($now -ne $code) {
    $set = SetField 'iptEmpNo' $code
    Start-Sleep -Milliseconds 900
    $now = GetField 'iptEmpNo'
    L ('CODE set=' + $set + ' now=' + $now)
    if ($now -ne $code) {
      Start-Sleep -Milliseconds 900
      SetField 'iptEmpNo' $code | Out-Null
      $now = GetField 'iptEmpNo'
      L ('CODE_RETRY now=' + $now)
    }
    if ($now -ne $code) { return @{ ok = $false; code = 'CODE_NOT_SET'; msg = ('취급자코드를 ' + $code + ' 로 바꾸지 못했습니다.') } }
    # 코드를 바꾸면 고객 인적사항이 초기화되므로 다시 채운다
    Start-Sleep -Milliseconds 700
    DismissAlerts | Out-Null
    $f2 = FillCustomer
    L ('REFILL idlen=' + $f2.id.Length + ' nm=' + $f2.nm)
    if ($f2.id.Length -lt 13 -or -not $f2.nm) {
      Start-Sleep -Milliseconds 800
      $f2 = FillCustomer
      L ('REFILL2 idlen=' + $f2.id.Length + ' nm=' + $f2.nm)
    }
  }
  DismissAlerts | Out-Null

  Progress 'godeung_doc' ''
  $c = ClickOutput
  L ('OUTPUT_CLICK ' + $c)
  Start-Sleep -Seconds 2
  HandleDialog | Out-Null
  $ozn = 0
  for ($w = 0; $w -lt 20; $w++) {
    $ozn = @(Get-Process ozcviewer -ErrorAction SilentlyContinue).Count
    if ($ozn -gt 0) { break }
    Start-Sleep -Milliseconds 800
  }
  if ($ozn -eq 0) {
    $txt = JsRun "(function(){var d=document.getElementById('mainIframe').contentDocument;var t=(d.body?d.body.innerText:'');return t.slice(0,3000);})()"
    Start-Sleep -Milliseconds 500
    $txt2 = JsRun "(function(){var d=document.getElementById('mainIframe').contentDocument;var ws=[].slice.call(d.querySelectorAll('[class*=w2window]'));var o='';for(var i=0;i<ws.length;i++){var r=ws[i].getBoundingClientRect();if(r.width>200&&r.height>80)o+=(ws[i].innerText||'')+' ';}return o.slice(0,1500);})()"
    $all = [string]$txt + ' ' + [string]$txt2
    if ($all -match '서면 동의를 받은 고객|이미 서면 동의|2개월 이후 동의서') {
      return @{ ok = $false; code = 'ALREADY_CONSENTED'; msg = '이미 서면 동의를 받은 고객이므로 동의서를 출력하실 수 없습니다.(2개월 이후 동의서 출력가능)' }
    }
    if ($all -match '정상적으로 수행되지 않았습니다') {
      return @{ ok = $false; code = 'BAD_AGENT_CODE'; msg = ('취급자코드 ' + $code + ' 로는 서류를 만들지 못했습니다. KB 전산에 등록된 코드인지 확인해 주세요.') }
    }
    if ($all -match '식별정보가 존재하지 않') {
      return @{ ok = $false; code = 'CUST_IDENT'; msg = '고객 주민등록번호를 KB 전산에서 확인하지 못했습니다. 번호를 다시 확인해 주세요.' }
    }
    if ($all -match '고객명을 입력') {
      return @{ ok = $false; code = 'FILL_LOST'; msg = '고객 인적사항이 입력되지 않았습니다. 다시 시도해 주세요.' }
    }
    return @{ ok = $false; code = 'OZ_TIMEOUT'; msg = '리포트 화면이 열리지 않았습니다.' }
  }
  $res = Save-Oz $outPath
  if (-not $res.ok) {
    $dt = DialogText
    if ($dt) { L ('DLG ' + $dt) }
    return $res
  }
  L $res.msg
  Progress 'godeung_sign' ''
  $signed = $false
  $pages = 0
  $py = 'C:\Users\soomo\AppData\Local\Programs\Python\Python312\python.exe'
  if (-not (Test-Path -LiteralPath $py)) { $py = 'python' }
  $signer = 'C:\cdp-prof\bojang\sign_pdf.py'
  if (Test-Path -LiteralPath $signer) {
    $so = 'C:\cdp-prof\bojang\_sign_out.txt'
    $se = 'C:\cdp-prof\bojang\_sign_err.txt'
    Remove-Item -LiteralPath $so, $se -Force -ErrorAction SilentlyContinue
    $pr = Start-Process -FilePath $py -ArgumentList @($signer, $outPath, $custName, '--mark', $mark) -NoNewWindow -Wait -PassThru -RedirectStandardOutput $so -RedirectStandardError $se
    $sig = ''
    if (Test-Path -LiteralPath $so) { $sig += (Get-Content -LiteralPath $so -Raw) }
    if (Test-Path -LiteralPath $se) { $sig += (Get-Content -LiteralPath $se -Raw) }
    $sig = (($sig | Out-String).Trim()) -replace "`r?`n", ' | '
    L ('SIGN ' + $sig)
    if ($sig -match 'SIGNED') { $signed = $true }
    $m2 = [regex]::Match($sig, 'pages=(\d+)')
    if ($m2.Success) { $pages = [int]$m2.Groups[1].Value }
    Remove-Item -LiteralPath $so, $se -Force -ErrorAction SilentlyContinue
  } else { L 'SIGN_NO_SCRIPT' }
  $size = 0
  if (Test-Path -LiteralPath $outPath) { $size = (Get-Item -LiteralPath $outPath).Length }
  return @{ ok = $true; code = 'OK'; msg = ('PDF ' + $size); pdf = $outPath; path = $outPath; pages = $pages; signed = $signed; mark = $mark; bytes = $size }
}

# ---------- 0. 정리 ----------
Get-Process ozcviewer -ErrorAction SilentlyContinue | Stop-Process -Force
Front
$t = Cdp-Target 'kbinsure'
if (-not $t) { Finish 'NO_KB_TAB' '조회 화면을 찾지 못했습니다.' $null }
try { Cdp-Call $t.webSocketDebuggerUrl 'Page.handleJavaScriptDialog' @{ accept = $true } | Out-Null } catch { }
Progress 'godeung_kb' ''
L 'RELOAD_START'
Cdp-Call $t.webSocketDebuggerUrl 'Page.reload' @{} | Out-Null
Start-Sleep -Seconds 9
L 'RELOAD_DONE'

# ---------- 1. 고객동의 메뉴 → 동의서출력 팝업 ----------
$menu = '_lnbFrame_generatorGA1Tier_0_menuNm'
$opened = $false
for ($a = 0; $a -lt 3; $a++) {
  L ('MENU_TRY ' + $a)
  if (-not (WaitSuffix $menu 30)) { Start-Sleep -Seconds 3; continue }
  $p = JsEl $menu
  if ($p) { Cdp-ClickAt 'kbinsure' ([int]$p.x) ([int]$p.y) | Out-Null }
  if (WaitSuffix 'switch1_case8_tabHTML' 25) { $opened = $true; break }
  Start-Sleep -Seconds 2
}
if (-not $opened) { Finish 'GODEUNG_MENU' '고객동의(동의서출력) 화면을 열지 못했습니다.' $null }
L 'POPUP_OK'
Progress 'godeung_doc' ''
Start-Sleep -Seconds 2

# ---------- 2. 동의서출력 탭 선택 ----------
for ($b = 0; $b -lt 3; $b++) {
  $sel = TabSelected
  if ($sel -match 'selected|active') { break }
  ClickSuffix 'switch1_case8_tabHTML' | Out-Null
  Start-Sleep -Seconds 2
}
L ('TAB ' + $sel)

# 동의서 종류·인적사항 방식은 기본값(가입설계 스캔/팩스 통합 · 입력 · 단독입력)을 그대로 쓴다.
# 라디오를 건드리면 폼이 초기화되어 '식별정보가 존재하지 않습니다' 오류가 나므로 상태만 기록한다.
$opts = JsRun "(function(){var d=document.getElementById('mainIframe').contentDocument;var els=[].slice.call(d.querySelectorAll('input'));var o=[];for(var i=0;i<els.length;i++){var id=els[i].id;if(/switch1_case8_Div00_(chkAgre2|rdoCfcd2?|chkAgre2Radio)_input_/.test(id)){o.push(id.replace(/^.*_switch1_case8_Div00_/,'')+'='+els[i].checked);}}return o.join(',');})()"
L ('OPTS ' + $opts)

# 출력 팝업(스캔용)이 열릴 때까지
$hasPopup = $false
for ($w = 0; $w -lt 20; $w++) {
  $v = GetField 'iptEmpNo'
  if ($v -ne 'NF' -and $v) { $hasPopup = $true; break }
  Start-Sleep -Milliseconds 800
}
L ('POPUP_FIELD ' + $hasPopup)
if (-not $hasPopup) { Finish 'GODEUNG_POPUP' '동의서출력 입력 화면을 찾지 못했습니다.' $null }

# ---------- 3. 고객명 / 주민등록번호 ----------
$script:rrnHold = $rrn
$script:custHold = $custName
if (-not $Preflight) {
  DismissAlerts | Out-Null
  $f1 = FillCustomer
  L ('FILL idlen=' + $f1.id.Length + ' nm=' + $f1.nm)
  if ($f1.id.Length -lt 13 -or -not $f1.nm) {
    Start-Sleep -Milliseconds 600
    $f1 = FillCustomer
    L ('FILL2 idlen=' + $f1.id.Length + ' nm=' + $f1.nm)
  }
  $rrn = $null
} else {
  L 'PREFLIGHT inputs=ok'
}

$stamp = (Get-Date).ToString('yyyyMMdd')
$safe = ($custName -replace '[\\/:*?"<>|]', '_')
$passes = @()
$custMark = ''
if ($custName.Length -ge 1) { $custMark = $custName.Substring(0,1) }
if (-not $custMark) { $custMark = '박' }
$passes += @{ code = '4523312'; mark = $custMark }
if ($agentCode -ne '4523312') {
  $passes += @{ code = $agentCode; mark = $custMark }
}
if ($Preflight) { $passes = @($passes[0]) }

$results = @()
foreach ($ps in $passes) {
  $out = Join-Path $outDir ($stamp + '_' + $safe + '_' + $ps.code + '.pdf')
  $r = DoPass $ps.code $ps.mark $out
  $results += $r
  L ('PASS ' + $ps.code + ' -> ' + $r.code + ' ' + $r.msg)
  if (-not $r.ok) {
    # 실패하면 남은 단계는 진행하지 않는다
    $extra = @{ pdf = $out; fax = 'not_sent'; passes = $passes.Count }
    if ($results.Count -gt 1 -and $results[0].ok) { $extra['pdfFirst'] = $results[0].pdf }
    Finish $r.code $r.msg $extra
  }
  Start-Sleep -Seconds 1
}

# ---------- 팩스 (설정이 켜져 있을 때만) ----------
$faxState = 'pending'
if ([bool]$job.faxEnabled) {
  Progress 'godeung_fax' ''
  $faxScript = 'C:\cdp-prof\bojang\hanafax_send.ps1'
  $faxTo = [string]$job.faxTo
  if (-not $faxTo) { $faxTo = '05051364978' }
  if (-not (Test-Path -LiteralPath $faxScript)) {
    Finish 'FAX_NO_SCRIPT' '하나팩스 발송 스크립트를 찾지 못했습니다.' @{ pdf = $results[0].pdf; fax = 'error'; passes = $results.Count }
  }
  $faxResults = @()
  for ($fi = 0; $fi -lt $results.Count; $fi++) {
    $frPdf = $results[$fi].pdf
    $frOut = Join-Path 'C:\cdp-prof\bojang\tmp' ($token + '_fax_' + $fi + '.json')
    if (Test-Path -LiteralPath $frOut) { Remove-Item -LiteralPath $frOut -Force -ErrorAction SilentlyContinue }
    L ('FAX_SEND ' + ($fi + 1) + '/' + $results.Count + ' file=' + (Split-Path $frPdf -Leaf) + ' to=' + $faxTo)
    & powershell -NoProfile -ExecutionPolicy Bypass -File $faxScript -File $frPdf -To $faxTo -ResultFile $frOut | Out-Null
    $frJson = $null
    if (Test-Path -LiteralPath $frOut) {
      try { $frJson = [IO.File]::ReadAllText($frOut, [Text.Encoding]::UTF8) | ConvertFrom-Json } catch { }
    }
    if (-not $frJson -or -not [bool]$frJson.ok) {
      $fCode = if ($frJson -and $frJson.code) { [string]$frJson.code } else { 'FAX_SEND_FAIL' }
      $fMsg = if ($frJson -and $frJson.msg) { [string]$frJson.msg } else { '하나팩스 발송에 실패했습니다.' }
      L ('FAX_ERR ' + $fCode + ' ' + $fMsg)
      Finish $fCode $fMsg @{ pdf = $results[0].pdf; fax = 'failed'; passes = $results.Count }
    }
    $faxResults += $frJson
    if ($fi -lt ($results.Count - 1)) { Start-Sleep -Seconds 2 }
  }
  $faxState = 'sent'
}
L ('FAX ' + $faxState)

ClosePopup | Out-Null
Get-Process ozcviewer -ErrorAction SilentlyContinue | Stop-Process -Force
$t3 = Cdp-Target 'kbinsure'
if ($t3) { Cdp-Call $t3.webSocketDebuggerUrl 'Page.reload' @{} | Out-Null }
Start-Sleep -Seconds 2

$first = $results[0]
$extra = @{ pdf = $first.pdf; pages = $first.pages; signed = $first.signed; fax = $faxState; bytes = $first.bytes; passes = $results.Count }
if ($results.Count -gt 1) {
  $extra['pdf2'] = $results[1].pdf
  $extra['signed2'] = $results[1].signed
  $extra['bytes2'] = $results[1].bytes
  $extra['agentCode'] = $passes[1].code
  $extra['mark2'] = $passes[1].mark
}
if ($faxState -eq 'sent') { $faxTxt = '전송 완료' } elseif ($faxState -eq 'pending') { $faxTxt = '전송 중' } else { $faxTxt = ('확인 필요(' + $faxState + ')') }
Finish 'OK' ('고등 서류 준비 완료 · 팩스 ' + $faxTxt + ' · 서명 ' + $(if ($results[0].signed) { '완료' } else { '확인 필요' })) $extra
