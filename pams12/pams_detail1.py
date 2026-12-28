# -*- coding: utf-8 -*-
"""PAMS 급여명세서 — 2026-12 박성현 상세조회(view) 진입 후 화면 구조 덤프 (읽기 전용)"""
import sys, io, json, re, time, traceback
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
from playwright.sync_api import sync_playwright

CDP = "http://127.0.0.1:9223"
SABUN = "2252401"


def dump(f, tag, maxtext=8000):
    try:
        print("TITLE", tag, f.evaluate("() => document.title"), "|", f.url, flush=True)
    except Exception as e:
        print("TITLE_ERR", tag, repr(e)[:150], flush=True)
    try:
        txt = f.evaluate("() => (document.body ? document.body.innerText : '')")
        txt = re.sub(r'\n{2,}', '\n', txt)
        print("FTXT", tag, "len", len(txt), flush=True)
        print("TEXT_BEGIN_" + tag, flush=True)
        print(txt[:maxtext], flush=True)
        print("TEXT_END_" + tag, flush=True)
    except Exception as e:
        print("FERR", tag, repr(e), flush=True)
    try:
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
            document.querySelectorAll('a[onclick], img[onclick], area[onclick]').forEach(i => {
                out.push(['CLICKABLE', i.tagName, (i.getAttribute('alt')||i.innerText||'').trim().slice(0,40), i.getAttribute('onclick')||'']);
            });
            document.querySelectorAll('a[href]').forEach(i => {
                const h = i.getAttribute('href')||'';
                if (h.startsWith('javascript')||h === '#' || h === '') return;
                out.push(['LINK', (i.innerText||'').trim().slice(0,40), h.slice(0,200)]);
            });
            return out;
        }""")
        print("CTRL", tag, len(ctl), flush=True)
        for c in ctl:
            print("C " + json.dumps(c, ensure_ascii=False), flush=True)
    except Exception as e:
        print("CERR", tag, repr(e), flush=True)
    try:
        rows = f.evaluate("""() => {
            const out = [];
            document.querySelectorAll('table tr').forEach(tr => {
                const cells = Array.from(tr.querySelectorAll('th,td')).map(c => (c.innerText||'').replace(/\\s+/g,' ').trim());
                if (cells.length) out.push(cells.join(' | ').slice(0, 800));
            });
            return out;
        }""")
        print("ROWS", tag, len(rows), flush=True)
        for r in rows[:200]:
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
                print("NO_MAINFRAME", flush=True)
                b.close()
                return
            orig = fr.url
            print("ORIG_FRAME", orig, flush=True)
            # 급여명세서 메뉴 클릭
            pg.evaluate("""() => {
                const a = Array.from(document.querySelectorAll('a')).find(x => (x.getAttribute('href')||'').includes('paystub/paylist.jsp'));
                if (a) a.click();
            }""")
            for _ in range(20):
                pg.wait_for_timeout(1000)
                if "paylist" in fr.url:
                    break
            print("PAYLIST_URL", fr.url, flush=True)
            fr.wait_for_load_state("domcontentloaded", timeout=15000)
            pg.wait_for_timeout(1000)
            # 박성현 행의 상세조회(view) 링크 찾기 + onclick 함수 확인
            found = fr.evaluate("""(sabun) => {
                const trs = Array.from(document.querySelectorAll('tr'));
                for (const tr of trs) {
                    if (tr.innerText.includes(sabun)) {
                        const a = Array.from(tr.querySelectorAll('a')).find(x => (x.getAttribute('href')||'').includes('view('));
                        if (a) return {href: a.getAttribute('href'), html: tr.outerHTML.slice(0, 2000)};
                    }
                }
                return null;
            }""", SABUN)
            print("FOUND", json.dumps(found, ensure_ascii=False)[:2500] if found else None, flush=True)
            # view 함수 소스
            try:
                vsrc = fr.evaluate("() => (typeof view === 'function') ? view.toString().slice(0,1200) : 'no view fn'")
                print("VIEWFN", vsrc, flush=True)
            except Exception as e:
                print("VIEWFN_ERR", repr(e)[:150], flush=True)
            if not found:
                print("NO_ROW", flush=True)
                b.close()
                return
            pages_before = list(ctx.pages)
            # 링크 클릭
            fr.evaluate("""(sabun) => {
                const trs = Array.from(document.querySelectorAll('tr'));
                for (const tr of trs) {
                    if (tr.innerText.includes(sabun)) {
                        const a = Array.from(tr.querySelectorAll('a')).find(x => (x.getAttribute('href')||'').includes('view('));
                        if (a) { a.click(); return true; }
                    }
                }
                return false;
            }""", SABUN)
            pg.wait_for_timeout(4000)
            print("URLS_AFTER", [(x.url) for x in ctx.pages], flush=True)
            print("FRAMES_AFTER", [(f.name, f.url) for f in pg.frames], flush=True)
            # 새 페이지가 생겼으면 그것을, 아니면 mainFrame의 새 주소를 덤프
            newpages = [x for x in ctx.pages if x not in pages_before]
            if newpages:
                for x in newpages:
                    for f in x.frames:
                        dump(f, "newtab")
                    try:
                        x.screenshot(path=r"C:\Temp\pams12_detail1.png", full_page=True, timeout=15000)
                        print("SHOT C:\\Temp\\pams12_detail1.png", flush=True)
                    except Exception as e:
                        print("SHOT_ERR", repr(e)[:150], flush=True)
            else:
                for f in pg.frames:
                    if f.name == "mainFrame":
                        dump(f, "mainframe")
                        try:
                            pg.screenshot(path=r"C:\Temp\pams12_detail1.png", full_page=True, timeout=15000)
                            print("SHOT C:\\Temp\\pams12_detail1.png", flush=True)
                        except Exception as e:
                            print("SHOT_ERR", repr(e)[:150], flush=True)
            if dlg:
                print("DIALOGS", json.dumps(dlg, ensure_ascii=False), flush=True)
            b.close()
    except Exception:
        traceback.print_exc()
    print("DETAIL1_DONE", flush=True)


if __name__ == "__main__":
    main()
