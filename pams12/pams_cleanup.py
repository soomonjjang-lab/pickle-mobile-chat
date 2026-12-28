# -*- coding: utf-8 -*-
"""정리: 내가 연 보조 창(paydetaillist·ndtView1) 닫고 mainFrame 원래(공지 BoardFc.jsp)로 복귀.
+ 스크린샷 파일 크기/PIL 확인."""
import sys, io, os, json, traceback
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
from playwright.sync_api import sync_playwright

CDP = "http://127.0.0.1:9223"


def main():
    for f in ("pams12_pay3.png", "pams12_detail1.png", "pams12_ndt1.png", "pams12_pay1.png", "pams12_pay2.png"):
        p = os.path.join(r"C:\Temp", f)
        print("FILE", p, os.path.exists(p), os.path.getsize(p) if os.path.exists(p) else "-", flush=True)
    try:
        import PIL
        print("PIL", PIL.__version__, flush=True)
    except Exception as e:
        print("PIL_MISSING", repr(e)[:100], flush=True)
    try:
        with sync_playwright() as p:
            b = p.chromium.connect_over_cdp(CDP)
            ctx = b.contexts[0]
            print("BEFORE", [x.url for x in ctx.pages], flush=True)
            for x in list(ctx.pages):
                if "paydetaillist" in x.url or "ndtView1" in x.url:
                    try:
                        x.close()
                        print("CLOSED", x.url.split("/")[-1][:60], flush=True)
                    except Exception as e:
                        print("CLOSE_ERR", repr(e)[:150], flush=True)
            pg = None
            for x in ctx.pages:
                if "mainfc.jsp" in x.url:
                    pg = x
                    break
            if pg is not None:
                for f in pg.frames:
                    if f.name == "mainFrame":
                        print("MAINFRAME_BEFORE", f.url, flush=True)
                        if "BoardFc.jsp" not in f.url:
                            try:
                                f.goto("https://www.pams.kr/fc/BoardFc.jsp", wait_until="domcontentloaded", timeout=20000)
                                print("MAINFRAME_RESTORED", f.url, flush=True)
                            except Exception as e:
                                print("RESTORE_ERR", repr(e)[:150], flush=True)
            pg.wait_for_timeout(1000) if pg is not None else None
            print("AFTER", [x.url for x in ctx.pages], flush=True)
            b.close()
    except Exception:
        traceback.print_exc()
    print("CLEANUP_DONE", flush=True)


if __name__ == "__main__":
    main()
