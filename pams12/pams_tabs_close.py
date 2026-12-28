# -*- coding: utf-8 -*-
"""9223 PAMS: 남은 보조탭 닫기 + 메뉴 링크 outerHTML 확인"""
import sys, io, json, urllib.request, traceback
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:9223"


def close_leftovers():
    try:
        with urllib.request.urlopen(BASE + "/json/list", timeout=8) as r:
            lst = json.loads(r.read().decode("utf-8"))
    except Exception as e:
        print("LIST_ERR", repr(e), flush=True)
        return
    for t in lst:
        if t.get("type") == "page" and "pams.kr/fc/paystub" in (t.get("url") or ""):
            tid = t["id"]
            try:
                with urllib.request.urlopen(BASE + "/json/close/" + tid, timeout=8) as r:
                    print("CLOSED_LEFTOVER", tid, r.read().decode("utf-8", "replace"), flush=True)
            except Exception as e:
                print("CLOSE_ERR", tid, repr(e), flush=True)


def main():
    close_leftovers()
    try:
        with sync_playwright() as p:
            b = p.chromium.connect_over_cdp(BASE)
            ctx = b.contexts[0]
            for pg in ctx.pages:
                print("PAGE", pg.url, "|", pg.title(), flush=True)
            tgt = None
            for pg in ctx.pages:
                if "mainfc.jsp" in pg.url:
                    tgt = pg
                    break
            if tgt is None:
                print("NO_MAINFC", flush=True)
                b.close()
                return
            html = tgt.evaluate("""() => {
                const out = [];
                document.querySelectorAll('a').forEach(a => {
                    const h = a.getAttribute('href') || '';
                    if (/paystub|salary|div\\//.test(h)) out.push(a.outerHTML.slice(0, 400));
                });
                return out;
            }""")
            for h in html:
                print("MENU", h, flush=True)
            # 프레임 이름과 링크 target 확인
            info = tgt.evaluate("""() => {
                const a = Array.from(document.querySelectorAll('a')).find(x => (x.getAttribute('href')||'').includes('paystub/paylist.jsp'));
                if (!a) return null;
                return {href: a.getAttribute('href'), target: a.getAttribute('target'), onclick: a.getAttribute('onclick'), cls: a.className, id: a.id};
            }""")
            print("LINKINFO", json.dumps(info, ensure_ascii=False), flush=True)
            names = tgt.evaluate("""() => Array.from(document.querySelectorAll('frame,iframe')).map(f => [f.name, f.id, f.src])""")
            print("FRAMES", json.dumps(names, ensure_ascii=False), flush=True)
            b.close()
    except Exception:
        traceback.print_exc()
    print("TABS_DONE", flush=True)


if __name__ == "__main__":
    main()
