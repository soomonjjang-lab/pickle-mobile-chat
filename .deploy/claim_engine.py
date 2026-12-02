#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""청구서 링크 웹앱 PDF 엔진 (똘마니2 · 2026-12-02)

역할
  1) 청구서 PDF  : 보험사 공식 빈 양식(있으면)에 자동 기입 + 자필서명 삽입,
                   없으면 표준 청구서 양식을 새로 그린다.
  2) 청구서류 PDF: 첨부 이미지/PDF를 A4 세로 1쪽씩으로 정리해 병합.
  3) 합본 PDF    : ① + ②.
  4) 하나팩스 전송(dry_run / queue / live).

설계 원칙
  - 주민등록번호·계좌·서명 원본은 작업 폴더 안에서만 쓰고, meta.json 에는 남기지 않는다.
  - 공식 양식은 해시가 프로필과 다르면 쓰지 않고 표준 양식으로 되돌린다(경고 반환).
  - 서명은 청구인이 직접 그린 PNG 만 받는다(대리 서명 금지).
  - 한글 폰트는 PyMuPDF 내장 CJK(Droid Sans Fallback, TTF)을 PDF 에 임베드한다.
"""
import base64
import datetime as _dt
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import time

import pymupdf

BASE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(BASE, "data")
PROFILES = os.path.join(DATA, "claim_profiles")
TEMPLATES = os.environ.get("CLAIM_TEMPLATES_DIR") or os.path.join(DATA, "templates")
PATCH_FILE = os.path.join(DATA, "claim_profile_patches.json")
JOBS = os.environ.get("CLAIM_JOBS_DIR") or os.path.join(BASE, "claim_jobs")
FAX_QUEUE = os.path.join(JOBS, "fax_queue")
JOB_TTL = int(os.environ.get("CLAIM_JOB_TTL") or 24 * 3600)

A4W, A4H = 595.276, 841.890
ML, MR = 38.0, 38.0          # 좌우 여백
CW = A4W - ML - MR

INK = (0.08, 0.10, 0.14)
GREY = (0.42, 0.45, 0.50)
LINE = (0.55, 0.58, 0.62)
SOFT = (0.93, 0.945, 0.965)
ACCENT = (0.09, 0.20, 0.42)

_FONT = None


def font():
    global _FONT
    if _FONT is None:
        _FONT = pymupdf.Font("cjk")       # Droid Sans Fallback Regular (TTF) — 한글 임베드
    return _FONT


class ClaimError(Exception):
    def __init__(self, code, message, status=400):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status

    def to_dict(self):
        return {"ok": False, "error": self.code, "message": self.message}


# ────────────────────────────── 보험사 데이터 ──────────────────────────────
_CARRIERS = None


def carriers():
    global _CARRIERS
    if _CARRIERS is None:
        with open(os.path.join(DATA, "claim_carriers.json"), "r", encoding="utf-8") as f:
            _CARRIERS = json.load(f)
    return _CARRIERS


def carrier(cid):
    for it in carriers()["items"]:
        if it["id"] == cid:
            return it
    return None


def public_carriers():
    """프론트에서 쓰는 최소 필드만."""
    out = []
    for it in carriers()["items"]:
        out.append({
            "id": it["id"], "name": it["name"], "kind": it["kind"],
            "fax": it["fax"], "faxKind": it["faxKind"], "faxNote": it["faxNote"],
            "virtualFaxRequired": bool(it.get("virtualFaxRequired")),
            "virtualFaxGuide": it.get("virtualFaxGuide") or "",
            "limit": it["limit"], "cs": it["cs"], "confidence": it["confidence"],
            "official": bool(it.get("grade")) and template_available(it["id"]),
            "idCheck": it.get("idCheck") or None,
        })
    return out


def template_available(cid):
    p = os.path.join(TEMPLATES, cid + ".pdf")
    return os.path.exists(p)


# ────────────────────────────── 공통 유틸 ──────────────────────────────
def _s(v):
    if v is None:
        return ""
    return str(v).strip()


def only_digits(v):
    return re.sub(r"\D", "", _s(v))


def fmt_phone(v):
    d = only_digits(v)
    if len(d) == 11:
        return d[0:3] + "-" + d[3:7] + "-" + d[7:]
    if len(d) == 10:
        return d[0:3] + "-" + d[3:6] + "-" + d[6:]
    if len(d) == 8:
        return d[0:4] + "-" + d[4:]
    return _s(v)


def fmt_rrn(v):
    d = only_digits(v)
    if len(d) == 13:
        return d[:6] + "-" + d[6:]
    return _s(v)


def mask_name(name):
    n = _s(name)
    if len(n) <= 1:
        return n
    return n[0] + "○" * (len(n) - 1)


def mask_name_mid(name):
    """가운데만 ○ — 성현 님 지정 형식(박성현→박○현, 2글자면 박○, 4글자면 남○○수).

    청구 완료/실패 단톡방 알림에 쓰는 이름.
    """
    n = re.sub(r"[\s\u00a0]", "", _s(name))
    n = re.sub(r"^(고객명?|성명|이름)[:：]?", "", n)
    n = re.sub(r"님$", "", n)
    n = re.sub(r"[^0-9A-Za-z\uac00-\ud7a3]", "", n)
    if len(n) <= 1:
        return n
    if len(n) == 2:
        return n[0] + "○"
    return n[0] + "○" * (len(n) - 2) + n[-1]


def today():
    return _dt.date.today()


def new_page(doc):
    p = doc.new_page(width=A4W, height=A4H)
    p.insert_font(fontname="CKR", fontbuffer=font().buffer)
    return p


def text(page, rect, value, size=9, color=INK, align=0, valign=1, shrink=True, max_lines=None):
    """rect 안에 글자를 넣는다. 넘치면 크기를 줄이고, 그래도 넘치면 말줄임."""
    v = _s(value)
    if not v:
        return 0
    r = pymupdf.Rect(rect)
    sizes = [size, size - 0.5, size - 1, size - 1.5, size - 2, size - 2.5, size - 3] if shrink else [size]
    for s in sizes:
        if s < 5:
            break
        rc = page.insert_textbox(r, v, fontname="CKR", fontsize=s, color=color,
                                 align=align, lineheight=1.15)
        if rc >= 0:
            return s
    # 마지막 수단: 잘라서
    cut = v
    while len(cut) > 1:
        cut = cut[:-1]
        rc = page.insert_textbox(r, cut + "…", fontname="CKR", fontsize=max(5, sizes[-1]),
                                 color=color, align=align, lineheight=1.15)
        if rc >= 0:
            return max(5, sizes[-1])
    return 0


def hline(page, x0, y, x1, color=LINE, w=0.6):
    page.draw_line((x0, y), (x1, y), color=color, width=w)


def box(page, rect, color=LINE, w=0.6, fill=None):
    page.draw_rect(pymupdf.Rect(rect), color=color, width=w, fill=fill)


def checkbox(page, rect, checked, size=8.4):
    r = pymupdf.Rect(rect)
    page.draw_rect(r, color=INK, width=0.7, fill=(1, 1, 1))
    if checked:
        page.draw_line((r.x0 + 1.2, r.y0 + r.height * 0.55), (r.x0 + r.width * 0.42, r.y1 - 1.3),
                       color=INK, width=1.15)
        page.draw_line((r.x0 + r.width * 0.42, r.y1 - 1.3), (r.x1 - 1.0, r.y0 + 1.4),
                       color=INK, width=1.15)


def section(page, y, title, height, note=""):
    """제목 띠 + 본문 박스를 그리고 본문 시작 y 를 돌려준다."""
    box(page, (ML, y, A4W - MR, y + height), color=LINE, w=0.7, fill=(1, 1, 1))
    page.draw_rect(pymupdf.Rect(ML, y, A4W - MR, y + 17), color=LINE, width=0.7, fill=SOFT)
    text(page, (ML + 7, y + 3.4, A4W - MR - 8, y + 16), title, size=9.6, color=ACCENT)
    if note:
        text(page, (ML + 120, y + 4.2, A4W - MR - 8, y + 16), note, size=7.3, color=GREY, align=2)
    return y + 17


def field(page, x, y, w, label, value, h=17, lw=70, size=9, bold_value=False):
    """라벨 + 값 한 칸."""
    page.draw_rect(pymupdf.Rect(x, y, x + w, y + h), color=LINE, width=0.5)
    page.draw_rect(pymupdf.Rect(x, y, x + min(lw, w), y + h), color=LINE, width=0.5, fill=(0.975, 0.98, 0.99))
    text(page, (x + 4, y + 3.2, x + lw - 3, y + h - 2), label, size=7.6, color=GREY)
    text(page, (x + lw + 3, y + 2.4, x + w - 5, y + h - 2), value, size=size,
         color=INK if not bold_value else ACCENT)


def signature_png(payload):
    raw = _s(payload.get("signature"))
    if not raw:
        raise ClaimError("missing_signature", "자필서명이 없습니다. 서명 패드에 서명해 주세요.")
    m = re.match(r"^data:image/(png|jpeg|jpg);base64,(.+)$", raw, re.S)
    data = base64.b64decode(m.group(2)) if m else base64.b64decode(raw)
    if len(data) < 300:
        raise ClaimError("empty_signature", "서명이 비어 있습니다. 다시 서명해 주세요.")
    if data[:8] != b"\x89PNG\r\n\x1a\n" and data[:2] != b"\xff\xd8":
        raise ClaimError("bad_signature", "서명 이미지 형식이 올바르지 않습니다.")
    return data


# ────────────────────────────── 신분 확인 ──────────────────────────────
ID_TYPES = [("idcard", "주민등록증"), ("license", "운전면허증"), ("passport", "여권"),
            ("alien", "외국인등록증"), ("residentReport", "국내거소신고증")]
ID_LABELS = {"idcard": "주민등록증", "license": "운전면허증", "passport": "여권",
             "alien": "외국인등록증", "residentReport": "국내거소신고증"}
ID_FIELD_LABELS = {"issueDate": "발급일자", "licenseNo": "운전면허번호", "passportNo": "여권번호",
                   "issuer": "발급기관", "serialNo": "일련번호"}


def id_spec(car):
    """보험사 신분확인 요건(carriers.json 의 idCheck). 없으면 빈 dict."""
    return (car or {}).get("idCheck") or {}


def _kdate(v):
    """YYYY-MM-DD → 2026. 12. 02."""
    d = only_digits(v)
    if len(d) == 8:
        return "%s. %s. %s." % (d[:4], d[4:6], d[6:])
    return _s(v)


def _id_parts(v):
    d = only_digits(v)
    if len(d) == 8:
        return d[:4], str(int(d[4:6])), str(int(d[6:]))
    return "", "", ""


# ────────────────────────────── 미성년자 자녀(친권자) 청구 ──────────────────────────────
GUARDIAN_RELATIONS = {"father": "부", "mother": "모", "other": "기타 법정대리인",
                      "부": "부", "모": "모", "legal": "법정대리인", "법정대리인": "법정대리인"}


def minor_info(payload):
    """미성년자 자녀 청구 여부와 친권자(법정대리인) 표시값.

    rrn 은 13자리 전체를 받으면 그대로, '생년월일 6자리 + 성별 1자리'(7자리)만 받으면
    뒷자리를 가려 `870311-1******` 형태로 적는다.
    """
    minor = bool((payload or {}).get("minorClaim"))
    g = (payload or {}).get("guardian") or {}
    name = _s(g.get("name"))
    rel_raw = _s(g.get("relation"))
    rel = GUARDIAN_RELATIONS.get(rel_raw, rel_raw or "법정대리인")
    phone = fmt_phone(_s(g.get("phone")))
    d = only_digits(_s(g.get("rrn")) or (_s(g.get("birth")) + _s(g.get("gender"))))
    if len(d) == 13:
        rrn = d[:6] + "-" + d[6:]
    elif len(d) == 7:
        rrn = d[:6] + "-" + d[6] + "******"
    else:
        rrn = _s(g.get("rrn")) or _s(g.get("birth"))
    return minor, {"name": name, "relation": rel, "phone": phone, "rrn": rrn}


def _guardian_line(guardian):
    """'홍길동 · 부 · 010-1234-5678 · 870311-1******' 한 줄 표기."""
    parts = [guardian.get("name") or "", guardian.get("relation") or "",
             guardian.get("phone") or "", guardian.get("rrn") or ""]
    return " · ".join([p for p in parts if p])


# ────────────────────────────── 검증 ──────────────────────────────
def validate(payload):
    if not isinstance(payload, dict):
        raise ClaimError("bad_payload", "요청 형식이 올바르지 않습니다.")
    cid = _s(payload.get("carrier"))
    car = carrier(cid) if cid else None
    custom = _s(payload.get("carrierName"))
    if not car and not custom:
        raise ClaimError("missing_carrier", "보험사를 선택해 주세요.")
    claimant = payload.get("claimant") or {}
    insured = payload.get("insured") or {}
    incident = payload.get("incident") or {}
    consent = payload.get("consent") or {}
    if not _s(claimant.get("name")):
        raise ClaimError("missing_claimant", "청구인 성명을 입력해 주세요.")
    if not only_digits(claimant.get("phone")):
        raise ClaimError("missing_phone", "청구인 연락처를 입력해 주세요.")
    if not _s(insured.get("name")):
        raise ClaimError("missing_insured", "피보험자 성명을 입력해 주세요.")
    minor, guardian = minor_info(payload)
    if minor:
        if not guardian["name"]:
            raise ClaimError("missing_guardian", "친권자(법정대리인) 성명을 입력해 주세요.")
        if not only_digits(guardian["phone"]) and not only_digits(claimant.get("phone")):
            raise ClaimError("missing_guardian_phone", "친권자(법정대리인) 연락처를 입력해 주세요.")
        if guardian["relation"] not in ("부", "모", "기타 법정대리인", "법정대리인"):
            raise ClaimError("bad_guardian_relation", "친권자와의 관계를 선택해 주세요(부·모·기타 법정대리인).")
    if not _s(incident.get("type")):
        raise ClaimError("missing_incident_type", "사고유형을 선택해 주세요.")
    if not re.match(r"^\d{4}-\d{2}-\d{2}$", _s(incident.get("date"))):
        raise ClaimError("missing_incident_date", "사고일자를 달력에서 선택해 주세요(YYYY-MM-DD).")
    if not _s(incident.get("diagnosis")) and not _s(incident.get("description")):
        raise ClaimError("missing_reason", "진단명 또는 청구사유를 입력해 주세요.")
    if not consent.get("collect"):
        raise ClaimError("consent_required", "개인(신용)정보 수집·이용 동의가 필요합니다.")
    spec = id_spec(car)
    if spec.get("required"):
        ident = payload.get("identity") or {}
        name = (car or {}).get("name") or "이 보험사"
        t = _s(ident.get("type"))
        allowed = spec.get("types") or [k for k, _ in ID_TYPES]
        if not t:
            raise ClaimError("missing_identity", "%s은(는) 청구인 신분 확인이 필요합니다. 신분증 종류를 선택해 주세요." % name)
        if t not in allowed:
            raise ClaimError("bad_identity_type", "%s 청구서에는 %s을(를) 적을 수 없습니다." % (
                name, ID_LABELS.get(t, t)))
        need = (spec.get("fields") or {}).get(t) or []
        for f in need:
            if not _s(ident.get(f)):
                raise ClaimError("missing_identity_field", "%s %s를 입력해 주세요." % (
                    ID_LABELS.get(t, "신분증"), ID_FIELD_LABELS.get(f, f)))
        if t == "idcard" and "issueDate" not in need and not _s(ident.get("issueDate")):
            raise ClaimError("missing_identity_field", "주민등록증 발급일자를 입력해 주세요.")
        if _s(ident.get("issueDate")) and not re.match(r"^\d{4}-\d{2}-\d{2}$", _s(ident.get("issueDate"))):
            raise ClaimError("bad_identity_date", "신분증 발급일자를 달력에서 선택해 주세요(YYYY-MM-DD).")
    return car, custom


def _same(a, b):
    return only_digits(a) == only_digits(b) and only_digits(a) != ""


# ────────────────────────────── ① 청구서 (표준 양식) ──────────────────────────────
INCIDENT_TYPES = [("disease", "질병"), ("injury", "상해"), ("traffic", "교통사고"), ("other", "기타")]


def build_standard_claim(payload, out_path, warnings):
    car, custom = validate(payload)
    car_name = car["name"] if car else custom
    doc = pymupdf.open()
    page = new_page(doc)
    t = today()

    # 머리
    text(page, (ML, 26, A4W - MR, 66), "보험금 청구서", size=22, color=ACCENT, align=1)
    text(page, (ML, 66, A4W - MR, 78), "보험금 지급 청구 및 개인정보 동의", size=8.6, color=GREY, align=1)
    text(page, (A4W - MR - 185, 30, A4W - MR, 41), "작성일  %s" % t.strftime("%Y. %m. %d."), size=8.6, align=2)
    text(page, (A4W - MR - 185, 42, A4W - MR, 53), "접수번호  ________________", size=8.6, color=GREY, align=2)

    # 보험사
    page.draw_rect(pymupdf.Rect(ML, 84, A4W - MR, 110), color=ACCENT, width=0.9, fill=(0.955, 0.968, 0.985))
    text(page, (ML + 8, 89, ML + 90, 102), "보험회사", size=8.2, color=ACCENT)
    text(page, (ML + 74, 87.5, ML + 330, 105), car_name, size=12.2, color=INK)
    if car and car.get("fax"):
        text(page, (ML + 300, 90, A4W - MR - 8, 103), "청구 팩스  %s" % car["fax"], size=9, align=2)
    elif car:
        text(page, (ML + 300, 90, A4W - MR - 8, 103),
             "청구 팩스  고객센터 문의(%s)" % (car.get("cs") or ""), size=8, color=GREY, align=2)

    claimant = payload.get("claimant") or {}
    insured = payload.get("insured") or {}
    ph = payload.get("policyholder") or {}
    ben = payload.get("beneficiary") or {}
    con = payload.get("contract") or {}
    inc = payload.get("incident") or {}
    acc = payload.get("account") or {}
    cs = payload.get("consent") or {}

    minor, guardian = minor_info(payload)
    rel_labels = {"self": "본인", "agent": "대리인", "legal": "법정대리인"}
    rel = "법정대리인" if minor else rel_labels.get(_s(payload.get("relationship")), "본인")
    same_insured = (not minor) and (bool(insured.get("sameAsClaimant")) or (
        _same(claimant.get("name"), insured.get("name")) and _same(claimant.get("rrn"), insured.get("rrn"))))
    gline = _guardian_line(guardian) if minor else ""

    # 1. 청구인 / 피보험자
    y = 118
    rows = 6 if minor else 5
    body = section(page, y, "1. 청구인(법정대리인) 및 피보험자(자녀)" if minor else "1. 청구인 및 피보험자",
                   17 + rows * 17 + 4)
    lw = 66
    if minor:
        field(page, ML, body, CW / 2, "친권자 성명", _s(claimant.get("name")) or guardian["name"], lw=lw)
    else:
        field(page, ML, body, CW / 2, "청구인 성명", _s(claimant.get("name")), lw=lw)
    field(page, ML + CW / 2, body, CW / 2, "청구인 관계", rel, lw=lw)
    field(page, ML, body + 17, CW / 2, "주민등록번호", fmt_rrn(claimant.get("rrn")) or (guardian["rrn"] if minor else ""), lw=lw)
    field(page, ML + CW / 2, body + 17, CW / 2, "연락처",
          fmt_phone(claimant.get("phone")) or (guardian["phone"] if minor else ""), lw=lw)
    if minor:
        field(page, ML, body + 34, CW / 2, "피보험자(자녀)", _s(insured.get("name")), lw=lw)
    else:
        field(page, ML, body + 34, CW / 2, "피보험자",
              _s(insured.get("name")) + ("  (청구인과 동일)" if same_insured else ""), lw=lw)
    field(page, ML + CW / 2, body + 34, CW / 2, "생년월일", fmt_rrn(insured.get("rrn"))[:6] if _s(insured.get("rrn")) else "", lw=lw)
    field(page, ML, body + 51, CW, "주소", _s(insured.get("address")) or _s(claimant.get("address")), lw=lw)
    field(page, ML, body + 68, CW, "직업 / 근무처", _s(insured.get("job")), lw=lw)
    if minor:
        field(page, ML, body + 85, CW, "친권자(법정대리인)", gline, lw=88)
    next_y = body + 17 + rows * 17 + 4
    sec = 1

    # 2. 신분 확인 (보험사가 요구하거나 신분증 정보를 입력한 경우에만)
    ident = payload.get("identity") or {}
    itype = _s(ident.get("type"))
    if itype or id_spec(car).get("required"):
        sec += 1
        body = section(page, next_y, "%d. 신분 확인" % sec, 17 + 2 * 17 + 4,
                       "친권자(법정대리인) 신분증 정보를 기재합니다" if minor
                       else "보험사 요구에 따라 청구인 신분증 정보를 기재합니다")
        ty = body + 3
        text(page, (ML + 6, ty, ML + 60, ty + 13), "신분증 종류", size=7.6, color=GREY)
        cx = ML + 64
        for k, label in ID_TYPES:
            checkbox(page, (cx, ty + 2.2, cx + 9, ty + 11.2), itype == k)
            text(page, (cx + 12, ty, cx + 12 + len(label) * 10 + 6, ty + 13), label, size=8.6)
            cx += 12 + len(label) * 9.6 + 14
        num_label, num = "면허번호", _s(ident.get("licenseNo"))
        if itype == "passport":
            num_label, num = "여권번호", _s(ident.get("passportNo"))
        elif itype in ("alien", "residentReport"):
            num_label, num = "신분증 번호", _s(ident.get("serialNo"))
        field(page, ML, body + 21, CW / 2, "발급일자", _kdate(ident.get("issueDate")), lw=58)
        field(page, ML + CW / 2, body + 21, CW / 2, num_label, num, lw=58)
        field(page, ML, body + 38, CW / 2, "발급기관", _s(ident.get("issuer")), lw=58)
        field(page, ML + CW / 2, body + 38, CW / 2, "일련번호",
              _s(ident.get("serialNo")) if itype == "license" else "", lw=58)
        next_y = body + 17 + 2 * 17 + 4

    # 3. 사고(청구) 내용
    sec += 1
    body = section(page, next_y, "%d. 사고 및 청구 내용" % sec, 17 + 4 + 2 * 17 + 60 + 2)
    ty = body + 5
    text(page, (ML + 6, ty, ML + 58, ty + 13), "사고유형", size=7.6, color=GREY)
    cx = ML + 62
    for k, label in INCIDENT_TYPES:
        checkbox(page, (cx, ty + 2.2, cx + 9, ty + 11.2), _s(inc.get("type")) == k)
        text(page, (cx + 12, ty, cx + 12 + len(label) * 10 + 6, ty + 13), label, size=8.8)
        cx += 12 + len(label) * 9.6 + 16
    field(page, ML, body + 19, CW / 2, "사고일시",
          (_s(inc.get("date")) + (" " + _s(inc.get("time")) if _s(inc.get("time")) else "")), lw=58)
    field(page, ML + CW / 2, body + 19, CW / 2, "병원 / 의료기관", _s(inc.get("hospital")), lw=58)
    field(page, ML, body + 36, CW, "진단명(청구사유)", _s(inc.get("diagnosis")), lw=58)
    page.draw_rect(pymupdf.Rect(ML, body + 53, A4W - MR, body + 113), color=LINE, width=0.5)
    page.draw_rect(pymupdf.Rect(ML, body + 53, ML + 58, body + 113), color=LINE, width=0.5, fill=(0.975, 0.98, 0.99))
    text(page, (ML + 4, body + 57, ML + 56, body + 69), "사고 경위", size=7.6, color=GREY)
    text(page, (ML + 4, body + 69, ML + 56, body + 81), "및 청구내용", size=7.6, color=GREY)
    text(page, (ML + 62, body + 55, A4W - MR - 5, body + 111), _s(inc.get("description")), size=8.8)

    # 4. 계좌
    next_y = body + 17 + 4 + 2 * 17 + 60 + 2
    sec += 1
    body = section(page, next_y, "%d. 보험금 수령 계좌" % sec, 17 + 2 * 17 + 22,
                   "자녀 또는 친권자 계좌 입력 가능" if minor
                   else "예금주가 피보험자와 다르면 관계를 적어 주세요")
    field(page, ML, body, CW / 2, "은행", _s(acc.get("bank")), lw=58)
    field(page, ML + CW / 2, body, CW / 2, "계좌번호", _s(acc.get("number")), lw=58)
    field(page, ML, body + 17, CW / 2, "예금주", _s(acc.get("holder")) or _s(insured.get("name")), lw=58)
    field(page, ML + CW / 2, body + 17, CW / 2, "예금주 관계", _s(acc.get("relation")) or "본인", lw=58)
    text(page, (ML + 4, body + 38, A4W - MR - 5, body + 53),
         "※ 보험금은 위 계좌로만 지급됩니다. 계좌·예금주가 사실과 다르면 지급이 지연될 수 있습니다.",
         size=7.2, color=GREY)

    # 5. 수익자
    next_y = body + 17 + 2 * 17 + 22
    sec += 1
    body = section(page, next_y, "%d. 수익자 (해당하는 경우)" % sec, 17 + 17 + 21)
    field(page, ML, body, CW / 3, "수익자 성명", _s(ben.get("name")), lw=62)
    field(page, ML + CW / 3, body, CW / 3, "관계", _s(ben.get("relation")), lw=42)
    field(page, ML + CW * 2 / 3, body, CW / 3, "생년월일", fmt_rrn(ben.get("rrn"))[:6] if _s(ben.get("rrn")) else "", lw=54)
    text(page, (ML + 4, body + 21, A4W - MR - 5, body + 37),
         "※ 수익자 지정이 없는 계약은 약관에 따른 법정수익자에게 지급됩니다.", size=7.2, color=GREY)

    # 6. 동의
    next_y = body + 17 + 17 + 21
    sec += 1
    body = section(page, next_y, "%d. 개인(신용)정보 처리 동의" % sec, 17 + 60)
    cons = [
        ("collect", "개인(신용)정보 수집·이용 동의 (필수)"),
        ("provide", "개인(신용)정보 제3자 제공 동의 (필수)"),
        ("sensitive", "민감정보(진료·건강) 처리 동의 (필수)"),
        ("unique", "고유식별정보(주민등록번호) 처리 동의 (필수)"),
    ]
    cy = body + 6
    for key, label in cons:
        checkbox(page, (ML + 8, cy + 2, ML + 17, cy + 11), bool(cs.get(key)))
        text(page, (ML + 22, cy, ML + 320, cy + 13), label, size=8.6)
        cy += 13.6
    text(page, (ML + 330, body + 5, A4W - MR - 6, body + 67),
         "보험금 지급 심사와 보험사고 조사를 위해 위 정보를 처리하며,\n"
         "동의를 거부할 수 있으나 이 경우 청구 처리가 제한될 수 있습니다.",
         size=7.1, color=GREY)

    # 7. 서명
    next_y = body + 17 + 60
    sec += 1
    body = section(page, next_y, "%d. 확인 및 서명" % sec, 17 + 66)
    text(page, (ML + 6, body + 5, A4W - MR - 210, body + 35),
         ("본 법정대리인은 위 기재 내용이 사실과 같으며, 미성년 자녀\n(피보험자)를 대리하여 보험금 청구에 동의함을 확인합니다."
          if minor else
          "본인은 위 기재 내용이 사실과 같으며, 보험금 청구에 필요한\n서류 제출과 정보 처리에 동의함을 확인합니다."),
         size=8.4)
    signer = ("법정대리인(친권자) : %s (%s)" % (_s(claimant.get("name")) or guardian["name"], guardian["relation"])
              if minor else "청구인(서명자) : %s" % _s(claimant.get("name")))
    text(page, (ML + 6, body + 40, A4W - MR - 210, body + 52), signer, size=9)
    text(page, (ML + 6, body + 54, A4W - MR - 210, body + 66), "작성일 : %s" % t.strftime("%Y. %m. %d."), size=9)
    sig_rect = pymupdf.Rect(A4W - MR - 190, body + 8, A4W - MR - 10, body + 60)
    page.draw_rect(sig_rect, color=LINE, width=0.5, fill=(1, 1, 1))
    sig = signature_png(payload)
    try:
        page.insert_image(sig_rect + (3, 3, -3, -3), stream=sig, keep_proportion=True)
    except Exception:
        warnings.append("서명 이미지를 넣지 못했습니다. 서명을 다시 받아 주세요.")
    text(page, (sig_rect.x0 + 4, sig_rect.y1 - 10, sig_rect.x1 - 4, sig_rect.y1 - 1),
         "법정대리인(친권자) 서명 (인)" if minor else "서명 (인)", size=6.8, color=GREY)

    # 꼬리말
    hline(page, ML, A4H - 30, A4W - MR, color=LINE, w=0.5)
    text(page, (ML, A4H - 26, A4W - MR - 120, A4H - 14),
         "본 청구서는 뚜둔랩스 청구서 링크에서 자동 작성되었습니다.", size=7, color=GREY)
    text(page, (ML, A4H - 15, A4W - MR, A4H - 3),
         "보험사 공식 양식이 아니므로 접수 전 담당 설계사 확인이 필요합니다.", size=7, color=GREY)

    doc.set_metadata({"title": "보험금 청구서 - %s" % car_name, "creator": "ddudun claim link"})
    try:
        doc.subset_fonts()          # 한글 폰트 서브셋 임베드(용량 1.7MB → 수십 KB)
    except Exception:
        pass
    doc.save(out_path, garbage=3, deflate=True, clean=True)
    doc.close()


# ────────────────────────────── ① 청구서 (공식 양식) ──────────────────────────────
def _patches():
    try:
        with open(PATCH_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def _profile_for(car):
    prof = _s(car.get("profileFile"))
    if not prof:
        return None, None
    path = os.path.join(PROFILES, prof)
    if not os.path.exists(path):
        return None, None
    with open(path, "r", encoding="utf-8") as f:
        return path, json.load(f)


def _official_values(payload, same_insured):
    """프로필 키 → 값. 없는 키는 None(건드리지 않음)."""
    claimant = payload.get("claimant") or {}
    insured = payload.get("insured") or {}
    ph = payload.get("policyholder") or {}
    ben = payload.get("beneficiary") or {}
    con = payload.get("contract") or {}
    inc = payload.get("incident") or {}
    acc = payload.get("account") or {}
    cs = payload.get("consent") or {}
    minor, guardian = minor_info(payload)
    # 미성년 자녀 청구: 피보험자란은 자녀, 청구인·수익자·연락처·서명은 친권자(법정대리인) 우선
    g_name = guardian["name"] if minor else ""
    g_phone = guardian["phone"] if minor else ""
    g_rrn = guardian["rrn"] if minor else ""
    cl_name = _s(claimant.get("name")) or g_name
    cl_phone = fmt_phone(claimant.get("phone")) or g_phone
    rel_text = "법정대리인" if minor else ("본인" if same_insured else "대리인")
    t = today()
    typ = _s(inc.get("type"))
    typ_map = {"disease": "disease", "injury": "injury", "traffic": "traffic", "other": "other"}
    v = {
        "insuredName": _s(insured.get("name")),
        "claimantName": cl_name,
        "policyholderName": _s(ph.get("name")) or (g_name or _s(insured.get("name"))),
        "noticeName": cl_name,
        "noticeRelationship": rel_text,
        "residentNumber": fmt_rrn(insured.get("rrn")),
        "residentFront": only_digits(insured.get("rrn"))[:6],
        "residentBack": only_digits(insured.get("rrn"))[6:],
        "phone": cl_phone,
        "insuredPhone": fmt_phone(insured.get("phone")) or cl_phone,
        "address": _s(insured.get("address")) or _s(claimant.get("address")),
        "occupation": _s(insured.get("job")),
        "bank": _s(acc.get("bank")),
        "accountNumber": _s(acc.get("number")),
        "accountHolder": _s(acc.get("holder")) or _s(insured.get("name")),
        "incidentType": typ_map.get(typ, ""),
        "incidentDescription": _s(inc.get("description")) or _s(inc.get("diagnosis")),
        "diagnosis": _s(inc.get("diagnosis")),
        "hospital": _s(inc.get("hospital")),
        "incidentLocation": _s(inc.get("place")),
        "incidentDate": _s(inc.get("date")),
        "beneficiaryName": _s(ben.get("name")) or g_name,
        "beneficiaryResidentNumber": fmt_rrn(ben.get("rrn")) or g_rrn,
        "beneficiaryPhone": fmt_phone(ben.get("phone")) or g_phone,
        "company": _s(con.get("product")),
        "claimDate.year": str(t.year), "claimDate.yearShort": str(t.year)[2:],
        "claimDate.month": str(t.month), "claimDate.day": str(t.day),
        "signYear": str(t.year), "signMonth": str(t.month), "signDay": str(t.day),
        "signYearTail": str(t.year)[2:],
        "claimantRelationship": rel_text,
        "relationship": ("legal" if minor else (_s(payload.get("relationship")) or ("self" if same_insured else "agent"))),
        "guardianName": g_name,
        "guardianRelation": guardian["relation"] if minor else "",
        "guardianPhone": g_phone,
        "guardianRrn": g_rrn,
        "claimType.diagnosis": "yes" if _s(inc.get("diagnosis")) else "",
        "claimType.outpatient": "",
        "claimYear": str(t.year), "claimYearFull": str(t.year), "claimYearTail": str(t.year)[2:],
        "claimMonth": str(t.month), "claimDay": str(t.day),
        "consentDate": t.strftime("%Y. %m. %d."),
        "consentDate.year": str(t.year), "consentDate.month": str(t.month), "consentDate.day": str(t.day),
        "consentCollectPersonal": "yes" if cs.get("collect") else "no",
        "consentCollectSensitive": "yes" if cs.get("collect") else "no",
        "consentCollectIdentifier": "yes" if cs.get("unique") else "no",
        "consentLookupPersonal": "yes" if cs.get("collect") else "no",
        "consentLookupSensitive": "yes" if cs.get("collect") else "no",
        "consentLookupIdentifier": "yes" if cs.get("unique") else "no",
        "consentDomesticPersonal": "yes" if cs.get("provide") else "no",
        "consentDomesticSensitive": "yes" if cs.get("provide") else "no",
        "consentDomesticIdentifier": "yes" if cs.get("unique") else "no",
        "consentOverseasPersonal": "no",
        "consentOverseasSensitive": "no",
        "consentProvidePersonal": "yes" if cs.get("provide") else "no",
        "consentProvideSensitive": "yes" if cs.get("provide") else "no",
        "consentProvideIdentifier": "yes" if cs.get("unique") else "no",
        "consentCollect": "yes" if cs.get("collect") else "no",
        "consentLookup": "yes" if cs.get("collect") else "no",
        "consentProvide": "yes" if cs.get("provide") else "no",
        "consentSensitive": "yes" if cs.get("sensitive") else "no",
        "consentIdentifier": "yes" if cs.get("unique") else "no",
        "consentSelfName": _s(claimant.get("name")),
        "autoDebit": "no",
        "claimScope": "all",
        "medicalAid": "no",
        "otherInsurance": "",
    }
    # 신분 확인 (생보사 요구 — 주민등록증·운전면허증·여권 등)
    ident = payload.get("identity") or {}
    itype = _s(ident.get("type"))
    iy, im, iday = _id_parts(ident.get("issueDate"))
    for k in ("idcard", "license", "passport", "alien", "residentReport"):
        v["idType." + k] = "yes" if itype == k else ""
    v["idType"] = itype
    v["idIssueYear"], v["idIssueMonth"], v["idIssueDay"] = iy, im, iday
    v["idIssueDate"] = _kdate(ident.get("issueDate"))
    v["licenseNo"] = _s(ident.get("licenseNo"))
    v["passportNo"] = _s(ident.get("passportNo"))
    v["idIssuer"] = _s(ident.get("issuer"))
    v["idSerial"] = _s(ident.get("serialNo"))
    v["idNumber"] = ("" if itype == "idcard" else
                     (v["passportNo"] if itype == "passport" else
                      (v["idSerial"] if itype in ("alien", "residentReport") else v["licenseNo"])))
    # 외국인등록증 전용 권 (삼성생명 양식)
    v["alienIssueYear"], v["alienIssueMonth"], v["alienIssueDay"] = (iy, im, iday) if itype == "alien" else ("", "", "")
    v["alienNo"] = v["idSerial"] if itype == "alien" else ""
    # 주민번호/연락처/계좌 한 글자씩 칸
    for prefix, val in (("insuredId", only_digits(insured.get("rrn"))),
                        ("policyholderId", only_digits(ph.get("rrn"))),
                        ("payeeId", only_digits(ben.get("rrn")) or (only_digits(g_rrn) if minor else "")),
                        ("beneficiaryId", only_digits(ben.get("rrn")) or (only_digits(g_rrn) if minor else "")),
                        ("phone", only_digits(claimant.get("phone")) or (only_digits(g_phone) if minor else "")),
                        ("insuredPhone", only_digits(insured.get("phone"))),
                        ("beneficiaryPhone", only_digits(ben.get("phone"))),
                        ("incidentDateParts", only_digits(inc.get("date"))),
                        ("bankAccount", only_digits(acc.get("number"))),
                        ("accountNumber", only_digits(acc.get("number"))),
                        ):
        for i, ch in enumerate(val):
            v["%s.digit%d" % (prefix, i)] = ch
    return v


def _sig_for_key(key, payload, same_insured, minor=False):
    cl = _s((payload.get("claimant") or {}).get("name"))
    ins = _s((payload.get("insured") or {}).get("name"))
    if minor:
        # 미성년 자녀 청구 — 서명·확인란은 친권자(법정대리인)가 자녀를 대리해 서명한다
        return True
    if key.endswith("SignatureConfirmed") or key.endswith("ConfirmedSignature"):
        return True
    if key in ("claimantSignature", "consentSelfSignature", "confirmedSignature", "confirmingSignature",
               "explanationConfirmed"):
        return True
    if key in ("insuredConsentSignature", "insuredClaimSignature"):
        return same_insured or (cl and ins and cl == ins)
    if key in ("beneficiaryClaimSignature", "beneficiaryConsentSignature"):
        return same_insured or (cl and ins and cl == ins)
    return False


def build_official_claim(payload, car, out_path, warnings):
    """공식 빈 양식 + 프로필로 작성. 실패하면 ClaimError 로 알리고 호출부가 표준 양식으로 되돌린다."""
    tpl = os.path.join(TEMPLATES, car["id"] + ".pdf")
    ppath, profile = _profile_for(car)
    if not profile:
        raise ClaimError("no_profile", "이 보험사는 공식 양식 좌표 프로필이 없습니다.", 404)
    if not os.path.exists(tpl):
        raise ClaimError("no_template", "공식 빈 양식 PDF 가 없습니다.", 404)

    sha = _s(profile.get("sha256"))
    if sha:
        got = hashlib.sha256(open(tpl, "rb").read()).hexdigest()
        if got != sha:
            raise ClaimError("template_mismatch",
                             "보험사 공식 양식이 개정되었습니다(해시 불일치). 새 양식으로 다시 맞춘 뒤 사용해 주세요.", 409)
    if int(profile.get("pages") or 0) and int(profile.get("pages")) != pymupdf.open(tpl).page_count:
        raise ClaimError("template_mismatch", "공식 양식 쪽수가 프로필과 다릅니다.", 409)

    cs_provide = bool((payload.get("consent") or {}).get("provide"))
    minor, guardian = minor_info(payload)
    same_insured = (not minor) and ((payload.get("insured") or {}).get("sameAsClaimant") or _same(
        (payload.get("claimant") or {}).get("name"), (payload.get("insured") or {}).get("name")))
    vals = _official_values(payload, same_insured)
    sig = signature_png(payload)

    doc = pymupdf.open(tpl)
    patch = (_patches().get(car["id"]) or {})
    rect_patch = patch.get("rects") or {}
    shift = patch.get("shift") or {}
    cover = set(patch.get("cover") or [])
    filled = {"text": 0, "check": 0, "signature": 0}
    skipped = []
    used_pages = set()

    try:
        for slot in profile.get("slots") or []:
            pno = int(slot.get("page") or 1) - 1
            if pno < 0 or pno >= doc.page_count:
                continue
            page = doc[pno]
            if pno not in used_pages:
                page.insert_font(fontname="CKR", fontbuffer=font().buffer)
                used_pages.add(pno)
            r = slot.get("rect")
            if not r:
                continue
            rect = pymupdf.Rect(r)
            if slot["key"] in rect_patch:
                rect = pymupdf.Rect(rect_patch[slot["key"]])
            if slot["key"] in shift:
                d = shift[slot["key"]]
                rect = pymupdf.Rect(rect.x0 + d[0], rect.y0 + d[1], rect.x1 + d[2], rect.y1 + d[3])
            kind = slot.get("kind")
            if kind == "text":
                val = vals.get(slot["key"])
                if val in (None, ""):
                    if slot.get("required"):
                        skipped.append(slot["key"])
                    continue
                if slot["key"] in cover:
                    page.draw_rect(rect, color=None, fill=(1, 1, 1), width=0)
                text(page, rect + (0.6, 0.4, -0.6, -0.4), val, size=8.2, shrink=True)
                filled["text"] += 1
            elif kind == "check":
                want = _s(slot.get("equals"))
                val = _s(vals.get(slot["key"]))
                if not val and re.match(r"^consent[A-Za-z]*Page\d+Item\d+$", slot["key"]):
                    # 페이지별 제3자 제공 동의 항목 — 고객이 제공 동의를 했으면 동의함
                    val = "yes" if cs_provide else "no"
                if not val:
                    if slot.get("required"):
                        skipped.append(slot["key"])
                    continue
                if val == want:
                    checkbox(page, rect, True)
                    filled["check"] += 1
            elif kind == "signature":
                if not _sig_for_key(slot["key"], payload, same_insured, minor):
                    if slot.get("required"):
                        skipped.append(slot["key"])
                    continue
                try:
                    if slot["key"].endswith("Confirmed"):
                        # '서명 확인' 칸 — 서명 이미지 대신 체크 표시
                        checkbox(page, rect, True)
                    else:
                        page.insert_image(rect, stream=sig, keep_proportion=True)
                    filled["signature"] += 1
                except Exception:
                    skipped.append(slot["key"])
        doc.set_metadata({"title": "보험금 청구서", "creator": "ddudun claim link"})
        doc.save(out_path, garbage=3, deflate=True, clean=True)
    finally:
        doc.close()

    if skipped:
        warnings.append("공식 양식에서 자동 입력하지 못한 필수 칸이 %d개 있습니다: %s" % (
            len(skipped), ", ".join(sorted(set(skipped))[:6])))
    if filled["signature"] == 0:
        warnings.append("공식 양식 서명란을 찾지 못했습니다. 서명 후 다시 확인해 주세요.")
    return filled


def build_claim(payload, out_path, warnings):
    car, custom = validate(payload)
    if car and car.get("grade") and template_available(car["id"]):
        try:
            info = build_official_claim(payload, car, out_path, warnings)
            return {"mode": "official", "filled": info,
                    "label": "보험사 공식 양식" if car.get("grade") == "official" else "공식 양식(참고용 사본)"}
        except ClaimError as e:
            if e.code == "template_mismatch":
                warnings.append("공식 양식 대신 표준 양식으로 작성했습니다: " + e.message)
            elif e.code == "no_template":
                warnings.append("공식 빈 양식이 아직 설치되지 않아 표준 양식으로 작성했습니다.")
            else:
                warnings.append("공식 양식 작성 실패로 표준 양식으로 작성했습니다: " + e.message)
        except Exception as e:                     # noqa: BLE001 - 어떤 실패도 표준 양식으로 되돌린다
            warnings.append("공식 양식 작성 중 오류가 있어 표준 양식으로 작성했습니다: %s" % e)
    build_standard_claim(payload, out_path, warnings)
    return {"mode": "standard", "label": "표준 청구서 양식"}


# ────────────────────────────── ② 청구서류 ──────────────────────────────
ALLOWED_IMAGE = ("image/jpeg", "image/jpg", "image/png", "image/webp", "image/heic", "image/heif")


def _normalize_image(data, name):
    from PIL import Image, ImageOps
    try:
        im = Image.open(io.BytesIO(data))
        im = ImageOps.exif_transpose(im)
        if im.mode in ("RGBA", "LA", "P"):
            bg = Image.new("RGB", im.size, (255, 255, 255))
            im = im.convert("RGBA")
            bg.paste(im, mask=im.split()[-1])
            im = bg
        else:
            im = im.convert("RGB")
        # 긴 변 2400px 로 제한(팩스 해상도 충분, 용량 절감)
        if max(im.size) > 2400:
            im.thumbnail((2400, 2400), Image.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, format="JPEG", quality=86, optimize=True)
        return buf.getvalue()
    except Exception as e:
        raise ClaimError("bad_image", "첨부 이미지(%s)를 읽지 못했습니다: %s" % (name, e), 400)


def build_docs(attachments, out_path, warnings, title="청구서류"):
    doc = pymupdf.open()
    if not attachments:
        page = new_page(doc)
        text(page, (ML, 320, A4W - MR, 360), "첨부된 청구서류가 없습니다.", size=15, color=GREY, align=1)
        text(page, (ML, 362, A4W - MR, 390), "진단서·영수증·입퇴원확인서·신분증 등을 첨부하면 이 PDF 에 순서대로 합쳐집니다.",
             size=8.6, color=GREY, align=1)
        warnings.append("첨부 서류가 없어 빈 청구서류 PDF 를 만들었습니다.")
    total_pages = 0
    for idx, att in enumerate(attachments):
        name = _s(att.get("name")) or ("첨부%d" % (idx + 1))
        mime = _s(att.get("mime")).lower()
        raw = _s(att.get("data"))
        if not raw:
            continue
        try:
            data = base64.b64decode(re.sub(r"^data:[^,]*,", "", raw))
        except Exception:
            warnings.append("%s 파일을 읽지 못해 건너뛰었습니다." % name)
            continue
        is_pdf = data[:4] == b"%PDF" or "pdf" in mime
        if is_pdf:
            try:
                src = pymupdf.open(stream=data, filetype="pdf")
            except Exception:
                warnings.append("%s PDF 를 열지 못해 건너뛰었습니다." % name)
                continue
            n = src.page_count
            for pno in range(n):
                page = new_page(doc)
                _docs_caption(page, name, pno + 1, n, idx, len(attachments))
                page.show_pdf_page(pymupdf.Rect(ML, 46, A4W - MR, A4H - 34), src, pno)
                total_pages += 1
            src.close()
        else:
            jpg = _normalize_image(data, name)
            page = new_page(doc)
            _docs_caption(page, name, 1, 1, idx, len(attachments))
            page.insert_image(pymupdf.Rect(ML, 46, A4W - MR, A4H - 34), stream=jpg, keep_proportion=True)
            total_pages += 1
    if not doc.page_count:
        new_page(doc)
    _page_numbers(doc, title)
    doc.set_metadata({"title": title, "creator": "ddudun claim link"})
    try:
        doc.subset_fonts()
    except Exception:
        pass
    doc.save(out_path, garbage=3, deflate=True, clean=True)
    pages = doc.page_count
    doc.close()
    return pages


def _docs_caption(page, name, pno, total, idx, n_att):
    text(page, (ML, 26, A4W - MR - 90, 40), "첨부 %d · %s" % (idx + 1, name), size=8.6, color=ACCENT)
    text(page, (A4W - MR - 80, 26, A4W - MR, 40), "%d / %d" % (pno, total), size=8, color=GREY, align=2)
    hline(page, ML, 42, A4W - MR, color=LINE, w=0.5)


def _page_numbers(doc, title):
    for i, page in enumerate(doc):
        if i == 0:
            page.insert_font(fontname="CKR", fontbuffer=font().buffer)
        text(page, (A4W - MR - 60, A4H - 26, A4W - MR, A4H - 14), "%d / %d" % (i + 1, doc.page_count),
             size=7.4, color=GREY, align=2)
        text(page, (ML, A4H - 26, ML + 300, A4H - 14), title, size=7.4, color=GREY)


def merge(paths, out_path):
    doc = pymupdf.open()
    for p in paths:
        with pymupdf.open(p) as src:
            doc.insert_pdf(src)
    doc.set_metadata({"title": "보험금 청구서 합본", "creator": "ddudun claim link"})
    doc.save(out_path, garbage=3, deflate=True, clean=True)
    n = doc.page_count
    doc.close()
    return n


# ────────────────────────────── 작업(job) ──────────────────────────────
def fresh_job_dir(job_id):
    d = os.path.join(JOBS, job_id)
    os.makedirs(d, exist_ok=True)
    return d


def cleanup_jobs():
    now = time.time()
    try:
        for name in os.listdir(JOBS):
            p = os.path.join(JOBS, name)
            if name == "fax_queue" or not os.path.isdir(p):
                continue
            try:
                if now - os.path.getmtime(p) > JOB_TTL:
                    shutil.rmtree(p, ignore_errors=True)
            except Exception:
                pass
    except FileNotFoundError:
        pass


def describe(path):
    with pymupdf.open(path) as d:
        return {"pages": d.page_count, "bytes": os.path.getsize(path)}


MAX_ATTACH = 20
MAX_TOTAL = 60 * 1024 * 1024


def build(payload, job_id):
    """3종 PDF 생성. 반환값은 파일 정보 dict."""
    warnings = []
    cleanup_jobs()
    atts = payload.get("attachments") or []
    if len(atts) > MAX_ATTACH:
        raise ClaimError("too_many_files", "첨부는 최대 %d개까지 가능합니다." % MAX_ATTACH)
    total = sum(len(_s(a.get("data"))) * 3 // 4 for a in atts)
    if total > MAX_TOTAL:
        raise ClaimError("too_large", "첨부 용량이 너무 큽니다(최대 60MB). 나눠서 보내 주세요.")

    d = fresh_job_dir(job_id)
    claim_p = os.path.join(d, "claim.pdf")
    docs_p = os.path.join(d, "docs.pdf")
    comb_p = os.path.join(d, "combined.pdf")

    mode = build_claim(payload, claim_p, warnings)
    build_docs(atts, docs_p, warnings)
    merge([claim_p, docs_p], comb_p)

    car, custom = validate(payload)
    meta = {
        "job": job_id,
        "created": _dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "carrier": car["id"] if car else "custom",
        "carrierName": car["name"] if car else custom,
        "claimant": mask_name((payload.get("claimant") or {}).get("name")),
        "minorClaim": bool(minor_info(payload)[0]),
        "guardian": mask_name(minor_info(payload)[1]["name"]) if minor_info(payload)[0] else "",
        "mode": mode["mode"],
        "claim": describe(claim_p),
        "docs": describe(docs_p),
        "combined": describe(comb_p),
        "warnings": warnings,
    }
    with open(os.path.join(d, "meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    # 알림용 원본 이름은 작업 폴더 안에만 둔다(파일은 24시간 뒤 정리, git 제외)
    try:
        who = {
            "claimant": _s((payload.get("claimant") or {}).get("name")),
            "guardian": _s((minor_info(payload)[1] or {}).get("name")) if minor_info(payload)[0] else "",
            "minor": bool(minor_info(payload)[0]),
            "carrierName": meta["carrierName"],
        }
        with open(os.path.join(d, "who.json"), "w", encoding="utf-8") as f:
            json.dump(who, f, ensure_ascii=False)
    except Exception:
        pass
    return meta


KINDS = {"claim": "claim.pdf", "docs": "docs.pdf", "combined": "combined.pdf"}


def job_file(job_id, kind):
    name = KINDS.get(kind)
    if not name:
        raise ClaimError("bad_kind", "PDF 종류가 올바르지 않습니다.")
    p = os.path.join(JOBS, re.sub(r"[^A-Za-z0-9_-]", "", job_id or ""), name)
    if not os.path.exists(p):
        raise ClaimError("not_found", "PDF 가 없거나 보관 기간(24시간)이 지났습니다.", 404)
    return p


def job_private(job_id):
    """작업 폴더의 who.json(원본 이름 — 알림 마스킹에만 사용)을 읽는다."""
    p = os.path.join(JOBS, re.sub(r"[^A-Za-z0-9_-]", "", job_id or ""), "who.json")
    try:
        with open(p, "r", encoding="utf-8") as f:
            return json.load(f) or {}
    except Exception:
        return {}


def job_meta(job_id):
    p = os.path.join(JOBS, re.sub(r"[^A-Za-z0-9_-]", "", job_id or ""), "meta.json")
    if not os.path.exists(p):
        return None
    try:
        with open(p, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None


# ────────────────────────────── ④ 팩스 ──────────────────────────────
PAGE_COST = 76          # 하나팩스 지능망 76원/장 (2026-11 기준)


def fax_prepare(job_id, kind, to, from_name, from_number, memo, mode=None, confirm_live=False, carrier_id=""):
    """팩스 전송 '전 점검'만 한다(번호·보험사·파일 확인). 실제 전송은 fax_execute.

    비동기 큐(claim_routes)가 접수 전에 이 함수로 검증해 고객 화면에 바로 오류를 돌려준다.
    반환은 {"file": <PDF 경로>, "prep": <전송 정보 dict>}.
    """
    if kind not in KINDS:
        kind = "combined"
    path = job_file(job_id, kind)
    info = describe(path)
    car = carrier(carrier_id) if carrier_id else None
    if car is None:
        car = carrier((job_meta(job_id) or {}).get("carrier") or "")
    to_d = only_digits(to)
    if car and car.get("virtualFaxRequired") and not to_d:
        raise ClaimError("virtual_fax_required",
                         "%s은(는) 고객센터·앱에서 1회용 가상팩스번호를 발급받아 입력해야 팩스 청구가 됩니다. "
                         "발급받은 번호를 입력해 주세요." % car["name"])
    if len(to_d) < 9 or len(to_d) > 12:   # 0504-1234-5678(12자리) 가상팩스까지 허용
        raise ClaimError("bad_fax_number", "수신 팩스번호를 확인해 주세요.")
    mode = (mode or os.environ.get("CLAIM_FAX_MODE") or "dry_run").strip()
    if mode not in ("dry_run", "queue", "live"):
        mode = "dry_run"
    cost = info["pages"] * PAGE_COST
    out = {
        "ok": True,
        "job": job_id, "kind": kind, "pages": info["pages"], "bytes": info["bytes"],
        "to": to_d, "fromName": _s(from_name), "fromNumber": _s(from_number),
        "memo": _s(memo), "estimate": cost, "mode": mode,
        "carrier": car["id"] if car else "",
        "carrierName": car["name"] if car else "",
        "virtualFax": bool(car and car.get("virtualFaxRequired")),
        "sentAt": _dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    }
    ref = only_digits((car or {}).get("fax") or "")
    if ref and to_d == ref and (car or {}).get("virtualFaxRequired"):
        out["warning"] = ("%s은(는) 가상팩스 발급 보험사입니다. 입력한 번호는 표에 있는 참고 대표번호와 같습니다 — "
                          "접수 여부를 고객센터에 확인하세요.") % car["name"]
    return {"file": path, "prep": out, "confirm_live": bool(confirm_live)}


def fax_execute(prepared, confirm_live=None):
    """fax_prepare 로 만든 작업을 실제로 보낸다(dry_run / queue / live). 반환은 기존 fax_send 와 같은 dict."""
    path = prepared["file"]
    out = dict(prepared.get("prep") or {})
    job_id = out.get("job")
    kind = out.get("kind")
    to_d = out.get("to")
    mode = out.get("mode") or "dry_run"
    cost = out.get("estimate") or 0
    if confirm_live is None:
        confirm_live = bool(prepared.get("confirm_live"))
    if mode == "dry_run":
        out["status"] = "dry_run"
        out["message"] = "연습 모드입니다. 실제 전송·과금은 되지 않았습니다(예상 %d원)." % cost
        return out
    if mode == "queue":
        os.makedirs(FAX_QUEUE, exist_ok=True)
        qid = "%s_%s" % (job_id, secrets_hex(4))
        item = dict(out)
        item.update({"id": qid, "file": path, "status": "queued"})
        with open(os.path.join(FAX_QUEUE, qid + ".json"), "w", encoding="utf-8") as f:
            json.dump(item, f, ensure_ascii=False, indent=1)
        out["status"] = "queued"
        out["queueId"] = qid
        out["message"] = "하나팩스 전송 대기열에 넣었습니다. 노트북 전송기가 순서대로 보냅니다."
        return out
    # live
    if not confirm_live:
        raise ClaimError("live_not_confirmed", "실제 전송은 확인 후에만 가능합니다(과금 %d원)." % cost, 409)
    sender = os.path.join(BASE, "hanafax_send.py")
    if not os.path.exists(sender):
        raise ClaimError("live_not_ready", "실전송 모듈(hanafax_send.py)이 없습니다.", 503)
    cmd = [os.environ.get("PYTHON", "python"), sender, "--file", path, "--to", to_d,
           "--from-name", _s(out.get("fromName")), "--from-number", only_digits(out.get("fromNumber")),
           "--memo", _s(out.get("memo"))[:40]]
    if confirm_live:
        cmd.append("--confirm")
    try:
        r = subprocess.run(cmd, capture_output=True, timeout=180)
    except subprocess.TimeoutExpired:
        raise ClaimError("fax_timeout", "하나팩스 응답이 없습니다(3분 초과). 전송 여부를 하나팩스에서 확인해 주세요.", 504)
    raw = (r.stdout or b"").decode("utf-8", "replace")
    try:
        res = json.loads(raw.strip().splitlines()[-1])
    except Exception:
        res = {"ok": r.returncode == 0, "raw": raw[-400:]}
    # 전송기 결과를 그대로 믿지 않는다 — 'preview'(전송 버튼 안 누름)·'unknown'(결과 못 읽음)은 실패로 둔다
    rs = str(res.get("status") or "")
    if res.get("ok") and rs == "sent":
        out["status"] = "sent"
    elif rs == "preview":
        out["status"] = "failed"
        res["message"] = "전송 버튼까지 누르지 못했습니다(미리보기 상태)."
    elif rs == "unknown":
        out["status"] = "failed"
    else:
        out["status"] = "failed"
    out["result"] = res
    out["message"] = res.get("message") or ("전송 요청 완료" if out["status"] == "sent" else "전송 실패")
    return out


def fax_send(job_id, kind, to, from_name, from_number, memo, mode=None, confirm_live=False, carrier_id=""):
    """동기 팩스 전송(기존 호출부 호환). 검증 → 실행."""
    prepared = fax_prepare(job_id, kind, to, from_name, from_number, memo, mode=mode,
                           confirm_live=confirm_live, carrier_id=carrier_id)
    return fax_execute(prepared, confirm_live=confirm_live)


def secrets_hex(nbytes):
    import secrets
    return secrets.token_hex(nbytes)
