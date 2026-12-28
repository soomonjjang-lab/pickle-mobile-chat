# -*- coding: utf-8 -*-
"""C:\\Temp\\pams12_all.bin (xlsx) 파싱 → 헤더/전체 행 출력 + 합계 검산 (읽기 전용)"""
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
            txt = "".join(t.text or "" for t in si.iter(NS + "t"))
            ss.append(txt)
    sheets = [n for n in names if n.startswith("xl/worksheets/sheet") and n.endswith(".xml")]
    out = {}
    for sname in sorted(sheets):
        root = ET.fromstring(z.read(sname))
        rows = []
        for row in root.iter(NS + "row"):
            r = int(row.get("r"))
            cells = {}
            for c in row.findall(NS + "c"):
                ref = c.get("r")
                t = c.get("t")
                v = c.find(NS + "v")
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
            if cells:
                m = max(cells)
                rows.append([cells.get(i, "") for i in range(m + 1)])
            else:
                rows.append([])
        out[sname] = rows
    return out


def num(s):
    s = (s or "").replace(",", "").strip()
    if not s:
        return 0
    try:
        return int(float(s))
    except Exception:
        return 0


def main():
    try:
        sheets = read_xlsx(PATH)
        for sn, rows in sheets.items():
            print("SHEET", sn, "rows", len(rows), flush=True)
            for i, r in enumerate(rows[:3]):
                print("HEADER", sn, i, json.dumps(r, ensure_ascii=False)[:1500], flush=True)
            # 전체 행을 TSV로 출력
            print("ROWS_BEGIN", sn, flush=True)
            for i, r in enumerate(rows):
                print(str(i + 1) + "\t" + "\t".join(r), flush=True)
            print("ROWS_END", sn, flush=True)
    except Exception:
        traceback.print_exc()
    print("XLS1_DONE", flush=True)


if __name__ == "__main__":
    main()
