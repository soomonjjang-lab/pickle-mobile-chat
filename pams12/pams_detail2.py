# -*- coding: utf-8 -*-
"""PAMS 급여명세서 상세 창(paydetaillist)에서 '분급' 항목의 링크/요소 구조 확인 (읽기 전용)"""
import sys, io, json, re, traceback
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
from playwright.sync_api import sync_playwright

CDP = "http://127.0.0.1:9223"


def main():
    try:
        with sync_playwright() as p:
            b = p.chromium.connect_over_cdp(CDP)
            ctx = b.contexts[0]
            print("PAGES", [x.url for x in ctx.pages], flush=True)
            pg = None
            for x in ctx.pages:
                if "paydetaillist" in x.url:
                    pg = x
                    break
            if pg is None:
                print("NO_DETAIL_PAGE", flush=True)
                b.close()
                return
            print("FRAMES", [(f.name, f.url) for f in pg.frames], flush=True)
            for fi, f in enumerate(pg.frames):
                print("== FRAME", fi, f.url, flush=True)
                # 분급 포함 요소 탐색
                info = f.evaluate("""() => {
                    const out = [];
                    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
                    let n;
                    while ((n = walker.nextNode())) {
                        const t = (n.nodeValue || '').trim();
                        if (t.includes('분급') || t.includes('유지') || t.includes('환수')) {
                            const el = n.parentElement;
                            out.push({txt: t.slice(0,60), tag: el.tagName, html: el.outerHTML.slice(0, 600), parent: el.parentElement ? el.parentElement.outerHTML.slice(0, 800) : ''});
                        }
                    }
                    return out;
                }""")
                print("HITS", len(info), flush=True)
                for h in info[:30]:
                    print("H " + json.dumps(h, ensure_ascii=False), flush=True)
                allj = f.evaluate("""() => {
                    const out = [];
                    document.querySelectorAll('a').forEach(a => out.push(['A', (a.innerText||'').trim().slice(0,30), a.getAttribute('href')||'', a.getAttribute('onclick')||'', a.outerHTML.slice(0,300)]));
                    document.querySelectorAll('[onclick]').forEach(a => { if (a.tagName !== 'A') out.push([a.tagName, (a.innerText||'').trim().slice(0,30), '', a.getAttribute('onclick')||'', a.outerHTML.slice(0,300)]); });
                    return out;
                }""")
                print("ALLJS", len(allj), flush=True)
                for a in allj[:80]:
                    print("J " + json.dumps(a, ensure_ascii=False), flush=True)
                # window 함수 목록 중 의심
                fns = f.evaluate("""() => {
                    const out = [];
                    for (const k of Object.keys(window)) {
                        try { if (typeof window[k] === 'function' && /pay|bun|bung|div|detail|view|list|go|open|print|excel/i.test(k)) out.push(k); } catch(e) {}
                    }
                    return out;
                }""")
                print("FNS", json.dumps(fns, ensure_ascii=False), flush=True)
                for k in (fns or [])[:40]:
                    try:
                        src = f.evaluate("(k) => { try { return window[k].toString().slice(0, 400); } catch(e) { return 'ERR'; } }", k)
                        print("FN", k, "=>", json.dumps(src[:400], ensure_ascii=False), flush=True)
                    except Exception:
                        pass
            b.close()
    except Exception:
        traceback.print_exc()
    print("DETAIL2_DONE", flush=True)


if __name__ == "__main__":
    main()
