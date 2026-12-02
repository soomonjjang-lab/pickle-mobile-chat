param([string]$JobFile)

$ErrorActionPreference = 'Continue'
. C:\cdp-prof\pickle_cdp.ps1
Add-Type -AssemblyName System.Windows.Forms, UIAutomationClient, UIAutomationTypes

$job = Get-Content -LiteralPath $JobFile -Raw -Encoding UTF8 | ConvertFrom-Json
$target = [string]$job.pdf
$visible = [string]$job.visibleCopy
$logPath = 'C:\cdp-prof\bojang\worker.log'

# ---------- 고객 정보: 표준입력(stdin)에서만 받는다 (파일·로그에 남기지 않음) ----------
$custName = ''
$rrn = ''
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
  $line = (Get-Date).ToString('HH:mm:ss') + ' [' + $job.token.Substring(0, [Math]::Min(8, $job.token.Length)) + '] ' + $m
  Add-Content -LiteralPath $logPath -Value $line -Encoding UTF8
}

function Finish($code, $msg) {
  $o = @{ ok = ($code -eq 'OK'); code = $code; msg = $msg; pdf = $target }
  $json = $o | ConvertTo-Json -Compress
  [IO.File]::WriteAllText($job.resultPath, $json, (New-Object System.Text.UTF8Encoding($false)))
  L ($code + ' ' + $msg)
  exit
}

# ---------- 주민등록번호에서 조회에 쓸 최소 정보만 뽑는다 ----------
$birth6 = ''
$sex = ''          # '남' / '여'
$year4 = 0
# 13자리를 받으면 여기서 생년월일/성별만 남기고 버린다.
# 신규고객 반영 확인 뒤 자동 실행될 때는 13자리 없이 생년월일 6자리(b)·성별(g)만 받는다.
$gg = ''
if ($rrn.Length -eq 13) {
  $birth6 = $rrn.Substring(0, 6)
  $gg = $rrn.Substring(6, 1)
} elseif ($b6in.Length -eq 6 -and $gin.Length -ge 1) {
  $birth6 = $b6in
  $gg = $gin
}
if ($birth6.Length -eq 6 -and $gg.Length -ge 1) {
  if ('13579'.Contains($gg)) { $sex = '남' } else { $sex = '여' }
  $yy = [int]$birth6.Substring(0, 2)
  $century = 1900
  if ('34'.Contains($gg) -or '78'.Contains($gg)) { $century = 2000 }
  elseif ('90'.Contains($gg)) { $century = 1800 }
  $year4 = $century + $yy
} else {
  Finish 'BAD_RRN' '주민등록번호 13자리를 확인해 주세요.'
}
$rrn = $null
$gg = $null

if (-not $custName) { Finish 'NO_NAME' '고객 이름이 없습니다.' }

L ('START name=' + $custName + ' rrn13=yes')

# ---------- JS helpers ----------
function JsEl([string]$suffix, [string]$match = 'kbinsure') {
  $e = "(function(){var d=document.getElementById('mainIframe').contentDocument;var els=[].slice.call(d.querySelectorAll('[id]'));var el=null;for(var i=0;i<els.length;i++){var id=els[i].id;if(id.slice(-" + $suffix.Length + ")==='" + $suffix + "'){var r=els[i].getBoundingClientRect();if(r.width>0&&r.height>0){el=els[i];break;}}}if(!el)return 'NF';var r=el.getBoundingClientRect();return JSON.stringify({x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2),w:Math.round(r.width),h:Math.round(r.height)});})()"
  $r = Cdp-Eval $match $e
  if (-not $r.ok) { return $null }
  if ($r.value -eq 'NF' -or $null -eq $r.value) { return $null }
  try { return ($r.value | ConvertFrom-Json) } catch { return $null }
}

function ClickSuffix([string]$suffix, [string]$match = 'kbinsure') {
  $p = JsEl $suffix $match
  if (-not $p) { return $false }
  Cdp-ClickAt $match ([int]$p.x) ([int]$p.y) | Out-Null
  return $true
}

function FocusSuffix([string]$suffix, [string]$match = 'kbinsure') {
  $e = "(function(){var d=document.getElementById('mainIframe').contentDocument;var els=[].slice.call(d.querySelectorAll('[id]'));for(var i=0;i<els.length;i++){var id=els[i].id;if(id.slice(-" + $suffix.Length + ")==='" + $suffix + "'){var el=els[i];try{el.focus();el.click();}catch(e){}var a=d.activeElement;return (a&&a.id&&a.id.slice(-" + $suffix.Length + ")==='" + $suffix + "')?'FOCUSED':'NOFOCUS';}}return 'NF';})()"
  $r = Cdp-Eval $match $e
  if (-not $r.ok) { return 'ERR' }
  return $r.value
}

