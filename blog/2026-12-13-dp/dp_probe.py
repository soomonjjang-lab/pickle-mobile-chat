# -*- coding: utf-8 -*-
import json, sys
sys.path.insert(0, r"C:\Temp")
from playwright.sync_api import sync_playwright
import article

TEXTS = [v for k, v in article.ITEMS if k != "img"]
LOGN = "224514894059"
with sync_playwright() as p:
    b = p.chromium.connect_over_cdp("http://127.0.0.1:9333")
    ctx = b.contexts[0]
    pg = ctx.new_page()
    pg.set_viewport_size({"width": 500, "height": 1000})
    pg.goto("https://m.blog.naver.com/aokaij/" + LOGN, wait_until="domcontentloaded", timeout=60000)
    pg.wait_for_timeout(6000)
    paras = pg.evaluate("""() => [...document.querySelectorAll('.se-main-container .se-text-paragraph')].map(p => (p.innerText||'').replace(/\\u200b/g,'').trim())""")
    body = pg.evaluate("() => { const m=document.querySelector('.se-main-container'); return m ? m.innerText : ''; }")
    flat = body.replace("\u200b", "").replace("\n", " ")
    print("PARAS", len(paras), "BODY", len(body), flush=True)
    for t in TEXTS:
        if t.replace("\n", " ")[:30] in flat:
            continue
        print("MISS", json.dumps(t[:30], ensure_ascii=True), flush=True)
        # find the closest rendered paragraph
        for x in paras:
            if x[:8] == t[:8]:
                print(" REND", json.dumps(x[:40], ensure_ascii=True), "len", len(x), "srclen", len(t), flush=True)
                for i, (c1, c2) in enumerate(zip(t, x)):
                    if c1 != c2:
                        print("  DIFF", i, json.dumps(t[max(0,i-5):i+5], ensure_ascii=True), json.dumps(x[max(0,i-5):i+5], ensure_ascii=True), flush=True)
                        break
        i = flat.find(t[:12])
        print(" FLATCTX", json.dumps(flat[max(0,i-5):i+40], ensure_ascii=True), flush=True)
    pg.close()
print("PROBE END", flush=True)
