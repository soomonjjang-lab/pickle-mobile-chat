# -*- coding: utf-8 -*-
import json, sys
sys.path.insert(0, r"C:\Temp")
import article
from playwright.sync_api import sync_playwright

LOGNO = "224506225991"
URL = "https://blog.naver.com/PostUpdateForm.naver?blogId=aokaij&logNo=%s&categoryNo=14&parentCategoryNo=14" % LOGNO
HEADS = set(v.strip() for k, v in article.ITEMS if k == "h")

def state(pg):
    return pg.evaluate("""() => [...document.querySelectorAll('.se-components-wrap .se-text-paragraph')].map(p => ({
        t: (p.innerText||'').replace(/\\u200b/g,'').trim(),
        b: !!p.querySelector('b')
    }))""")

def sel_toggle(pg, idx):
    loc = pg.locator(".se-components-wrap .se-text-paragraph").nth(idx)
    loc.scroll_into_view_if_needed()
    loc.click(click_count=3)
    pg.wait_for_timeout(400)
    pg.keyboard.press("Control+b")
    pg.wait_for_timeout(400)

with sync_playwright() as p:
    b = p.chromium.connect_over_cdp("http://127.0.0.1:9333")
    ctx = b.contexts[0]
    pg = ctx.new_page()
    pg.set_viewport_size({"width": 1600, "height": 1100})
    pg.goto(URL, wait_until="domcontentloaded", timeout=60000)
    pg.wait_for_timeout(9000)
    print("URL", pg.url, flush=True)
    st = state(pg)
    print("PARAS", len(st), flush=True)
    print("BEFORE", json.dumps([(e["b"], e["t"][:28]) for e in st], ensure_ascii=True), flush=True)

    for _pass in range(3):
        st = state(pg)
        todo = [(i, e["t"][:24], e["b"], e["t"] in HEADS) for i, e in enumerate(st)
                if e["t"] and e["b"] != (e["t"] in HEADS)]
        print("PASS", _pass, "TODO", len(todo), json.dumps(todo, ensure_ascii=True), flush=True)
        if not todo:
            break
        for i, label, cur, want in todo:
            sel_toggle(pg, i)
            pg.wait_for_timeout(250)
    pg.wait_for_timeout(1200)
    st2 = state(pg)
    print("AFTER", json.dumps([(e["b"], e["t"][:28]) for e in st2], ensure_ascii=True), flush=True)
    body = pg.evaluate("() => document.querySelector('.se-components-wrap').innerText")
    joined = body.replace("\u200b", "")
    texts = [v for k, v in article.ITEMS if k != "img"]
    missing = [t[:20] for t in texts if t.replace("\n", " ")[:30] not in joined.replace("\n", " ")]
    ncomp = pg.evaluate("() => document.querySelectorAll('.se-components-wrap .se-component.se-image').length")
    ok_state = all((e["t"] in HEADS) == e["b"] for e in st2 if e["t"])
    print("MISSING", len(missing), json.dumps(missing, ensure_ascii=True), "IMAGES", ncomp, "STATE_OK", ok_state, flush=True)
    pg.screenshot(path=r"C:\Temp\fix_bold.jpg", quality=55, type="jpeg")
    if not missing and ncomp == 2 and ok_state:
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
