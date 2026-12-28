# -*- coding: utf-8 -*-
"""PAMS 급여명세서 — 새 탭에서 mainfc.jsp 프레임셋 열고 메뉴 클릭 → mainFrame 내용 덤프 (읽기 전용)"""
import sys, io, json, re, time, traceback
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
from playwright.sync_api import sync_playwright

CDP = "http://127.0.0.1:9223"
MAIN = "https://www.pams.kr/fc/mainfc.jsp"


def dump_frame(f, tag):
    try:
        txt = f.evaluate("() => (document.body ? document.body.innerText : '')")
        txt = re.sub(r'\n{2,}', '\n', txt)
        print("FTXT", tag, f.url, "len", len(txt), flush=True)
        print("TEXT_BEGIN_" + tag, flush=True)
        print(txt[:7000], flush=True)
        print("TEXT_END_" + tag, flush=True)
    except Exception as e:
        print("FERR", tag, repr(e), flush=True)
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
            document.querySelectorAll('img[onclick], a[onclick]').forEach(i => {
                out.push(['CLICKABLE', i.tagName, (i.getAttribute('alt')||i.innerText||'').trim().slice(0,30), i.getAttribute('onclick')||'']);
            });
            return out;
        }""")
        print("CTRL", tag, len(ctl), flush=True)
        for c in ctl:
            print("C " + json.dumps(c, ensure_ascii=False), flush=True)
    except Exception as e:
        print("CERR", tag, repr(e), flush=True)
    try:
        links = f.evaluate("""() => {
            const out = [];
            document.querySelectorAll('a').forEach(a => {
                const t = (a.innerText || '').replace(/\\s+/g,' ').trim();
                const oc = a.getAttribute('onclick') || '';
                const h = a.getAttribute('href') || '';
                if (t || oc || h) out.push([t.slice(0,60), h.slice(0,180), oc.slice(0,180)]);
            });
            return out;
        }""")
        print("ALINKS", tag, len(links), flush=True)
        for l in links[:80]:
            print("A " + json.dumps(l, ensure_ascii=False), flush=True)
    except Exception as e:
        print("AERR", tag, repr(e), flush=True)
    try:
        rows = f.evaluate("""() => {
            const out = [];
            document.querySelectorAll('table tr').forEach(tr => {
                const cells = Array.from(tr.querySelectorAll('th,td')).map(c => (c.innerText||'').replace(/\\s+/g,' ').trim());
                if (cells.length) out.push(cells.join(' | ').slice(0, 500));
            });
            return out.slice(0, 120);
        }""")
        print("ROWS", tag, len(rows), flush=True)
        for r in rows:
            print("R " + r, flush=True)
    except Exception as e:
        print("RERR", tag, repr(e), flush=True)


def main():
    try:
        with sync_playwright() as p:
            b = p.chromium.connect_over_cdp(CDP)
            ctx = b.contexts[0]
            for old in list(ctx.pages):
                if "pams.kr/fc/paystub" in old.url or old.url.startswith("chrome-error"):
                    print("CLEAN_LEFTOVER", old.url, flush=True)
                    try:
                        old.close()
                    except Exception as e:
                        print("CLEAN_ERR", repr(e), flush=True)
            pg = ctx.new_page()
            pg.set_default_timeout(15000)
            dlg = []
            pg.on("dialog", lambda d: (dlg.append(d.type + ":" + d.message), print("DIALOG", d.type, d.message, flush=True), d.accept()))
            try:
                pg.goto(MAIN, wait_until="commit", timeout=20000)
                print("GOTO_MAIN commit", pg.url, flush=True)
            except Exception as e:
                print("GOTO_MAIN_ERR", repr(e)[:200], flush=True)
            # mainFrame 대기
            fr = None
            for _ in range(20):
                pg.wait_for_timeout(1000)
                for f in pg.frames:
                    if f.name == "mainFrame":
                        fr = f
                        break
                if fr is not None and fr.url:
                    break
            print("FRAMES", [(f.name, f.url) for f in pg.frames], flush=True)
            if fr is None:
                print("NO_MAINFRAME", flush=True)
                pg.close()
                b.close()
                return
            try:
                fr.wait_for_load_state("domcontentloaded", timeout=10000)
            except Exception as e:
                print("FR_LOAD_WAIT_ERR", repr(e)[:150], flush=True)
            print("MAINFRAME_NOW", fr.url, flush=True)
            # 메뉴 클릭
            try:
                clicked = pg.evaluate("""() => {
                    const a = Array.from(document.querySelectorAll('a')).find(x => (x.getAttribute('href')||'').includes('paystub/paylist.jsp'));
                    if (!a) return 'NOT_FOUND';
                    a.click();
                    return 'CLICKED';
                }""")
                print("CLICK", clicked, flush=True)
            except Exception as e:
                print("CLICK_ERR", repr(e)[:200], flush=True)
            for _ in range(20):
                pg.wait_for_timeout(1000)
                if "paylist" in fr.url:
                    break
            print("AFTER_CLICK_URL", fr.url, flush=True)
            try:
                fr.wait_for_load_state("domcontentloaded", timeout=15000)
            except Exception as e:
                print("FR_LOAD2_ERR", repr(e)[:150], flush=True)
            pg.wait_for_timeout(2000)
            print("TITLE", fr.evaluate("() => document.title"), flush=True)
            dump_frame(fr, "paylist")
            try:
                pg.screenshot(path=r"C:\Temp\pams12_pay2.png", full_page=True, timeout=15000)
                print("SHOT C:\\Temp\\pams12_pay2.png", flush=True)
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
    print("PAY2_DONE", flush=True)


if __name__ == "__main__":
    main()
