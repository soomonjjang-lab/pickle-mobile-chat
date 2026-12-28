# -*- coding: utf-8 -*-
"""pams12_all.bin에서 지급월 202612 행만 추출 + 분급수수료>0 행 상세 + 합계 검산"""
import sys, io, zipfile, re, json, traceback
import xml.etree.ElementTree as ET
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
PATH = r"C:\Temp\pams12_all.bin"


def col_idx(ref):
    m = re.match(r"([A-Z]+)", ref)
    n = 0
    for ch in m.group(1):
        n = n * 26 + (ord(ch) - 64)
    return n - 1


def read_xlsx(path):
    z = zipfile.ZipFile(path)
    names = z.namelist()
    ss = []
    if "xl/sharedStrings.xml" in names:
        root = ET.fromstring(z.read("xl/sharedStrings.xml"))
        for si in root.findall(NS + "si"):
            ss.append("".join(t.text or "" for t in si.iter(NS + "t")))
    sname = sorted(n for n in names if n.startswith("xl/worksheets/sheet") and n.endswith(".xml"))[0]
    root = ET.fromstring(z.read(sname))
    rows = []
    for row in root.iter(NS + "row"):
        cells = {}
        for c in row.findall(NS + "c"):
            ref = c.get("r"); t = c.get("t"); v = c.find(NS + "v")
            if t == "inlineStr":
                is_el = c.find(NS + "is")
                val = "".join(x.text or "" for x in is_el.iter(NS + "t")) if is_el is not None else ""
            elif v is None:
                val = ""
            elif t == "s":
                val = ss[int(v.text)]
            else:
                val = v.text
            cells[col_idx(ref)] = (val or "").strip()
        m = max(cells) if cells else -1
        rows.append([cells.get(i, "") for i in range(m + 1)])
    return rows


def num(s):
    s = (s or "").replace(",", "").strip()
    if not s:
        return 0.0
    try:
        return float(s)
    except Exception:
        return 0.0


def rnd(x):
    return int(round(x))


def main():
    try:
        rows = read_xlsx(PATH)
        print("TOTAL_ROWS", len(rows), flush=True)
        # header 2 rows, data from index 2
        data = rows[2:]
        months = {}
        for r in data:
            m = r[0] if r else ""
            months[m] = months.get(m, 0) + 1
        print("MONTHS", json.dumps(months, ensure_ascii=False), flush=True)
        r12 = [r for r in data if r and r[0] == "202612"]
        print("R12_COUNT", len(r12), flush=True)
        st = {}
        for r in r12:
            k = (r[1] if len(r) > 1 else "") + "/" + (r[18] if len(r) > 18 else "")
            st[k] = st.get(k, 0) + 1
        print("R12_BY_GUBUN_STATUS", json.dumps(st, ensure_ascii=False), flush=True)
        sums = dict(wolap=0.0, sujung=0.0, susu=0.0, bung_cnt=0.0, bung=0.0, prime=0.0, bonin_rate=0.0, bonin=0.0)
        for r in r12:
            def g(i):
                return r[i] if len(r) > i else ""
            sums["wolap"] += num(g(10))
            sums["sujung"] += num(g(12))
            sums["susu"] += num(g(19))
            sums["bung_cnt"] += num(g(20))
            sums["bung"] += num(g(21))
            sums["prime"] += num(g(22))
            sums["bonin"] += num(g(24))
        print("R12_SUMS", json.dumps({k: rnd(v) for k, v in sums.items()}, ensure_ascii=False), flush=True)
        nz = [r for r in r12 if num(r[21] if len(r) > 21 else "") != 0]
        print("BUNG_NONZERO_COUNT", len(nz), flush=True)
        print("BUNG_ROWS_BEGIN", flush=True)
        # 지급월, 구분, 담당자성명(4), 모집인성명(6), 보험사(7), 증번(8), 계약자(9), 월납, 회차(15), 상품명(17), 상태(18), 수수료(19), 분급횟수(20), 분급수수료(21), 프라임(22), 지급율(23), 본인(24)
        for r in nz:
            def g(i):
                return r[i] if len(r) > i else ""
            print("\t".join([g(7), g(8), g(9), g(10), g(15), g(17), g(18), g(19), g(20), g(21), g(22), g(23), g(24)]), flush=True)
        print("BUNG_ROWS_END", flush=True)
        bsum = sum(num(r[21]) for r in nz)
        print("BUNG_NONZERO_SUM", rnd(bsum), flush=True)
        # 분급횟수>0인 행 수
        print("BUNG_CNT_NONZERO", sum(1 for r in r12 if num(r[20] if len(r) > 20 else "") != 0), flush=True)
        # 상태별 분급 합
        for state in ("신계약", "계속", "환수", ""):
            s = sum(num(r[21]) for r in r12 if (r[18] if len(r) > 18 else "") == state)
            c = sum(1 for r in r12 if (r[18] if len(r) > 18 else "") == state)
            print("STATE", state, "n", c, "bung", rnd(s), "susu", rnd(sum(num(r[19]) for r in r12 if (r[18] if len(r) > 18 else "") == state)), "bonin", rnd(sum(num(r[24]) for r in r12 if (r[18] if len(r) > 18 else "") == state)), "prime", rnd(sum(num(r[22]) for r in r12 if (r[18] if len(r) > 18 else "") == state)), flush=True)
    except Exception:
        traceback.print_exc()
    print("XLS2_DONE", flush=True)


if __name__ == "__main__":
    main()
