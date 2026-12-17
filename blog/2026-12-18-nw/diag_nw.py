# -*- coding: utf-8 -*-
"""수정 폼을 열어 본문 문단을 전부 읽기만 한다(저장 안 함)."""
import json
from playwright.sync_api import sync_playwright

URL = ("https://blog.naver.com/PostUpdateForm.naver?blogId=aokaij&logNo=224521167944"
       "&categoryNo=14&parentCategoryNo=14")
PARA_SEL = ".se-components-wrap .se-component.se-text .se-text-paragraph"

with sync_playwright() as p:
    b = p.chromium.connect_over_cdp("http://127.0.0.1:9333")
    ctx = b.contexts[0]
    for _p0 in list(ctx.pages):
        try:
            u0 = _p0.url or ""
            if "postwrite" in u0 or "PostWriteForm" in u0 or "PostUpdateForm" in u0:
                _p0.close()
        except Exception:
            pass
    pg = ctx.new_page()
    pg.set_viewport_size({"width": 1600, "height": 1000})
    pg.goto(URL, wait_until="domcontentloaded", timeout=60000)
    pg.wait_for_timeout(7000)
    pop = pg.locator(".se-popup.se-popup-alert-confirm").first
    if pop.count() and pop.is_visible():
        print("POPUP", json.dumps(pop.inner_text()[:120], ensure_ascii=True), flush=True)
        pop.locator("button.se-popup-button-confirm").first.click()
        pg.wait_for_timeout(2000)
    try:
        pg.wait_for_selector(".se-title-text .se-text-paragraph", timeout=25000)
    except Exception:
        print("TITLE_NOT_READY", flush=True)
    texts = pg.evaluate("""() => [...document.querySelectorAll('.se-components-wrap .se-component.se-text .se-text-paragraph')]
        .map(p => (p.innerText||'').replace(/\\u200b/g,'').trim())""")
    print("COUNT", len(texts), flush=True)
    for i, t in enumerate(texts):
        print("P%02d|%s|%s" % (i, len(t), t[:70]), flush=True)
    try:
        pg.close()
    except Exception:
        pass
    print("DIAG DONE", flush=True)
