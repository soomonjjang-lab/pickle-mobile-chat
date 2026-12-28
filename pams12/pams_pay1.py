# -*- coding: utf-8 -*-
"""PAMS 급여명세서 목록 페이지(새 탭, 읽기 전용) 덤프 v2"""
import sys, io, json, re, time, traceback
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
from playwright.sync_api import sync_playwright

CDP = "http://127.0.0.1:9223"
URL = "https://www.pams.kr/fc/paystub/paylist.jsp"


def dump(pg, tag):
    print("FINAL", pg.url, "|", safe(pg.title), flush=True)
    for fi, f in enumerate(pg.frames):
        print("FRAME", fi, f.name, "|", f.url, flush=True)
    for fi, f in enumerate(pg.frames):
        try:
            txt = f.evaluate("() => (document.body ? document.body.innerText : '')")
            txt = re.sub(r'\n{2,}', '\n', txt)
            print("FTXT", fi, "len", len(txt), flush=True)
            print("TEXT_BEGIN_" + str(fi), flush=True)
            print(txt[:6000], flush=True)
            print("TEXT_END_" + str(fi), flush=True)
        except Exception as e:
            print("FERR", fi, repr(e), flush=True)
        try:
            ctl = f.evaluate("""() => {
                const out = [];
                document.querySelectorAll('select').forEach(s => {
                    const o = Array.from(s.options).map(x => x.value + '=' + x.text.trim()).join(' ; ');
                    out.push(['SELECT', s.name, s.id, s.value, o.slice(0, 1200)]);
                });
                document.querySelectorAll('input').forEach(i => {
                    out.push(['INPUT', i.name, i.id, i.type, String(i.value).slice(0,40)]);
                });
                document.querySelectorAll('button').forEach(i => {
                    out.push(['BUTTON', i.name, i.id, (i.innerText||'').trim().slice(0,30), i.getAttribute('onclick')||'']);
                });
                return out;
            }""")
            print("CTRL", fi, len(ctl), flush=True)
            for c in ctl:
                print("C " + json.dumps(c, ensure_ascii=False), flush=True)
        except Exception as e:
            print("CERR", fi, repr(e), flush=True)
        try:
            links = f.evaluate("""() => {
                const out = [];
                document.querySelectorAll('a').forEach(a => {
                    const t = (a.innerText || '').replace(/\\s+/g,' ').trim();
                    const oc = a.getAttribute('onclick') || '';
                    const h = a.getAttribute('href') || '';
                    if (t || oc || h) out.push([t.slice(0,60), h.slice(0,150), oc.slice(0,180)]);
                });
                return out;
            }""")
            print("ALINKS", fi, len(links), flush=True)
            for l in links[:120]:
                print("A " + json.dumps(l, ensure_ascii=False), flush=True)
        except Exception as e:
            print("AERR", fi, repr(e), flush=True)


def safe(fn):
    try:
        return fn()
    except Exception as e:
        return "ERR " + repr(e)


def main():
    try:
        with sync_playwright() as p:
            b = p.chromium.connect_over_cdp(CDP)
            ctx = b.contexts[0]
            # 이전에 남은 내 보조 탭 정리(paystub 주소만)
            for old in list(ctx.pages):
                if "pams.kr/fc/paystub" in old.url:
                    print("CLEAN_LEFTOVER", old.url, flush=True)
                    try:
                        old.close()
                    except Exception as e:
                        print("CLEAN_ERR", repr(e), flush=True)
            pg = ctx.new_page()
            pg.set_default_timeout(15000)
            dlg = []
            pg.on("dialog", lambda d: (dlg.append(d.type + ":" + d.message), d.accept()))
            try:
                r = pg.goto(URL, wait_until="commit", timeout=25000)
                print("GOTO", r.status if r else None, flush=True)
            except Exception as e:
                print("GOTO_ERR", repr(e)[:300], flush=True)
            pg.wait_for_timeout(6000)
            dump(pg, "after")
            try:
                pg.screenshot(path=r"C:\Temp\pams12_pay1.png", full_page=True, timeout=15000)
                print("SHOT C:\\Temp\\pams12_pay1.png", flush=True)
            except Exception as e:
                print("SHOT_ERR", repr(e)[:200], flush=True)
            if dlg:
                print("DIALOGS", json.dumps(dlg, ensure_ascii=False), flush=True)
            try:
                pg.close()
                print("CLOSED", flush=True)
            except Exception as e:
                print("CLOSE_ERR", repr(e), flush=True)
            b.close()
    except Exception:
        traceback.print_exc()
    print("PAY1_DONE", flush=True)


if __name__ == "__main__":
    main()