function DismissAlert([string]$match = 'kbinsure') {
  $e = "(function(){var d=document.getElementById('mainIframe').contentDocument;var btns=[].slice.call(d.querySelectorAll('a,input'));for(var i=0;i<btns.length;i++){var t=(btns[i].innerText||btns[i].value||'').trim();if(t==='확인'){var r=btns[i].getBoundingClientRect();if(r.width>0&&r.top>300&&r.top<800){return JSON.stringify({x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)});}}}return '';})()"
  $r = Cdp-Eval $match $e
  if ($r.ok -and $r.value) {
    $o = $r.value | ConvertFrom-Json
    Cdp-ClickAt $match ([int]$o.x) ([int]$o.y) | Out-Null
    Start-Sleep -Milliseconds 400
    return $true
  }
  return $false
}

function ClearAndType([string]$match, [string]$text) {
  $t = Cdp-Target $match
  Cdp-Call $t.webSocketDebuggerUrl 'Input.dispatchKeyEvent' @{ type = 'keyDown'; modifiers = 2; key = 'a'; code = 'KeyA'; windowsVirtualKeyCode = 65; nativeVirtualKeyCode = 65 } | Out-Null
  Cdp-Call $t.webSocketDebuggerUrl 'Input.dispatchKeyEvent' @{ type = 'keyUp'; modifiers = 2; key = 'a'; code = 'KeyA'; windowsVirtualKeyCode = 65; nativeVirtualKeyCode = 65 } | Out-Null
  Start-Sleep -Milliseconds 150
  Cdp-Call $t.webSocketDebuggerUrl 'Input.dispatchKeyEvent' @{ type = 'rawKeyDown'; key = 'Delete'; code = 'Delete'; windowsVirtualKeyCode = 46; nativeVirtualKeyCode = 46 } | Out-Null
  Cdp-Call $t.webSocketDebuggerUrl 'Input.dispatchKeyEvent' @{ type = 'keyUp'; key = 'Delete'; code = 'Delete'; windowsVirtualKeyCode = 46; nativeVirtualKeyCode = 46 } | Out-Null
  Start-Sleep -Milliseconds 150
  Cdp-TypeText $match $text | Out-Null
}

function DialogText([string]$match = 'kbinsure') {
  $e = "(function(){var d=document.getElementById('mainIframe').contentDocument;var ws=[].slice.call(d.querySelectorAll('[id*=POPUP_],[class*=w2window]'));for(var i=0;i<ws.length;i++){var r=ws[i].getBoundingClientRect();if(r.width>250&&r.width<900&&r.height>60&&r.height<400){var t=(ws[i].innerText||'').replace(/\s+/g,' ').trim();if(t&&t.length<200&&/(입력하세요|선택하세요|없습니다|실패)/.test(t))return t;}}return '';})()"
  $r = Cdp-Eval $match $e
  if ($r.ok -and $r.value) { return $r.value }
  return ''
}

function ActivateAnalysisTab([string]$match = 'kbinsure') {
  $e = "(function(){var d=document.getElementById('mainIframe').contentDocument;var els=[].slice.call(d.querySelectorAll('[id*=tabHTML]'));var best=null;for(var i=0;i<els.length;i++){var t=(els[i].innerText||'').replace(/\s+/g,' ').trim();var r=els[i].getBoundingClientRect();if(r.width<=0||r.height<=0)continue;if(t.indexOf('스마트보장분석')>=0){best=els[i];break;}if(t.indexOf('보장분석')>=0&&t.indexOf('차세대')<0&&r.top<260){best=els[i];}}if(!best)return 'NF';best.click();var r2=best.getBoundingClientRect();return JSON.stringify({x:Math.round(r2.left+r2.width/2),y:Math.round(r2.top+r2.height/2)});})()"
  $r = Cdp-Eval $match $e
  if ($r.ok -and $r.value -and $r.value -ne 'NF') {
    $o = $r.value | ConvertFrom-Json
    Cdp-ClickAt $match ([int]$o.x) ([int]$o.y) | Out-Null
    return $true
  }
  return $false
}

