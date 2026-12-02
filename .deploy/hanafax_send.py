#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""하나팩스(hanafax.com) 전송기 — 청구서 링크의 실전송(live) 모듈.

전제
  - 노트북 크롬이 CDP 9222 로 열려 있고, 하나팩스(hanafax.com)에 로그인된 세션이 유지되고 있어야 한다.
    (고등 작업 때 쓰던 keepalive.ps1 과 같은 환경)
  - 계정: aplaok / 충전 잔액 필요(지능망 76원/장 기준).

동작
  1) CDP 로 열린 크롬에 붙어 하나팩스 탭을 찾는다(없으면 새로 연다).
  2) [팩스보내기] 메뉴(tHanaFax_country.asp)로 이동한다.
  3) PDF 파일 첨부 → 수신번호·발신자 입력.
  4) --confirm 이 있으면 실제 전송 버튼을 누르고 결과를 읽는다. 없으면 미리보기(스크린샷)만 남긴다.

사용
  python hanafax_send.py --file C:\\...\\combined.pdf --to 05051366500 \
      --from-name "프라임에셋 박성현" --from-number 01059457665 [--confirm] [--shot out.png]

출력(마지막 줄 JSON)
  {"ok":true,"status":"preview|sent","message":"...","shot":"...","pages":5}
