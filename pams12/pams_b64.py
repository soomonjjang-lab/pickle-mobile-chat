# -*- coding: utf-8 -*-
"""스크린샷 png → base64 출력 (전송용)"""
import sys, io, base64, os
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")

fn = sys.argv[1] if len(sys.argv) > 1 else "pams12_pay3.png"
path = os.path.join(r"C:\Temp", fn)
data = open(path, "rb").read()
b64 = base64.b64encode(data).decode("ascii")
print("B64_BEGIN " + fn + " " + str(len(data)) + " " + str(len(b64)), flush=True)
for i in range(0, len(b64), 4000):
    print("B64L:" + b64[i:i + 4000], flush=True)
print("B64_END", flush=True)
