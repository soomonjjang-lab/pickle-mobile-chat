# -*- coding: utf-8 -*-
"""수정 폼의 링크 문단(se-link span) 편집 UI 탐색 — 입력/저장 없음."""
import json, sys
from playwright.sync_api import sync_playwright

LOGNO = "224527827954"
URL = ("https://blog.naver.com/PostUpdateForm.naver?blogId=aokaij&logNo=%s"
       "&categoryNo=14&parentCategoryNo=14" % LOGNO)
PARA_SEL = ".se-components-wrap .se-component.se-text .se-text-paragraph"

def dismiss(pg, action="confirm"):
    for _ in range(5):
        pop = pg.locator(".se-popup.se-popup-alert-confirm").first
        if pop.count() and pop.is_visible():
            print("POPUP", json.dumps(pop.inner_text()[:120], ensure_ascii=True), flush=True)
            try:
                pop.locator("button.se-popup-button-confirm").first.click()
            except Exception as e:
                print("POPERR", repr(e), flush=True)
            pg.wait_for_timeout(1500)
        else:
            break

with sync_playwright() as p:
    b = p.chromium.connect_over_cdp("http://127.0.0.1:9333")
    ctx = b.contexts[0]
    pg = ctx.new_page()
    pg.set_viewport_size({"width": 1600, "height": 1000})
    pg.goto(URL, wait_until="domcontentloaded", timeout=60000)
    pg.wait_for_timeout(7000)
    dismiss(pg, "confirm")
    pg.wait_for_timeout(2000)
    print("URL", pg.url, flush=True)
    n = pg.locator(PARA_SEL).count()
    print("PARA_N", n, flush=True)

    loc = pg.locator(PARA_SEL).nth(77)
    loc.scroll_into_view_if_needed()
    loc.click()
    pg.wait_for_timeout(800)
    print("AFTER_CLICK_AE", pg.evaluate("() => { const a=document.activeElement; return a ? (a.tagName + '|' + String(a.className).slice(0,80) + '|' + (a.innerText||'').slice(0,20)) : 'none'; }"), flush=True)
    print("LINKBTN", pg.locator("button.se-link-toolbar-button").count(), flush=True)
    print("VIS_LINKBTN", pg.locator("button.se-link-toolbar-button").first.is_visible() if pg.locator("button.se-link-toolbar-button").count() else None, flush=True)
    # 툴바·링크 관련 요소 목록
    info = pg.evaluate("""() => {
        const btn = document.querySelector('button.se-link-toolbar-button');
        const p = [...document.querySelectorAll('.se-text-paragraph')].find(x => (x.innerText||'').includes('148978482') && x.querySelector('.se-link'));
        const sp = p ? p.querySelector('.se-link') : null;
        return {
            btn: btn ? btn.outerHTML.slice(0, 400) : null,
            par: p ? p.outerHTML.slice(0, 800) : null,
            href: sp ? sp.getAttribute('data-href') : null,
        };
    }""")
    print("INFO", json.dumps(info, ensure_ascii=True)[:1800], flush=True)

    # 3클릭 선택 후 링크 툴바 클릭
    loc.click(click_count=3)
    pg.wait_for_timeout(500)
    print("AFTER_TRI", pg.evaluate("() => { const s=window.getSelection(); return s ? String(s).slice(0,80) + ' | n=' + s.rangeCount : 'nosel'; }"), flush=True)
    print("LINKBTN2", pg.locator("button.se-link-toolbar-button").count(), flush=True)
    if pg.locator("button.se-link-toolbar-button").count():
        try:
            pg.locator("button.se-link-toolbar-button").first.click()
            pg.wait_for_timeout(1800)
            print("AFTER_LINKBTN_CLICK_URL", pg.url, flush=True)
            inputs = pg.evaluate("""() => [...document.querySelectorAll('input')].map(i => ({ph: i.placeholder||'', v: i.value||'', vis: !!(i.offsetWidth||i.offsetHeight), cls: String(i.className).slice(0,60)})).filter(x => x.ph || x.v)""")
            print("INPUTS", json.dumps(inputs, ensure_ascii=True)[:1200], flush=True)
            panels = pg.evaluate("""() => [...document.querySelectorAll('div,section')].filter(e => e.innerText && e.innerText.length < 300 && (e.innerText.includes('링크') || e.innerText.includes('URL'))).slice(0,6).map(e => (e.className||'').slice(0,60) + ' :: ' + (e.innerText||'').replace(/\\n/g,' ').slice(0,120))""")
            print("PANELS", json.dumps(panels, ensure_ascii=True)[:1500], flush=True)
            btns = pg.evaluate("""() => [...document.querySelectorAll('button')].filter(b => b.offsetParent && b.innerText && b.innerText.length < 20).slice(0,40).map(b => (b.innerText||'').trim() + '|' + String(b.className).slice(0,50))""")
            print("BTNS", json.dumps(btns, ensure_ascii=True)[:1200], flush=True)
            pg.keyboard.press("Escape")
            pg.wait_for_timeout(500)
        except Exception as e:
            print("LINKBTN_ERR", repr(e)[:200], flush=True)
    try:
        pg.screenshot(path=r"C:\Temp\hsgedit_probe.jpg", quality=50, type="jpeg", timeout=8000)
    except Exception as e:
        print("SHOTERR", repr(e), flush=True)
    try:
        pg.close()
        print("TAB_CLOSED", flush=True)
    except Exception as e:
        print("TAB_CLOSE_ERR", repr(e), flush=True)
    print("DONE", flush=True)
