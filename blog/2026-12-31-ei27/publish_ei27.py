# -*- coding: utf-8 -*-
import json, sys, time, urllib.request, os
sys.path.insert(0, r"C:\Temp")
from playwright.sync_api import sync_playwright

MODE = sys.argv[1] if len(sys.argv) > 1 else "dry"
print("MODE", MODE, flush=True)

BASE = "https://raw.githubusercontent.com/soomonjjang-lab/pickle-mobile-chat/main/blog/2026-12-31-ei27"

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

if not os.path.exists(r"C:\Temp\article.py"):
    dl(BASE + "/article_ei27.py?v=" + str(int(time.time())), r"C:\Temp\article.py")
else:
    print("ARTICLE_PREFETCHED", flush=True)
import article
print("TAGDEF", json.dumps(article.TAGS, ensure_ascii=True), flush=True)
print("ARTTITLE", json.dumps(article.TITLE, ensure_ascii=True), flush=True)
if "2027 고용보험 월 80만원" not in article.TITLE or len(article.ITEMS) < 20:
    print("ABORT article wrong version", flush=True)
    sys.exit(6)

HERO = r"C:\Temp\ei-hero.png"
CARD = r"C:\Temp\ei-card.png"
if not os.path.exists(HERO):
    dl(BASE + "/ei-hero.png", HERO)
if not os.path.exists(CARD):
    dl(BASE + "/ei-card.png", CARD)

HEADS = set(v.strip() for k, v in article.ITEMS if k == "h")
LINKKEY = "law.go.kr"

def dismiss(pg, action="cancel"):
    hit = False
    for _ in range(5):
        pop = pg.locator(".se-popup.se-popup-alert-confirm").first
        if pop.count() and pop.is_visible():
            print("POPUP", action, json.dumps(pop.inner_text()[:120], ensure_ascii=True), flush=True)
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

def count_w32770():
    """OS 파일 열기 대화상자(#32770)가 chrome에 남아 있는지 세는 안전망(로컬 전용, 실패하면 -1)."""
    return -1


def insert_image(pg, path, label):
    """이미지는 Playwright 파일 선택기 가로채기(expect_file_chooser)로 넣는다.
    button.se-image-toolbar-button을 그냥 클릭하면 Windows OS '열기' 대화상자(#32770)가 떠서
    업로드 뒤에도 창이 남는다(2026-12-12 23:22 성현 님 지적). expect_file_chooser는 OS 창을 띄우지 않는다."""
    before = pg.evaluate("() => document.querySelectorAll('.se-component.se-image, .se-component.se-imageStrip').length")
    okchooser = False
    try:
        with pg.expect_file_chooser(timeout=15000) as fc_info:
            pg.click("button.se-image-toolbar-button")
        fc_info.value.set_files(path)
        okchooser = True
        print("FILECHOOSER", label, flush=True)
    except Exception as e:
        print("CHOOSER_ERR", label, repr(e)[:180], flush=True)
    if not okchooser:
        # 폴백: 이미 열려 있는 file input에 직접 넣는다(OS 창을 새로 띄우지 않는다).
        try:
            inputs = pg.locator("input[type=file]")
            n = inputs.count()
            print("FILEINPUT_FALLBACK", label, n, flush=True)
            if n:
                inputs.last.set_input_files(path)
                okchooser = True
        except Exception as e:
            print("IMGERR", label, repr(e)[:180], flush=True)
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


def overlay_state(pg):
    return pg.evaluate("""() => ({help: document.querySelectorAll('h1.se-help-title').length,
        dim: document.querySelectorAll('.container__O3PGu').length})""")

