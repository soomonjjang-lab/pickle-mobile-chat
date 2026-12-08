# -*- coding: utf-8 -*-
import json, base64, sys
from playwright.sync_api import sync_playwright

LOGN = "224508862283"


def out(o):
    print("===BEGIN===")
    print(base64.b64encode(json.dumps(o, ensure_ascii=False).encode("utf-8")).decode())
    print("===END===")


R = {}
try:
    with sync_playwright() as p:
        b = p.chromium.connect_over_cdp("http://127.0.0.1:9333")
        ctx = b.contexts[0]
        pg = ctx.new_page()
        pg.set_viewport_size({"width": 500, "height": 1000})
        try:
            pg.goto("https://m.blog.naver.com/aokaij/" + LOGN, wait_until="domcontentloaded", timeout=60000)
            pg.wait_for_timeout(7000)
            R["url"] = pg.url
            R["title"] = pg.evaluate("() => (document.querySelector('.se-title-text')||{}).innerText || (document.querySelector('title')||{}).innerText || ''")
            R["paras"] = pg.evaluate("""() => [...document.querySelectorAll('.se-main-container .se-text-paragraph')].map(p => ({
                t: (p.innerText||'').replace(/\\u200b/g,'').trim(),
                b: !!p.querySelector('b,strong')
            }))""")
            R["images"] = pg.evaluate("() => document.querySelectorAll('.se-main-container .se-component.se-image').length")
            R["links"] = pg.evaluate("""() => [...document.querySelectorAll('.se-main-container a')].map(a => a.getAttribute('href')||'').filter(h => h.indexOf('http') === 0)""")
            R["bodylen"] = pg.evaluate("() => { const m=document.querySelector('.se-main-container'); return m ? m.innerText.length : 0 }")
            R["tags"] = pg.evaluate("""() => [...document.querySelectorAll('.post_tag a, .wrap_tag a, a[href*="tagName"]')].map(a => (a.innerText||'').trim()).filter(Boolean)""")
        except Exception as e:
            R["err"] = str(e)[:300]
        try:
            pg.close()
            R["tab_closed"] = True
        except Exception:
            pass
except Exception as e:
    R["error"] = str(e)[:300]
out(R)
