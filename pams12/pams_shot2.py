# -*- coding: utf-8 -*-
"""분급 목록(ndtView1) 을 축소(zoom 0.55) 전체 스크린샷으로 1장 더 남기고 정리 (읽기 전용)"""
import sys, io, json, re, traceback
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
from playwright.sync_api import sync_playwright

CDP = "http://127.0.0.1:9223"
KEY = "MzA4NTk1OzIwMjYxMjsx"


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
            print("ORIG", orig, flush=True)
            # 급여명세서 메뉴
            pg.evaluate("""() => { const a = Array.from(document.querySelectorAll('a')).find(x => (x.getAttribute('href')||'').includes('paystub/paylist.jsp')); if (a) a.click(); }""")
            for _ in range(20):
                pg.wait_for_timeout(1000)
                if "paylist" in fr.url:
                    break
            fr.wait_for_load_state("domcontentloaded", timeout=15000)
            pg.wait_for_timeout(800)
            print("PAYLIST", fr.url, flush=True)
            # 박성현 상세(view) 클릭 → 팝업
            fr.evaluate("""() => {
                const trs = Array.from(document.querySelectorAll('tr'));
                for (const tr of trs) {
                    if (tr.innerText.includes('2252401')) {
                        const a = Array.from(tr.querySelectorAll('a')).find(x => (x.getAttribute('href')||'').includes('view('));
                        if (a) { a.click(); return true; }
                    }
                }
                return false;
            }""")
            det = None
            for _ in range(20):
                pg.wait_for_timeout(1000)
                for x in ctx.pages:
                    if "paydetaillist" in x.url:
                        det = x
                        break
                if det is not None:
                    break
            if det is None:
                print("NO_DETAIL", flush=True)
                b.close()
                return
            det.wait_for_load_state("domcontentloaded", timeout=15000)
            det.wait_for_timeout(800)
            print("DETAIL", det.url, flush=True)
            det.evaluate("(k) => ndtView1(k)", KEY)
            ndt = None
            for _ in range(20):
                pg.wait_for_timeout(1000)
                for x in ctx.pages:
                    if "ndtView1" in x.url:
                        ndt = x
                        break
                if ndt is not None:
                    break
            if ndt is None:
                print("NO_NDT", flush=True)
                b.close()
                return
            ndt.wait_for_load_state("domcontentloaded", timeout=15000)
            ndt.wait_for_timeout(1200)
            print("NDT", ndt.url, flush=True)
            f = ndt.frames[0]
            # 오른쪽 패널(mainDisplay2) 가로 스크롤을 끝까지 → 분급수수료 열 보이게
            sc = f.evaluate("""() => {
                const d = document.getElementById('mainDisplay2');
                if (d) { d.scrollLeft = d.scrollWidth; return [d.scrollLeft, d.scrollWidth, d.clientWidth]; }
                return null;
            }""")
            print("SCROLL", sc, flush=True)
            # 확대/축소로 전체 폭 맞춤
            f.evaluate("() => { document.body.style.zoom = '0.55'; }")
            ndt.wait_for_timeout(800)
            ndt.screenshot(path=r"C:\Temp\pams12_ndt_pay.png", full_page=True, timeout=30000)
            print("SHOT C:\\Temp\\pams12_ndt_pay.png", flush=True)
            # 정리: ndt, det 닫고 mainFrame 원복
            try:
                ndt.close(); print("CLOSED ndt", flush=True)
            except Exception as e:
                print("CLOSE_ERR1", repr(e)[:100], flush=True)
            try:
                det.close(); print("CLOSED det", flush=True)
            except Exception as e:
                print("CLOSE_ERR2", repr(e)[:100], flush=True)
            try:
                fr.goto(orig, wait_until="domcontentloaded", timeout=20000)
                print("RESTORED", fr.url, flush=True)
            except Exception as e:
                print("RESTORE_ERR", repr(e)[:100], flush=True)
            print("PAGES_AFTER", [x.url for x in ctx.pages], flush=True)
            if dlg:
                print("DIALOGS", json.dumps(dlg, ensure_ascii=False)[:300], flush=True)
            b.close()
    except Exception:
        traceback.print_exc()
    print("SHOT2_DONE", flush=True)


if __name__ == "__main__":
    main()
