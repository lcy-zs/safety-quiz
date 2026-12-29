# 公共安全体验馆 · 扫码答题

线上地址：**https://lcy-zs.github.io/safety-quiz/**

一个展区一个二维码，扫哪个码答哪个展区的题：纯静态页面，无后端，随机抽题，答完出分。

## 二维码怎么用

- 每个展区独立网址：`https://lcy-zs.github.io/safety-quiz/?z=<slug>`
- 每个展区一个二维码（`qrcodes/<slug>.png`），打印总览页：`qrcodes/二维码总览.html`
- 综合码 `?z=quanbu`：从 12 个展区 208 题里混抽 10 题

| 展区 | 题库 | 网址参数 | 二维码文件 |
| --- | --- | --- | --- |
| 模拟水炮灭火 | 18 | `shuipao` | `qrcodes/shuipao.png` |
| 用电安全 | 18 | `yongdian` | `qrcodes/yongdian.png` |
| 交通安全 | 18 | `jiaotong` | `qrcodes/jiaotong.png` |
| 国防科普 | 14 | `guofang` | `qrcodes/guofang.png` |
| 电信诈骗 | 16 | `zhapian` | `qrcodes/zhapian.png` |
| 生命健康 | 20 | `shengming` | `qrcodes/shengming.png` |
| 燃气安全 | 16 | `ranqi` | `qrcodes/ranqi.png` |
| 防溺水 | 16 | `nishui` | `qrcodes/nishui.png` |
| 烟雾模拟 | 16 | `yanwu` | `qrcodes/yanwu.png` |
| 消防安全 | 20 | `xiaofang` | `qrcodes/xiaofang.png` |
| 自然灾害 | 18 | `zaihai` | `qrcodes/zaihai.png` |
| 校园安全 | 18 | `xiaoyuan` | `qrcodes/xiaoyuan.png` |
| 综合挑战 | 208 | `quanbu` | `qrcodes/quanbu.png` |

不扫码直接打开首页，会列出全部展区，点哪个答哪个。

## 答题规则

| 项目 | 规则 |
| --- | --- |
| 抽题 | 扫展区码 → 从**该展区题库**随机抽 10 题；扫综合码 → 从全部 208 题随机抽 10 题 |
| 选项 | 选项顺序每次打乱（判断题的「正确 / 错误」不打乱） |
| 分值 | 每题 10 分，满分 100 分 |
| 时长 | 不限时 |
| 次数 | **每个展区各 1 次**（提交后该展区锁定，其他展区仍可答） |
| 中断 | 进度实时保存，中途退出再进接着答（同一台设备） |

评分等级：

| 分数 | 等级 |
| --- | --- |
| 90 ~ 100 | 安全小卫士 |
| 75 ~ 89 | 安全达人 |
| 60 ~ 74 | 安全新兵 |
| 0 ~ 59 | 安全预备队 |

成绩页：分数圆环、答对/答错/用时、综合模式下的分展区得分条，以及「答题回顾」（全部 / 只看错题），每题给出你的答案、正确答案、解析、对应展项。

## 关于「每个展区一次」

纯静态页面没有后端，记录存在浏览器 `localStorage` 里（键名 `anquan_quiz_v1_<slug>`，每个展区一个键）：

- 同一浏览器同一展区提交后刷新 / 关掉重进都是成绩页 ✅
- 换手机、换浏览器、清缓存、无痕模式可以再答 ⚠️（静态页面的硬限制）
- **工作人员重置**：在展区网址后加 `&reset=1`（如 `...?z=xiaofang&reset=1`）清该展区记录；直接访问 `.../?reset=1` 清空本机全部展区记录

## 改题 / 加题

1. 编辑 `source/安全体验馆题目.xlsx`（该表**没有表头行**，按列位置读：
   题目编号、馆别、展区、知识点、题型、难度、适用学段、题干、选项A~D、正确答案、正确答案内容、答案解析、答案落点（展项））
2. 重新生成题库：`python3 scripts/build_bank.py`
   - 自动校验：答案字母合法、正确答案内容与选项一致、判断题 2 个选项、每个展区 ≥10 题、每题 slug 都在
   - 新增展区要在 `scripts/build_bank.py` 的 `SLUG` 表里补一个网址参数
3. 重新生成二维码：`python3 scripts/make_qr.py`
4. 提交推送：`git add -A && git commit -m "更新题库" && git push`
5. 把 `index.html` 里 `?v=20261229a` 改成新日期（三处），避免手机拿到旧缓存

## 文件说明

```
index.html            首页（选展区）/ 展区开始页 / 答题页 / 成绩页 + 提交确认弹窗
css/style.css         暖色深色主题（移动端优先）
js/questions.js       自动生成的题库（按 12 个展区分组，勿手改）
js/app.js             网址参数、抽题、评分、分展区存档、答题回顾
source/安全体验馆题目.xlsx   题库原表
scripts/build_bank.py xlsx → questions.js 生成与校验
scripts/make_qr.py    生成每个展区二维码 + 可打印总览页
qrcodes/              每个展区二维码 PNG + 二维码总览.html
```

## 部署

GitHub Pages，仓库 `lcy-zs/safety-quiz` 的 `main` 分支根目录，推上去自动发布。
