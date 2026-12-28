# -*- coding: utf-8 -*-
"""PAMS 급여명세서 — 기존 PAMS 탭의 mainFrame에서 메뉴 클릭 → 목록 덤프 → mainFrame 원래 화면으로 복귀 (읽기 전용)"""
import sys, io, json, re, time, traceback
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
from playwright.sync_api import sync_playwright

CDP = "http://127.0.0.1:9223"
PAYLIST = "https://www.pams.kr/fc/paystub/paylist.jsp"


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
                out.push(['SELECT', s.name, s.id, s.value, o.slice(0, 1500)]);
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
        for l in links[:60]:
            print("A " + json.dumps(l, ensure_ascii=False), flush=True)
    except Exception as e:
        print("AERR", tag, repr(e), flush=True)
    try:
        rows = f.evaluate("""() => {
            const out = [];
            document.querySelectorAll('table tr').forEach(tr => {
                const cells = Array.from(tr.querySelectorAll('th,td')).map(c => (c.innerText||'').replace(/\\s+/g,' ').trim());
                if (cells.length) out.push(cells.join(' | ').slice(0, 600));
            });
            return out.slice(0, 150);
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
            pg = None
            for x in ctx.pages:
                if "mainfc.jsp" in x.url:
                    pg = x
                    break
            if pg is None:
                print("NO_MAINFC", [x.url for x in ctx.pages], flush=True)
                b.close()
                return
            dlg = []
            pg.on("dialog", lambda d: (dlg.append(d.type + ":" + d.message), print("DIALOG", d.type, d.message, flush=True), d.accept()))
            fr = None
            for f in pg.frames:
                if f.name == "mainFrame":
                    fr = f
                    break
            if fr is None:
                print("NO_MAINFRAME", [f.name for f in pg.frames], flush=True)
                b.close()
                return
            orig = fr.url
            print("ORIG_FRAME", orig, flush=True)
            try:
                print("CLICK", pg.evaluate("""() => {
                    const a = Array.from(document.querySelectorAll('a')).find(x => (x.getAttribute('href')||'').includes('paystub/paylist.jsp'));
                    if (!a) return 'NOT_FOUND';
                    a.click();
                    return 'CLICKED';
                }"""), flush=True)
            except Exception as e:
                print("CLICK_ERR", repr(e)[:200], flush=True)
            for _ in range(25):
                pg.wait_for_timeout(1000)
                if "paylist" in fr.url:
                    break
            print("AFTER_CLICK_URL", fr.url, flush=True)
            try:
                fr.wait_for_load_state("domcontentloaded", timeout=15000)
            except Exception as e:
                print("FR_LOAD_ERR", repr(e)[:150], flush=True)
            pg.wait_for_timeout(1500)
            try:
                print("FR_TITLE", fr.evaluate("() => document.title"), "|", fr.evaluate("() => document.readyState"), flush=True)
            except Exception as e:
                print("TITLE_ERR", repr(e)[:150], flush=True)
            dump_frame(fr, "paylist")
            try:
                pg.screenshot(path=r"C:\Temp\pams12_pay3.png", full_page=True, timeout=15000)
                print("SHOT C:\\Temp\\pams12_pay3.png", flush=True)
            except Exception as e:
                print("SHOT_ERR", repr(e)[:200], flush=True)
            if dlg:
                print("DIALOGS", json.dumps(dlg, ensure_ascii=False), flush=True)
            # 원래 화면으로 복귀
            try:
                fr.goto(orig, wait_until="domcontentloaded", timeout=20000)
                print("RESTORED", fr.url, flush=True)
            except Exception as e:
                print("RESTORE_ERR", repr(e)[:200], flush=True)
            b.close()
    except Exception:
        traceback.print_exc()
    print("PAY3_DONE", flush=True)


if __name__ == "__main__":
    main()