def clear_overlays(pg, why=""):
    st = overlay_state(pg)
    print("OVERLAY", why, json.dumps(st, ensure_ascii=True), flush=True)
    if not st["help"] and not st["dim"]:
        return True
    try:
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(700)
    except Exception:
        pass
    for sel in ["button[aria-label*='닫기']", "button[class*=close]", ".se-help-close",
                "button:has-text('닫기')", "button:has-text('확인')"]:
        loc = pg.locator(sel)
        if loc.count():
            try:
                if loc.first.is_visible():
                    loc.first.click(timeout=3000)
                    print("OVERLAY_CLICK", sel, flush=True)
                    pg.wait_for_timeout(800)
            except Exception:
                pass
        if not overlay_state(pg)["help"]:
            break
    st = overlay_state(pg)
    if st["help"] or st["dim"]:
        try:
            pg.evaluate("""() => { document.querySelectorAll('h1.se-help-title').forEach(h => {
                let p = h.closest('div[class*=container]'); if (p) p.remove(); });
                document.querySelectorAll('.container__O3PGu').forEach(e => e.remove()); }""")
            print("OVERLAY_REMOVED_JS", flush=True)
            pg.wait_for_timeout(600)
        except Exception as e:
            print("OVERLAY_JSERR", repr(e), flush=True)
    st = overlay_state(pg)
    print("OVERLAY_AFTER", why, json.dumps(st, ensure_ascii=True), flush=True)
    return not st["help"] and not st["dim"]

PARA_SEL = ".se-components-wrap .se-component.se-text .se-text-paragraph"

def last_para(pg):
    return pg.evaluate("""() => { const ps=[...document.querySelectorAll('.se-components-wrap .se-component.se-text .se-text-paragraph')];
        for (let i = ps.length - 1; i >= 0; i--) { const t = (ps[i].innerText || '').replace(/\\u200b/g, '').trim(); if (t) return t; }
        return ''; }""")


def click_below_last_image(pg):
    """이미지 삽입 뒤 SE 에디터의 내부 커서가 풀린다. 이미지 컴포넌트 아래 빈 문단을 실제 마우스로 눌러 커서를 되돌린다."""
    for attempt in range(3):
        try:
            box = pg.evaluate("""() => {
                const comps = [...document.querySelectorAll('.se-components-wrap .se-component')];
                for (let i = comps.length - 1; i >= 0; i--) {
                    if (/se-image/.test(comps[i].className)) {
                        const r = comps[i].getBoundingClientRect();
                        return {x: r.left + r.width / 2, y: r.bottom + 14, b: r.bottom, vh: window.innerHeight, w: r.width};
                    }
                }
                return null;
            }""")
            if not box:
                print("BELOWIMG_NOBOX", flush=True)
                return False
            if box["b"] > box["vh"] - 80:
                pg.evaluate("window.scrollBy(0, %d)" % int(box["b"] - box["vh"] + 260))
                pg.wait_for_timeout(400)
                continue
            pg.mouse.click(box["x"], box["y"])
            pg.wait_for_timeout(350)
            print("BELOWIMG_CLICK", json.dumps(box, ensure_ascii=True), flush=True)
            return True
        except Exception as e:
            print("BELOWIMG_ERR", attempt, repr(e)[:110], flush=True)
            pg.wait_for_timeout(400)
    return False


def body_state(pg):
    return pg.evaluate("""() => {
        const nodes = [...document.querySelectorAll('.se-components-wrap .se-component')];
        const seq = [];
        for (const n of nodes) {
            const cls = n.className || '';
            if (cls.indexOf('se-image') >= 0) { seq.push({k:'img'}); continue; }
            if (cls.indexOf('se-text') < 0) continue;
            for (const p of n.querySelectorAll('.se-text-paragraph')) {
                seq.push({k:'p', t:(p.innerText||'').replace(/\\u200b/g,'').trim(), b: !!p.querySelector('b')});
            }
        }
        return seq;
    }""")

def para_state(pg):
    return [e for e in body_state(pg) if e["k"] == "p"]

def fix_bold(pg):
    for _pass in range(3):
        st = para_state(pg)
        todo = [(i, e["t"][:22], e["b"], e["t"] in HEADS) for i, e in enumerate(st)
                if e["t"] and e["b"] != (e["t"] in HEADS)]
        print("BOLDPASS", _pass, "TODO", len(todo), json.dumps(todo, ensure_ascii=True), flush=True)
        if not todo:
            return True
        for i, label, cur, want in todo:
            loc = pg.locator(PARA_SEL).nth(i)
            loc.scroll_into_view_if_needed()
            loc.click(click_count=3)
            pg.wait_for_timeout(350)
            pg.keyboard.press("Control+b")
            pg.wait_for_timeout(350)
    st = para_state(pg)
    return all((e["t"] in HEADS) == e["b"] for e in st if e["t"])

