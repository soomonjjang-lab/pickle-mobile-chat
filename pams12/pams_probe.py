# -*- coding: utf-8 -*-
"""PAMS 급여명세서 조회 — 읽기 전용 프로브 (1단계: 페이지/메뉴 구조 확인)"""
import sys, io, json, re, time
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")

from playwright.sync_api import sync_playwright

CDP = "http://127.0.0.1:9223"


def main():
    with sync_playwright() as p:
        b = p.chromium.connect_over_cdp(CDP)
        print("CTX", len(b.contexts), flush=True)
        for ci, c in enumerate(b.contexts):
            for pg in c.pages:
                try:
                    t = pg.title()
                except Exception as e:
                    t = "ERR " + str(e)
                print("PAGE", ci, "|", t, "|", pg.url, flush=True)
        ctx = b.contexts[0]
        target = None
        for pg in ctx.pages:
            if "pams.kr" in pg.url:
                target = pg
                break
        if target is None:
            print("NO_PAMS_PAGE", flush=True)
            return
        print("TARGET", target.url, flush=True)
        for fi, f in enumerate(target.frames):
            print("FRAME", fi, f.name, "|", f.url, flush=True)
        # 전체 링크 중 메뉴 후보
        try:
            links = target.evaluate("""() => {
                const out = [];
                document.querySelectorAll('a').forEach(a => {
                    const t = (a.innerText || a.textContent || '').replace(/\\s+/g,' ').trim();
                    const h = a.getAttribute('href') || '';
                    const oc = a.getAttribute('onclick') || '';
                    if (t || h) out.push([t.slice(0,60), h.slice(0,200), oc.slice(0,200)]);
                });
                return out;
            }""")
            print("LINKS", len(links), flush=True)
            kw = re.compile(r"급여|명세|분급|급여명세|PAY|pay|SAL|sal|수당|정산|명세서|지급")
            for t, h, oc in links:
                if kw.search(t) or kw.search(h) or kw.search(oc):
                    print("LINK", json.dumps([t, h, oc], ensure_ascii=False), flush=True)
        except Exception as e:
            print("LINKS_ERR", repr(e), flush=True)
        # 프레임별 요약
        for fi, f in enumerate(target.frames):
            try:
                txt = f.evaluate("() => (document.body ? document.body.innerText : '').slice(0, 1500)")
                print("FRAMETEXT", fi, json.dumps(txt[:1500], ensure_ascii=False), flush=True)
            except Exception as e:
                print("FRAMEERR", fi, repr(e), flush=True)
        # 닫지 않고 detach만
        b.close()
    print("PROBE_DONE", flush=True)


if __name__ == "__main__":
    main()
