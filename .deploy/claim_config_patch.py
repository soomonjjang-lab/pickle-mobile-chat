#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""노트북 claim_config.json 패치 — bot_key·notify_dry_run 추가(기존 키 보존). 노트북에서 실행."""
import json
import os
import sys

CFG = os.path.join(r"C:\Users\Public\pams-relay", "claim_config.json")
BOT = sys.argv[1] if len(sys.argv) > 1 else ""

d = {}
try:
    with open(CFG, "r", encoding="utf-8") as f:
        d = json.load(f)
except Exception as e:
    print("READ FAIL", e)

changed = []
if BOT and d.get("bot_key") != BOT:
    d["bot_key"] = BOT
    changed.append("bot_key")
if "notify_dry_run" not in d:
    d["notify_dry_run"] = False
    changed.append("notify_dry_run")
d.setdefault("fax_mode", "dry_run")
d.setdefault("short_enabled", True)

tmp = CFG + ".tmp"
with open(tmp, "w", encoding="utf-8") as f:
    json.dump(d, f, ensure_ascii=False, indent=1)
os.replace(tmp, CFG)
print("CHANGED", changed)
print("fax_mode=", d.get("fax_mode"), "bot_key_set=", bool(d.get("bot_key")), "admin_key_set=", bool(d.get("admin_key")))
