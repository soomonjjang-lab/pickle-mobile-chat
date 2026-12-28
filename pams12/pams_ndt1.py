# -*- coding: utf-8 -*-
"""급여명세서 상세창에서 '장기' 상세(ndtView1) 창 열기 → 구조 확인 (읽기 전용)"""
import sys, io, json, re, traceback
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
from playwright.sync_api import sync_playwright

CDP = "http://127.0.0.1:9223"
KEY = "MzA4NTk1OzIwMjYxMjsx"   # 박성현(308595) / 202612 / 1(장기)


def main():
    try:
        with sync_playwright() as p:
            b = p.chromium.connect_over_cdp(CDP)
            ctx = b.contexts[0]
            print("PAGES", [x.url for x in ctx.pages], flush=True)
            det = None
            for x in ctx.pages:
                if "paydetaillist" in x.url:
                    det = x
                    break
            if det is None:
                print("NO_DETAIL", flush=True)
                b.close()
                return
            before = set(x.url for x in ctx.pages)
            # 이전에 열린 ndtView 창이 있으면 닫기(내가 연 보조 창만)
            for x in list(ctx.pages):
                if "ndtView1" in x.url:
                    print("CLOSE_OLD_NDT", x.url, flush=True)
                    x.close()
            det.evaluate("(k) => ndtView1(k)", KEY)
            newp = None
            for _ in range(15):
                det.wait_for_timeout(1000)
                for x in ctx.pages:
                    if "ndtView1" in x.url:
                        newp = x
                        break
                if newp is not None:
                    break
            if newp is None:
                print("NO_NDT_PAGE", [x.url for x in ctx.pages], flush=True)
                b.close()
                return
            newp.wait_for_timeout(2500)
            print("NDT_URL", newp.url, "|", newp.title(), flush=True)
            print("NDT_FRAMES", [(f.name, f.url) for f in newp.frames], flush=True)
            f = newp.frames[0]
            txt = f.evaluate("() => (document.body ? document.body.innerText : '')")
            txt2 = re.sub(r'\n{2,}', '\n', txt)
            print("TXTLEN", len(txt2), flush=True)
            print("HEAD_BEGIN", flush=True)
            print(txt2[:3000], flush=True)
            print("HEAD_END", flush=True)
            print("TAIL_BEGIN", flush=True)
            print(txt2[-2500:], flush=True)
            print("TAIL_END", flush=True)
            ctl = f.evaluate("""() => {
                const out = [];
                document.querySelectorAll('select').forEach(s => {
                    const o = Array.from(s.options).map(x => x.value + '=' + x.text.trim()).join(' ; ');
                    out.push(['SELECT', s.name, s.id, s.value, o.slice(0, 800)]);
                });
                document.querySelectorAll('input').forEach(i => {
                    out.push(['INPUT', i.name, i.id, i.type, String(i.value).slice(0,40)]);
                });
                document.querySelectorAll('button').forEach(i => {
                    out.push(['BUTTON', i.name, i.id, (i.innerText||'').trim().slice(0,30), i.getAttribute('onclick')||'']);
                });
                document.querySelectorAll('a').forEach(i => {
                    out.push(['A', (i.innerText||'').replace(/\\s+/g,' ').trim().slice(0,40), i.getAttribute('href')||'', i.getAttribute('onclick')||'']);
                });
                return out;
            }""")
            print("CTRL", len(ctl), flush=True)
            for c in ctl[:80]:
                print("C " + json.dumps(c, ensure_ascii=False), flush=True)
            # 표 구조
            tabs = f.evaluate("""() => {
                return Array.from(document.querySelectorAll('table')).map((t, i) => {
                    const trs = t.querySelectorAll('tr');
                    const first = [];
                    for (let j = 0; j < Math.min(3, trs.length); j++) {
                        first.push(Array.from(trs[j].querySelectorAll('th,td')).map(c => (c.innerText||'').replace(/\\s+/g,' ').trim()).join(' | ').slice(0,400));
                    }
                    return {i, id: t.id, rows: trs.length, first};
                });
            }""")
            print("TABLES", len(tabs), flush=True)
            for t in tabs[:10]:
                print("T " + json.dumps(t, ensure_ascii=False)[:1600], flush=True)
            try:
                newp.screenshot(path=r"C:\Temp\pams12_ndt1.png", full_page=True, timeout=20000)
                print("SHOT C:\\Temp\\pams12_ndt1.png", flush=True)
            except Exception as e:
                print("SHOT_ERR", repr(e)[:200], flush=True)
            b.close()
    except Exception:
        traceback.print_exc()
    print("NDT1_DONE", flush=True)


if __name__ == "__main__":
    main()
