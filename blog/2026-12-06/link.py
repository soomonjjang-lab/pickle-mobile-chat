# -*- coding: utf-8 -*-
import json, sys
sys.path.insert(0, r"C:\Temp")
import article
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
    n0 = pg.evaluate("() => document.querySelectorAll('.se-components-wrap .se-text-paragraph').length")
    last = pg.locator(".se-components-wrap .se-text-paragraph").last
    print("LASTTEXT", json.dumps(last.inner_text()[:60], ensure_ascii=True), flush=True)
    last.scroll_into_view_if_needed()
    last.click(click_count=3)
    pg.wait_for_timeout(600)
    lb = pg.locator("button.se-link-toolbar-button")
    print("LINKBTN", lb.count(), flush=True)
    lb.first.click()
    pg.wait_for_timeout(1600)
    inp = pg.locator("input[placeholder*='URL']").first
    print("URLINPUT", inp.count(), flush=True)
    inp.click()
    pg.keyboard.type(TARGET, delay=8)
    pg.wait_for_timeout(900)
    pg.screenshot(path=r"C:\Temp\link1.jpg", quality=55, type="jpeg")
    pg.keyboard.press("Enter")
    pg.wait_for_timeout(1800)
    html_last = pg.evaluate("() => { const ps=[...document.querySelectorAll('.se-components-wrap .se-text-paragraph')]; return ps[ps.length-1].innerHTML; }")
    print("LASTHTML", json.dumps(html_last, ensure_ascii=True)[:400], flush=True)
    linked = "nts.go.kr" in html_last and ("data-href" in html_last or "se-link" in html_last)
    print("LINKED", linked, flush=True)
    html_all = pg.evaluate("() => document.querySelector('.se-components-wrap').innerHTML")
    ncomp = pg.evaluate("() => document.querySelectorAll('.se-components-wrap .se-component.se-image').length")
    body = pg.evaluate("() => document.querySelector('.se-components-wrap').innerText")
    texts = [v for k, v in article.ITEMS if k != "img"]
    missing = [t[:20] for t in texts if t.replace("\n", " ")[:30] not in body.replace("\n", " ")]
    print("MISSING", len(missing), json.dumps(missing, ensure_ascii=True), "IMAGES", ncomp, "PARAS", n0, flush=True)
    pg.screenshot(path=r"C:\Temp\link2.jpg", quality=55, type="jpeg")
    if linked and not missing and ncomp == 2:
        pg.click("button[class*=publish_btn]")
        pg.wait_for_timeout(2500)
        btn = pg.locator("button[class*=confirm_btn]").first
        print("SAVEBTN", json.dumps(btn.inner_text() if btn.count() else "none", ensure_ascii=True), flush=True)
        btn.click()
        pg.wait_for_timeout(9000)
        print("AFTER_URL", pg.url, flush=True)
    else:
        print("NOT_SAVED", flush=True)
    print("DONE", flush=True)