function WaitSuffix([string]$suffix, [int]$timeoutSec, [string]$match = 'kbinsure') {
  $end = (Get-Date).AddSeconds($timeoutSec)
  while ((Get-Date) -lt $end) {
    if (JsEl $suffix $match) { return $true }
    Start-Sleep -Milliseconds 700
  }
  return $false
}

trap {
  $msg = $_.Exception.Message
  try { Finish 'WORKER_CRASH' $msg } catch { exit }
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

function ClickText([string]$pat, [string]$match = 'kbinsure') {
  # 팝업 안에서 정규식에 맞는 짧은 텍스트(탭·버튼)를 찾아 클릭한다. 찾으면 그 텍스트를 돌려준다.
  $e = '(function(){var d=document.getElementById("mainIframe").contentDocument;var re=new RegExp($PAT$);var els=[].slice.call(d.querySelectorAll("a,li,button,span,div,label,input"));for(var i=0;i<els.length;i++){var e=els[i];var t=(e.innerText||e.value||"").replace(/\s+/g," ").trim();if(!t||t.length>24)continue;if(!re.test(t))continue;var r=e.getBoundingClientRect();if(r.width<=0||r.height<=0)continue;if(r.top<0||r.top>1400)continue;return JSON.stringify({x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2),t:t});}return "";})()'
  $e = $e.Replace('$PAT$', ("'" + $pat + "'"))
  $r = Cdp-Eval $match $e
  if ($r.ok -and $r.value) {
    $o = $r.value | ConvertFrom-Json
    Cdp-ClickAt $match ([int]$o.x) ([int]$o.y) | Out-Null
    return [string]$o.t
  }
  return ''
}

function ClickStartRow([string]$nm) {
  # '보장분석시작하기' 팝업(최근 가입설계 동의 고객)에서 이름이 일치하는 행의 [시작하기] 버튼을 누른다.
  # (기존 ClickText '시작' 은 상단의 '보장분석 시작하기' 버튼을 먼저 집어 팝업에서 헤맸다)
  $e = '(function(){var d=document.getElementById("mainIframe").contentDocument;var g=d.querySelector("[id*=grd_smtGranHistInfo_body_tbody]");if(!g)return "";var trs=g.querySelectorAll("tr");var want=$W$;for(var i=0;i<trs.length;i++){var t=(trs[i].innerText||"").replace(/\s+/g," ").trim();if(want&&t.indexOf(want)<0)continue;var b=trs[i].querySelector("button");var el=b?b:trs[i];var r=el.getBoundingClientRect();if(r.width<=0||r.height<=0)continue;return JSON.stringify({x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2),t:t});}return "";})()'
  $e = $e.Replace('$W$', ("'" + $nm + "'"))
  $r = Cdp-Eval 'kbinsure' $e
  if ($r.ok -and $r.value) {
    $o = $r.value | ConvertFrom-Json
    $xs = @($o.x); $ys = @($o.y)
    $cx = [int]$xs[0]; $cy = [int]$ys[0]
    L ('START_BTN ' + [string]$xs[0] + ',' + [string]$ys[0])
    Cdp-ClickAt 'kbinsure' $cx $cy | Out-Null
    return [string]$o.t
  }
  L 'START_BTN none'
  return ''
}

function Select-GaSeolRow([string]$nm) {
  # 가설동의순 목록에서 이름이 일치하는 행의 [고객명] 칸을 눌러 행을 선택한다(선택해야 신규분석 버튼이 뜬다).
  $e = '(function(){var d=document.getElementById("mainIframe").contentDocument;var trs=[].slice.call(d.querySelectorAll("tr[trindex]"));var want=$W$;for(var i=0;i<trs.length;i++){var t=(trs[i].innerText||"").replace(/\s+/g," ").trim();if(want&&t.indexOf(want)<0)continue;var r=trs[i].getBoundingClientRect();if(r.width<50||r.height<20)continue;var tds=[].slice.call(trs[i].querySelectorAll("td"));if(tds.length<3)continue;var rr=tds[1].getBoundingClientRect();return JSON.stringify({x:Math.round(rr.left+rr.width/2),y:Math.round(rr.top+rr.height/2),t:t.substring(0,30)});}return "";})()'
  $e = $e.Replace('$W$', ("'" + $nm + "'"))
  $r = Cdp-Eval 'kbinsure' $e
  if ($r.ok -and $r.value) {
    $o = $r.value | ConvertFrom-Json
    $xs = @($o.x); $ys = @($o.y)
    Cdp-ClickAt 'kbinsure' ([int]$xs[0]) ([int]$ys[0]) | Out-Null
    return [string]$o.t
  }
  return ''
}

function Click-NewAnls() {
  # 선택된 행에 뜨는 [신규분석](input id=*btn_newAnls)만 누른다. '보장분석 시작하기'(btn_mdstStart)는 절대 누르지 않는다.
  $e = '(function(){var d=document.getElementById("mainIframe").contentDocument;var els=[].slice.call(d.querySelectorAll("input"));for(var i=0;i<els.length;i++){var e=els[i];if((e.id||"").indexOf("btn_newAnls")>=0){var r=e.getBoundingClientRect();if(r.width<=0||r.height<=0)continue;var cx=Math.round(r.left+r.width/2),cy=Math.round(r.top+r.height/2);var u=d.elementFromPoint(cx,cy);return JSON.stringify({x:cx,y:cy,under:(u?(u.value||u.innerText||""):"").substring(0,12)});}}return "";})()'
  $r = Cdp-Eval 'kbinsure' $e
  if ($r.ok -and $r.value) {
    $o = $r.value | ConvertFrom-Json
    $xs = @($o.x); $ys = @($o.y)
    L ('NEWANLS_BTN ' + [string]$xs[0] + ',' + [string]$ys[0])
    Cdp-ClickAt 'kbinsure' ([int]$xs[0]) ([int]$ys[0]) | Out-Null
    return ([string]$o.under)
  }
  L 'NEWANLS_BTN none'
  return ''
}

function Front([string]$match = 'kbinsure') {
  $t = Cdp-Target $match
  if ($t) { Cdp-Call $t.webSocketDebuggerUrl 'Page.bringToFront' @{} | Out-Null }
  $sh = New-Object -ComObject WScript.Shell
  [void]$sh.AppActivate('KB스마트비서')
  Start-Sleep -Milliseconds 300
}

# ---------- save oz viewer as PDF ----------
function Save-Oz([string]$outPath) {
  $dir = Split-Path -Parent $outPath
  if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  if (Test-Path -LiteralPath $outPath) { Remove-Item -LiteralPath $outPath -Force }

  $src = @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class W32b {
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
  if (-not ('W32b' -as [type])) { Add-Type -TypeDefinition $src }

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
  [void][W32b]::ShowWindow($p.MainWindowHandle, 3)
  [void][W32b]::SetForegroundWindow($p.MainWindowHandle)
  Start-Sleep -Milliseconds 700

  $root = [System.Windows.Automation.AutomationElement]::RootElement
  $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, '저장')

  function Find-SaveDlg {
    $all = $root.FindAll([System.Windows.Automation.TreeScope]::Children, $cond)
    foreach ($d in $all) {
      try {
        if ($d.Current.NativeWindowHandle -ne 0) { return $d }
      } catch { }
    }
    try {
      $ozEl = [System.Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
      if ($ozEl) {
        $sub = $ozEl.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)
        foreach ($d in $sub) {
          try {
            if ($d.Current.NativeWindowHandle -ne 0) { return $d }
          } catch { }
        }
      }
    } catch { }
    return $null
  }

  function Force-FG([IntPtr]$h) {
    [void][W32b]::ShowWindow($h, 3)
    $fg = [W32b]::GetForegroundWindow()
    $p1 = [uint32]0; $p2 = [uint32]0
    $t1 = [W32b]::GetWindowThreadProcessId($fg, [ref]$p1)
    $t2 = [W32b]::GetWindowThreadProcessId($h, [ref]$p2)
    if ($t1 -ne $t2) { [void][W32b]::AttachThreadInput($t1, $t2, $true) }
    [void][W32b]::BringWindowToTop($h)
    [void][W32b]::SetForegroundWindow($h)
    if ($t1 -ne $t2) { [void][W32b]::AttachThreadInput($t1, $t2, $false) }
  }

  Start-Sleep -Seconds 15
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
    $names = @()
    $kids = $root.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)
    foreach ($k in $kids) { try { $names += ($k.Current.Name + '/' + $k.Current.ControlType.ProgrammaticName) } catch { } }
    L ('WINDOWS: ' + ($names -join ' | '))
    Get-Process ozcviewer -ErrorAction SilentlyContinue | Stop-Process -Force
    return @{ ok = $false; code = 'SAVE_DLG_MISSING'; msg = '리포트 저장 창을 찾지 못했습니다.' }
  }
  L 'SAVE_DLG_FOUND'
  $hwnd = [IntPtr]$dlg.Current.NativeWindowHandle
  $script:edits = @()
  $script:okBtn = [IntPtr]::Zero
  $cb = [W32b+EnumProc]{
    param($h, $lp)
    $cn = New-Object System.Text.StringBuilder 256
    $wt = New-Object System.Text.StringBuilder 256
    [void][W32b]::GetClassName($h, $cn, 256)
    [void][W32b]::GetWindowText($h, $wt, 256)
    if ($cn.ToString() -eq 'Edit') { $script:edits += $h }
    if ($cn.ToString() -eq 'Button' -and $wt.ToString() -eq '확인') { $script:okBtn = $h }
    return $true
  }
  [void][W32b]::EnumChildWindows($hwnd, $cb, [IntPtr]::Zero)
  L ('edits=' + $script:edits.Count + ' ok=' + $script:okBtn)
  if ($script:edits.Count -eq 0 -or $script:okBtn -eq [IntPtr]::Zero) {
    Get-Process ozcviewer -ErrorAction SilentlyContinue | Stop-Process -Force
    return @{ ok = $false; code = 'SAVE_DLG_CHILD'; msg = '리포트 저장 창 입력란을 찾지 못했습니다.' }
  }
  $edit = $script:edits[$script:edits.Count - 1]
  [void][W32b]::SendMessage($edit, 0x000C, [IntPtr]::Zero, $outPath)
  Start-Sleep -Milliseconds 600
  [void][W32b]::SendMessage($script:okBtn, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero)
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 700
    if (Test-Path -LiteralPath $outPath) { break }
  }
  Start-Sleep -Milliseconds 800
  Get-Process ozcviewer -ErrorAction SilentlyContinue | Stop-Process -Force
  Start-Sleep -Milliseconds 600
  if (Test-Path -LiteralPath $outPath) {
    $len = (Get-Item -LiteralPath $outPath).Length
    if ($len -gt 10000) { return @{ ok = $true; code = 'OK'; msg = ('PDF ' + $len) } }
    return @{ ok = $false; code = 'PDF_SMALL'; msg = ('PDF too small: ' + $len) }
  }
  return @{ ok = $false; code = 'PDF_MISSING'; msg = 'PDF 저장에 실패했습니다.' }
}

