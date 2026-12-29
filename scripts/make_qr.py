#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""为每个展区生成一个二维码，并输出可打印的总览页（A4）。

用法：
  python3 scripts/make_qr.py                        # 用默认线上地址
  python3 scripts/make_qr.py https://xxx/yyy/       # 换地址（本地测试用）

输出：
  qrcodes/<slug>.png         每个展区一张（含 quanbu 综合）
  qrcodes/二维码总览.html      A4 可打印总览（每格名称 + 二维码 + 网址）
"""
import html
import json
import pathlib
import sys

import segno

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "qrcodes"
DEFAULT_BASE = "https://lcy-zs.github.io/safety-quiz/"
DARK = "#1a1112"


def load_meta():
    txt = (ROOT / "js" / "questions.js").read_text(encoding="utf-8")
    data = json.loads(txt.split("window.QUIZ_DATA = ", 1)[1].rstrip().rstrip(";"))
    return data["meta"]


def main():
    base = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_BASE
    if not base.endswith("/"):
        base += "/"
    meta = load_meta()

    items = [{"name": meta["allName"], "slug": meta["allSlug"], "count": None, "all": True}]
    for z in meta["zones"]:
        items.append({"name": z["name"], "slug": z["slug"], "count": z["count"], "all": False})

    OUT.mkdir(exist_ok=True)
    cards = []
    for it in items:
        url = base + "?z=" + it["slug"]
        qr = segno.make(url, error="m")
        qr.save(OUT / (it["slug"] + ".png"), scale=14, border=4, dark=DARK, light="#ffffff")
        sub = ("全部 %d 题 · 12 个展区混抽" % sum(z["count"] for z in meta["zones"])) if it["all"] else ("%d 题 · 随机抽 %d" % (it["count"], meta["testSize"]))
        cards.append(
            '<div class="card%s"><div class="nm">%s</div><img src="%s.png" alt="%s">'
            '<div class="sub">%s</div><div class="url">%s</div></div>'
            % (" all" if it["all"] else "", html.escape(it["name"]), it["slug"], html.escape(it["name"]), sub, html.escape(url))
        )

    page = """<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<title>公共安全体验馆 · 扫码答题二维码（打印用）</title>
<style>
  @page{size:A4;margin:12mm}
  *{box-sizing:border-box}
  body{margin:0;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#1a1112;background:#fff}
  h1{font-size:20px;margin:0 0 4px}
  .tip{font-size:12px;color:#6b5f5c;margin:0 0 14px}
  .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
  .card{border:1px solid #d9cfca;border-radius:8px;padding:10px 8px 8px;text-align:center;break-inside:avoid;page-break-inside:avoid}
  .card.all{border-color:#e0703a}
  .nm{font-size:15px;font-weight:700;margin-bottom:6px}
  .card img{width:100%%;max-width:150px;height:auto;display:block;margin:0 auto}
  .sub{font-size:10.5px;color:#6b5f5c;margin-top:5px}
  .url{font-size:8.5px;color:#9a8d88;margin-top:2px;word-break:break-all}
  @media print{.card{border-color:#bbb}}
</style>
</head>
<body>
<h1>公共安全体验馆 · 扫码答题</h1>
<p class="tip">每个展区一个二维码，扫哪个展区的码就答哪个展区的题（每次随机抽 10 题、每题 10 分、满分 100、不限时）。综合码从 12 个展区 208 题里混抽。打印后把对应的二维码贴在展项旁边即可。</p>
<div class="grid">
%s
</div>
</body>
</html>
""" % "\n".join(cards)
    (OUT / "二维码总览.html").write_text(page, encoding="utf-8")

    print("已生成 %d 个二维码 → %s" % (len(items), OUT))
    for it in items:
        print("  %-10s %s?z=%s" % (it["name"], base, it["slug"]))


if __name__ == "__main__":
    main()
