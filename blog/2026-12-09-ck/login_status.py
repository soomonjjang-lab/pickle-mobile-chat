# -*- coding: utf-8 -*-
from playwright.sync_api import sync_playwright
try:
    with sync_playwright() as p:
        b = p.chromium.connect_over_cdp("http://127.0.0.1:9333")
        ctx = b.contexts[0]
        pg = ctx.new_page()
        pg.goto("https://blog.naver.com/aokaij", wait_until="domcontentloaded", timeout=45000)
        pg.wait_for_timeout(4000)
        url = pg.url
        title = pg.title()
        logged = ("nidlogin" not in url) and ("로그인" not in title)
        print("OLD_URL", url, flush=True)
        print("OLD_TITLE", title, flush=True)
        print("OLD_LOGIN", "YES" if logged else "NO", flush=True)
        pg.close()
except Exception as e:
    print("OLD_ERR", repr(e)[:200], flush=True)