# ---------- 동명이인 판별: 이름으로 조회하고 주민등록번호(앞6+성별)로 행을 고른다 ----------
function Match-Row($row) {
  # KB 등록고객 목록의 [고객명][생년월일(YYMMDD)][나이][성별] 칸과 입력 주민번호를 정확히 대조한다.
  # '최근 가입설계 동의 고객' 목록은 '이름(700707-2******)' 형태라 주민번호 패턴으로 먼저 맞춘다.
  try {
    $m0 = [regex]::Match([string]$row.t, '\((\d{6})-?([1-8])')
    if ($m0.Success) {
      $b0 = $m0.Groups[1].Value
      $g0 = [int]$m0.Groups[2].Value
      $s0 = '여'
      if ('13579'.Contains([string]$g0)) { $s0 = '남' }
      return @{ ok = ($b0 -eq $birth6 -and $s0 -eq $sex); birth = $b0; sex = $true }
    }
  } catch { }
  $birth = ''
  $rowSex = ''
  try {
    if ($row.cells -and $row.cells.Count -ge 3) {
      $birth = ([string]$row.cells[2]) -replace '[^0-9]', ''
      if ($row.cells.Count -ge 5) { $rowSex = ([string]$row.cells[4]).Trim() }
    }
  } catch { }
  if ($birth.Length -ne 6) {
    $d = ([string]$row.t) -replace '[^0-9]', ''
    if ($d.Contains($birth6)) { $birth = $birth6 }
  }
  $okBirth = ($birth -eq $birth6)
  $okSex = $true
  if ($rowSex -match '남|여') { $okSex = ($rowSex -eq $sex) }
  return @{ ok = ($okBirth -and $okSex); birth = $birth; sex = ($rowSex -match '남|여') }
}