with sync_playwright() as p:
    b = p.chromium.connect_over_cdp("http://127.0.0.1:9333")
    print("CDP_OK contexts", len(b.contexts), flush=True)
    ctx = b.contexts[0]
    for _pg in ctx.pages:
        try:
            print("PREPAGE", json.dumps({"u": _pg.url, "t": _pg.title()}, ensure_ascii=True), flush=True)
        except Exception:
            pass
    for _p0 in list(ctx.pages):
        try:
            u0 = _p0.url or ""
            if "postwrite" in u0 or "PostWriteForm" in u0:
                print("CLOSE_PRE", u0, flush=True)
                _p0.close()
        except Exception:
            pass
    pg = ctx.new_page()
    pg.set_viewport_size({"width": 1600, "height": 1000})
    pg.goto("https://blog.naver.com/aokaij/postwrite", wait_until="domcontentloaded", timeout=60000)
    pg.wait_for_timeout(6500)
    had_popup = dismiss(pg, "confirm")
    if had_popup:
        print("DRAFT_CONTINUE_RESET", flush=True)
        pg.wait_for_timeout(3500)
        try:
            pg.click(".se-title-text .se-text-paragraph", timeout=12000)
            pg.keyboard.press("Control+a")
            pg.wait_for_timeout(250)
            pg.keyboard.press("Delete")
            pg.wait_for_timeout(600)
        except Exception as e:
            print("RESET_TITLE_ERR", repr(e)[:120], flush=True)
        for _k in range(3):
            try:
                pg.locator(".se-components-wrap .se-component.se-text .se-text-paragraph").first.click(timeout=6000)
                pg.wait_for_timeout(250)
                pg.keyboard.press("Control+a")
                pg.wait_for_timeout(200)
                pg.keyboard.press("Delete")
                pg.wait_for_timeout(500)
            except Exception as e:
                print("RESET_BODY_ERR", repr(e)[:120], flush=True)
        blen = pg.evaluate("() => { const w = document.querySelector('.se-components-wrap'); return w ? (w.innerText||'').length : -1; }")
        print("AFTER_RESET_BODYLEN", blen, flush=True)
    pg.wait_for_timeout(1200)
    print("URL", pg.url, flush=True)
    print("PGTITLE", json.dumps(pg.title(), ensure_ascii=True), flush=True)
    if "nidlogin" in pg.url or "postwrite" not in pg.url:
        print("LOGIN_REQUIRED", pg.url, flush=True)
        try:
            pg.close()
        except Exception:
            pass
        print("DONE", flush=True)
        sys.exit(3)
    try:
        pg.wait_for_selector(".se-title-text .se-text-paragraph", timeout=25000)
        print("TITLE_READY", flush=True)
    except Exception as e:
        print("TITLE_NOT_READY", repr(e)[:120], flush=True)
    pg.click(".se-title-text .se-text-paragraph", timeout=15000)
    pg.wait_for_timeout(300)
    pg.keyboard.insert_text(article.TITLE)
    pg.wait_for_timeout(500)
    print("TITLE", json.dumps(pg.evaluate("() => document.querySelector('.se-title-text').innerText"), ensure_ascii=True), flush=True)
    pg.locator(".se-components-wrap .se-component.se-text .se-text-paragraph").first.click()
    pg.wait_for_timeout(400)
    focus_ok = pg.evaluate("() => { const a = document.activeElement; return !!(a && a.closest && a.closest('.se-components-wrap')); }")
    print("FOCUS_IN_BODY", focus_ok, flush=True)
    print("FOCUS_INFO", pg.evaluate("() => { const a = document.activeElement; return (a && a.className) ? String(a.className).slice(0,60) : 'none'; }"), flush=True)
    # --- v2 (2026-12-12 15:40, 가독성): 문단 사이에 빈 문단 1개를 넣는다.
    # 네이버 뷰어의 .se-text-paragraph는 margin/padding이 0이라, Enter 1번(=문단 나누기)만으로는
    # 문단 사이 여백이 '줄간격과 동일'해져 글이 한 덩어리로 보인다. Enter 2번 = 빈 문단 1개.
    # 이미지 뒤에는 에디터가 빈 문단을 자동으로 만들므로 Enter 1번만 누른다(2번이면 빈 줄 2개).
    first = True
    prev_img = False
    img_i = 0
    fail_texts = []
    for kind, val in article.ITEMS:
        if kind == "img":
            img_i += 1
            ok = insert_image(pg, HERO if img_i == 1 else CARD, "img%d" % img_i)
            if not ok:
                print("ABORT img", flush=True)
                sys.exit(2)
            click_below_last_image(pg)
            prev_img = True
            continue
        if first:
            pg.locator(PARA_SEL).first.click()
            pg.wait_for_timeout(300)
            pg.keyboard.insert_text(val)
            pg.wait_for_timeout(300)
            print("TYPE1", json.dumps(last_para(pg)[:20], ensure_ascii=True), flush=True)
            if last_para(pg)[:20] != val[:20]:
                fail_texts.append(val[:20])
            first = False
            prev_img = False
            continue
        pg.keyboard.press("Enter")
        pg.wait_for_timeout(120)
        if not prev_img:
            pg.keyboard.press("Enter")
            pg.wait_for_timeout(120)
        pg.keyboard.insert_text(val)
        pg.wait_for_timeout(180)
        got = last_para(pg)
        if got[:20] != val[:20]:
            print("TYPE_MISS", json.dumps(got[:26], ensure_ascii=True), json.dumps(val[:26], ensure_ascii=True), flush=True)
            fail_texts.append(val[:20])
        prev_img = False
    print("TYPE_FAILS", len(fail_texts), json.dumps(fail_texts[:5], ensure_ascii=True), flush=True)
    if fail_texts:
        print("ABORT typefails", flush=True)
        sys.exit(7)
    pg.wait_for_timeout(1500)
    # 빈 문단(문단 간격) 검증: 빈 문단 수와, 빈 줄 없이 붙어 있는 문단 쌍(ADJ)의 수를 찍는다.
    seq_all = body_state(pg)
    empt = sum(1 for e in seq_all if e["k"] == "p" and not e["t"])
    adj = []
    prev_t = None
    for e in seq_all:
        if e["k"] == "img" or not e["t"]:
            prev_t = None
            continue
        if prev_t is not None:
            adj.append((prev_t[:16], e["t"][:16]))
        prev_t = e["t"]
    print("GAPS empty", empt, "TEXTS", sum(1 for e in seq_all if e["k"] == "p" and e["t"]),
          "ADJ", len(adj), json.dumps(adj[:4], ensure_ascii=True), flush=True)
    if adj or empt < 18:
        print("GAPS_BAD adjacent-or-few-blank paragraphs; not publishable", flush=True)
        if MODE == "go":
            print("ABORT gaps", flush=True)
            sys.exit(4)
    body = pg.evaluate("() => document.querySelector('.se-components-wrap').innerText")
    joined = body.replace("\u200b", "")
    texts = [v for k, v in article.ITEMS if k != "img"]
    missing = [t[:24] for t in texts if t.replace("\n", " ")[:30] not in joined.replace("\n", " ")]
    print("PARAS", len(para_state(pg)), "BODYLEN", len(body), "MISSING", len(missing), json.dumps(missing, ensure_ascii=True), flush=True)
    if missing and MODE == "go":
        print("ABORT missing", flush=True)
        sys.exit(5)
    nimg = pg.evaluate("() => document.querySelectorAll('.se-components-wrap .se-component.se-image').length")
    print("IMAGES", nimg, flush=True)
    okbold = fix_bold(pg)
    print("BOLD_OK", okbold, flush=True)
    linked = False
    if getattr(article, "LINK_URL", "").strip():
        last = pg.locator(PARA_SEL).last
        last.scroll_into_view_if_needed()
        last.click(click_count=3)
        pg.wait_for_timeout(600)
        lb = pg.locator("button.se-link-toolbar-button")
        print("LINKBTN", lb.count(), flush=True)
        if lb.count():
            lb.first.click()
            pg.wait_for_timeout(1600)
            inp = pg.locator("input[placeholder*='URL']").first
            print("URLINPUT", inp.count(), flush=True)
            if inp.count():
                inp.click()
                pg.keyboard.type(article.LINK_URL, delay=4)
                pg.wait_for_timeout(900)
                pg.keyboard.press("Enter")
                pg.wait_for_timeout(1800)
                html_last = pg.evaluate("() => { const ps=[...document.querySelectorAll('.se-components-wrap .se-component.se-text .se-text-paragraph')]; return ps[ps.length-1].innerHTML; }")
                print("LASTHTML", json.dumps(html_last, ensure_ascii=True)[:300], flush=True)
                linked = LINKKEY in html_last and ("data-href" in html_last or "se-link" in html_last or "<a" in html_last)
    else:
        print("LINK_SKIPPED_NO_URL", flush=True)
    print("LINKED", linked, flush=True)

    clear_overlays(pg, "pre_publish")
    try:
        pg.screenshot(path=r"C:\Temp\cd_body.jpg", quality=50, type="jpeg", timeout=8000)
    except Exception as e:
        print("SHOTERR body", repr(e), flush=True)
    try:
        pg.click("button[class*=publish_btn]", timeout=15000)
    except Exception as e:
        print("PUBBTN_RETRY", repr(e)[:200], flush=True)
        clear_overlays(pg, "retry_publish")
        pg.click("button[class*=publish_btn]", timeout=20000)
    pg.wait_for_timeout(2500)
    cat_btn = pg.locator("button[class*=selectbox_button]").first
    print("CATBTN", cat_btn.count(), json.dumps(cat_btn.inner_text() if cat_btn.count() else "", ensure_ascii=True), flush=True)
    try:
        cat_btn.click(timeout=15000)
    except Exception as e:
        print("CATBTN_RETRY", repr(e)[:250], flush=True)
        clear_overlays(pg, "cat_retry")
        try:
            cat_btn.click(timeout=15000, force=True)
            print("CATBTN_FORCE_OK", flush=True)
        except Exception as e2:
            print("CATBTN_FORCE_ERR", repr(e2)[:250], flush=True)
    pg.wait_for_timeout(1800)
    try:
        pg.get_by_text("정부지원금", exact=True).last.click(timeout=8000)
        pg.wait_for_timeout(900)
    except Exception as e:
        print("CATERR", repr(e)[:250], flush=True)
        try:
            n = pg.evaluate("""() => { const els=[...document.querySelectorAll('button,li,span,div')].filter(e => e.innerText && e.innerText.trim()==='정부지원금'); if(els.length){ els[els.length-1].click(); } return els.length; }""")
            print("CATJS_CLICK", n, flush=True)
            pg.wait_for_timeout(1000)
        except Exception as e2:
            print("CATJS_ERR", repr(e2)[:200], flush=True)
    print("CATNOW", json.dumps(pg.locator("button[class*=selectbox_button]").first.inner_text(), ensure_ascii=True), flush=True)
    tag = pg.locator("input[placeholder*='태그']").first
    print("TAGINPUT", tag.count(), flush=True)
    if tag.count():
        for t in article.TAGS:
            tag.click()
            tag.fill(t)
            pg.keyboard.press("Enter")
            pg.wait_for_timeout(250)
    print("TAGS", json.dumps(pg.evaluate("() => [...document.querySelectorAll('[class*=tag]')].map(e => (e.innerText||'').trim()).filter(Boolean).slice(0,24)"), ensure_ascii=True)[:900], flush=True)
    try:
        pg.screenshot(path=r"C:\Temp\cd_panel.jpg", quality=50, type="jpeg", timeout=8000)
    except Exception as e:
        print("SHOTERR panel", repr(e), flush=True)
    if MODE == "go":
        btn = pg.locator("button[class*=confirm_btn]").first
        print("PUBBTN", btn.count(), json.dumps(btn.inner_text() if btn.count() else "", ensure_ascii=True), flush=True)
        btn.click()
        pg.wait_for_timeout(12000)
        print("AFTER_URL", pg.url, flush=True)
        try:
            pg.close()
            print("TAB_CLOSED", flush=True)
        except Exception as e:
            print("TAB_CLOSE_ERR", repr(e), flush=True)
        try:
            pg2 = ctx.pages[0] if ctx.pages else None
            if pg2:
                pg2.screenshot(path=r"C:\Temp\cd_after.jpg", quality=50, type="jpeg", timeout=8000)
        except Exception as e:
            print("SHOTERR after", repr(e), flush=True)
    else:
        try:
            pg.close()
            print("TAB_CLOSED", flush=True)
        except Exception as e:
            print("TAB_CLOSE_ERR", repr(e), flush=True)
    print("DONE", flush=True)
