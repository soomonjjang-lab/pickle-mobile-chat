#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""청구서 링크 웹앱 백엔드 라우트 (똘마니2 · 2026-12-02)

붙이는 곳
  A) 노트북 pams_relay.py (포트 8765) — do_GET / do_POST 맨 앞에 4줄 삽입
  B) 단독 실행 — python claim_routes.py  (포트 8799, /claim/ 페이지까지 함께 서빙)

엔드포인트
  GET  /claim/api/health                 상태
  GET  /claim/api/carriers               보험사 40곳 + 팩스번호
  GET  /claim/api/session?t=             링크 토큰 확인(고객 페이지 진입)
  POST /claim/api/build                  작성값+서명+첨부 → 3종 PDF 생성 (JSON)
  GET  /claim/api/file?t=&job=&kind=     PDF 열기(inline) / &dl=1 다운로드
  POST /claim/api/fax                    하나팩스 전송 '접수' — 즉시 queued 응답, 백그라운드 워커가 전송
  GET  /claim/api/fax-status?job=         접수 건 상태(queued/running/done/failed + fail_reason)
  GET  /claim/api/pending-notices        단톡방 알림 대기열(보리 폴링, ack 지원)
  POST /claim/api/ack-notice             알림 ack (ids)
  POST /claim/api/issue                  (관리키·봇키) 1회용 링크 발급 (room/requester 저장)
  GET  /claim/                           고객 작성 페이지(같은 출처 서빙)

토큰
  - 관리키(X-Admin): claim_config.json 의 admin_key. 없으면 파일 생성 시 자동 발급.
  - 링크 토큰: /claim/api/issue 로 발급(기본 12시간). config 의 claim_token(장기)도 사용 가능.
  - pams_relay 의 TOKEN(adb 실행 권한)과 절대 같은 값을 쓰지 않는다.
