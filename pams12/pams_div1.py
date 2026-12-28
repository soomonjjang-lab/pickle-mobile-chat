# -*- coding: utf-8 -*-
"""PAMS 메인 메뉴 '분급현황'(div/divList.jsp) 읽기 전용 확인 — 급여명세서의 분급 목록과 비교용"""
import sys, io, json, re, traceback
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
from playwright.sync_api import sync_playwright

CDP = "http://127.0.0.1:9223"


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
                print("NO_MAINFC", flush=True)
                b.close()
                return
            dlg = []
            pg.on("dialog", lambda d: (dlg.append(d.message), print("DIALOG", d.message, flush=True), d.accept()))
            fr = [f for f in pg.frames if f.name == "mainFrame"][0]
            orig = fr.url
            print("ORIG", orig, flush=True)
            pg.evaluate("""() => {
                const a = Array.from(document.querySelectorAll('a')).find(x => (x.getAttribute('href')||'').includes('div/divList.jsp'));
                if (a) a.click(); else console.log('nofind');
            }""")
            for _ in range(20):
                pg.wait_for_timeout(1000)
                if "divList" in fr.url:
                    break
            print("URL", fr.url, flush=True)
            fr.wait_for_load_state("domcontentloaded", timeout=15000)
            pg.wait_for_timeout(1500)
            txt = fr.evaluate("() => (document.body ? document.body.innerText : '')")
            txt = re.sub(r'\n{2,}', '\n', txt)
            print("TXT_LEN", len(txt), flush=True)
            print("TXT_BEGIN", flush=True)
            print(txt[:5000], flush=True)
            print("TXT_END", flush=True)
            ctl = fr.evaluate("""() => {
                const out = [];
                document.querySelectorAll('select').forEach(s => out.push(['SELECT', s.name, s.id, s.value, Array.from(s.options).map(x=>x.value+'='+x.text.trim()).join(' ; ').slice(0,500)]));
                document.querySelectorAll('input').forEach(i => out.push(['INPUT', i.name, i.id, i.type, String(i.value).slice(0,40)]));
                document.querySelectorAll('button').forEach(i => out.push(['BUTTON', (i.innerText||'').trim().slice(0,30), i.getAttribute('onclick')||'']));
                document.querySelectorAll('a').forEach(i => { const h=i.getAttribute('href')||''; if (h.startsWith('javascript')) out.push(['A', (i.innerText||'').trim().slice(0,30), h.slice(0,120)]); });
                return out;
            }""")
            print("CTRL", json.dumps(ctl, ensure_ascii=False)[:3000], flush=True)
            tabs = fr.evaluate("""() => Array.from(document.querySelectorAll('table')).map((t,i)=>({i, rows:t.querySelectorAll('tr').length, head: Array.from(t.querySelectorAll('tr')).slice(0,2).map(r=>(r.innerText||'').replace(/\\s+/g,' ').trim().slice(0,300))}))""")
            print("TABS", json.dumps(tabs, ensure_ascii=False)[:2500], flush=True)
            try:
                fr.goto(orig, wait_until="domcontentloaded", timeout=20000)
                print("RESTORED", fr.url, flush=True)
            except Exception as e:
                print("RESTORE_ERR", repr(e)[:150], flush=True)
            if dlg:
                print("DIALOGS", json.dumps(dlg, ensure_ascii=False)[:500], flush=True)
            b.close()
    except Exception:
        traceback.print_exc()
    print("DIV1_DONE", flush=True)


if __name__ == "__main__":
    main()
