# -*- coding: utf-8 -*-
"""분급현황(div/divList.jsp) 표를 행/셀 단위로 정확히 파싱 (읽기 전용) + 스크린샷"""
import sys, io, json, re, traceback
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
from playwright.sync_api import sync_playwright

CDP = "http://127.0.0.1:9223"


def main():
    try:
        with sync_playwright() as p:
            b = p.chromium.connect_over_cdp(CDP)
            ctx = b.contexts[0]
            pg = [x for x in ctx.pages if "mainfc.jsp" in x.url][0]
            dlg = []
            pg.on("dialog", lambda d: (dlg.append(d.message), print("DIALOG", d.message, flush=True), d.accept()))
            fr = [f for f in pg.frames if f.name == "mainFrame"][0]
            orig = fr.url
            pg.evaluate("""() => {
                const a = Array.from(document.querySelectorAll('a')).find(x => (x.getAttribute('href')||'').includes('div/divList.jsp'));
                if (a) a.click();
            }""")
            for _ in range(20):
                pg.wait_for_timeout(1000)
                if "divList" in fr.url:
                    break
            fr.wait_for_load_state("domcontentloaded", timeout=15000)
            pg.wait_for_timeout(1500)
            print("URL", fr.url, flush=True)
            data = fr.evaluate("""() => {
                const out = {tables: []};
                document.querySelectorAll('table').forEach((t, ti) => {
                    const rows = [];
                    t.querySelectorAll('tr').forEach(tr => {
                        const cells = Array.from(tr.querySelectorAll('th,td')).map(c => (c.innerText||'').replace(/\\s+/g,' ').trim());
                        rows.push(cells);
                    });
                    if (rows.length > 3) out.tables.push({ti, rows});
                });
                return out;
            }""")
            for tb in data["tables"]:
                print("=== TABLE", tb["ti"], "rows", len(tb["rows"]), flush=True)
                for ri, r in enumerate(tb["rows"]):
                    # 빈 셀은 '.'으로
                    rr = ["." if (c == "" or c == "\u00a0") else c for c in r]
                    print("ROW" + str(ri) + " " + json.dumps(rr, ensure_ascii=False), flush=True)
            try:
                fr.evaluate("() => { document.body.style.zoom = '0.75'; }")
                pg.wait_for_timeout(500)
                pg.screenshot(path=r"C:\Temp\pams12_div.png", full_page=True, timeout=15000)
                print("SHOT C:\\Temp\\pams12_div.png", flush=True)
            except Exception as e:
                print("SHOT_ERR", repr(e)[:150], flush=True)
            fr.goto(orig, wait_until="domcontentloaded", timeout=20000)
            print("RESTORED", fr.url, flush=True)
            b.close()
    except Exception:
        traceback.print_exc()
    print("DIV2_DONE", flush=True)


if __name__ == "__main__":
    main()
