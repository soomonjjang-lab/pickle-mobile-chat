# -*- coding: utf-8 -*-
"""ndtView1 전체 목록 엑셀(엑셀일괄변환) 요청 — 읽기 전용 다운로드"""
import sys, io, json, traceback
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
from playwright.sync_api import sync_playwright

CDP = "http://127.0.0.1:9223"
URL_ALL = "https://www.pams.kr/fc/paystub/ndtView1/exlallDown_poi.jsp?confirmKey=MzA4NTk1OzIwMjYxMjsxOw=="
URL_CUR = "https://www.pams.kr/fc/paystub/ndtView1/exlDown.jsp?confirmKey=MzA4NTk1OzIwMjYxMjsx"


def main():
    try:
        with sync_playwright() as p:
            b = p.chromium.connect_over_cdp(CDP)
            ctx = b.contexts[0]
            print("PAGES", [x.url for x in ctx.pages], flush=True)
            for tag, url in (("ALL", URL_ALL), ("CUR", URL_CUR)):
                try:
                    r = ctx.request.get(url, timeout=60000)
                    body = r.body()
                    print("RESP", tag, r.status, r.headers.get("content-type"), "len", len(body), flush=True)
                    print("HEADHEX", tag, body[:200].hex(), flush=True)
                    print("HEADTXT", tag, json.dumps(body[:300].decode("utf-8", "replace"), ensure_ascii=True), flush=True)
                    path = r"C:\Temp\pams12_%s.bin" % tag.lower()
                    open(path, "wb").write(body)
                    print("SAVED", path, flush=True)
                except Exception as e:
                    print("REQ_ERR", tag, repr(e)[:300], flush=True)
            b.close()
    except Exception:
        traceback.print_exc()
    print("NDT3_DONE", flush=True)


if __name__ == "__main__":
    main()
