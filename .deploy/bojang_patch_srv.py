# -*- coding: utf-8 -*-
"""bojang_server.py 팩스 pending 처리 패치 (노트북에서 실행).

- 팩스 'pending'(접수·전송 중)을 실패로 끊지 않고 반영 확인으로 이어간다.
- 문구: '서류 확인이 필요합니다' 대신 '팩스 전송 중입니다'.
"""
import os
import shutil
import sys
import time

P = r"C:\cdp-prof\bojang\bojang_server.py"
raw = open(P, "rb").read().decode("utf-8-sig")
crlf = "\r\n" in raw
s = raw.replace("\r\n", "\n")

# 1) 조건: pending/sending/accepted 도 통과
old1 = ('# 팩스 2건이 모두 성공해야만 반영 조회로 넘어간다.\n'
        '                if fax_state == "sent" or not c.get("fax_enabled"):')
new1 = ('# 팩스가 접수(sent/pending)되면 반영 조회로 넘어간다 — 전송 중을 실패로 끊지 않는다.\n'
        '                if fax_state in ("sent", "pending", "sending", "accepted") or not c.get("fax_enabled"):')

# 2) 반영 확인 대기 문구
old2 = '                    info["poll_note"] = "보험사 등록 반영을 확인하고 있습니다."\n'
new2 = ('                    info["poll_note"] = "보험사 등록 반영을 확인하고 있습니다."\n'
        '                    if fax_state in ("pending", "sending", "accepted"):\n'
        '                        info["poll_note"] = "팩스 전송 중입니다. KB 등록 반영을 확인하고 있습니다."\n'
        '                        info["msg"] = "팩스 전송 중입니다. 전송이 끝나면 자동으로 KB 반영 확인을 이어갑니다."\n')

# 3) 알림 문구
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

# 4) 진짜 실패 문구
old4 = '고등 서류는 만들었지만 팩스 발송이 끝나지 않아 반영 확인을 시작하지 않았습니다. '
new4 = '고등 서류는 만들었지만 팩스 전송이 실패해 반영 확인을 시작하지 않았습니다. '

miss = []
for name, o in (("1", old1), ("2", old2), ("3", old3), ("4", old4)):
    if s.count(o) != 1:
        miss.append(name + "x" + str(s.count(o)))

# 3을 먼저 바꿔야 1의 조건 문자열이 하나만 남는다
if s.count(old3) == 1:
    s = s.replace(old3, new3)
if s.count(old1) == 1:
    s = s.replace(old1, new1)
else:
    # 주석 문구가 다를 수 있으니 조건 줄만 직접 찾아 바꾼다
    idx = s.find('if fax_state == "sent" or not c.get("fax_enabled"):')
    if idx > 0:
        s = s[:idx] + 'if fax_state in ("sent", "pending", "sending", "accepted") or not c.get("fax_enabled"):' + s[idx + len('if fax_state == "sent" or not c.get("fax_enabled"):'):]
if s.count(old2) >= 1:
    s = s.replace(old2, new2, 1)
if s.count(old4) == 1:
    s = s.replace(old4, new4)

out = s.replace("\n", "\r\n") if crlf else s
if out == raw:
    print("NO_CHANGE " + ",".join(miss))
    sys.exit(1)
bak = P + ".bak_faxpending_" + time.strftime("%Y%m%d_%H%M")
shutil.copyfile(P, bak)
open(P, "wb").write(out.encode("utf-8"))
print("MISS=" + ",".join(miss))
print("HAS_PENDING_COND=" + str('if fax_state in ("sent", "pending", "sending", "accepted")' in s))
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
