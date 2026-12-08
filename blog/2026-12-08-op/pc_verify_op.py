# -*- coding: utf-8 -*-
import json, sys
sys.path.insert(0, r"C:\Temp")
from playwright.sync_api import sync_playwright
import article

LOGN = sys.argv[1] if len(sys.argv) > 1 else "224508000000"
HEADS = [v.strip() for k, v in article.ITEMS if k == "h"]
TEXTS = [v for k, v in article.ITEMS if k != "img"]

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
            R["title"] = pg.evaluate("() => (document.querySelector('.se-title-text')||{}).innerText || ''")
            paras = pg.evaluate("""() => [...document.querySelectorAll('.se-main-container .se-text-paragraph')].map(p => ({
                t: (p.innerText||'').replace(/\\u200b/g,'').trim(),
                b: !!p.querySelector('b,strong')
            }))""")
            body = pg.evaluate("() => { const m=document.querySelector('.se-main-container'); return m ? m.innerText : '' }")
            R["paras"] = len(paras)
            R["bodylen"] = len(body)
            R["images"] = pg.evaluate("() => document.querySelectorAll('.se-main-container .se-component.se-image').length")
            R["links"] = pg.evaluate("""() => [...document.querySelectorAll('.se-main-container a')].map(a => a.getAttribute('href')||'').filter(h => h.indexOf('http') === 0)""")
            flat = body.replace("\u200b", "").replace("\n", " ")
            R["missing"] = [t[:20] for t in TEXTS if t.replace("\n", " ")[:30] not in flat]
            got_heads = [x["t"] for x in paras if x["b"]]
            exp = set(HEADS)
            R["bold_count"] = len(got_heads)
            R["bold_not_heading"] = [t[:20] for t in got_heads if t not in exp]
            R["heading_not_bold"] = [t[:20] for t in HEADS if t not in got_heads]
            R["tag_chips"] = pg.evaluate("""() => [...document.querySelectorAll('.post_tag a, .wrap_tag a')].map(a => (a.innerText||'').trim()).length""")
        except Exception as e:
            R["err"] = str(e)[:300]
        try:
            pg.close()
            R["tab_closed"] = True
        except Exception:
            pass
except Exception as e:
    R["error"] = str(e)[:300]
print("VERIFY_JSON " + json.dumps(R, ensure_ascii=True))
