# -*- coding: utf-8 -*-
"""13시 주거지원 글(224527827954) 수정 폼 구조 진단 — 읽기만 한다(저장·발행 없음)."""
import json, sys
from playwright.sync_api import sync_playwright

LOGNO = "224527827954"
URL = ("https://blog.naver.com/PostUpdateForm.naver?blogId=aokaij&logNo=%s"
       "&categoryNo=14&parentCategoryNo=14" % LOGNO)

def dismiss(pg, action="confirm"):
    hit = False
    for _ in range(5):
        pop = pg.locator(".se-popup.se-popup-alert-confirm").first
        if pop.count() and pop.is_visible():
            print("POPUP", action, json.dumps(pop.inner_text()[:140], ensure_ascii=True), flush=True)
            try:
                if action == "confirm":
                    pop.locator("button.se-popup-button-confirm").first.click()
                else:
                    pop.locator("button.se-popup-button-cancel").first.click()
                hit = True
            except Exception as e:
                print("POPERR", repr(e), flush=True)
            pg.wait_for_timeout(1500)
        else:
            break
    return hit

with sync_playwright() as p:
    b = p.chromium.connect_over_cdp("http://127.0.0.1:9333")
    ctx = b.contexts[0]
    print("PAGES0", json.dumps([x.url[:70] for x in ctx.pages], ensure_ascii=True), flush=True)
    for _p0 in list(ctx.pages):
        try:
            u0 = _p0.url or ""
            if "postwrite" in u0 or "PostWriteForm" in u0 or "PostUpdateForm" in u0:
                print("CLOSE_PRE", u0[:100], flush=True)
                _p0.close()
        except Exception:
            pass
    pg = ctx.new_page()
    pg.set_viewport_size({"width": 1600, "height": 1000})
    pg.goto(URL, wait_until="domcontentloaded", timeout=60000)
    pg.wait_for_timeout(7000)
    print("URL", pg.url, flush=True)
    print("PGTITLE", json.dumps(pg.title(), ensure_ascii=True), flush=True)
    if "nidlogin" in pg.url or "nid.naver.com" in pg.url:
        print("LOGIN_REQUIRED", flush=True)
        try:
            pg.close()
        except Exception:
            pass
        print("DONE", flush=True)
        sys.exit(3)
    dismiss(pg, "confirm")
    pg.wait_for_timeout(2000)
    try:
        pg.wait_for_selector(".se-title-text .se-text-paragraph", timeout=25000)
    except Exception as e:
        print("TITLE_NOT_READY", repr(e)[:120], flush=True)
    try:
        print("TITLE", json.dumps(pg.evaluate("() => document.querySelector('.se-title-text').innerText"), ensure_ascii=True), flush=True)
    except Exception as e:
        print("TITLE_ERR", repr(e)[:120], flush=True)

    seq = pg.evaluate("""() => {
        const nodes = [...document.querySelectorAll('.se-components-wrap .se-component')];
        const out = [];
        let pi = 0;
        nodes.forEach((n, ci) => {
            const cls = n.className || '';
            if (cls.indexOf('se-image') >= 0) { out.push({ci: ci, k: 'img', cls: cls.slice(0, 60)}); return; }
            if (cls.indexOf('se-text') < 0) { out.push({ci: ci, k: 'other', cls: cls.slice(0, 60)}); return; }
            for (const p of n.querySelectorAll('.se-text-paragraph')) {
                const t = (p.innerText || '').replace(/\\u200b/g, '').trim();
                out.push({ci: ci, pi: pi, k: 'p', t: t.slice(0, 70), full: t, b: !!p.querySelector('b'),
                          a: !!p.querySelector('a'), ahref: p.querySelector('a') ? (p.querySelector('a').getAttribute('href') || '') : ''});
                pi++;
            }
        });
        return out;
    }""")
    print("SEQ_N", len(seq), flush=True)
    for e in seq:
        print("SEQ", json.dumps({k: v for k, v in e.items() if k != 'full'}, ensure_ascii=True), flush=True)

    html = pg.evaluate("() => document.querySelector('.se-components-wrap').innerHTML")
    print("HTML_LEN", len(html), "CNT_482", html.count("148978482"), "CNT_501", html.count("148978501"), flush=True)
    i = html.find("148978482")
    print("CTX1", json.dumps(html[max(0, i-400):i+200], ensure_ascii=True)[:1600], flush=True)
    i2 = html.find("148978482", i + 10) if i >= 0 else -1
    if i2 >= 0:
        print("CTX2", json.dumps(html[max(0, i2-400):i2+200], ensure_ascii=True)[:1600], flush=True)
    try:
        print("TAIL_HTML", json.dumps(html[-2500:], ensure_ascii=True)[:2600], flush=True)
    except Exception as e:
        print("TAIL_ERR", repr(e), flush=True)
    try:
        pg.screenshot(path=r"C:\Temp\hsgedit_diag.jpg", quality=50, type="jpeg", timeout=8000)
    except Exception as e:
        print("SHOTERR", repr(e), flush=True)
    try:
        pg.close()
        print("TAB_CLOSED", flush=True)
    except Exception as e:
        print("TAB_CLOSE_ERR", repr(e), flush=True)
    print("DONE", flush=True)
