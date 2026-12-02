#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""하나팩스 '전송 내용 입력' 화면에서 파일 첨부·수신번호 입력이 되는지 확인(전송은 안 함)."""
import json
import re
import time

from playwright.sync_api import sync_playwright

CDP = ("http://[::1]:9222", "http://127.0.0.1:9222", "http://127.0.0.1:9223")
SEND = "https://www.hanafax.com/HanaFax/tHanaFax_country.asp"
PDF = r"C:\Users\Public\pams-relay\claim_jobs\j9d0d37618beee9df\combined.pdf"


def main():
    out = {}
    with sync_playwright() as pw:
        ctx = None
        for url in CDP:
            try:
                br = pw.chromium.connect_over_cdp(url, timeout=3000)
                if br.contexts:
                    ctx = br.contexts[0]
                    break
            except Exception:
                continue
        if ctx is None:
            print(json.dumps({"ok": False, "err": "NO-CDP"}, ensure_ascii=False))
            return
        page = None
        for p in ctx.pages:
            if "hanafax.com" in (p.url or ""):
                page = p
                break
        if page is None:
            page = ctx.new_page()
            page.goto(SEND, wait_until="domcontentloaded", timeout=40000)
        if "tHanaFax" not in (page.url or "") and "Preview" not in (page.url or ""):
            page.goto(SEND, wait_until="domcontentloaded", timeout=40000)
        time.sleep(1.5)
        out["url"] = page.url
        # 로그인 흔적: 로그아웃 링크 / 회원 이름 / struid 값
        try:
            out["loggedOut"] = bool(page.query_selector("text=로그아웃"))
        except Exception:
            out["loggedOut"] = None
        try:
            out["struid"] = page.eval_on_selector("input[name=struid]", "el => el.value") if page.query_selector("input[name=struid]") else ""
        except Exception:
            out["struid"] = "?"
        # 수신번호 입력
        filled = False
        for sel in ("input[name=inputfaxnumber]", "input[name=sendfaxnum]"):
            try:
                el = page.query_selector(sel)
                if el and el.is_visible():
                    el.click()
                    el.fill("")
                    el.type("0505-136-6500", delay=30)
                    filled = True
                    out["toField"] = sel
                    break
            except Exception as e:
                out.setdefault("toErr", []).append("%s: %r" % (sel, e))
        out["toFilled"] = filled
        try:
            if filled:
                out["toValue"] = page.eval_on_selector(out["toField"], "el => el.value")
        except Exception:
            pass
        # 제목
        try:
            t = page.query_selector("input[name=fax_title]")
            if t and t.is_visible():
                t.fill("청구서(자동화 점검)")
                out["title"] = t.input_value()
        except Exception as e:
            out["titleErr"] = repr(e)
        # 파일 첨부 버튼
        btns = []
        try:
            btns = page.evaluate("""() => Array.from(document.querySelectorAll('a,button,input[type=button],span,div'))
              .filter(el => /PC에서 불러오기|불러오기/.test((el.innerText||'').trim()))
              .slice(0,5).map(el => ({tag: el.tagName, text: (el.innerText||'').trim().slice(0,20), id: el.id||'', cls:(el.className||'').slice(0,30)}))""")
        except Exception:
            pass
        out["uploadButtons"] = btns
        # 파일 선택창이 뜨는지 (전송은 누르지 않는다)
        chooser_ok = False
        clicked = False
        try:
            with page.expect_file_chooser(timeout=6000) as fc:
                try:
                    page.get_by_text("PC에서 불러오기", exact=False).first.click(timeout=4000)
                except Exception as e:
                    out["clickErr"] = repr(e)
                clicked = True
            ch = fc.value
            ch.set_files(PDF)
            chooser_ok = True
        except Exception as e:
            out["chooserErr"] = repr(e)[:220]
        out["clicked"] = clicked
        out["fileChooser"] = chooser_ok
        time.sleep(3)
        try:
            out["pcount"] = page.eval_on_selector("input[name=pcount]", "el => el.value") if page.query_selector("input[name=pcount]") else None
            out["pcnt"] = page.eval_on_selector("input[name=pcnt]", "el => el.value") if page.query_selector("input[name=pcnt]") else None
            out["attafiles"] = page.eval_on_selector("input[name=attafiles]", "el => el.value") if page.query_selector("input[name=attafiles]") else None
        except Exception:
            pass
        try:
            body = page.inner_text("body")
            m = re.search(r"총\s*장[\s\S]{0,60}", body)
            out["pageCountText"] = m.group(0)[:80] if m else ""
        except Exception:
            pass
        page.screenshot(path=r"C:\Users\Public\pams-relay\hanafax_fill_test.png", full_page=True)
        out["shot"] = r"C:\Users\Public\pams-relay\hanafax_fill_test.png"
    print(json.dumps(out, ensure_ascii=False))


if __name__ == "__main__":
    main()
