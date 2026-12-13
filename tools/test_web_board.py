"""웹앱(index.html) JS를 quickjs로 실제 실행해 v28-4 상태판(tabs[]) 처리를 검증한다.

- DOM/스토리지/fetch는 최소 스텁으로 대체한다(화면 그리기는 검증 대상 아님).
- 검증: 상태판 새 구조 읽기, 탭별 결정 대기 수, 예약 주기/상태 변환, 원장, 메인/탭 분기.
실행: python3 tools/test_web_board.py [상태판JSON경로]
"""
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
HTML = HERE / "index.html"

import esprima  # 문법 검사
import quickjs  # 실제 실행


def extract_script(html: str) -> str:
    m = re.search(r"<script>(.*)</script>", html, re.S)
    if not m:
        raise SystemExit("script 블록을 찾지 못했습니다")
    src = m.group(1)
    # IIFE 끝에 테스트용 노출을 넣는다
    idx = src.rindex("})();")
    expose = (
        ";globalThis.__test={applyBoard:applyBoard,board:board,teamBase:teamBase,"
        "collectTodos:collectTodos,agentKeyOf:agentKeyOf,roomTodos:roomTodos,"
        "humanEvery:humanEvery,schedState:schedState,agentForRoom:agentForRoom,"
        "visibleTodos:visibleTodos,updateBadges:updateBadges,setRoom:setRoom,"
        "renderPanel:renderPanel,DEMO:DEMO};\n"
    )
    return src[:idx] + expose + src[idx:]


def check(name, got, want):
    global CHECKS
    CHECKS += 1
    ok = got == want
    print(("PASS " if ok else "FAIL ") + name + f"  got={got!r}" + ("" if ok else f" want={want!r}"))
    if not ok:
        FAIL.append(name)


CHECKS = 0
FAIL = []

STUB = r"""
function P(){
  return new Proxy(function(){}, {
    get:function(t,p){
      var s=String(p);
      if(s==='textContent'||s==='value'||s==='className'||s==='innerHTML'||s==='title'||s==='href'||s==='id') return '';
failsafe_unused:
      if(s==='classList') return {add:function(){},remove:function(){},toggle:function(){},contains:function(){return false;}};
      if(s==='style') return new Proxy({},{get:function(){return '';},set:function(){return true;}});
      if(s==='dataset') return {};
      if(s==='children'||s==='childNodes') return [];
      if(s==='hidden'||s==='disabled') return false;
      if(s==='scrollHeight'||s==='clientHeight'||s==='scrollTop'||s==='clientWidth'||s==='scrollWidth'||s==='offsetHeight') return 0;
      if(s==='querySelectorAll') return function(){ return []; };
      if(s==='closest') return function(){ return null; };
      if(s==='parentNode'||s==='parentElement') return P();
      if(s==='getAttribute') return function(){ return ''; };
      if(s==='getBoundingClientRect') return function(){ return {top:0,left:0,width:0,height:0}; };
      if(s==='appendChild'||s==='append'||s==='prepend'||s==='insertBefore'||s==='replaceChildren'){
        return function(){ return P(); };
      }
      if(s==='remove'||s==='focus'||s==='blur'||s==='click'||s==='scrollIntoView'||s==='setAttribute'
         ||s==='removeAttribute'||s==='addEventListener'||s==='removeEventListener'||s==='scrollTo'){
        return function(){ return P(); };
      }
      return P();
    },
    set:function(){ return true; },
    apply:function(){ return P(); }
  });
}
globalThis.window=globalThis;
globalThis.document={getElementById:function(){return P();},
  createElement:function(){return P();},
  createTextNode:function(){return P();},
  querySelector:function(){return P();},
  querySelectorAll:function(){return [];},
  addEventListener:function(){},
  body:P(), documentElement:P(), head:P()};
globalThis.navigator={onLine:true, userAgent:'quickjs', serviceWorker:{register:function(){return {then:function(){return {catch:function(){}};}};}}};
globalThis.localStorage={getItem:function(){return null;},setItem:function(){},removeItem:function(){}};
globalThis.location={search:'', href:'http://localhost/index.html', origin:'http://localhost'};
globalThis.history={replaceState:function(){}};
globalThis.setTimeout=function(){return 0;};
globalThis.clearTimeout=function(){};
globalThis.setInterval=function(){return 0;};
globalThis.clearInterval=function(){};
globalThis.requestAnimationFrame=function(){return 0;};
globalThis.fetch=function(){ return {then:function(){return {catch:function(){return {then:function(){}};}};}}; };
globalThis.Notification=function(){};
globalThis.matchMedia=function(){return {matches:false,addEventListener:function(){}};};
globalThis.getComputedStyle=function(){return {fontSize:'11.5px',getPropertyValue:function(){return '';}};};
globalThis.addEventListener=function(){};
globalThis.scrollTo=function(){};
"""