"""
import base64
import contextlib
import json
import os
import queue
import re
import secrets
import sys
import threading
import time
import urllib.parse

BASE = os.path.dirname(os.path.abspath(__file__))
CONFIG = os.environ.get("CLAIM_CONFIG") or os.path.join(BASE, "claim_config.json")
TOKENS_FILE = os.path.join(BASE, "claim_tokens.json")
WEB_DIR = os.environ.get("CLAIM_WEB_DIR") or os.path.join(BASE, "claim_web")
PUBLIC_PAGE = "https://soomonjjang-lab.github.io/pickle-mobile-chat/claim/"
MAX_BODY = 80 * 1024 * 1024
LINK_TTL = 12 * 3600
LOCK = threading.Lock()
DONE_FILE = os.path.join(BASE, "claim_done.json")
DONE_LOCK = threading.Lock()
NOTICES_FILE = os.path.join(BASE, "claim_notices.json")
NOTICE_LOCK = threading.Lock()
FAX_QUEUE_DIR = os.path.join(BASE, "claim_jobs", "_faxqueue")

sys.path.insert(0, BASE)
try:
    import claim_engine as E
except Exception as _e:            # pragma: no cover
    E = None
    _IMPORT_ERROR = _e


def log(msg):
    try:
        with open(os.path.join(BASE, "claim_server.log"), "a", encoding="utf-8") as f:
            f.write(time.strftime("%Y-%m-%d %H:%M:%S ") + msg + "\n")
    except Exception:
        pass


def cfg():
    d = {}
    try:
        with open(CONFIG, "r", encoding="utf-8") as f:
            d = json.load(f)
    except Exception:
        d = {}
    changed = False
    if not d.get("claim_token"):
        d["claim_token"] = secrets.token_hex(16)
        changed = True
    if not d.get("admin_key"):
        d["admin_key"] = secrets.token_hex(12)
        changed = True
    if not d.get("bot_key"):
        d["bot_key"] = secrets.token_hex(12)
        changed = True
    d.setdefault("fax_mode", "dry_run")
    d.setdefault("notify_dry_run", False)
    d.setdefault("public_page", PUBLIC_PAGE)
    d.setdefault("public_api", "")          # 예: https://xxxx.trycloudflare.com
    if changed:
        try:
            with open(CONFIG, "w", encoding="utf-8") as f:
                json.dump(d, f, ensure_ascii=False, indent=1)
        except Exception:
            pass
    return d


# ────────────────────────────── 토큰 ──────────────────────────────
def load_tokens():
    try:
        with open(TOKENS_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def save_tokens(t):
    try:
        tmp = TOKENS_FILE + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(t, f, ensure_ascii=False)
        os.replace(tmp, TOKENS_FILE)
    except Exception:
        pass


def issue_token(carrier="", claimant="", ttl=None, extra=None):
    tok = secrets.token_urlsafe(16)
    exp = time.time() + int(ttl or LINK_TTL)
    rec = {"exp": exp, "carrier": carrier, "claimant": claimant, "created": time.time()}
    for k, v in (extra or {}).items():
        if v not in (None, ""):
            rec[k] = v
    with LOCK:
        t = load_tokens()
        # 만료 정리
        t = {k: v for k, v in t.items() if v.get("exp", 0) > time.time()}
        t[tok] = rec
        save_tokens(t)
    return tok, exp


def check_token(tok):
    if not tok:
        return None
    if tok == cfg().get("claim_token"):
        return {"exp": 0, "long_lived": True}
    with LOCK:
        t = load_tokens()
    info = t.get(tok)
    if not info:
        return None
    if info.get("exp", 0) < time.time():
        return None
    return info


# ─────────────────────── 접수 완료(만료) 토큰 ───────────────────────
#  한 번 팩스 접수까지 끝난 링크는 다시 쓰지 못하게 막는다(중복 사용 방지).
def load_done():
    try:
        with open(DONE_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def save_done(d):
    try:
        tmp = DONE_FILE + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(d, f, ensure_ascii=False)
        os.replace(tmp, DONE_FILE)
    except Exception:
        pass


def token_fax_pending(tok):
    """이 링크로 이미 팩스 접수가 들어갔는지(중복 발송 방지)."""
    if not tok:
        return None
    with LOCK:
        info = load_tokens().get(tok) or {}
    at = info.get("faxQueuedAt") or 0
    if at and time.time() - at < 1800:      # 30분 안에 접수된 건만 막는다
        return info
    return None


def mark_token_fax(tok, job):
    if not tok:
        return
    with LOCK:
        t = load_tokens()
        rec = t.get(tok)
        if rec:
            rec["faxQueuedAt"] = time.time()
            rec["faxJob"] = job
            save_tokens(t)


def clear_token_fax(tok):
    if not tok:
        return
    with LOCK:
        t = load_tokens()
        rec = t.get(tok)
        if rec:
            rec.pop("faxQueuedAt", None)
            rec.pop("faxJob", None)
            save_tokens(t)


def completed_info(tok):
    if not tok:
        return None
    with DONE_LOCK:
        return load_done().get(tok)


def mark_completed(tok, job="", status=""):
    if not tok:
        return
    with DONE_LOCK:
        d = load_done()
        d[tok] = {"completed": time.time(),
                  "completed_at": time.strftime("%Y-%m-%d %H:%M:%S"),
                  "job": job, "status": status}
        cut = time.time() - 30 * 86400            # 30일 지난 기록은 정리
        d = {k: v for k, v in d.items() if v.get("completed", 0) >= cut}
        save_done(d)
    log("link completed tok=%s… job=%s status=%s" % (tok[:6], job, status))


def reset_completed(tok=None):
    with DONE_LOCK:
        d = {} if not tok else load_done()
        if tok:
            d.pop(tok, None)
        save_done(d)


# ─────────────────────── 순차 실행 큐 ───────────────────────
#  PDF 생성·팩스 전송은 한 번에 1건씩 순서대로 처리한다(동시에 들어와도 서로 부딪치지 않게).
class SerialQueue:
    def __init__(self):
        self._run = threading.Lock()
        self._guard = threading.Lock()
        self.waiting = 0
        self.running = 0
        self.last_wait = 0.0

    def stats(self):
        with self._guard:
            return {"running": self.running, "waiting": self.waiting}

    @contextlib.contextmanager
    def slot(self, timeout=300):
        with self._guard:
            self.waiting += 1
        start = time.time()
        got = self._run.acquire(timeout=timeout)
        with self._guard:
            self.waiting = max(0, self.waiting - 1)
            if got:
                self.running += 1
        if not got:
            raise E.ClaimError("busy", "앞선 접수 건을 처리 중입니다. 잠시 후 다시 시도해 주세요.", 503)
        try:
            self.last_wait = max(0.0, time.time() - start)
            yield
        finally:
            with self._guard:
                self.running = max(0, self.running - 1)
            self._run.release()


QUEUE = SerialQueue()


# ─────────────────────── 단톡방 알림 대기열 ───────────────────────
#  팩스 전송이 끝나면(성공·실패) 보리가 폴링해 갈 알림을 쌓아 둔다.
#  보리(bojang_tick 과 같은 방식) → GET /claim/api/pending-notices → 발송 → ack
NOTICE_KEEP_DAYS = 7


def load_notices():
    try:
        with open(NOTICES_FILE, "r", encoding="utf-8") as f:
            d = json.load(f)
        if isinstance(d, dict) and isinstance(d.get("items"), list):
            return d
    except Exception:
        pass
    return {"items": [], "seq": 0}


def save_notices(d):
    try:
        tmp = NOTICES_FILE + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(d, f, ensure_ascii=False)
        os.replace(tmp, NOTICES_FILE)
    except Exception:
        pass


def add_notice(n):
    """알림 1건 추가. 반환은 추가된 알림 dict."""
    with NOTICE_LOCK:
        d = load_notices()
        d["seq"] = int(d.get("seq") or 0) + 1
        n = dict(n or {})
        n["id"] = "n" + str(d["seq"])
        n.setdefault("at", int(time.time()))
        n.setdefault("atText", time.strftime("%Y-%m-%d %H:%M:%S"))
        n.setdefault("acked", False)
        items = d.get("items") or []
        items.append(n)
        cut = time.time() - NOTICE_KEEP_DAYS * 86400
        d["items"] = [x for x in items if (x.get("at") or 0) >= cut][-500:]
        save_notices(d)
    log("notice +%s kind=%s job=%s room=%s" % (n.get("id"), n.get("kind"), n.get("job"), n.get("room")))
    return n


def pending_notices(limit=10, tok=""):
    with NOTICE_LOCK:
        d = load_notices()
        items = [x for x in (d.get("items") or []) if not x.get("acked")]
    if tok:
        items = [x for x in items if str(x.get("token") or "") == str(tok)]
    items.sort(key=lambda x: x.get("at") or 0)
    return items[:max(1, min(int(limit or 10), 50))]


def ack_notices(ids=None, all_pending=False):
    done = 0
    with NOTICE_LOCK:
        d = load_notices()
        want = set(str(i) for i in (ids or []))
        for x in d.get("items") or []:
            if x.get("acked"):
                continue
            if all_pending or str(x.get("id")) in want:
                x["acked"] = True
                x["ackedAt"] = int(time.time())
                done += 1
        save_notices(d)
    if done:
        log("notice ack %d" % done)
    return done


# ───────────────────── 팩스 백그라운드 전송 큐 ─────────────────────
#  고객이 [팩스 전송]을 누르면 바로 접수 응답을 돌려주고, 실제 전송은 이 워커가 순서대로 한다.
#  하나팩스는 크롬 CDP 세션 하나를 쓰므로 반드시 1건씩(SerivalQueue 와 달리 스레드 자체가 직렬).
FAX_IN = queue.Queue()
FAX_WORKER = {"started": False, "current": None, "done": 0, "failed": 0}
FAX_WLOCK = threading.Lock()


def fax_status_file(job):
    d = os.path.join(E.JOBS, re.sub(r"[^A-Za-z0-9_-]", "", job or ""))
    return os.path.join(d, "fax.json")


def write_fax_status(job, data):
    try:
        p = fax_status_file(job)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        tmp = p + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=1)
        os.replace(tmp, p)
    except Exception as ex:
        log("fax status write fail %r" % (ex,))


def read_fax_status(job):
    try:
        with open(fax_status_file(job), "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None


def _queue_persist(item):
    try:
        os.makedirs(FAX_QUEUE_DIR, exist_ok=True)
        p = os.path.join(FAX_QUEUE_DIR, item["id"] + ".json")
        with open(p, "w", encoding="utf-8") as f:
            json.dump(item, f, ensure_ascii=False, indent=1)
    except Exception:
        pass


def _queue_unpersist(item_id):
    try:
        os.remove(os.path.join(FAX_QUEUE_DIR, item_id + ".json"))
    except Exception:
        pass


def _queue_restore():
    """재기동 때 남아 있던 접수 건을 다시 큐에 넣는다(전송은 아직 시작 전인 것만)."""
    try:
        names = sorted(os.listdir(FAX_QUEUE_DIR))
    except Exception:
        return 0
    n = 0
    for name in names:
        if not name.endswith(".json"):
            continue
        try:
            with open(os.path.join(FAX_QUEUE_DIR, name), "r", encoding="utf-8") as f:
                item = json.load(f)
            if item and item.get("id"):
                FAX_IN.put(item)
                n += 1
        except Exception:
            continue
    if n:
        log("fax queue restored %d" % n)
    return n


def start_fax_worker():
    with FAX_WLOCK:
        if FAX_WORKER["started"]:
            return
        FAX_WORKER["started"] = True
        t = threading.Thread(target=_fax_worker, name="claim-fax-worker", daemon=True)
        t.start()
    _queue_restore()


def _fax_worker():
    while True:
        item = FAX_IN.get()
        try:
            FAX_WORKER["current"] = item.get("id")
            _run_fax_job(item)
            FAX_WORKER["done"] += 1
        except Exception as ex:                       # noqa: BLE001
            FAX_WORKER["failed"] += 1
            log("fax worker error %r" % (ex,))
            try:
                _fax_finish_failed(item, "worker_error: %s" % str(ex)[:120])
            except Exception:
                pass
        finally:
            FAX_WORKER["current"] = None
            _queue_unpersist(item.get("id") or "")
            FAX_IN.task_done()


# 전송 전에 실패한 사유는 고객이 다시 보내도 안전하고, 전송 뒤 결과를 못 읽은 경우는 중복 발송 위험이 있다.
RETRY_SAFE = {"no_chrome", "login_required", "no_file_input", "no_send_button", "live_not_ready", "error"}


def _fax_notice_common(item, status, extra=None):
    n = {
        "kind": "claim_done" if status == "done" else "claim_fail",
        "job": item.get("job"), "token": item.get("token") or "",
        "room": item.get("room") or "", "roomId": item.get("roomId") or "",
        "requester": item.get("requester") or "",
        "name": item.get("noticeName") or "",
        "carrier": item.get("carrierName") or "",
        "to": item.get("to") or "", "pages": item.get("pages") or 0,
        "mode": item.get("mode") or '', "status": status,
    }
    n.update(extra or {})
    return n


def _fax_finish_failed(item, reason, res=None):
    job = item.get("job") or ""
    code = ""
    if isinstance(res, dict):
        code = str((res.get("result") or {}).get("status") or res.get("status") or "")
    write_fax_status(job, {"job": job, "id": item.get("id"), "status": "failed",
                           "fail_reason": reason, "fail_code": code,
                           "retry_safe": code in RETRY_SAFE,
                           "to": item.get("to"), "mode": item.get("mode"),
                           "finished_at": time.strftime("%Y-%m-%d %H:%M:%S"),
                           "queued_at": item.get("queuedAtText")})
    clear_token_fax(item.get("token") or "")   # 실패한 링크는 다시 시도할 수 있게 푼다
    # 알림은 링크(토큰)로 발급된 건만 — 공개 테스트 링크는 조용히 끝낸다
    if item.get("token"):
        add_notice(_fax_notice_common(item, "failed", {
            "fail_reason": reason, "fail_code": code, "retry_safe": code in RETRY_SAFE}))
    log("fax failed job=%s code=%s reason=%s" % (job, code, reason))


def _run_fax_job(item):
    job = item.get("job") or ""
    write_fax_status(job, {"job": job, "id": item.get("id"), "status": "running",
                           "to": item.get("to"), "mode": item.get("mode"),
                           "started_at": time.strftime("%Y-%m-%d %H:%M:%S"),
                           "queued_at": item.get("queuedAtText")})
    try:
        prepared = E.fax_prepare(job, item.get("kind") or "combined", item.get("to") or "",
                                 item.get("fromName") or "", item.get("fromNumber") or "",
                                 item.get("memo") or "", mode=item.get("mode") or "dry_run",
                                 confirm_live=True, carrier_id=item.get("carrier") or "")
        res = E.fax_execute(prepared, confirm_live=True)
    except E.ClaimError as ex:
        _fax_finish_failed(item, ex.message, {"status": ex.code})
        return
    status = str(res.get("status") or "")
    if status in ("sent", "dry_run"):
        write_fax_status(job, {"job": job, "id": item.get("id"), "status": "done",
                               "result": status, "to": res.get("to"), "mode": res.get("mode"),
                               "pages": res.get("pages"), "estimate": res.get("estimate"),
                               "finished_at": time.strftime("%Y-%m-%d %H:%M:%S"),
                               "queued_at": item.get("queuedAtText")})
        tok = item.get("token") or ""
        if tok:
            mark_completed(tok, job, status)
            # 연습(dry_run) 전송은 단톡방에 '완료'로 알리지 않는다(실제로 안 나갔으므로).
            if status == "sent" or cfg().get("notify_dry_run"):
                add_notice(_fax_notice_common(item, "done", {"result": status}))
        log("fax done job=%s status=%s tok=%s" % (job, status, (item.get("token") or "")[:6]))
        return
    why = str(res.get("message") or "전송 실패")
    detail = res.get("result") if isinstance(res.get("result"), dict) else {}
    if detail.get("message"):
        why = str(detail.get("message"))[:200]
    _fax_finish_failed(item, why, res)


# ────────────────────────────── 응답 ──────────────────────────────
def _cors(h):
    h.send_header("Access-Control-Allow-Origin", "*")
    h.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
    h.send_header("Access-Control-Allow-Headers", "Content-Type, X-Admin")
    h.send_header("Access-Control-Max-Age", "600")


def send_json(h, code, obj):
    body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
    h.send_response(code)
    h.send_header("Content-Type", "application/json; charset=utf-8")
    h.send_header("Content-Length", str(len(body)))
    h.send_header("Cache-Control", "no-store")
    _cors(h)
    h.end_headers()
    h.wfile.write(body)


def send_file(h, path, filename, inline=False):
    data = open(path, "rb").read()
    h.send_response(200)
    h.send_header("Content-Type", "application/pdf")
    h.send_header("Content-Length", str(len(data)))
    disp = "inline" if inline else "attachment"
    h.send_header("Content-Disposition", '%s; filename="%s"; filename*=UTF-8\'\'%s'
                  % (disp, "claim.pdf", urllib.parse.quote(filename)))
    _cors(h)
    h.end_headers()
    h.wfile.write(data)


def _read_json(h):
    try:
        length = int(h.headers.get("Content-Length") or "0")
    except Exception:
        length = 0
    if length > MAX_BODY:
        raise E.ClaimError("too_large", "요청이 너무 큽니다(최대 80MB).", 413)
    raw = h.rfile.read(length) if length else b""
    if not raw:
        return {}
    try:
        return json.loads(raw.decode("utf-8"))
    except Exception:
        raise E.ClaimError("bad_json", "요청 본문을 읽지 못했습니다.")


def _admin_ok(h):
    key = cfg().get("admin_key") or ""
    return bool(key) and h.headers.get("X-Admin", "") == key


def _bot_ok(h, qs=None, body=None):
    """보리(폰)용 키 — 링크 발급·알림 조회에만 쓴다(관리키와 분리)."""
    key = str(cfg().get("bot_key") or "")
    if not key:
        return False
    got = h.headers.get("X-Bot", "") or ""
    if not got and qs:
        got = (qs.get("bot") or [""])[0]
    if not got and isinstance(body, dict):
        got = str(body.get("bot") or "")
    return bool(got) and got == key


def _token(h, qs, body=None):
    tok = (qs.get("t") or [""])[0]
    if not tok and isinstance(body, dict):
        tok = body.get("t") or ""
    return tok


# ────────────────────────────── 라우팅 ──────────────────────────────
def handle(h, method, parsed, qs):
    """pams_relay.py 의 do_GET/do_POST 앞에서 호출. 처리했으면 True."""
    path = parsed.path
    if not (path == "/claim" or path.startswith("/claim/")):
        return False
    if E is None:
        send_json(h, 500, {"ok": False, "error": "engine_import_failed", "message": str(_IMPORT_ERROR)})
        return True

    if method == "OPTIONS":
        h.send_response(204)
        _cors(h)
        h.end_headers()
        return True

    # 정적 페이지 (같은 출처 모드)
    if method == "GET" and path in ("/claim", "/claim/", "/claim/index.html"):
        idx = os.path.join(WEB_DIR, "index.html")
        if os.path.exists(idx):
            data = open(idx, "rb").read()
            h.send_response(200)
            h.send_header("Content-Type", "text/html; charset=utf-8")
            h.send_header("Content-Length", str(len(data)))
            h.send_header("Cache-Control", "no-cache")
            h.end_headers()
            h.wfile.write(data)
            return True
        send_json(h, 404, {"ok": False, "error": "no_page",
                           "message": "claim_web/index.html 이 없습니다. GitHub Pages 주소를 사용하세요.",
                           "public_page": cfg().get("public_page")})
        return True

    if method == "GET" and path in ("/claim/carriers.json", "/claim/api/carriers"):
        send_json(h, 200, {"ok": True, "updated": E.carriers().get("updated"),
                           "items": E.public_carriers(), "page": cfg().get("public_page")})
        return True

    if method == "GET" and path == "/claim/api/health":
        c = cfg()
        send_json(h, 200, {"ok": True, "service": "claim-link", "ts": int(time.time()),
                           "fax_mode": c.get("fax_mode"), "templates": _template_count(),
                           "jobs": _job_count(), "queue": QUEUE.stats(),
                           "faxWorker": FAX_WORKER, "pendingNotices": len(pending_notices(limit=50))})
        return True

    if method == "GET" and path == "/claim/api/session":
        tok = _token(h, qs)
        done = completed_info(tok)
        if done:
            send_json(h, 200, {"ok": False, "valid": False, "expired": True, "completed": True,
                               "message": "이미 접수가 완료되어 만료된 청구 링크입니다.",
                               "completedAt": done.get("completed_at", "")})
            return True
        info = check_token(tok)
        if not info:
            if not tok:
                # 토큰 없는 공개 테스트 모드 — 화면 확인용으로 열어 준다(실제 전송은 dry_run 고정)
                send_json(h, 200, {"ok": True, "valid": True, "public": True,
                                   "expires": 0, "carrier": "", "claimant": "",
                                   "fax_mode": "dry_run"})
                return True
            send_json(h, 200, {"ok": False, "valid": False,
                               "message": "링크가 만료되었거나 올바르지 않습니다. 담당 설계사에게 새 링크를 요청해 주세요."})
            return True
        send_json(h, 200, {"ok": True, "valid": True,
                           "expires": int(info.get("exp") or 0),
                           "carrier": info.get("carrier") or "",
                           "claimant": info.get("claimant") or "",
                           "fax_mode": cfg().get("fax_mode")})
        return True

    if method == "GET" and path == "/claim/api/file":
        try:
            tok = _token(h, qs)
            if not check_token(tok):
                send_json(h, 403, {"ok": False, "error": "forbidden",
                                   "message": "링크가 만료되었습니다."})
                return True
            job = (qs.get("job") or [""])[0]
            kind = (qs.get("kind") or ["combined"])[0]
            dl = (qs.get("dl") or ["0"])[0] in ("1", "true")
            p = E.job_file(job, kind)
            name = {"claim": "청구서", "docs": "청구서류", "combined": "청구서_합본"}.get(kind, "청구서")
            send_file(h, p, "%s.pdf" % name, inline=not dl)
        except E.ClaimError as ex:
            send_json(h, ex.status, ex.to_dict())
        except Exception as ex:                    # noqa: BLE001
            log("file error %r" % ex)
            send_json(h, 500, {"ok": False, "error": "server_error", "message": str(ex)})
        return True

    if method == "POST" and path == "/claim/api/issue":
        try:
            body = _read_json(h)
        except E.ClaimError as ex:
            send_json(h, ex.status, ex.to_dict())
            return True
        if not (_admin_ok(h) or _bot_ok(h, qs, body)):
            send_json(h, 403, {"ok": False, "error": "forbidden", "message": "관리키가 필요합니다."})
            return True
        tok, exp = issue_token(body.get("carrier", ""), body.get("claimant", ""), body.get("ttl"),
                               extra={"room": body.get("room") or "",
                                      "roomId": body.get("roomId") or "",
                                      "requester": body.get("requester") or ""})
        c = cfg()
        ep = (c.get("public_api") or "").strip().rstrip("/")
        page = body.get("page") or c.get("public_page")
        url = page.rstrip("/") + "/?t=" + tok + (("&api=" + urllib.parse.quote(ep, safe="")) if ep else "")
        short = ""
        if c.get("short_enabled", True):
            short = "https://b.ddudun.kr/c/" + tok + (("?e=" + urllib.parse.quote(ep, safe="")) if ep else "")
        log("issue tok=%s room=%s requester=%s" % (tok[:6], (body.get("room") or "")[:20], (body.get("requester") or "")[:12]))
        send_json(h, 200, {"ok": True, "token": tok, "expires": int(exp), "url": url, "shortUrl": short,
                           "adminKeyHint": c.get("admin_key", "")[:4] + "…"})
        return True

    if method == "POST" and path == "/claim/api/reset":
        # (관리키) 링크 만료 상태 풀기 — 재시험용. t 없으면 전체 해제
        if not _admin_ok(h):
            send_json(h, 403, {"ok": False, "error": "forbidden", "message": "관리키가 필요합니다."})
            return True
        try:
            body = _read_json(h)
        except E.ClaimError as ex:
            send_json(h, ex.status, ex.to_dict())
            return True
        tok = body.get("t") or ""
        reset_completed(tok or None)
        send_json(h, 200, {"ok": True, "reset": ("token" if tok else "all")})
        return True

    if method == "POST" and path == "/claim/api/build":
        job = "j" + secrets.token_hex(8)
        try:
            body = _read_json(h)
            tok = _token(h, qs, body)
            done = completed_info(tok)
            if done:
                send_json(h, 410, {"ok": False, "error": "already_completed", "expired": True, "completed": True,
                                   "message": "이미 접수가 완료되어 만료된 청구 링크입니다. 새 청구는 담당 설계사에게 새 링크를 요청해 주세요.",
                                   "completedAt": done.get("completed_at", "")})
                return True
            if tok and not check_token(tok):                 # 토큰이 있는데 만료·없는 토큰
                send_json(h, 403, {"ok": False, "error": "invalid_token",
                                   "message": "링크가 만료되었습니다. 담당 설계사에게 새 링크를 요청해 주세요."})
                return True
            with QUEUE.slot():                               # PDF 생성은 한 번에 1건씩
                meta = E.build(body, job)
                waited = int(round(QUEUE.last_wait))
            c = cfg()
            ep = (c.get("public_api") or "").strip().rstrip("/")
            files = {}
            for kind in ("claim", "docs", "combined"):
                q = "t=%s&job=%s&kind=%s" % (urllib.parse.quote(tok), job, kind)
                files[kind] = {
                    "pages": meta[kind]["pages"], "bytes": meta[kind]["bytes"],
                    "view": (ep + "/claim/api/file?" + q) if ep else ("/claim/api/file?" + q),
                    "download": ((ep + "/claim/api/file?" + q + "&dl=1") if ep else ("/claim/api/file?" + q + "&dl=1")),
                }
            log("build job=%s carrier=%s mode=%s pages=%s minor=%s" % (
                job, meta["carrier"], meta["mode"], meta["combined"]["pages"], meta.get("minorClaim")))
            send_json(h, 200, {"ok": True, "job": job, "mode": meta["mode"], "files": files,
                               "warnings": meta["warnings"], "carrierName": meta["carrierName"],
                               "minorClaim": meta.get("minorClaim", False),
                               "publicTest": (not tok), "waited": waited, "queue": QUEUE.stats(),
                               "created": meta["created"]})
        except E.ClaimError as ex:
            send_json(h, ex.status, ex.to_dict())
        except Exception as ex:                    # noqa: BLE001
            log("build error job=%s %r" % (job, ex))
            send_json(h, 500, {"ok": False, "error": "build_failed", "message": str(ex)})
        return True

    if method == "POST" and path == "/claim/api/fax":
        try:
            body = _read_json(h)
            tok = _token(h, qs, body)
            done = completed_info(tok)
            if done:
                send_json(h, 410, {"ok": False, "error": "already_completed", "expired": True, "completed": True,
                                   "message": "이미 접수가 완료되어 만료된 청구 링크입니다. 새 청구는 담당 설계사에게 새 링크를 요청해 주세요.",
                                   "completedAt": done.get("completed_at", "")})
                return True
            if tok and not check_token(tok):
                send_json(h, 403, {"ok": False, "error": "invalid_token", "message": "링크가 만료되었습니다."})
                return True
            job = body.get("job") or ""
            if not job:
                raise E.ClaimError("missing_job", "먼저 PDF를 만들어 주세요.")
            # faxNumber(신규) 또는 to 둘 다 받는다 — 들어온 번호를 대표번호보다 우선 사용
            fax_number = body.get("faxNumber")
            if fax_number is None:
                fax_number = body.get("to") or ""
            c = cfg()
            mode = body.get("mode") or c.get("fax_mode") or "dry_run"
            if not tok:
                mode = "dry_run"          # 토큰 없는 공개 테스트 모드에서는 절대 실제 전송하지 않는다
            # 실제 전송은 관리자가 fax_mode=live 로 둔 경우에만. 그 설정이 곧 전송 승인이다.
            confirm_live = bool(body.get("confirmLive")) or (mode == "live" and str(c.get("fax_mode") or "") == "live")

            # 접수 전 점검(번호·가상팩스·PDF 존재) — 오류는 고객 화면에 바로 돌려준다
            prepared = E.fax_prepare(job, body.get("kind") or "combined", fax_number,
                                     body.get("fromName") or "", body.get("fromNumber") or "",
                                     body.get("memo") or "", mode=mode,
                                     confirm_live=confirm_live,
                                     carrier_id=body.get("carrier") or "")
            prep = prepared.get("prep") or {}
            if tok:
                pend = token_fax_pending(tok)
                if pend:
                    send_json(h, 409, {"ok": False, "error": "fax_already_queued",
                                       "message": "이 링크로는 이미 팩스 전송이 접수되었습니다. 결과는 담당 설계사 톡방으로 알려드립니다."})
                    return True
            if mode == "live" and not confirm_live:
                raise E.ClaimError("live_not_confirmed",
                                   "실제 전송은 확인 후에만 가능합니다(과금 %d원)." % int(prep.get("estimate") or 0), 409)
            # 알림에 쓸 이름(가운데 ○) — PDF 만들 때 저장한 원본 이름 사용
            who = E.job_private(job) or {}
            nm = E.mask_name_mid(who.get("claimant") or (check_token(tok) or {}).get("claimant") or "")
            req = body.get("requester") or ""
            room = body.get("room") or ""
            room_id = body.get("roomId") or ""
            if tok:
                ti = check_token(tok) or {}
                req = req or ti.get("requester") or ""
                room = room or ti.get("room") or ""
                room_id = room_id or ti.get("roomId") or ""
            item = {
                "id": "q" + secrets.token_hex(6),
                "job": job, "kind": prep.get("kind"), "to": prep.get("to"),
                "fromName": prep.get("fromName"), "fromNumber": prep.get("fromNumber"),
                "memo": prep.get("memo"), "mode": mode, "pages": prep.get("pages"),
                "estimate": prep.get("estimate"), "carrier": prep.get("carrier"),
                "carrierName": prep.get("carrierName"),
                "token": tok, "room": room, "roomId": room_id, "requester": req,
                "noticeName": nm,
                "queuedAt": time.time(),
                "queuedAtText": time.strftime("%Y-%m-%d %H:%M:%S"),
            }
            start_fax_worker()
            mark_token_fax(tok, job)          # 중복 접수 차단(전송 실패 시 워커가 해제)
            _queue_persist(item)
            write_fax_status(job, {"job": job, "id": item["id"], "status": "queued",
                                   "to": item["to"], "mode": mode,
                                   "queued_at": item["queuedAtText"]})
            FAX_IN.put(item)
            log("fax queued job=%s kind=%s to=%s pages=%s mode=%s q=%s room=%s"
                % (job, item["kind"], item["to"], item["pages"], mode, FAX_WORKER["current"] or "-", room[:20]))
            res = dict(prep)
            res.update({
                "ok": True, "status": "queued", "accepted": True, "queueId": item["id"],
                "jobId": item["id"],
                "message": ("팩스 전송을 시작했습니다. 창을 닫으셔도 전송은 계속되고, 끝나면 담당 설계사 톡방으로 결과를 알려드립니다."
                            if mode == "live" else
                            "팩스 전송을 시작했습니다(현재 연습 모드라 실제 전송·과금은 없습니다). 창을 닫으셔도 됩니다."),
            })
            if not tok:
                res["publicTest"] = True
            send_json(h, 202, res)
        except E.ClaimError as ex:
            send_json(h, ex.status, ex.to_dict())
        except Exception as ex:                    # noqa: BLE001
            log("fax error %r" % ex)
            send_json(h, 500, {"ok": False, "error": "fax_failed", "message": str(ex)})
        return True

    if method == "GET" and path == "/claim/api/fax-status":
        job = (qs.get("job") or [""])[0]
        if not job:
            send_json(h, 400, {"ok": False, "error": "missing_job"})
            return True
        st = read_fax_status(job)
        if not st:
            send_json(h, 404, {"ok": False, "error": "no_status", "job": job})
            return True
        send_json(h, 200, {"ok": True, "queue": FAX_WORKER, "status": st})
        return True

    if method == "GET" and path == "/claim/api/pending-notices":
        if not (_admin_ok(h) or _bot_ok(h, qs)):
            send_json(h, 403, {"ok": False, "error": "forbidden", "message": "봇 키가 필요합니다."})
            return True
        try:
            limit = int((qs.get("limit") or ["10"])[0])
        except Exception:
            limit = 10
        items = pending_notices(limit=limit, tok=(qs.get("t") or [""])[0])
        acked = 0
        if (qs.get("ack") or ["0"])[0] in ("1", "true"):
            acked = ack_notices(all_pending=True)
        send_json(h, 200, {"ok": True, "count": len(items), "notices": items, "acked": acked})
        return True

    if method == "POST" and path == "/claim/api/ack-notice":
        try:
            body = _read_json(h)
        except E.ClaimError as ex:
            send_json(h, ex.status, ex.to_dict())
            return True
        if not (_admin_ok(h) or _bot_ok(h, qs, body)):
            send_json(h, 403, {"ok": False, "error": "forbidden", "message": "봇 키가 필요합니다."})
            return True
        ids = body.get("ids") or ([body.get("id")] if body.get("id") else [])
        n = ack_notices(ids=ids, all_pending=bool(body.get("all")))
        send_json(h, 200, {"ok": True, "acked": n})
        return True

    send_json(h, 404, {"ok": False, "error": "not_found", "path": path})
    return True


def _template_count():
    try:
        return len([f for f in os.listdir(E.TEMPLATES) if f.endswith(".pdf")])
    except Exception:
        return 0


def _job_count():
    try:
        return len([d for d in os.listdir(E.JOBS) if os.path.isdir(os.path.join(E.JOBS, d))])
    except Exception:
        return 0


# ────────────────────────────── 단독 실행 ──────────────────────────────
def main():
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
    port = int(os.environ.get("CLAIM_PORT") or 8799)
    c = cfg()

    class H(BaseHTTPRequestHandler):
        server_version = "ClaimLink/1.0"

        def log_message(self, fmt, *a):
            pass

        def do_OPTIONS(self):
            self.send_response(204)
            _cors(self)
            self.end_headers()

        def do_GET(self):
            parsed = urllib.parse.urlparse(self.path)
            qs = urllib.parse.parse_qs(parsed.query)
            handle(self, "GET", parsed, qs)

        def do_POST(self):
            parsed = urllib.parse.urlparse(self.path)
            qs = urllib.parse.parse_qs(parsed.query)
            handle(self, "POST", parsed, qs)

    print("claim link server on http://127.0.0.1:%d/claim/" % port)
    print("link token (long-lived):", c["claim_token"])
    print("admin key:", c["admin_key"])
    ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()


if E is not None:
    try:
        start_fax_worker()          # 재기동 때 밀려 있던 접수 건을 이어서 보낸다
    except Exception:
        pass


if __name__ == "__main__":
    main()
