# -*- coding: utf-8 -*-
"""13시 주거지원 글(224527827954) 동일 게시물 사실관계 수정 — 수정 폼에서 바뀐 문단만 교체.
dry: 편집·검증만 하고 저장하지 않고 닫는다.
go : 편집·검증 후 발행 패널 → 확인(저장) 까지.
"""
import json, sys, time
sys.path.insert(0, r"C:\Temp")
import article_housing as article
from playwright.sync_api import sync_playwright

MODE = sys.argv[1] if len(sys.argv) > 1 else "dry"
print("MODE", MODE, flush=True)

LOGNO = "224527827954"
URL = ("https://blog.naver.com/PostUpdateForm.naver?blogId=aokaij&logNo=%s"
       "&categoryNo=14&parentCategoryNo=14" % LOGNO)
PARA_SEL = ".se-components-wrap .se-component.se-text .se-text-paragraph"
NEW_TITLE = article.TITLE
NEW_URL = article.LINK_URL
OLD_URL = "https://www.korea.kr/news/policyNewsView.do?newsId=148978482"

# (문단 index(pi), 바뀌기 전 문단에 반드시 있어야 하는 조각, 새 문장)
TEXTS = [v for k, v in article.ITEMS if k != "img"]
OLD_TITLE = "2027년 보편형 임대주택 월 1,299만 원 입주 확정, 버팀목 대출 수도권 4억·청년 만 39세 확대 총정리"
CHANGES = [
    (0, "2027년부터 월 소득 1,299만 원인 4인 가구도", TEXTS[0]),
    (14, "소득 요건은 기준 중위소득 150% 이하에서 200% 이하로 높아졌습니다", TEXTS[7]),
    (16, "자산 기준은 올해 기준 5억 1,000만 원 이하입니다", TEXTS[8]),
    (38, "버팀목 전세대출 상한 상향", TEXTS[19]),
    (42, "일반 버팀목 전세대출의 대상 주택 보증금 상한은", TEXTS[21]),
    (44, "청년 버팀목 전세대출은 보증금 상한을", TEXTS[22]),
    (58, "영구임대주택 스프링클러와 에어컨 설치를 각각 2만 가구씩", TEXTS[29]),
]
HEAD_IDX = {2, 10, 20, 28, 38, 48, 56, 64, 72}  # 굵게 유지해야 하는 소제목 pi
BAD_STRINGS = ["입주 확정", "월 소득 1,299만 원인 4인 가구도", "올해 기준", "버팀목 전세대출 상한 상향",
               "각각 2만 가구", "148978482"]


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


def body_state(pg):
    return pg.evaluate("""() => {
        const nodes = [...document.querySelectorAll('.se-components-wrap .se-component')];
        const seq = [];
        let pi = 0;
        for (const n of nodes) {
            const cls = n.className || '';
            if (cls.indexOf('se-image') >= 0) { seq.push({k:'img'}); continue; }
            if (cls.indexOf('se-text') < 0) continue;
            for (const p of n.querySelectorAll('.se-text-paragraph')) {
                const t = (p.innerText || '').replace(/\\u200b/g, '').trim();
                const lk = p.querySelector('.se-link');
                seq.push({k:'p', i: pi, t: t, b: !!p.querySelector('b'),
                          lk: lk ? (lk.getAttribute('data-href') || '') : '',
                          lkt: lk ? (lk.innerText || '').replace(/\\u200b/g, '').trim() : ''});
                pi++;
            }
        }
        return seq;
    }""")


def paras(pg):
    return [e for e in body_state(pg) if e["k"] == "p"]


def title_now(pg):
    return pg.evaluate("() => (document.querySelector('.se-title-text').innerText || '').replace(/\\u200b/g, '').trim()")


