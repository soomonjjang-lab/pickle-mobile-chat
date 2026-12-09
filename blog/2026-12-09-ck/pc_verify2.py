# -*- coding: utf-8 -*-
"""게시본 검증(브라우저 불필요): 모바일 게시본 HTML을 직접 받아 원고와 대조한다.
사용: python pc_verify2.py <logNo>   (C:\\Temp\\article.py 기준)
"""
import json, re, sys, urllib.request

LOGN = sys.argv[1] if len(sys.argv) > 1 else ""
sys.path.insert(0, r"C:\Temp")
import article

UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 "
      "(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
URL = "https://m.blog.naver.com/aokaij/" + LOGN

req = urllib.request.Request(URL, headers={"User-Agent": UA})
h = urllib.request.urlopen(req, timeout=60).read().decode("utf-8", "replace")

R = {"url": URL, "htmllen": len(h)}
paras = re.findall(r'<p class="se-text-paragraph[^"]*"[^>]*>(.*?)</p>', h, re.S)
uesc = lambda s: re.sub(r"\\u([0-9a-fA-F]{4})", lambda m: chr(int(m.group(1), 16)), s)
strip = lambda s: re.sub(r"<[^>]+>", "", s).replace("\u200b", "").replace("\xa0", " ").strip()
texts = [strip(p) for p in paras]
flat = re.sub(r"\s+", " ", " ".join(texts))

TEXTS = [v for k, v in article.ITEMS if k != "img"]
HEADS = [v.strip() for k, v in article.ITEMS if k == "h"]
miss = [t[:20] for t in TEXTS if re.sub(r"\s+", " ", t.replace("\n", " ")).strip() not in flat]
R["texts"] = len(TEXTS)
R["paras"] = len(texts)
R["missing"] = miss
R["title_ok"] = article.TITLE in h
bold = [strip(p) for p in paras if "<b" in p or "<strong" in p]
R["bold_count"] = len(bold)
R["bold_not_heading"] = [t[:20] for t in bold if t not in HEADS]
R["heading_not_bold"] = [t[:20] for t in HEADS if t not in bold]
R["images"] = len(re.findall(r'class="se-component se-image[^"]*"', h))
R["links"] = sorted(set(l for l in re.findall(r'<a[^>]*href="(https?://[^"]+)"', h)))
m = re.search(r'gsTagName = "([^"]*)"', h)
R["tags"] = [uesc(t) for t in (m.group(1).split(",") if m else []) if t]
m = re.search(r'gsCategoryName = "([^"]*)"', h)
R["category"] = uesc(m.group(1)) if m else ""
print("VERIFY_JSON " + json.dumps(R, ensure_ascii=True))