function Score-Row([string]$text) {
  $d = ($text -replace '[^0-9]', '')
  $birthOk = $d.Contains($birth6)
  $sexOk = $false
  if ($text -match '(남|여)') { $sexOk = ($text -match $sex) }
  $yearOk = $false
  if ($year4 -gt 0 -and $d.Contains([string]$year4)) { $yearOk = $true }
  $ageOk = $false
  $age = (Get-Date).Year - $year4
  foreach ($a in @($age, ($age - 1))) {
    if ($text -match ('(^|[^0-9])' + $a + '([^0-9]|$)')) { $ageOk = $true }
  }
  $score = 0
  if ($birthOk) { $score += 4 }
  if ($sexOk) { $score += 3 }
  if ($yearOk) { $score += 2 }
  if ($ageOk) { $score += 1 }
  return @{ score = $score; birth = $birthOk; sex = $sexOk; year = $yearOk }
}

# ---------- 0. clean previous state ----------
Get-Process ozcviewer -ErrorAction SilentlyContinue | Stop-Process -Force
Front 'kbinsure'
$t = Cdp-Target 'kbinsure'
if (-not $t) { Finish 'NO_KB_TAB' '조회 화면을 찾지 못했습니다.' }

# ---------- 1. 보장분석 화면 확보 ----------
function Open-BojangScreen {
  if (WaitSuffix 'btn_mdstStart' 3) { return $true }
  for ($a2 = 0; $a2 -lt 3; $a2++) {
    if (-not (WaitSuffix '_lnbFrame_generatorGA1Tier_5_menuNm' 30)) { return $false }
    ClickSuffix '_lnbFrame_generatorGA1Tier_5_menuNm' | Out-Null
    if (WaitSuffix 'btn_mdstStart' 45) { return $true }
  }
  return $false
}

