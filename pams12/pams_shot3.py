# -*- coding: utf-8 -*-
"""ndtView1 팝업 창을 넓혀(width 2300) 분급수수료 등 오른쪽 열까지 보이는 스크린샷 1장 (읽기 전용) → 정리"""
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
            pg.evaluate("""() => { const a = Array.from(document.querySelectorAll('a')).find(x => (x.getAttribute('href')||'').includes('paystub/paylist.jsp')); if (a) a.click(); }""")
            for _ in range(20):
                pg.wait_for_timeout(1000)
                if "paylist" in fr.url:
                    break
            fr.wait_for_load_state("domcontentloaded", timeout=15000)
            pg.wait_for_timeout(800)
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
                print("NO_DETAIL", flush=True); b.close(); return
            det.wait_for_load_state("domcontentloaded", timeout=15000)
            det.wait_for_timeout(800)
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
                print("NO_NDT", flush=True); b.close(); return
            ndt.wait_for_load_state("domcontentloaded", timeout=15000)
            ndt.wait_for_timeout(1000)
            try:
                sz = ndt.evaluate("() => { window.resizeTo(2350, 1250); window.moveTo(0, 0); return [window.outerWidth, window.outerHeight, window.innerWidth, window.innerHeight]; }")
                print("RESIZE", sz, flush=True)
            except Exception as e:
                print("RESIZE_ERR", repr(e)[:150], flush=True)
            ndt.wait_for_timeout(1200)
            try:
                sz2 = ndt.evaluate("() => [window.outerWidth, window.outerHeight, window.innerWidth, window.innerHeight]")
                print("SIZE_AFTER", sz2, flush=True)
            except Exception as e:
                print("SIZE_ERR", repr(e)[:100], flush=True)
            try:
                ndt.screenshot(path=r"C:\Temp\pams12_ndt_wide.png", full_page=True, timeout=30000)
                print("SHOT C:\\Temp\\pams12_ndt_wide.png", flush=True)
            except Exception as e:
                print("SHOT_ERR", repr(e)[:200], flush=True)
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
            b.close()
    except Exception:
        traceback.print_exc()
    print("SHOT3_DONE", flush=True)


if __name__ == "__main__":
    main()
