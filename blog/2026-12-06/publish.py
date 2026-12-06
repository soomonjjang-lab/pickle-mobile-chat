# -*- coding: utf-8 -*-
import json, sys, time, urllib.request
sys.path.insert(0, r"C:\Temp")
import article
from playwright.sync_api import sync_playwright

MODE = sys.argv[1] if len(sys.argv) > 1 else "dry"
print("MODE", MODE, flush=True)

def dl(url, path):
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        data = urllib.request.urlopen(req, timeout=60).read()
        open(path, "wb").write(data)
        print("DL", path, len(data), flush=True)
        return True
    except Exception as e:
        print("DLERR", path, repr(e), flush=True)
        return False

HERO = r"C:\Temp\gibuh-hero.png"
CARD = r"C:\Temp\gibuh-card.png"
dl(article.HERO_URL, HERO)
dl(article.CARD_URL, CARD)

def dismiss(pg):
    for _ in range(5):
        pop = pg.locator(".se-popup.se-popup-alert-confirm").first
        if pop.count() and pop.is_visible():
            print("POPUP", json.dumps(pop.inner_text()[:120], ensure_ascii=True), flush=True)
            try:
                pop.locator("button.se-popup-button-cancel").first.click()
            except Exception as e:
                print("POPERR", repr(e), flush=True)
            pg.wait_for_timeout(1200)
        else:
            break

def insert_image(pg, path, label):
    before = pg.evaluate("() => document.querySelectorAll('.se-component.se-image, .se-component.se-imageStrip').length")
    pg.click("button.se-image-toolbar-button")
    pg.wait_for_timeout(1800)
    inputs = pg.locator("input[type=file]")
    n = inputs.count()
    print("FILEINPUT", label, n, flush=True)
    if n:
        inputs.last.set_input_files(path)
    else:
        try:
            with pg.expect_file_chooser(timeout=8000) as fc:
                pg.get_by_text("내 PC", exact=True).first.click()
            fc.value.set_files(path)
            print("FILECHOOSER", label, flush=True)
        except Exception as e:
            print("IMGERR", label, repr(e), flush=True)
            pg.screenshot(path=rf"C:\Temp\img_{label}.jpg", quality=50, type="jpeg")
            return False
    pg.wait_for_timeout(9000)
    for sel in [".se-popup button:has-text('닫기')", "button:has-text('닫기')", ".se-image-popup-close"]:
        loc = pg.locator(sel)
        if loc.count() and loc.first.is_visible():
            try:
                loc.first.click()
                print("CLOSE", sel, flush=True)
                pg.wait_for_timeout(1200)
                break
            except Exception:
                pass
    after = pg.evaluate("() => document.querySelectorAll('.se-component.se-image, .se-component.se-imageStrip').length")
    print("IMGCOUNT", label, before, "->", after, flush=True)
    return after > before

with sync_playwright() as p:
    b = p.chromium.connect_over_cdp("http://127.0.0.1:9333")
    ctx = b.contexts[0]
    pg = ctx.new_page()
    pg.set_viewport_size({"width": 1600, "height": 1000})
    pg.goto("https://blog.naver.com/aokaij/postwrite", wait_until="domcontentloaded", timeout=60000)
    pg.wait_for_timeout(6500)
    dismiss(pg)
    print("URL", pg.url, flush=True)
    pg.click(".se-title-text .se-text-paragraph")
    pg.wait_for_timeout(300)
    pg.keyboard.insert_text(article.TITLE)
    pg.wait_for_timeout(500)
    print("TITLE_LEN", len(pg.evaluate("() => document.querySelector('.se-title-text').innerText")), flush=True)
    pg.locator(".se-components-wrap .se-component.se-text").first.click()
    pg.wait_for_timeout(300)
    first = True
    img_i = 0
    for kind, val in article.ITEMS:
        if kind == "img":
            img_i += 1
            ok = insert_image(pg, HERO if img_i == 1 else CARD, "img%d" % img_i)
            if not ok:
                print("ABORT img", flush=True)
                sys.exit(2)
            continue
        if not first:
            pg.keyboard.press("Enter")
            pg.wait_for_timeout(120)
        pg.keyboard.insert_text(val)
        pg.wait_for_timeout(120)
        if kind == "h":
            pg.keyboard.press("Shift+Home")
            pg.keyboard.press("Control+b")
            pg.keyboard.press("End")
            pg.wait_for_timeout(80)
        first = False
    pg.wait_for_timeout(1500)
    comps = pg.evaluate("() => [...document.querySelectorAll('.se-components-wrap .se-component')].map(c => (c.className||'').toString().split(' ')[1] || 'x')")
    print("COMPONENTS", json.dumps(comps, ensure_ascii=True), flush=True)
    body = pg.evaluate("() => document.querySelector('.se-components-wrap').innerText")
    print("BODYLEN", len(body), flush=True)
    texts = [v for k, v in article.ITEMS if k != "img"]
    missing = [t[:24] for t in texts if t.replace("\n", " ")[:30] not in body.replace("\n", " ")]
    print("MISSING_COUNT", len(missing), flush=True)
    print("MISSING", json.dumps(missing, ensure_ascii=True), flush=True)
    pg.screenshot(path=r"C:\Temp\pub_body.jpg", quality=50, type="jpeg")
    pg.click("button[class*=publish_btn]")
    pg.wait_for_timeout(2500)
    print("PANELTEXT", json.dumps(pg.evaluate("() => (document.querySelector('[class*=publish_wrap],[class*=publishWrap],.se-publish')||document.body).innerText.slice(0,600)"), ensure_ascii=True)[:1200], flush=True)
    cat_btn = pg.locator("button[class*=selectbox_button]").first
    print("CATBTN", cat_btn.count(), json.dumps(cat_btn.inner_text() if cat_btn.count() else "", ensure_ascii=True), flush=True)
    cat_btn.click()
    pg.wait_for_timeout(1200)
    pg.screenshot(path=r"C:\Temp\pub_cat.jpg", quality=50, type="jpeg")
    try:
        pg.get_by_text("정부지원금", exact=True).last.click()
        pg.wait_for_timeout(900)
    except Exception as e:
        print("CATERR", repr(e), flush=True)
    print("CATNOW", json.dumps(pg.locator("button[class*=selectbox_button]").first.inner_text(), ensure_ascii=True), flush=True)
    tag = pg.locator("input[placeholder*='태그']").first
    print("TAGINPUT", tag.count(), flush=True)
    if tag.count():
        for t in article.TAGS:
            tag.click()
            tag.fill(t)
            pg.keyboard.press("Enter")
            pg.wait_for_timeout(250)
    print("TAGS", json.dumps(pg.evaluate("() => [...document.querySelectorAll('[class*=tag]')].map(e => (e.innerText||'').trim()).filter(Boolean).slice(0,20)"), ensure_ascii=True)[:600], flush=True)
    pg.screenshot(path=r"C:\Temp\pub_panel.jpg", quality=50, type="jpeg")
    if MODE == "go":
        btn = pg.locator("button[class*=confirm_btn]").first
        print("PUBBTN", btn.count(), json.dumps(btn.inner_text() if btn.count() else "", ensure_ascii=True), flush=True)
        btn.click()
        pg.wait_for_timeout(9000)
        print("AFTER_URL", pg.url, flush=True)
        pg.screenshot(path=r"C:\Temp\pub_after.jpg", quality=50, type="jpeg")
    print("DONE", flush=True)
