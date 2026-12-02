#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""보리.js 에 청구서 링크(발급) + 팩스 완료/실패 알림(claim_tick)을 붙인다. (2026-12-02 똘마니2)

입력 : bori_live_1420.js  (폰 라이브본, MD5 cf83867286bfc5f32f71be7b37c9c682)
출력 : bori_patched.js

원칙
  - 기존 코드는 한 줄도 지우지 않는다(추가만). bojang_* 함수·Store·방 찾기 로직을 그대로 재사용한다.
  - 파일의 CRLF 를 유지한다.
"""
import hashlib
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.environ.get("BORI_SRC") or os.path.join(HERE, "bori_live_1420.js")
OUT = os.path.join(HERE, "bori_patched.js")
BOT_KEY = sys.argv[1] if len(sys.argv) > 1 else "__CLAIM_BOT_KEY__"


def crlf(text):
    return text.replace("\r\n", "\n").replace("\n", "\r\n")


BLOCK = crlf(r'''
// ── 보험금 청구서 링크 · 팩스 전송 완료/실패 알림 (2026-12-02 똘마니2) ───────────
// 성현 님 지시(#7335858607): 단톡방에서 청구서 링크를 발급하고, 고객이 [팩스 전송]을 누르면
//   서버가 백그라운드로 보낸 뒤 결과를 그 방에 "박○현님 팩스전송이 완료되었습니다." 로 알린다.
// 서버: pams_relay /claim/api/issue · /claim/api/pending-notices (봇 키 사용, relay 토큰과 분리)
const CLAIM_BOT_KEY = "__CLAIM_BOT_KEY__";
// '청구서 작성'·'청구 링크'·'보험금 청구' 요청만 링크 발급으로 본다.
// '청구 팩스번호'·'청구서 양식'처럼 다른 답이 있는 질문은 0-0(팩스·양식 안내)로 넘긴다.
const CLAIM_LINK_RE = /(청구서?|보험금\s*청구)\s*(작성|쓰기|써\s*줘|써줘|씀|링크|주소|발급|보내\s*줘|보내줘|보내)/;
const CLAIM_PLAIN_RE = /^\s*(보리야?\s*)?(보험금\s*청구|청구서\s*작성|청구\s*링크)(\s*(해\s*줘|줘|부탁|하나|다시|링크|작성))?\s*[.!?~]*\s*$/;
const CLAIM_OTHER_RE = /(팩스\s*번호|팩스번호|양식|서류|인콜|콜센터|고객센터|접수\s*여부|청구\s*팩스|진행\s*상태|어디까지)/;

function claimAsk(msg) {
  const s = String(msg || "").trim();
  if (!s) return false;
  if (CLAIM_OTHER_RE.test(s)) return false;
  if (CLAIM_LINK_RE.test(s)) return true;
  if (CLAIM_PLAIN_RE.test(s)) return true;
  return false;
}

// 폰에서는 fetch(ts.net) 가 자주 실패해서 java.net.URL 을 쓴다(기존 bojangGet 과 같은 방식).
function claimHttp(method, pathPart, extraQuery, bodyObj, timeoutMs) {
  var hosts = [PAMS_RELAY_URL];
  try { (PAMS_RELAY_URLS || []).forEach(function (u) { if (u && hosts.indexOf(u) < 0) hosts.push(u); }); } catch (e) {}
  var lastErr = "";
  for (var h = 0; h < hosts.length; h++) {
    try {
      var sep = pathPart.indexOf("?") >= 0 ? "&" : "?";
      var urlStr = hosts[h] + pathPart + sep + "bot=" + encodeURIComponent(CLAIM_BOT_KEY) + (extraQuery || "");
      var conn = new java.net.URL(urlStr).openConnection();
      conn.setConnectTimeout(timeoutMs || 8000);
      conn.setReadTimeout(timeoutMs || 12000);
      if (String(method).toUpperCase() === "POST") {
        conn.setRequestMethod("POST");
        conn.setDoOutput(true);
        conn.setRequestProperty("Content-Type", "application/json");
        conn.setRequestProperty("X-Bot", CLAIM_BOT_KEY);
        var os = conn.getOutputStream();
        os.write(new java.lang.String(JSON.stringify(bodyObj || {})).getBytes("UTF-8"));
        os.flush();
        os.close();
      }
      var br = new java.io.BufferedReader(new java.io.InputStreamReader(conn.getInputStream(), "UTF-8"));
      var sb = "", line;
      while ((line = br.readLine()) !== null) sb += line;
      br.close();
      return JSON.parse(sb);
    } catch (e) { lastErr = String(e).slice(0, 80); }
  }
  throw new Error(lastErr || "no_host");
}

// 청구 완료/실패 알림 문구 — 이름은 서버가 이미 가운데 ○로 가려서 보낸다(박○현)
function claimNoticeText(n) {
  var kind = String((n && n.kind) || "");
  var name = String((n && n.name) || "").trim();
  if (!name) { try { name = bojangMaskName((n && n.requester) || ""); } catch (e) { name = ""; } }
  var head = name ? name + "님 " : "";
  if (kind === "claim_fail") {
    var why = String((n && n.fail_reason) || "").slice(0, 160);
    var t = head + "팩스전송에 실패했습니다." + (why ? "\n사유: " + why : "");
    if (n && n.retry_safe) t += "\n같은 링크에서 다시 전송할 수 있어요.";
    else t += "\n하나팩스에서 전송 여부를 확인해 주세요(중복 접수 주의).";
    return t;
  }
  var extra = [];
  if (n && n.carrier) extra.push(String(n.carrier));
  if (n && n.pages) extra.push(Number(n.pages) + "쪽");
  if (n && n.to) extra.push(String(n.to));
  return head + "팩스전송이 완료되었습니다." + (extra.length ? "\n(" + extra.join(" · ") + ")" : "");
}

function claimRoomForNotice(n) {
  var rm = null;
  try { rm = bojangFindRoom((n && n.room) || "", (n && n.roomId) || ""); } catch (e) {}
  if (rm) return rm;
  try { bojangTokenRoomsLoad(); } catch (e) {}
  return null;   // 부르는 쪽에서 성현 님 1:1 폴백
}

function claimLinkReply(roomObj, senderName) {
  if (!roomObj || typeof roomObj.send !== "function") return;
  var roomName = "";
  var roomId = "";
  try { roomName = String(roomObj.name || ""); } catch (e) {}
  try { roomId = String(roomIdValue(roomObj) || ""); } catch (e) {}
  try {
    var j = claimHttp("POST", "/claim/api/issue", "", {
      room: roomName, roomId: roomId, requester: String(senderName || "")
    }, 12000);
    if (!j || !j.ok || !(j.shortUrl || j.url)) {
      _boriLog("claim_link_fail", { err: (j && j.error) || "no_url" });
      roomObj.send("🐶 청구서 링크 발급이 안 됐어요. (노트북 청구서 서버 확인 필요" +
        (j && j.error ? " · " + String(j.error).slice(0, 60) : "") + ")");
      return;
    }
    var t = "🐶 보험금 청구서 1회용 링크예요. (12시간 · 1회 사용)\n" + (j.shortUrl || j.url);
    t += "\n고객이 열어서 청구서·서류 작성 후 [팩스 전송하기]만 누르면 끝나요.";
    t += "\n※ 팩스 전송은 서버가 백그라운드로 보내고, 완료되면 이 방으로 결과를 알려드려요.";
    roomObj.send(t);
    _boriLog("claim_link_ok", { tok: String(j.token || "").slice(0, 6), room: roomName.slice(0, 24) });
  } catch (e) {
    _boriLog("claim_link_fail", { err: String(e).slice(0, 60) });
    try { roomObj.send("🐶 청구서 서버 응답이 없어 링크를 못 만들었어요. 잠시 뒤 다시 불러 주세요."); } catch (e2) {}
  }
}

// 발송한 알림 id 영구 기록 — 재컴파일·재시작에도 같은 알림을 두 번 보내지 않는다
const CLAIM_SEEN = { loaded: false, primed: false, ids: {} };
let CLAIM_POLLING = false;
let CLAIM_LAST_POLL = 0;

function claimSeenStore() {
  try { return Store.open("claim_seen"); } catch (e) { return null; }
}

function claimSeenLoad() {
  if (CLAIM_SEEN.loaded) return;
  CLAIM_SEEN.loaded = true;
  try {
    var st = claimSeenStore();
    if (!st) return;
    var ids = st.get("ids");
    if (ids && typeof ids === "object") CLAIM_SEEN.ids = ids;
    CLAIM_SEEN.primed = (st.get("primed") === true || st.get("primed") === "1");
  } catch (e) {}
}

function claimSeenSave() {
  try {
    var st = claimSeenStore();
    if (!st) return;
    st.set("ids", CLAIM_SEEN.ids);
    st.set("primed", CLAIM_SEEN.primed ? "1" : "0");
    st.save();
  } catch (e) {}
}

function claimNoticeTick() {
  if (CLAIM_POLLING) return;
  var now = Date.now();
  if (now - CLAIM_LAST_POLL < 60000) return;
  CLAIM_LAST_POLL = now;
  CLAIM_POLLING = true;
  try {
    claimSeenLoad();
    var j = claimHttp("GET", "/claim/api/pending-notices", "&limit=10&ack=0", null, 10000);
    var items = (j && j.ok && j.notices) ? j.notices : [];
    // 최초 1회: 이미 큐에 있던(예전) 알림은 보내지 않고 '본 것'으로만 기록(재시작 재발송 금지)
    if (!CLAIM_SEEN.primed) {
      for (var p = 0; p < items.length; p++) { if (items[p] && items[p].id) CLAIM_SEEN.ids[items[p].id] = now; }
      CLAIM_SEEN.primed = true;
      claimSeenSave();
      try { claimHttp("GET", "/claim/api/pending-notices", "&limit=30&ack=1", null, 8000); } catch (e0) {}
      _boriLog("claim_prime", { n: items.length });
      CLAIM_POLLING = false;
      return;
    }
    var owner = null, ownerTried = false;
    var resolveRoom = function (n) {
      var rm = claimRoomForNotice(n);
      if (rm) return rm;
      if (!ownerTried) { ownerTried = true; try { owner = bojangOwnerRoom(); } catch (e) { owner = null; } }
      return owner;
    };
    var sent = 0, skipped = 0;
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!it || !it.id) continue;
      if (CLAIM_SEEN.ids[it.id]) continue;
      var target = null;
      try { target = resolveRoom(it); } catch (e5) {}
      if (!target) { skipped++; continue; }   // 보낼 방을 못 찾으면 다음 tick 에 다시 시도
      var txt = claimNoticeText(it);
      CLAIM_SEEN.ids[it.id] = now;             // 발송 전에 기록 — 발송·ack 가 실패해도 두 번 안 나간다
      claimSeenSave();
      if (txt) {
        try {
          target.send(txt); sent++;
          _boriLog("claim_notice_sent", { id: String(it.id), room: String(target.name || "").slice(0, 24) });
        } catch (e3) {}
      }
    }
    var keys = Object.keys(CLAIM_SEEN.ids);
    if (keys.length > 200) {
      keys.sort(function (a, b) { return (CLAIM_SEEN.ids[a] || 0) - (CLAIM_SEEN.ids[b] || 0); });
      for (var d = 0; d < keys.length - 200; d++) delete CLAIM_SEEN.ids[keys[d]];
      claimSeenSave();
    }
    if (items.length) { try { claimHttp("GET", "/claim/api/pending-notices", "&limit=30&ack=1", null, 8000); } catch (e4) {} }
    _boriLog("claim_tick", { n: items.length, sent: sent, skip: skipped });
  } catch (e) {
    _boriLog("claim_tick_fail", { err: String(e).slice(0, 60) });
  }
  CLAIM_POLLING = false;
}

if (typeof setInterval === "function") {
  setInterval(function () { try { claimNoticeTick(); } catch (e) {} }, 30000);
} else {
  try {
    const _ClTimer = Packages.java.util.Timer;
    const _ClTask = Packages.java.util.TimerTask;
    const _clTimer = new _ClTimer(true);
    _clTimer.scheduleAtFixedRate(new _ClTask({
      run: function () { try { claimNoticeTick(); } catch (e) {} }
    }), 30000, 60000);
  } catch (e) {}
}
''')

# 1) 트리거 블록의 마지막 부분(보장분석 링크 발급 if 문 종료) 뒤에 청구서 트리거를 끼워 넣는다.
ANCHOR = crlf('''    event.room.send("🐶 " + _bjLabel + " 1회용 링크 발급할게요…");
    bojangLinkReply(event.room);
    return;
  }
''')
INSERT = crlf('''    event.room.send("🐶 " + _bjLabel + " 1회용 링크 발급할게요…");
    bojangLinkReply(event.room);
    return;
  }

  // 0-CL. 보험금 청구서 1회용 링크 — 허용된 모든 방(304·144 단톡방·1:1)에서 발급
  if (claimAsk(msg)) {
    event.room.send("🐶 보험금 청구서 1회용 링크 만들게요…");
    claimLinkReply(event.room, sender);
    return;
  }
''')

# 2) bojang 타이머 등록 뒤(보장분석 주기 실행)에 청구 알림 폴링 블록을 붙인다.
ANCHOR2 = crlf('''if (typeof setInterval === "function") {
  setInterval(function () { try { bojangNoticeTick(); } catch (e) {} }, 30000);
} else {''')

def main():
    raw = open(SRC, "rb").read().decode("utf-8")
    print("src md5:", hashlib.md5(open(SRC, "rb").read()).hexdigest())
    if ANCHOR not in raw:
        raise SystemExit("anchor1 not found")
    if ANCHOR2 not in raw:
        raise SystemExit("anchor2 not found")
    out = raw.replace(ANCHOR, INSERT, 1)
    block = BLOCK.replace("__CLAIM_BOT_KEY__", BOT_KEY)
    out = out.replace(ANCHOR2, block + ANCHOR2, 1)
    open(OUT, "wb").write(out.encode("utf-8"))
    print("wrote", OUT, len(out.encode("utf-8")), "bytes")


if __name__ == "__main__":
    main()