"""
import argparse
import json
import os
import re
import sys
import time

CDP_CANDIDATES = ("http://[::1]:9222", "http://127.0.0.1:9222", "http://127.0.0.1:9223")
HANAFOX_HOME = "https://www.hanafax.com/"
# 2026-12-02 실측: 팩스보내기 메뉴 주소는 /HanaFax/tHanaFax_country.asp (앞 경로 없이 부르면 404)
SEND_PATH = "HanaFax/tHanaFax_country.asp"
LOGIN_MARK = "pp_member/login"


def out(obj):
    print(json.dumps(obj, ensure_ascii=False))
    sys.exit(0 if obj.get("ok") else 1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", required=True)
    ap.add_argument("--to", required=True)
    ap.add_argument("--from-name", default="")
    ap.add_argument("--from-number", default="")
    ap.add_argument("--memo", default="", help="관리제목(선택)")
    ap.add_argument("--confirm", action="store_true", help="실제 전송 버튼까지 누른다(과금)")
    ap.add_argument("--shot", default="")
    ap.add_argument("--headed-wait", type=int, default=18)
    a = ap.parse_args()

    if not os.path.exists(a.file):
        out({"ok": False, "status": "error", "message": "PDF 파일이 없습니다: " + a.file})
    to = re.sub(r"\D", "", a.to)
    if len(to) < 9:
        out({"ok": False, "status": "error", "message": "수신 팩스번호가 올바르지 않습니다."})

    from playwright.sync_api import sync_playwright

    shot = a.shot or os.path.join(os.path.dirname(os.path.abspath(a.file)), "hanafax_preview.png")
    with sync_playwright() as pw:
        ctx = None
        for url in CDP_CANDIDATES:
            try:
                br = pw.chromium.connect_over_cdp(url, timeout=2500)
                if br.contexts:
                    ctx = br.contexts[0]
                    break
            except Exception:
                continue
        if ctx is None:
            out({"ok": False, "status": "no_chrome",
                 "message": "CDP(9222) 크롬에 붙지 못했습니다. 하나팩스가 로그인된 크롬을 먼저 띄워 주세요."})

        page = None
        for p in ctx.pages:
            try:
                if "hanafax.com" in (p.url or ""):
                    page = p
                    break
            except Exception:
                continue
        try:
            if page is None:
                page = ctx.new_page()
                page.goto(HANAFOX_HOME, wait_until="domcontentloaded", timeout=30000)
            # 메인으로 튕기는 경우가 있어 팩스보내기 메뉴로 직접 이동
            if SEND_PATH not in (page.url or ""):
                try:
                    page.goto("https://www.hanafax.com/" + SEND_PATH, wait_until="domcontentloaded", timeout=30000)
                except Exception:
                    pass
                time.sleep(1.2)
                if SEND_PATH not in (page.url or ""):
                    # 메뉴 클릭 백업
                    for label in ("팩스보내기", "팩스 보내기", "보내기"):
                        try:
                            page.get_by_text(label, exact=False).first.click(timeout=2500)
                            break
                        except Exception:
                            continue
                    time.sleep(1.5)
            page.bring_to_front()
            page.wait_for_timeout(1200)

            # 로그인 확인 — 로그인 화면으로 튕기면(주소 pp_member/login, 비밀번호 칸 존재) 세션 만료
            body = ""
            try:
                body = page.inner_text("body", timeout=8000)
            except Exception:
                pass
            # 2026-12-02 실측: 로그아웃 상태에서도 '전송 내용 입력' 화면은 열리지만
            #   수신번호·제목 칸이 disabled 라 입력이 안 된다 → 그걸로 로그인 여부를 판정한다.
            login_page = LOGIN_MARK in (page.url or "")
            if not login_page:
                try:
                    el = page.query_selector("input[name=inputfaxnumber]")
                    if el is None:
                        login_page = False          # 화면 구조가 다르면 아래 단계에서 판단
                    elif el.get_attribute("disabled") is not None:
                        login_page = True
                except Exception:
                    pass
            if login_page:
                page.screenshot(path=shot, full_page=True)
                out({"ok": False, "status": "login_required",
                     "message": "하나팩스 로그인 세션이 만료되었습니다. 노트북 크롬에서 하나팩스에 로그인한 뒤 다시 시도해 주세요.",
                     "url": page.url, "shot": shot})

            # 파일 첨부 — 본문에 없으면 iframe 안까지 찾는다(하나팩스는 예전 ASP 화면 구조)
            inputs = page.query_selector_all("input[type=file]")
            if not inputs:
                for fr in page.frames:
                    if fr is page.main_frame:
                        continue
                    try:
                        got = fr.query_selector_all("input[type=file]")
                        if got:
                            inputs = got
                            break
                    except Exception:
                        continue
            if not inputs:
                # 2026-12-02 실측: 이 화면은 input[type=file] 이 없고 'PC에서 불러오기' 가 파일창을 연다
                picked = False
                for label in ("PC에서 불러오기", "불러오기"):
                    try:
                        with page.expect_file_chooser(timeout=5000) as fcinfo:
                            page.get_by_text(label, exact=False).first.click(timeout=4000)
                        fcinfo.value.set_files(a.file)
                        picked = True
                        break
                    except Exception:
                        continue
                if not picked:
                    page.screenshot(path=shot, full_page=True)
                    out({"ok": False, "status": "no_file_input",
                         "message": "파일 첨부 입력란을 찾지 못했습니다(PC에서 불러오기 버튼도 실패). 화면을 확인해 주세요.",
                         "shot": shot, "url": page.url})
            else:
                inputs[0].set_input_files(a.file)
            page.wait_for_timeout(2500)

            # 수신번호 — 하나팩스 실제 칸(name=inputfaxnumber / sendfaxnum) 우선, 없으면 일반 규칙
            filled = False
            for sel in ("input[name=inputfaxnumber]", "input[name=sendfaxnum]",
                        "input[name*=receive]", "input[name*=recv]", "input[id*=receive]", "input[id*=recv]",
                        "input[name*=faxnum]", "input[id*=faxnum]"):
                for el in page.query_selector_all(sel):
                    try:
                        if el.is_visible() and el.is_enabled():
                            el.click()
                            el.fill("")
                            el.type(to, delay=25)
                            if (el.input_value() or "").replace("-", "") == to:
                                filled = True
                                break
                    except Exception:
                        continue
                if filled:
                    break
            if not filled:
                # 라벨 기준 백업
                for label in ("받는사람", "받는 사람", "수신번호", "받는번호", "팩스번호"):
                    try:
                        box = page.get_by_label(re.compile(label)).first
                        box.fill(to)
                        filled = True
                        break
                    except Exception:
                        continue
            # 관리제목
            if a.memo:
                try:
                    t = page.query_selector("input[name=fax_title]")
                    if t and t.is_enabled():
                        t.fill(a.memo[:40])
                except Exception:
                    pass
            if a.from_name:
                for label in ("보내는사람", "보내는 사람", "발신자", "이름"):
                    try:
                        page.get_by_label(re.compile(label)).first.fill(a.from_name)
                        break
                    except Exception:
                        continue
            if a.from_number:
                for label in ("보내는번호", "발신번호", "연락처", "전화번호"):
                    try:
                        page.get_by_label(re.compile(label)).first.fill(a.from_number)
                        break
                    except Exception:
                        continue

            page.wait_for_timeout(800)
            page.screenshot(path=shot, full_page=True)

            # 어떤 칸에 무엇이 들어갔는지 기록(전화·팩스번호만, 개인정보 아님) — 자동입력 검증용
            fields = []
            try:
                for el in page.query_selector_all("input"):
                    try:
                        nm = (el.get_attribute("name") or el.get_attribute("id") or "")
                        v = el.input_value() or ""
                        if not v or not re.search(r"\d{4}", v):
                            continue
                        fields.append({"name": nm[:40], "value": v[:20]})
                    except Exception:
                        continue
            except Exception:
                pass

            if not a.confirm:
                out({"ok": True, "status": "preview", "message": "미리보기까지만 세팅했습니다(전송 안 함).",
                     "shot": shot, "to": to, "filled": filled, "fields": fields[:8]})

            # 실제 전송
            clicked = False
            for label in ("팩스전송", "팩스 전송", "전송하기", "보내기", "전송"):
                try:
                    page.get_by_role("button", name=re.compile(label)).first.click(timeout=2500)
                    clicked = True
                    break
                except Exception:
                    continue
            if not clicked:
                out({"ok": False, "status": "no_send_button",
                     "message": "전송 버튼을 찾지 못했습니다. 미리보기 화면을 확인해 주세요.", "shot": shot})
            page.wait_for_timeout(4000)
            page.screenshot(path=shot, full_page=True)
            text = ""
            try:
                text = page.inner_text("body", timeout=5000)
            except Exception:
                pass
            ok = bool(re.search(r"전송\s*(이|이요|완료|접수|성공)|접수\s*(되|완료)", text)) and not re.search(r"실패|오류", text)
            out({"ok": ok, "status": "sent" if ok else "unknown",
                 "message": ("전송 완료로 보입니다." if ok else "전송 결과를 화면에서 확인해 주세요."),
                 "shot": shot, "to": to, "pageText": text[-500:]})
        except SystemExit:
            raise
        except Exception as e:                   # noqa: BLE001 — 하나팩스 화면 조작 중 오류는 JSON 으로 남긴다
            out({"ok": False, "status": "error",
                 "message": "%s: %s" % (type(e).__name__, e), "shot": shot, "to": to})


if __name__ == "__main__":
    try:
        main()
    except SystemExit:
        raise
    except Exception as e:                       # noqa: BLE001
        out({"ok": False, "status": "error", "message": "%s: %s" % (type(e).__name__, e)})
