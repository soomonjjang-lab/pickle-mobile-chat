# -*- coding: utf-8 -*-
"""발행된 글(224521167944)의 문단 2개만 수정하는 스크립트.
수정 폼은 저장 버튼을 누르기 전까지 게시본에 영향을 주지 않으므로, 검증이 틀리면 exit로 빠져나간다.
"""
import json, sys
from playwright.sync_api import sync_playwright

LOGNO = "224521167944"
URL = ("https://blog.naver.com/PostUpdateForm.naver?blogId=aokaij&logNo=%s"
       "&categoryNo=14&parentCategoryNo=14" % LOGNO)

OLD_A = "12월 말에는 포인트 생성 작업으로"
NEW_A = ("12월 말에는 포인트 생성 작업으로 신청과 재신청이 2~3일 멈춥니다. "
         "세대원 정보가 바뀌어 지원이 끊긴 가구는 공단이 먼저 전화해 재신청을 안내하는 "
         "찾아드림 서비스도 전국으로 넓어졌습니다. 남은 날에 미리 끝내는 편이 안전합니다.")
OLD_B = "12월 중순을 넘기지 말고"
NEW_B = ("첫째, 에너지바우처 신청이나 자동 등록 여부를 확인합니다. 아직 아니라면 "
         "12월 31일 마감 전에 신청을 끝내야 연말 시스템 점검에 걸리지 않습니다.")

PARA_SEL = ".se-components-wrap .se-component.se-text .se-text-paragraph"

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

def dismiss(pg, action="confirm"):
    hit = False
    for _ in range(5):
        pop = pg.locator(".se-popup.se-popup-alert-confirm").first
        if pop.count() and pop.is_visible():
            print("POPUP", json.dumps(pop.inner_text()[:140], ensure_ascii=True), flush=True)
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
    for _p0 in list(ctx.pages):
        try:
            u0 = _p0.url or ""
            if "postwrite" in u0 or "PostWriteForm" in u0 or "PostUpdateForm" in u0:
                print("CLOSE_PRE", u0, flush=True)
                _p0.close()
        except Exception:
            pass
    pg = ctx.new_page()
    pg.set_viewport_size({"width": 1600, "height": 1000})
    pg.goto(URL, wait_until="domcontentloaded", timeout=60000)
    pg.wait_for_timeout(7000)
    print("URL", pg.url, flush=True)
    print("PGTITLE", json.dumps(pg.title(), ensure_ascii=True), flush=True)
    if "nidlogin" in pg.url:
        print("LOGIN_REQUIRED", flush=True); sys.exit(3)
    dismiss(pg, "confirm")
    pg.wait_for_timeout(1500)
    try:
        pg.wait_for_selector(".se-title-text .se-text-paragraph", timeout=25000)
    except Exception as e:
        print("TITLE_NOT_READY", repr(e)[:120], flush=True)
        sys.exit(4)
    print("TITLE", json.dumps(pg.evaluate("() => document.querySelector('.se-title-text').innerText"), ensure_ascii=True), flush=True)

    def find_idx(needle):
        st = [e for e in body_state(pg) if e["k"] == "p"]
        for i, e in enumerate(st):
            if needle in e["t"]:
                return i, e["t"]
        return -1, ""

    before = {k: sum(1 for e in body_state(pg) if e["k"] == k) for k in ("p", "img")}
    print("BEFORE_STATE", json.dumps(before, ensure_ascii=True), flush=True)

    for old, new in ((OLD_A, NEW_A), (OLD_B, NEW_B)):
        i, t = find_idx(old)
        print("TARGET", i, json.dumps(t[:40], ensure_ascii=True), flush=True)
        if i < 0:
            print("ABORT target not found", flush=True); sys.exit(7)
        loc = pg.locator(PARA_SEL).nth(i)
        loc.scroll_into_view_if_needed()
        loc.click(click_count=3)
        pg.wait_for_timeout(400)
        pg.keyboard.insert_text(new)
        pg.wait_for_timeout(500)
        j, t2 = find_idx(new[:20])
        print("REPLACED", j, json.dumps(t2[:40], ensure_ascii=True), flush=True)
        if t2 != new:
            print("ABORT replace mismatch", flush=True); sys.exit(8)

    st = body_state(pg)
    texts = [e["t"] for e in st if e["k"] == "p" and e["t"]]
    imgs = sum(1 for e in st if e["k"] == "img")
    print("AFTER_STATE texts", len(texts), "imgs", imgs,
          "hasA", any(NEW_A == t for t in texts), "hasB", any(NEW_B == t for t in texts),
          "link_para", any("energyv.or.kr" in t for t in texts), flush=True)
    hope = [v for v in (NEW_A, NEW_B) if v not in texts]
    # 수정 에디터는 se-link 카드URL을 별도 문단(P89)으로 하나 더 갖는다 → 45+1=46
    if len(texts) != 46 or imgs != 2 or hope:
        print("ABORT structure mismatch", json.dumps(hope[:1], ensure_ascii=True), flush=True)
        sys.exit(9)
    # 소제목 굵기 유지 확인
    HEADS = set()
    try:
        print("BOLD_SAMPLE", json.dumps([(t[:12], b) for e in st if e["k"]=="p" and (t:=e["t"]) and e["b"]][:12], ensure_ascii=True), flush=True)
    except Exception:
        pass

    try:
        pg.screenshot(path=r"C:\Temp\nw_mod_body.jpg", quality=50, type="jpeg", timeout=8000)
    except Exception:
        pass
    try:
        pg.click("button[class*=publish_btn]", timeout=15000)
    except Exception as e:
        print("PUBBTN_ERR", repr(e)[:160], flush=True)
        sys.exit(10)
    pg.wait_for_timeout(2600)
    print("CATNOW", json.dumps(pg.locator("button[class*=selectbox_button]").first.inner_text(), ensure_ascii=True), flush=True)
    btn = pg.locator("button[class*=confirm_btn]").first
    print("CONFIRM", btn.count(), json.dumps(btn.inner_text() if btn.count() else "", ensure_ascii=True), flush=True)
    if not btn.count():
        print("ABORT no confirm button", flush=True); sys.exit(11)
    btn.click()
    pg.wait_for_timeout(12000)
    print("AFTER_URL", pg.url, flush=True)
    try:
        pg.close(); print("TAB_CLOSED", flush=True)
    except Exception as e:
        print("TAB_CLOSE_ERR", repr(e), flush=True)
    print("DONE", flush=True)
