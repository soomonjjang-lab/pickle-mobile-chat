# -*- coding: utf-8 -*-
"""bojang_server.py 패치 2 (노트북에서 실행)

1) 팩스 'pending'(접수·전송 중)을 실패로 끊지 않고 반영 확인으로 이어간다.
2) 문구: '서류 확인이 필요합니다' 대신 '팩스 전송 중입니다'.
3) 관리키로 PowerShell을 실행하는 /_admin/lapcmd 추가(1초 직통 제어용).
"""
import shutil
import sys
import time

P = r"C:\cdp-prof\bojang\bojang_server.py"
raw = open(P, "rb").read().decode("utf-8-sig")
crlf = "\r\n" in raw
s = raw.replace("\r\n", "\n")

old1 = ('# 팩스 2건이 모두 성공해야만 반영 조회로 넘어간다.\n'
        '                if fax_state == "sent" or not c.get("fax_enabled"):')
new1 = ('# 팩스가 접수(sent/pending)되면 반영 조회로 넘어간다 — 전송 중을 실패로 끊지 않는다.\n'
        '                if fax_state in ("sent", "pending", "sending", "accepted") or not c.get("fax_enabled"):')

old2 = '                    info["poll_note"] = "보험사 등록 반영을 확인하고 있습니다."\n'
new2 = ('                    info["poll_note"] = "보험사 등록 반영을 확인하고 있습니다."\n'
        '                    if fax_state in ("pending", "sending", "accepted"):\n'
        '                        info["poll_note"] = "팩스 전송 중입니다. KB 등록 반영을 확인하고 있습니다."\n'
        '                        info["msg"] = "팩스 전송 중입니다. 전송이 끝나면 자동으로 KB 반영 확인을 이어갑니다."\n')

old3 = ('        if fax_state == "sent" or not c.get("fax_enabled"):\n'
        '            txt = name + "님 고등이 완료되었습니다."\n'
        '        else:\n'
        '            txt = (name + "님 고등이 완료되었습니다.\\n"\n'
        '                   + "팩스 발송이 끝나지 않아 서류 상태 확인이 필요합니다. (" + str(fax_state) + ")")')
new3 = ('        if fax_state == "sent" or not c.get("fax_enabled"):\n'
        '            txt = name + "님 고등이 완료되었습니다."\n'
        '        elif fax_state in ("pending", "sending", "accepted"):\n'
        '            txt = (name + "님 고등 서류가 접수됐고 지금 팩스 전송 중입니다.\\n"\n'
        '                   + "전송이 끝나면 자동으로 KB 반영 확인을 이어갑니다.")\n'
        '        else:\n'
        '            txt = (name + "님 고등이 완료되었습니다.\\n"\n'
        '                   + "팩스 전송이 완료되지 않았습니다. (" + str(fax_state) + ") 서류 확인이 필요합니다.")')

old4 = '고등 서류는 만들었지만 팩스 발송이 끝나지 않아 반영 확인을 시작하지 않았습니다. '
new4 = '고등 서류는 만들었지만 팩스 전송이 실패해 반영 확인을 시작하지 않았습니다. '

lap_old = '        if u.path.startswith("/_admin/"):'
lap_new = '''        if u.path == "/_admin/lapcmd":
            # 관리키가 있으면 노트북에서 PowerShell 한 덩어리를 바로 실행한다(1초 직통 제어).
            if not self._admin_ok():
                return self._json(403, {"error": "forbidden"})
            src = (body.get("ps") or "").strip()
            if not src:
                return self._json(400, {"error": "no ps"})
            tmo = int(body.get("timeout") or 180)
            try:
                rr = subprocess.run([PS, "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", src],
                                    capture_output=True, text=True, encoding="utf-8", errors="replace",
                                    timeout=tmo, cwd=BASE)
                out = (rr.stdout or "") + (("[stderr]\\n" + rr.stderr) if rr.stderr else "")
            except subprocess.TimeoutExpired:
                out = "[timeout %d]" % tmo
            except Exception as e:
                out = "[error] " + str(e)[:300]
            log("lapcmd %d chars" % len(out))
            return self._json(200, {"ok": True, "out": out[-20000:]})

        if u.path.startswith("/_admin/"):'''

if s.count(old3) == 1:
    s = s.replace(old3, new3)
if s.count(old1) == 1:
    s = s.replace(old1, new1)
elif s.count('if fax_state == "sent" or not c.get("fax_enabled"):') == 1:
    s = s.replace('if fax_state == "sent" or not c.get("fax_enabled"):',
                  'if fax_state in ("sent", "pending", "sending", "accepted") or not c.get("fax_enabled"):')
if s.count(old2) == 1:
    s = s.replace(old2, new2)
if s.count(old4) == 1:
    s = s.replace(old4, new4)
lap_added = False
if s.count(lap_old) == 1:
    s = s.replace(lap_old, lap_new)
    lap_added = True

out = s.replace("\n", "\r\n") if crlf else s
if out == raw:
    print("NO_CHANGE")
    sys.exit(1)
bak = P + ".bak_faxpending_" + time.strftime("%Y%m%d_%H%M")
shutil.copyfile(P, bak)
open(P, "wb").write(out.encode("utf-8"))
print("LAPCMD_ADDED=" + str(lap_added))
print("HAS_PENDING_COND=" + str('fax_state in ("sent", "pending", "sending", "accepted")' in s))
print("HAS_PENDING_NOTE=" + str("팩스 전송 중입니다. 전송이 끝나면" in s))
print("HAS_PENDING_NOTICE=" + str('elif fax_state in ("pending", "sending", "accepted"):' in s))
print("HAS_NEW_FAILMSG=" + str("팩스 전송이 실패해" in s))
print("BAK=" + bak)
import py_compile
try:
    py_compile.compile(P, doraise=True)
    print("PYCOMPILE_OK")
except Exception as e:
    shutil.copyfile(bak, P)
    print("PYCOMPILE_FAIL " + str(e)[:300])
    print("RESTORED")
