#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 source/安全体验馆题目.xlsx 转成 js/questions.js

该表没有表头行，按列位置读取：
 0 题目编号  1 馆别  2 展区  3 知识点  4 题型  5 难度  6 适用学段
 7 题干  8 选项A  9 选项B  10 选项C  11 选项D
 12 正确答案  13 正确答案内容  14 答案解析  15 答案落点（展项）

抽题规则：12 个展区里随机抽 10 个，每个展区各出 1 题（每馆最多 1 题，2 个展区不出）。

用法：
  python3 scripts/build_bank.py
改题：编辑 xlsx 后重跑本脚本，再提交推送。
"""
import collections
import json
import pathlib

import openpyxl

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "source" / "安全体验馆题目.xlsx"
OUT = ROOT / "js" / "questions.js"

HALL = "公共安全体验馆"

# 每次抽题总数 & 每题分值（10 题 × 10 分 = 满分 100）
TEST_SIZE = 10
PER_SCORE = 10

# 列位置（0 起）
COL = {
    "id": 0, "hall": 1, "zone": 2, "topic": 3, "type": 4, "diff": 5, "stage": 6,
    "q": 7, "A": 8, "B": 9, "C": 10, "D": 11, "ans": 12, "ansText": 13, "exp": 14, "point": 15,
}
LETTER = {"A": 0, "B": 1, "C": 2, "D": 3}


def cell(v):
    return "" if v is None else str(v).strip()


def main():
    wb = openpyxl.load_workbook(SRC)
    ws = wb.active

    bank = collections.OrderedDict()
    order = []
    problems = []
    n = 0

    for lineno, row in enumerate(ws.iter_rows(values_only=True), start=1):
        if not row or not cell(row[0]):
            continue
        if cell(row[0]) == "题目编号":  # 万一以后加了表头
            continue
        n += 1
        g = lambda k: cell(row[COL[k]]) if COL[k] < len(row) else ""
        qid, zone, qtype = g("id"), g("zone"), g("type")
        opts = [g(k) for k in ("A", "B", "C", "D")]
        while opts and not opts[-1]:
            opts.pop()

        ans_letter = g("ans").upper()
        ans_text = g("ansText")
        if ans_letter not in LETTER or LETTER[ans_letter] >= len(opts):
            problems.append(f"第{lineno}行 {qid}：正确答案「{ans_letter}」不合法")
            continue
        if opts[LETTER[ans_letter]] != ans_text:
            problems.append(f"第{lineno}行 {qid}：正确答案内容「{ans_text}」与选项{ans_letter}「{opts[LETTER[ans_letter]]}」不一致")
            continue
        if not g("q"):
            problems.append(f"第{lineno}行 {qid}：题干为空")
            continue
        if qtype == "判断" and len(opts) != 2:
            problems.append(f"第{lineno}行 {qid}：判断题应有 2 个选项，实际 {len(opts)} 个")
            continue
        if not zone:
            problems.append(f"第{lineno}行 {qid}：展区为空")
            continue

        bank.setdefault(zone, [])
        if zone not in order:
            order.append(zone)
        bank[zone].append({
            "id": qid,
            "zone": zone,
            "type": qtype,
            "diff": g("diff"),
            "stage": g("stage"),
            "topic": g("topic"),
            "q": g("q"),
            "opts": opts,
            "ans": LETTER[ans_letter],
            "exp": g("exp"),
            "point": g("point"),
        })

    if problems:
        print("发现 %d 个问题：" % len(problems))
        for p in problems[:30]:
            print("  -", p)
        raise SystemExit(1)

    # 规则是「随机抽 TEST_SIZE 个展区、每区 1 题」→ 展区数不能少于抽题数，每个展区至少 1 题
    if len(order) < TEST_SIZE:
        raise SystemExit(f"题库只有 {len(order)} 个展区，不够抽 {TEST_SIZE} 个不同展区各 1 题")
    empty = [z for z in order if not bank[z]]
    if empty:
        raise SystemExit("以下展区没有题：" + "、".join(empty))

    meta = {
        "hall": HALL,
        "testSize": TEST_SIZE,
        "perScore": PER_SCORE,
        "zones": [{"name": z, "count": len(bank[z])} for z in order],
    }
    payload = "window.QUIZ_DATA = " + json.dumps({"meta": meta, "bank": bank}, ensure_ascii=False, indent=1) + ";\n"
    OUT.write_text(payload, encoding="utf-8")

    total = sum(len(v) for v in bank.values())
    print(f"已写入 {OUT}（{len(payload.encode('utf-8')) // 1024} KB）")
    print(f"总题数 {total}，展区 {len(order)} 个，每次抽 {TEST_SIZE} 个展区 × 每区 1 题（{len(order) - TEST_SIZE} 个展区不出），每题 {PER_SCORE} 分")
    for z in order:
        print(f"  {z:<8} {len(bank[z]):>3} 题")
    print("难度分布:", dict(collections.Counter(q["diff"] for v in bank.values() for q in v)))


if __name__ == "__main__":
    main()
