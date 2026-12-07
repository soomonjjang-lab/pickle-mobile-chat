# -*- coding: utf-8 -*-
"""사무실 PC Chrome(CDP 9333)에 남은 네이버 블로그 작성·수정 탭을 닫는다.

2026-12-06 `[PC]` 지시(#7455901288) "글썼으면 작성한탭은 좀 없애라" 반영.
표준 라이브러리만 사용한다(PowerShell/Playwright 불필요).

사용:
    python C:\\Temp\\close_blog_tabs.py            # 목록만 확인(dry-run 아님, 실제로 닫음)
    python C:\\Temp\\close_blog_tabs.py --list     # 닫지 않고 목록만 출력
    python C:\\Temp\\close_blog_tabs.py --all-blog # 발행 글 보기 탭까지 블로그 탭 전부 닫기
    python C:\\Temp\\close_blog_tabs.py --port 9333

원칙:
- 브라우저 창이 0개가 되지 않도록 마지막 페이지 탭은 남긴다(세션은 탭이 아니라 프로필에 있지만,
  창이 모두 닫히면 Chrome 프로세스가 종료되므로 남긴다).
- 남길 페이지가 하나도 없으면 about:blank 탭을 새로 연다.
"""
import json
import sys
import urllib.request

BASE = "http://127.0.0.1:9333"

# 작성·수정·발행 관련으로만 좁힌다(오탐으로 다른 탭을 닫지 않도록).
WRITE_MARKERS = (
    "/postwrite",
    "PostUpdateForm",
    "PostWriteForm",
    "Redirect=Write",
    "EditorForm",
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


def is_write_tab(t):
    url = t.get("url", "")
    return BLOG_HOST in url and any(m in url for m in WRITE_MARKERS)


def main():
    args = sys.argv[1:]
    base = BASE
    if "--port" in args:
        base = "http://127.0.0.1:" + args[args.index("--port") + 1]
    listing_only = "--list" in args
    all_blog = "--all-blog" in args

    targets = get_targets(base)
    pages = [t for t in targets if t.get("type") == "page"]

    print("BEFORE pages=%d" % len(pages))
    for t in pages:
        print("  - %s | %s" % (t.get("title", "")[:40], t.get("url", "")))

    victims = []
    for t in pages:
        url = t.get("url", "")
        if is_write_tab(t) or (all_blog and BLOG_HOST in url):
            victims.append(t)

    if not victims:
        print("NOTHING_TO_CLOSE")
    elif listing_only:
        print("WOULD_CLOSE %d" % len(victims))
    else:
        for t in victims:
            # 마지막 남은 페이지 탭이면 닫지 않는다
            if len(pages) - len(victims) <= 0 and t is pages[-1]:
                print("KEEP_LAST %s" % t.get("id"))
                continue
            try:
                msg = close_target(base, t["id"])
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
        print("  + %s | %s" % (t.get("title", "")[:40], t.get("url", "")))

    return 0


if __name__ == "__main__":
    sys.exit(main())