def main():
    global CHECKS
    board_path = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/workspace/work/board/board.md")
    body = board_path.read_text(encoding="utf-8")
    m = re.search(r"```json\s*(.*?)```", body, re.S)
    board_json = m.group(1) if m else body
    st = json.loads(board_json)  # JSON 자체 검사

    html = HTML.read_text(encoding="utf-8")
    src = extract_script(html)

    # 1) 문법 검사
    try:
        esprima.parseScript(src)
        print("PASS JS 문법 (esprima)")
    except Exception as e:  # noqa: BLE001
        print("FAIL JS 문법:", e)
        return 1
    CHECKS += 1

    # 2) 실제 실행
    ctx = quickjs.Context()
    ctx.eval(STUB)
    ctx.eval("globalThis.__board=" + json.dumps(st, ensure_ascii=False) + ";")
    try:
        ctx.eval(src)
    except Exception as e:  # noqa: BLE001
        print("FAIL 스크립트 로드:", e)
        return 1
    print("PASS 스크립트 로드(브라우저 스텁)")

    def ev(expr):
        return ctx.eval(expr)

    def js(expr):
        return json.loads(ctx.eval("JSON.stringify(" + expr + ")"))

    out = js("(function(){var t=__test; var ok=t.applyBoard(__board);"
             "return {ok:ok, schema:t.board.schema, team:t.board.team.map(function(a){"
             "return [a.id,a.alias,a.status,a.statusLabel,a.note,(a.recent||[]).length,(a.sched||[]).length];}),"
             "todos:t.board.todos.length, ledger:t.board.ledger.length, stats:t.board.stats.need_user_n};})()")
    check("새 구조(tabs) 읽기", out["ok"], True)
    check("schema=tabs", out["schema"], "tabs")
    check("담당 7명", len(out["team"]), 7)
    check("원장 8건", out["ledger"], 8)
    check("stats.need_user_n", out["stats"], 6)
    team = {r[0]: r for r in out["team"]}
    check("1번 별명", team["1"][1], "1번")
    check("6번 표기", team["6"][1], "6번 뮤즈")
    check("GPT 표기", team["gpt"][1], "GPT")
    check("1번 상태 off", team["1"][2], "off")
    check("1번 상태 문구", team["1"][3], "자리 비움")
    check("1번 크레딧 note", (team["1"][4] or "").startswith("크레딧 소진"), True)
    check("2번 최근 보고 3건", team["2"][5], 3)
    check("2번 예약 9건", team["2"][6], 9)
    check("3번 예약 9건", team["3"][6], 9)
    check("메인 결정 대기 6건", out["todos"], 6)

    counts = js("(function(){var t=__test,o={};t.board.team.forEach(function(a){"
                "o[a.id]=t.roomTodos(a).length;});return o;})()")
    check("1번 결정 대기 3", counts["1"], 3)
    check("2번 결정 대기 2", counts["2"], 2)
    check("4번 결정 대기 1", counts["4"], 1)
    check("3번 결정 대기 0", counts["3"], 0)

    check("humanEvery every 5m", ev("__test.humanEvery('every 5m')"), "5분마다")
    check("humanEvery daily", ev("__test.humanEvery('daily 08:00/13:00')"), "매일 08:00/13:00")
    check("schedState run", ev("__test.schedState({state:'run'})"), "가동")
    check("schedState paused", ev("__test.schedState({state:'paused'})"), "⏸ 일시중지")

    # 탭 전환: 방 탭이면 전체 패널을 숨기고 방 패널을 그린다
    ev("__test.setRoom(2)")
    hidden = js("(function(){var g=document.getElementById;return null;})()")
    print("PASS setRoom(2) 예외 없음")

    # 이전 구조(agents) 폴백
    old = {"built": "2026-12-14 00:45:31", "agents": [{"id": "1", "alias": "1번", "status": "run",
           "task": "이전 구조", "last": "12-14 00:40"}], "need_user": [{"id": "a1", "title": "옛 할 일", "who": "1번"}]}
    ctx.eval("globalThis.__old=" + json.dumps(old, ensure_ascii=False) + ";")
    out2 = js("(function(){var ok=__test.applyBoard(__old);"
              "return {ok:ok,schema:__test.board.schema,todos:__test.board.todos.length,"
              "alias:__test.board.team[0].alias};})()")
    check("이전 구조(agents) 폴백", out2["ok"], True)
    check("폴백 schema=agents", out2["schema"], "agents")
    check("폴백 할 일 1건", out2["todos"], 1)
    check("폴백 별명", out2["alias"], "1번")

    src_html = html
    check("메인에서 담당자별 현황 헤더 삭제", "📋 담당자별 현황" in src_html, False)
    check("메인에 최근 원장 있음", "🧾 최근 원장" in src_html, True)
    check("방 탭 상세 컨테이너 있음", 'id="roomPanel"' in src_html, True)

    print()
    if FAIL:
        print(f"FAILED {len(FAIL)}/{CHECKS}: {FAIL}")
        return 1
    print(f"ALL PASS ({CHECKS} checks)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