# 깨끗한 상태에서 시작 (팝업 잔여물 정리)
$t = Cdp-Target 'kbinsure'
if ($t) { Cdp-Call $t.webSocketDebuggerUrl 'Page.reload' @{} | Out-Null }
Start-Sleep -Seconds 10
$opened = Open-BojangScreen
if (-not $opened) {
  L 'MENU_RETRY_RELOAD'
  $t = Cdp-Target 'kbinsure'
  if ($t) { Cdp-Call $t.webSocketDebuggerUrl 'Page.reload' @{} | Out-Null }
  Start-Sleep -Seconds 12
  $opened = Open-BojangScreen
}
if (-not $opened) { Finish 'MENU_NOT_FOUND' '보장분석 화면을 열지 못했습니다.' }
L 'MENU_OK'

if ($script:job.newCust) {
  # 신규(고등 완료) 고객: '보장분석 시작하기' 팝업을 열지 않고
  # [가설동의순] 탭 → 제일 위 고객 행 선택 → 가입건수 칸의 [신규분석] 클릭
  $tabTxt = ClickText '^가설동의순$'
  L ('SORT_TAB ' + $tabTxt)
  Start-Sleep -Seconds 3
  $rowTxt = Select-GaSeolRow $custName
  L ('ROW_SELECT ' + $rowTxt)
  if (-not $rowTxt) { Finish 'ROW_NOT_FOUND' '가설동의순 목록에서 고객을 찾지 못했습니다.' }
  Start-Sleep -Milliseconds 1600
  $nbTxt = Click-NewAnls
  L ('NEW_ANLS ' + $nbTxt)
  if (-not $nbTxt) { Finish 'NEW_ANLS_MISSING' '가설동의순 목록에서 신규분석 버튼을 찾지 못했습니다.' }
  Progress 'bojang_run' '보장분석 리포트를 만들고 있어요. (1~2분)'
  Start-Sleep -Seconds 14
  ActivateAnalysisTab | Out-Null
  if (-not (WaitSuffix 'btn_printSend' 45)) {
    ActivateAnalysisTab | Out-Null
    DismissAlert | Out-Null
    Start-Sleep -Seconds 3
  }
  if (-not (WaitSuffix 'btn_printSend' 60)) { Finish 'ANALYZE_TIMEOUT' '보장분석 결과 화면이 열리지 않았습니다.' }
} else {
Progress 'bojang_kb' 'KB 전산에서 보장분석 화면을 열고 있어요.'

# ---------- 2. 보장분석 시작하기 팝업 ----------
$popup = $false
for ($b = 0; $b -lt 3; $b++) {
  if (-not (ClickSuffix 'btn_mdstStart')) { Start-Sleep -Seconds 2; continue }
  if (WaitSuffix 'st_custNmSsn' 10) { $popup = $true; break }
  Start-Sleep -Seconds 2
}
if (-not $popup) { Finish 'POPUP_MISSING' '고객찾기 창이 열리지 않았습니다.' }
L 'POPUP_OK'
Progress 'bojang_search' '고객을 찾고 있어요.'

# ---------- 3. 이름으로 조회 → 주민등록번호로 행 매칭 ----------
$rowJs = '(function(){var d=document.getElementById("mainIframe").contentDocument;var g=d.querySelector("[id*=grd_custInfo]");if(!g)return "";var trs=[].slice.call(g.querySelectorAll("tr[trindex]"));var out=[];for(var i=0;i<trs.length;i++){var r=trs[i].getBoundingClientRect();if(r.width<50||r.height<10)continue;var tds=[].slice.call(trs[i].querySelectorAll("td"));if(!tds.length)continue;var txt=(trs[i].innerText||"").replace(/\s+/g," ").trim();if(txt.length<2)continue;var cells=[];for(var j=0;j<tds.length;j++){cells.push((tds[j].innerText||"").replace(/\s+/g," ").trim());}var r0=tds[0].getBoundingClientRect();var r1=tds[1]?tds[1].getBoundingClientRect():r0;out.push({t:txt,cells:cells,x:Math.round(r0.left+r0.width/2),y:Math.round(r0.top+r0.height/2),nx:Math.round(r1.left+r1.width/2),ny:Math.round(r1.top+r1.height/2)});}return out.length?JSON.stringify(out):"";})()'

$cands = @()
# ---- 신규고객(고등 직후)은 '신규고객' 탭 → 최근 가입설계동의고객 목록에서 찾는다 ----
if ($job.newCust) {
  $rowJsAll = '(function(){var d=document.getElementById("mainIframe").contentDocument;var trs=[].slice.call(d.querySelectorAll("tr[trindex]"));var out=[];for(var i=0;i<trs.length;i++){var r=trs[i].getBoundingClientRect();if(r.width<50||r.height<10)continue;var tds=[].slice.call(trs[i].querySelectorAll("td"));if(!tds.length)continue;var txt=(trs[i].innerText||"").replace(/\s+/g," ").trim();if(txt.length<2)continue;var cells=[];for(var j=0;j<tds.length;j++){cells.push((tds[j].innerText||"").replace(/\s+/g," ").trim());}var r0=tds[0].getBoundingClientRect();var r1=tds[1]?tds[1].getBoundingClientRect():r0;out.push({t:txt,cells:cells,x:Math.round(r0.left+r0.width/2),y:Math.round(r0.top+r0.height/2),nx:Math.round(r1.left+r1.width/2),ny:Math.round(r1.top+r1.height/2)});}return out.length?JSON.stringify(out.slice(0,60)):"";})()'
  $tabTxt = ClickText '신규고객'
  L ('NEW_TAB ' + $tabTxt)
  if ($tabTxt) {
    Start-Sleep -Seconds 2
    $recTxt = ClickText '최근|가입설계동의'
    L ('NEW_RECENT ' + $recTxt)
    if ($recTxt) { Start-Sleep -Seconds 2 }
    for ($nk = 0; $nk -lt 8 -and $cands.Count -eq 0; $nk++) {
      Start-Sleep -Milliseconds 900
      $nr = Cdp-Eval 'kbinsure' $rowJsAll
      if ($nr.ok -and $nr.value) { $cands = @($nr.value | ConvertFrom-Json) }
    }
    L ('NEW_ROWS ' + $cands.Count)
  }
}
for ($c = 0; $c -lt 3 -and $cands.Count -eq 0; $c++) {
  $inp = JsEl 'st_custNmSsn'
  if (-not $inp) { Finish 'POPUP_MISSING' '고객찾기 입력란을 찾지 못했습니다.' }
  Cdp-ClickAt 'kbinsure' ([int]$inp.x) ([int]$inp.y) | Out-Null
  Start-Sleep -Milliseconds 400
  ClearAndType 'kbinsure' $custName
  Start-Sleep -Milliseconds 600
  if (-not (ClickSuffix 'btn_search')) { Start-Sleep -Seconds 2; continue }
  for ($k = 0; $k -lt 12 -and $cands.Count -eq 0; $k++) {
    Start-Sleep -Milliseconds 900
    $row = Cdp-Eval 'kbinsure' $rowJs
    if ($row.ok -and $row.value) { $cands = @($row.value | ConvertFrom-Json) }
  }
  if ($cands.Count -eq 0) {
    $dt = DialogText
    L ('search_fail_try' + $c + ' dlg=' + $dt)
    DismissAlert | Out-Null
    Start-Sleep -Milliseconds 800
  }
}
if ($cands.Count -eq 0) {
  Finish 'CUST_NOT_FOUND' '등록된 고객 중에서 찾지 못했습니다. 신규 고객은 고객 본인의 휴대폰 동의가 필요합니다.'
}

# 동명이인 방지: 생년월일 6자리 + 성별(남/여)까지 정확히 맞는 행만 고른다
$infos = @()
for ($i = 0; $i -lt $cands.Count; $i++) {
  $m = Match-Row $cands[$i]
  $infos += [pscustomobject]@{ idx = $i; row = $cands[$i]; ok = $m.ok; birth = $m.birth; sex = $m.sex }
}
$hits = @($infos | Where-Object { $_.ok })
L ('MATCH rows=' + $cands.Count + ' hits=' + $hits.Count + ' want=' + $birth6 + '/' + $sex)
if ($hits.Count -eq 0) {
  $list = (($infos | ForEach-Object { $_.row.t }) -join ' / ')
  Finish 'CUST_NOT_FOUND' ('입력한 생년월일·성별과 일치하는 등록고객을 찾지 못했습니다. 조회된 행: ' + $list)
}
if ($hits.Count -gt 1) {
  $list = (($hits | ForEach-Object { $_.row.t }) -join ' / ')
  Finish 'CUST_DUPLICATE' ('같은 생년월일·성별의 고객이 여러 명입니다. 수동으로 확인해 주세요: ' + $list)
}
$pick = $hits[0]
L ('ROW picked birth=' + $pick.birth + ' rows=' + $cands.Count)

$pickObj = $pick.row
$started = $false
for ($s2 = 0; $s2 -lt 2; $s2++) {
  if ($s2 -eq 0) {
    Cdp-ClickAt 'kbinsure' ([int]$pickObj.x) ([int]$pickObj.y) | Out-Null
  } else {
    Cdp-ClickAt 'kbinsure' ([int]$pickObj.nx) ([int]$pickObj.ny) | Out-Null
  }
  Start-Sleep -Milliseconds 900
  $stTxt = ''
  if ($script:job.newCust) { $stTxt = ClickStartRow $custName; L ('START_TXT ' + $stTxt) }
  if (-not $stTxt) {
    if (-not (ClickSuffix 'btn_newSmtgranClick')) { Start-Sleep -Seconds 2; continue }
  }
  Progress 'bojang_run' '보장분석 리포트를 만들고 있어요. (1~2분)'
  Start-Sleep -Seconds 15
  ActivateAnalysisTab | Out-Null
  if (WaitSuffix 'btn_printSend' 30) { $started = $true; break }
  ActivateAnalysisTab | Out-Null
  DismissAlert | Out-Null
  Start-Sleep -Seconds 2
}
if (-not $started -and -not (WaitSuffix 'btn_printSend' 60)) {
  Finish 'ANALYZE_TIMEOUT' '보장분석 결과 화면이 열리지 않았습니다.'
}
L 'ANALYSIS_OK'
Start-Sleep -Seconds 2

}