def replace_para(pg, i, old_needle, new):
    loc = pg.locator(PARA_SEL).nth(i)
    loc.scroll_into_view_if_needed()
    pg.wait_for_timeout(150)
    loc.click(click_count=3)
    pg.wait_for_timeout(350)
    pg.keyboard.insert_text(new)
    pg.wait_for_timeout(450)
    st = paras(pg)
    got = st[i]["t"] if i < len(st) else "<none>"
    return got == new, got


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
    if "nidlogin" in pg.url or "nid.naver.com" in pg.url:
        print("LOGIN_REQUIRED", flush=True)
        try:
            pg.close()
        except Exception:
            pass
        print("DONE", flush=True)
        sys.exit(3)
    dismiss(pg, "confirm")
    pg.wait_for_timeout(1500)
    try:
        pg.wait_for_selector(".se-title-text .se-text-paragraph", timeout=25000)
        print("TITLE_READY", flush=True)
    except Exception as e:
        print("TITLE_NOT_READY", repr(e)[:120], flush=True)
        sys.exit(4)

    t0 = title_now(pg)
    print("TITLE0", json.dumps(t0, ensure_ascii=True), flush=True)
    if t0 != OLD_TITLE:
        print("ABORT title not old version", flush=True)
        sys.exit(5)
    st0 = paras(pg)
    print("PARA0_N", len(st0), "NONEMPTY", sum(1 for e in st0 if e["t"]), "IMG", sum(1 for e in body_state(pg) if e["k"] == "img"), flush=True)
    if len(st0) != 78:
        print("ABORT para count", len(st0), flush=True)
        sys.exit(6)
    for i, needle, new in CHANGES:
        if needle not in st0[i]["t"]:
            print("ABORT old needle mismatch", i, json.dumps(st0[i]["t"][:50], ensure_ascii=True), flush=True)
            sys.exit(7)
    if st0[76]["t"] != OLD_URL or st0[77]["t"] != OLD_URL or st0[77]["lk"] != OLD_URL:
        print("ABORT url para mismatch", json.dumps(st0[76], ensure_ascii=True)[:200], json.dumps(st0[77], ensure_ascii=True)[:240], flush=True)
        sys.exit(8)

    # 1) 제목
    tl = pg.locator(".se-title-text .se-text-paragraph").first
    tl.scroll_into_view_if_needed()
    tl.click(click_count=3)
    pg.wait_for_timeout(400)
    pg.keyboard.insert_text(NEW_TITLE)
    pg.wait_for_timeout(600)
    tn = title_now(pg)
    print("TITLE1", json.dumps(tn, ensure_ascii=True), flush=True)
    if tn != NEW_TITLE:
        print("TITLE_RETRY", flush=True)
        tl.click(click_count=3)
        pg.wait_for_timeout(400)
        pg.keyboard.insert_text(NEW_TITLE)
        pg.wait_for_timeout(600)
        tn = title_now(pg)
        print("TITLE2", json.dumps(tn, ensure_ascii=True), flush=True)
        if tn != NEW_TITLE:
            print("ABORT title replace", flush=True)
            sys.exit(9)

    # 2) 본문 문단 7개
    for i, needle, new in CHANGES:
        ok, got = replace_para(pg, i, needle, new)
        print("REPLACED", i, ok, json.dumps(got[:44], ensure_ascii=True), flush=True)
        if not ok:
            print("ABORT replace mismatch", i, flush=True)
            try:
                pg.close()
            except Exception:
                pass
            sys.exit(10)

    # 3) 평문 URL 문단(76)
    ok, got = replace_para(pg, 76, OLD_URL, NEW_URL)
    print("REPLACED_URL76", ok, json.dumps(got[:70], ensure_ascii=True), flush=True)
    if not ok:
        print("ABORT url76", flush=True)
        sys.exit(11)

    # 4) 링크 앵커 문단(77) — 텍스트 교체 후 링크 도구로 URL 갱신
    ok, got = replace_para(pg, 77, OLD_URL, NEW_URL)
    st1 = paras(pg)
    print("REPLACED_URL77", ok, json.dumps(got[:70], ensure_ascii=True), "LK", json.dumps(st1[77]["lk"], ensure_ascii=True), json.dumps(st1[77]["lkt"][:70], ensure_ascii=True), flush=True)
    if not ok:
        print("ABORT url77 text", flush=True)
        sys.exit(12)

    for attempt in range(3):
        st = paras(pg)
        if st[77]["lk"] == NEW_URL and st[77]["lkt"] == NEW_URL:
            break
        print("LINK_ATTEMPT", attempt, "lk=", json.dumps(st[77]["lk"], ensure_ascii=True), flush=True)
        loc77 = pg.locator(PARA_SEL).nth(77)
        loc77.scroll_into_view_if_needed()
        pg.wait_for_timeout(200)
        loc77.click(click_count=3)
        pg.wait_for_timeout(400)
        lb = pg.locator("button.se-link-toolbar-button")
        print("LINKBTN", lb.count(), flush=True)
        if not lb.count():
            break
        lb.first.click()
        pg.wait_for_timeout(1800)
        inp = pg.locator("input.se-custom-layer-link-input").first
        print("LINK_INPUT", inp.count(), flush=True)
        if not inp.count():
            break
        print("LINK_INPUT_VAL_BEFORE", json.dumps(inp.input_value()[:80], ensure_ascii=True), flush=True)
        inp.click()
        pg.wait_for_timeout(200)
        pg.keyboard.press("Control+a")
        pg.wait_for_timeout(150)
        pg.keyboard.type(NEW_URL, delay=4)
        pg.wait_for_timeout(900)
        pg.keyboard.press("Enter")
        pg.wait_for_timeout(1800)
        print("LINK_AFTER_ENTER", json.dumps(pg.evaluate("() => { const e=document.querySelector('input.se-custom-layer-link-input'); return e ? e.value : '<noinput>'; }"), ensure_ascii=True), flush=True)
        # 링크 레이어가 남아 있으면 닫기
        try:
            pg.keyboard.press("Escape")
            pg.wait_for_timeout(500)
        except Exception:
            pass

    st = paras(pg)
    print("LINK_FINAL lk", json.dumps(st[77]["lk"], ensure_ascii=True), "lkt", json.dumps(st[77]["lkt"][:70], ensure_ascii=True), flush=True)

    # ---- 검증 ----
    st = paras(pg)
    nonempty = [e["t"] for e in st if e["t"]]
    expect = TEXTS + [NEW_URL]
    texts_ok = nonempty == expect
    print("VERIFY texts_ok", texts_ok, "nonempty", len(nonempty), "expect", len(expect), flush=True)
    if not texts_ok:
        for k in range(max(len(nonempty), len(expect))):
            a = nonempty[k] if k < len(nonempty) else "<none>"
            bb = expect[k] if k < len(expect) else "<none>"
            if a != bb:
                print("VDIFF", k, json.dumps(a[:60], ensure_ascii=True), "|", json.dumps(bb[:60], ensure_ascii=True), flush=True)
    bolds = [e["i"] for e in st if e["t"] and e["b"]]
    bold_ok = set(bolds) == HEAD_IDX
    print("VERIFY bold_ok", bold_ok, "bolds", bolds, flush=True)
    nimg = pg.evaluate("() => document.querySelectorAll('.se-components-wrap .se-component.se-image').length")
    print("VERIFY images", nimg, flush=True)
    html = pg.evaluate("() => document.querySelector('.se-components-wrap').innerHTML")
    print("VERIFY html CNT482", html.count("148978482"), "CNT501", html.count("148978501"), flush=True)
    bodytext = pg.evaluate("() => document.querySelector('.se-components-wrap').innerText")
    for s in BAD_STRINGS:
        if s in bodytext or s in html:
            print("VERIFY BAD remains", json.dumps(s, ensure_ascii=True), flush=True)
    empties = sum(1 for e in st if not e["t"])
    print("VERIFY empties", empties, flush=True)
    link_ok = (st[77]["lk"] == NEW_URL and st[77]["lkt"] == NEW_URL and "data-href=\"" + NEW_URL + "\"" in html.replace("&#x3D;", "="))
    print("VERIFY link_ok", link_ok, flush=True)
    all_ok = texts_ok and bold_ok and nimg == 2 and html.count("148978482") == 0 and link_ok and empties == 38
    print("ALL_OK", all_ok, flush=True)
    try:
        pg.screenshot(path=r"C:\Temp\hsgedit_after.jpg", quality=50, type="jpeg", timeout=8000)
    except Exception as e:
        print("SHOTERR", repr(e), flush=True)

    if not all_ok:
        print("ABORT verify failed - no save", flush=True)
        try:
            pg.close()
        except Exception:
            pass
        print("DONE", flush=True)
        sys.exit(20)

    if MODE != "go":
        try:
            pg.close()
            print("TAB_CLOSED", flush=True)
        except Exception as e:
            print("TAB_CLOSE_ERR", repr(e), flush=True)
        print("DRY_OK", flush=True)
        print("DONE", flush=True)
        sys.exit(0)

    # ---- 저장(수정 발행) ----
    try:
        pg.click("button[class*=publish_btn]", timeout=15000)
    except Exception as e:
        print("PUBBTN_ERR", repr(e)[:200], flush=True)
        sys.exit(30)
    pg.wait_for_timeout(2600)
    try:
        print("CATNOW", json.dumps(pg.locator("button[class*=selectbox_button]").first.inner_text(), ensure_ascii=True), flush=True)
    except Exception as e:
        print("CATNOW_ERR", repr(e)[:120], flush=True)
    try:
        print("PANEL_TEXT", json.dumps(pg.evaluate("() => (document.body.innerText||'').slice(0,0)"), ensure_ascii=True), flush=True)
    except Exception:
        pass
    try:
        pg.screenshot(path=r"C:\Temp\hsgedit_panel.jpg", quality=50, type="jpeg", timeout=8000)
    except Exception as e:
        print("SHOTERR panel", repr(e), flush=True)
    btn = pg.locator("button[class*=confirm_btn]").first
    print("CONFIRM", btn.count(), json.dumps(btn.inner_text() if btn.count() else "", ensure_ascii=True), flush=True)
    if not btn.count():
        print("ABORT no confirm button", flush=True)
        sys.exit(31)
    btn.click()
    pg.wait_for_timeout(12000)
    print("AFTER_URL", pg.url, flush=True)
    try:
        pg.close()
        print("TAB_CLOSED", flush=True)
    except Exception as e:
        print("TAB_CLOSE_ERR", repr(e), flush=True)
    print("DONE", flush=True)
