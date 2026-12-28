# -*- coding: utf-8 -*-
"""202612 장기 145행 전체 컴팩트 출력 + 해약/실효 상세 + 반올림 합 검산"""
import sys, io, zipfile, re, json, traceback, datetime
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


def xdate(s):
    try:
        n = int(float(s))
    except Exception:
        return s
    if n < 20000:
        return s
    d = datetime.date(1899, 12, 30) + datetime.timedelta(days=n)
    return d.strftime("%Y-%m-%d")


def main():
    try:
        rows = read_xlsx(PATH)
        data = rows[2:]
        r12 = [r for r in data if r and r[0] == "202612"]
        print("COUNT", len(r12), flush=True)
        # 반올림 합 검산
        for col, name in ((19, "수수료"), (21, "분급수수료"), (22, "프라임지급"), (24, "본인수수료")):
            s_round = sum(int(round(num(r[col]))) for r in r12)
            s_float = sum(num(r[col]) for r in r12)
            print("SUM", name, "round_each", s_round, "float", round(s_float, 2), flush=True)
        print("SPECIAL_BEGIN", flush=True)
        for r in r12:
            if r[18] in ("해약", "실효"):
                print("\t".join([r[7], r[8], r[18], "월납", r[10], "회차", r[15], "수수료", r[19], "분급", r[21], "프라임", r[22], "본인", r[24]]), flush=True)
        print("SPECIAL_END", flush=True)
        print("ALL_BEGIN", flush=True)
        # idx, 보험사|증번|계약자|월납|회차|보험시기|상태|수수료|분급횟수|분급수수료|프라임|지급율|본인|상품명
        for i, r in enumerate(r12, 1):
            def g(j):
                return r[j] if len(r) > j else ""
            def rnd(j):
                return str(int(round(num(g(j)))))
            print("|".join([str(i), g(7), g(8), g(9), rnd(10), rnd(15), xdate(g(16)), g(18), rnd(19), rnd(20), rnd(21), rnd(22), rnd(23), rnd(24), g(17)[:60]]), flush=True)
        print("ALL_END", flush=True)
    except Exception:
        traceback.print_exc()
    print("XLS3_DONE", flush=True)


if __name__ == "__main__":
    main()
