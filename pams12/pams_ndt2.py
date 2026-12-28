# -*- coding: utf-8 -*-
"""ndtView1 페이지: 페이지네이션/숨은필드/합계행 셀 구조 확인 (읽기 전용)"""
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
                if "ndtView1" in x.url:
                    pg = x
                    break
            if pg is None:
                print("NO_NDT", [x.url for x in ctx.pages], flush=True)
                b.close()
                return
            f = pg.frames[0]
            info = f.evaluate("""() => {
                const out = {};
                // 폼/숨은 필드
                out.forms = Array.from(document.forms).map(fm => ({name: fm.name, action: fm.action, method: fm.method,
                    fields: Array.from(fm.elements).filter(e => e.name).map(e => [e.name, e.tagName, e.type||'', String(e.value).slice(0,60)])}));
                // 페이지 링크: 표 밖의 a/img onclick
                out.others = Array.from(document.querySelectorAll('a,img,span,div')).filter(e => {
                    const oc = e.getAttribute('onclick') || (e.getAttribute('href')||'');
                    return /page|Page|go|more/i.test(oc) && (e.innerText||'').trim().length < 20;
                }).slice(0, 40).map(e => [e.tagName, (e.innerText||'').trim().slice(0,30), (e.getAttribute('onclick')||e.getAttribute('href')||'').slice(0,120)]);
                // 페이지 관련 함수 소스
                out.fns = {};
                for (const k of Object.keys(window)) {
                    try { if (typeof window[k] === 'function' && /page|Page|go|len|count|exl/i.test(k)) out.fns[k] = window[k].toString().slice(0,300); } catch(e){}
                }
                // 표 7,8,9 행 셀 상세
                const tabs = document.querySelectorAll('table');
                function cells(ti, r) {
                    const t = tabs[ti]; if (!t) return null;
                    const tr = t.querySelectorAll('tr')[r]; if (!tr) return null;
                    return Array.from(tr.querySelectorAll('th,td')).map(c => (c.innerText||'').replace(/\\s+/g,' ').trim());
                }
                out.t7_0 = cells(7, 0); out.t7_1 = cells(7, 1);
                out.t9_0 = cells(9, 0); out.t9_1 = cells(9, 1);
                out.t8_0 = cells(8, 0);
                out.t7_last = cells(7, 49);
                out.t9_last = cells(9, 49);
                // 표 전체 목록 (행수와 각 행 셀수)
                out.tableInfo = Array.from(tabs).map((t,i) => ({i, rows: t.querySelectorAll('tr').length, id: t.id, cls: t.className}));
                // 표 밖 텍스트(하단 페이지 영역)
                out.bodyTail = (document.body.innerText || '').slice(-1200);
                return out;
            }""")
            print("FORMS", json.dumps(info["forms"], ensure_ascii=False)[:3000], flush=True)
            print("OTHERS", json.dumps(info["others"], ensure_ascii=False)[:3000], flush=True)
            print("FNS", json.dumps(info["fns"], ensure_ascii=False)[:3000], flush=True)
            print("T7_0", json.dumps(info["t7_0"], ensure_ascii=False), flush=True)
            print("T7_1", json.dumps(info["t7_1"], ensure_ascii=False), flush=True)
            print("T9_0", json.dumps(info["t9_0"], ensure_ascii=False), flush=True)
            print("T9_1", json.dumps(info["t9_1"], ensure_ascii=False), flush=True)
            print("T8_0", json.dumps(info["t8_0"], ensure_ascii=False), flush=True)
            print("T7_LAST", json.dumps(info["t7_last"], ensure_ascii=False), flush=True)
            print("T9_LAST", json.dumps(info["t9_last"], ensure_ascii=False), flush=True)
            print("TABLEINFO", json.dumps(info["tableInfo"], ensure_ascii=False), flush=True)
            print("BODYTAIL", json.dumps(info["bodyTail"], ensure_ascii=False), flush=True)
            # 하단 HTML
            tailhtml = f.evaluate("""() => {
                const t = document.body.innerHTML;
                return t.slice(-4000);
            }""")
            print("TAILHTML_BEGIN", flush=True)
            print(tailhtml[-4000:], flush=True)
            print("TAILHTML_END", flush=True)
            b.close()
    except Exception:
        traceback.print_exc()
    print("NDT2_DONE", flush=True)


if __name__ == "__main__":
    main()
