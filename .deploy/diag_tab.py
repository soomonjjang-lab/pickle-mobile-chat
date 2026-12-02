#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""지금 크롬 CDP 탭(하나팩스) 상태만 읽어서 보고 — 로그인 여부·화면 구조 확인."""
import json
import sys

from playwright.sync_api import sync_playwright

CDP = ("http://[::1]:9222", "http://127.0.0.1:9222", "http://127.0.0.1:9223")


def main():
    with sync_playwright() as pw:
        ctx = None
        for url in CDP:
            try:
                br = pw.chromium.connect_over_cdp(url, timeout=3000)
                if br.contexts:
                    ctx = br.contexts[0]
                    break
            except Exception:
                continue
        if ctx is None:
            print(json.dumps({"ok": False, "err": "NO-CDP"}, ensure_ascii=False))
            return
        out = {"tabs": []}
        for p in ctx.pages:
            rec = {"url": p.url}
            try:
                rec["title"] = p.title()
            except Exception:
                pass
            out["tabs"].append(rec)
        page = None
        for p in ctx.pages:
            if "hanafax" in (p.url or ""):
                page = p
        if page is None:
            print(json.dumps(out, ensure_ascii=False))
            return
        try:
            out["url"] = page.url
            out["title"] = page.title()
            out["body"] = page.inner_text("body", timeout=6000)[:600]
        except Exception as e:
            out["bodyErr"] = repr(e)
        try:
            out["pwdVisible"] = page.is_visible("input[name=strpwd]")
        except Exception as e:
            out["pwdErr"] = repr(e)
        try:
            out["files"] = page.evaluate("() => document.querySelectorAll('input[type=file]').length")
        except Exception:
            pass
        try:
            out["texts"] = page.evaluate("""() => {
              const r = [];
              document.querySelectorAll('input[type=text],input[type=hidden],select,textarea').forEach(el => {
                r.push({n: el.name || '', t: el.type || el.tagName, v: (el.value || '').slice(0, 20)});
              });
              return r.slice(0, 60);
            }""")
        except Exception:
            pass
    print(json.dumps(out, ensure_ascii=False))


if __name__ == "__main__":
    main()
