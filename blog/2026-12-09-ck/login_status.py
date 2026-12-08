# -*- coding: utf-8 -*-
from playwright.sync_api import sync_playwright
try:
    with sync_playwright() as p:
        b = p.chromium.connect_over_cdp("http://127.0.0.1:9333")
        ctx = b.contexts[0]
        pg = ctx.new_page()
        pg.goto("https://blog.naver.com/aokaij/postwrite", wait_until="domcontentloaded", timeout=45000)
        pg.wait_for_timeout(6000)
        url = pg.url
        print("URL", url, flush=True)
        print("LOGIN", "YES" if ("nidlogin" not in url and "postwrite" in url) else "NO", flush=True)
        try:
            print("EDITOR", pg.locator(".se-title-text").count(), flush=True)
        except Exception:
            pass
        pg.close()
except Exception as e:
    print("ERR", repr(e)[:200], flush=True)
