# -*- coding: utf-8 -*-
import json, sys
from playwright.sync_api import sync_playwright

LOGNO = "224506225991"
URL = "https://blog.naver.com/PostUpdateForm.naver?blogId=aokaij&logNo=%s&categoryNo=14&parentCategoryNo=14" % LOGNO
TARGET = "https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?cntntsId=7874&mi=2304"

with sync_playwright() as p:
    b = p.chromium.connect_over_cdp("http://127.0.0.1:9333")
    ctx = b.contexts[0]
    pg = ctx.new_page()
    pg.set_viewport_size({"width": 1600, "height": 1100})
    pg.goto(URL, wait_until="domcontentloaded", timeout=60000)
    pg.wait_for_timeout(9000)
    print("URL", pg.url, flush=True)
    btns = pg.evaluate("""() => [...document.querySelectorAll('button[class*=toolbar-button]')].map(b => (b.className||'') + ' | ' + (b.getAttribute('aria-label')||b.getAttribute('data-name')||b.innerText||''))""")
    print("TOOLBARS", json.dumps(btns, ensure_ascii=True)[:1500], flush=True)
    last = pg.locator(".se-components-wrap .se-text-paragraph").last
    last.scroll_into_view_if_needed()
    last.click(click_count=3)
    pg.wait_for_timeout(600)
    lb = pg.locator("button.se-link-toolbar-button")
    print("LINKBTN", lb.count(), flush=True)
    if lb.count():
        lb.first.click()
        pg.wait_for_timeout(1800)
        pop = pg.evaluate("""() => [...document.querySelectorAll('.se-popup, [class*=popup]')].filter(e => e.offsetParent !== null).map(e => (e.innerText||'').replace(/\\n/g,' / ').slice(0,160))""")
        print("POPUPS", json.dumps(pop, ensure_ascii=True)[:900], flush=True)
        inp = pg.evaluate("""() => [...document.querySelectorAll('input')].filter(e => e.offsetParent !== null).map(e => (e.getAttribute('placeholder')||'') + ' :: ' + (e.value||''))""")
        print("INPUTS", json.dumps(inp, ensure_ascii=True)[:600], flush=True)
        pg.screenshot(path=r"C:\Temp\linkpop.jpg", quality=55, type="jpeg")
    print("DONE", flush=True)
