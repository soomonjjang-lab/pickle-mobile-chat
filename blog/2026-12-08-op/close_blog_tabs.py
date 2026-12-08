# -*- coding: utf-8 -*-
"""사무실 PC Chrome(CDP)에 남은 빈 탭·네이버 블로그 작성/수정 탭을 닫는다.

2026-12-06 `[PC]` 지시(#7455901288) "글썼으면 작성한탭은 좀 없애라" 반영,
2026-12-08 `[PC]` "빈 탭 정리 좀 하라고 해라" 반영(빈 탭 정리 + 업무 세션 보호 확대).
표준 라이브러리만 사용한다(PowerShell/Playwright 불필요).

사용:
    python C:\\Temp\\close_blog_tabs.py              # 9333 정리(실제로 닫음)
    python C:\\Temp\\close_blog_tabs.py --list       # 닫지 않고 목록만 출력
    python C:\\Temp\\close_blog_tabs.py --port 9223
    python C:\\Temp\\close_blog_tabs.py --ports 9333,9222,9223
    python C:\\Temp\\close_blog_tabs.py --all-blog   # 발행 글 보기 탭까지 블로그 탭 전부 닫기

원칙:
- 업무 세션(KB스마트비서·PAMS·메리츠·메타 검수 데모 8930·알리고 문자) 탭은 절대 닫지 않는다.
- 브라우저 프로세스가 죽지 않도록 각 포트(=창)마다 페이지 탭을 최소 1개 남긴다.
- 빈 탭만 여러 개면 마지막 1개만 남기고 나머지를 닫고,
  정상 탭이 1개 이상 있으면 빈 탭은 0개까지 닫는다.
- 남길 페이지가 하나도 없으면 about:blank 탭을 새로 연다.
"""
import json
import sys
import urllib.request

BASE = "http://127.0.0.1:9333"

# 작성·수정·발행 관련으로만 좁힌다(오탐으로 다른 탭을 닫지 않도록).
WRITE_MARKERS = (
    "/postwrite",
    "/postwrite/",
    "PostUpdateForm",
    "PostWriteForm",
    "Redirect=Write",
    "EditorForm",
)

BLANK_EXACT = (
    "about:blank",
    "chrome://newtab",
    "chrome://newtab/",
    "chrome://new-tab-page",
    "chrome://new-tab-page/",
    "chrome://newtab/?",
    "",
)

# 업무 세션 — 절대 닫지 않는다.
PROTECTED_MARKERS = (
    "kbinsure.co.kr",   # KB스마트비서 (9222)
    "pams",             # PAMS (9223)
    "meritz",           # 메리츠 전산
    "8930",             # 메타 앱 검수 데모
    "aligo.in",         # 알리고 문자 발송
    "smartsms",
)

BLOG_HOST = "blog.naver.com"


def get_targets(base):
    with urllib.request.urlopen(base + "/json/list", timeout=10) as r:
        return json.loads(r.read().decode("utf-8"))


def close_target(base, target_id):
    req = urllib.request.Request(base + "/json/close/" + target_id, method="GET")
    with urllib.request.urlopen(req, timeout=10) as r:
        return r.read().decode("utf-8", "replace")


def new_tab(base, url="about:blank"):
    req = urllib.request.Request(base + "/json/new?" + url, method="PUT")
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.loads(r.read().decode("utf-8"))


def is_protected(t):
    url = (t.get("url") or "").lower()
    return any(m in url for m in PROTECTED_MARKERS)


def is_blank_tab(t):
    url = (t.get("url") or "").strip().lower()
    return url in BLANK_EXACT or url.startswith("about:blank")


def is_write_tab(t):
    url = t.get("url", "")
    return BLOG_HOST in url and any(m in url for m in WRITE_MARKERS)


def run_port(base, listing_only=False, all_blog=False):
    print("PORT %s" % base)
    targets = get_targets(base)
    pages = [t for t in targets if t.get("type") == "page"]

    print("BEFORE pages=%d" % len(pages))
    for t in pages:
        tag = "BLANK" if is_blank_tab(t) else ("WRITE" if is_write_tab(t) else "KEEP ")
        if is_protected(t):
            tag = "PROTECT"
        print("  [%s] %s | %s" % (tag, (t.get("title") or "")[:40], t.get("url", "")))

    normal = [t for t in pages if not is_blank_tab(t)]
    victims = []
    for t in pages:
        if is_protected(t):
            continue
        url = t.get("url", "")
        if is_write_tab(t) or is_blank_tab(t) or (all_blog and BLOG_HOST in url):
            victims.append(t)

    # 정상 탭이 하나도 없으면 빈 탭 1개는 남긴다(창 유지).
    if not normal and victims:
        keep = victims[-1]
        victims = victims[:-1]
        print("KEEP_BLANK_LAST %s | %s" % (keep.get("id"), keep.get("url", "")))

    if not victims:
        print("NOTHING_TO_CLOSE")
    elif listing_only:
        print("WOULD_CLOSE %d" % len(victims))
    else:
        remaining = len(pages)
        for t in victims:
            if remaining <= 1:
                print("KEEP_LAST %s | %s" % (t.get("id"), t.get("url", "")))
                continue
            try:
                msg = close_target(base, t["id"])
                remaining -= 1
                print("CLOSE %s | %s | %s" % (t["id"], msg, t.get("url", "")))
            except Exception as e:  # noqa: BLE001
                print("CLOSE_ERR %s | %r" % (t.get("id"), e))

    after = [t for t in get_targets(base) if t.get("type") == "page"]
    if not after:
        try:
            new_tab(base, "about:blank")
            print("OPENED about:blank (no page left)")
        except Exception as e:  # noqa: BLE001
            print("OPEN_ERR %r" % e)
        after = [t for t in get_targets(base) if t.get("type") == "page"]

    print("AFTER pages=%d" % len(after))
    for t in after:
        print("  + %s | %s" % ((t.get("title") or "")[:40], t.get("url", "")))
    return 0


def main():
    args = sys.argv[1:]
    bases = []
    if "--port" in args:
        bases.append("http://127.0.0.1:" + args[args.index("--port") + 1])
    if "--ports" in args:
        for p in args[args.index("--ports") + 1].split(","):
            p = p.strip()
            if p:
                bases.append("http://127.0.0.1:" + p)
    if not bases:
        bases = [BASE]
    listing_only = "--list" in args
    all_blog = "--all-blog" in args

    for b in bases:
        try:
            run_port(b, listing_only, all_blog)
        except Exception as e:  # noqa: BLE001
            print("PORT %s SKIP (%r)" % (b, e))
        print("")
    return 0


if __name__ == "__main__":
    sys.exit(main())