# ---------- 4. 출력/발송 팝업 ----------
if (-not (ClickSuffix 'btn_printSend')) { Finish 'PRINT_BTN_MISSING' '출력/발송 버튼을 찾지 못했습니다.' }
Start-Sleep -Seconds 5
if (-not (WaitSuffix 'chk_checkAll' 20)) { Finish 'PRINT_POPUP_MISSING' '출력/발송 창이 열리지 않았습니다.' }

# ---------- 5. 전체 선택 + 미리보기 ----------
ClickSuffix 'chk_checkAll' | Out-Null
Start-Sleep -Seconds 2
if (-not (ClickSuffix 'btn_preview')) { Finish 'PREVIEW_BTN_MISSING' '미리보기 버튼을 찾지 못했습니다.' }

Progress 'bojang_pdf' '보장분석 PDF를 저장하고 있어요.'
# ---------- 6. PDF 저장 ----------
$res = Save-Oz $target
if (-not $res.ok) { Finish $res.code $res.msg }
L $res.msg

# ---------- 7. 담당자 확인용 사본 ----------
if ($visible -and $visible.Length -gt 0) {
  try {
    $vd = Split-Path -Parent $visible
    if (-not (Test-Path -LiteralPath $vd)) { New-Item -ItemType Directory -Path $vd -Force | Out-Null }
    Copy-Item -LiteralPath $target -Destination $visible -Force
  } catch { }
}

# ---------- 8. cleanup ----------
Get-Process ozcviewer -ErrorAction SilentlyContinue | Stop-Process -Force
$t = Cdp-Target 'kbinsure'
if ($t) {
  Cdp-Call $t.webSocketDebuggerUrl 'Page.reload' @{} | Out-Null
}
Finish 'OK' $res.msg
