# 结构化数据说明（提交 / 代码量 / GitHub / 测试部署）

> 工程组导出的结构化数据，供展示组查数或二次整理；只列事实与口径，不做表达建议。
> 12-01 补：提交数等几项的最新值见 `00` §5.3（全引用 150 / origin/main 149，e2e 139 / 1）；本目录的 CSV/JSON 没有重新导出，仍是下面这个时间的快照。
> 生成时间：2026-11-30 22:40；仓库快照：`origin/main` = `43016f5`（worktree 同一提交）。
> 生成脚本：`E:\走软小组\_handoff\wip-20261130\build-git-data.py`（本机工具，不随素材交付）。

---

## 1. 文件清单

| 文件 | 内容 | 行/条 |
|---|---|---|
| `commits.csv` | 全部提交（全引用）：hash / 日期 / 作者 / 标题 / 改动文件数 / +行 / −行 | 146 条 |
| `commits-by-day.csv` | 按天汇总：日期 / 提交数 / +行 / −行 | 11 天 |
| `authors.csv` | 按作者汇总：作者 / 提交数 / +行 / −行 | 6 人 |
| `prs.csv` | PR 清单：编号 / 日期 / 合并或 squash 提交 / 分支 / 标题 | 34 条 |
| `github.json` | 仓库与 refs 概况：origin/main、本地 main、worktree HEAD、提交数、PR 数、作者、跟踪文件、首末日期、origin/main 增删行 | 1 份 |
| `code-size.json` | 产品源码行数：文件数、总行数、按目录、按扩展名、Top15 大文件；仓库跟踪文件数与 top 目录 | 1 份 |
| `test-deploy.json` | e2e 106/0、check:api 149/0、部署 95 文件、线上 URL | 1 份 |
| `ai-coauthors.json` | 提交里的 `Co-Authored-By` 统计（AI 协作痕迹） | 1 份 |

> CSV 为 UTF-8 with BOM（Excel 直接打开中文不乱码）。

---

## 2. 关键数字（先看这里）

| 指标 | 数值 | 口径 |
|---|---|---|
| 提交 | **146**（全引用）/ **145**（origin/main） | `git rev-list --all --count` / `git rev-list --count origin/main` |
| 提交日期 | 2026-11-20 → 2026-11-30，11 个有提交日，峰值 11-24 28 条 | `commits-by-day.csv` |
| 作者 | naruto7 122 / Confused-Tree 11 / Sh1yuhang2008 7 / huangtlstar 3 / ltn5801 2 / FANTH0M6 1 | `authors.csv`（全引用） |
| PR | **34**（merge 26 + squash；编号到 #39，#6/7/9/12/13 无记录） | `prs.csv` |
| 增删行 | **+130,945 / −12,898**（origin/main，全仓 numstat） | `github.json` |
| 仓库跟踪文件 | **891**（`people/` 856；`docs/` 24；根 5；`AIfeedback/` 4；`.github/` 2） | `git ls-tree -r origin/main` |
| 产品源码 | **138 文件 / 20,438 行**（`.js/.vue/.mjs/.css/.html`；排除 node_modules/dist/.data/.e2e/.deploy） | `code-size.json` |
| 源码分布 | src 16,277 / scripts 1,542 / cloudfunctions 1,310 / server 1,122 / public 133 / 根 54 行 | `code-size.json` |
| e2e | **106 项通过 / 0 项不通过**（11-30 03:53） | `.e2e/e2e-1130e.log` |
| 接口自检 | **149 项通过 / 0 项不通过**（11-30 复跑） | `scripts/check-api.mjs` |
| 部署 | **95 个文件**（11-30 04:04） | `.e2e/deploy-web-1130b.log` |
| 线上 | `https://sure-fish-d0gpj5x9pb635dbb5-1539820249.tcloudbaseapp.com/` | 部署日志 |
| AI 协作痕迹 | ClawsGO Science Agent 88 条、Claude Opus 5.5 5 条（Co-Authored-By） | `ai-coauthors.json` |

---

## 3. 口径与坑（复跑前先看）

1. **本地 `main` 不是最新**：本地 `main` = `377e78d`（11-27），`origin/main` = `43016f5`（11-30）；最新代码在 worktree 分支 `feature/tingjian-yiwan-zimu-naruto7`。数提交请用 `--all` 或 `origin/main`，不要用 `git log main`。
2. **146 vs 145**：146 是「全引用」（含只在 worktree 分支、未进 origin/main 的 1 条）；origin/main 是 145。
3. **产品源码 ≠ 仓库全部文件**：仓库 891 个跟踪文件里，`people/` 占 856（个人原型、素材、旧文档），产品代码在 `people/naruto7/tingjian/`，按源码扩展名统计是 138 文件 / 20,438 行；`package-lock.json`、`public/data/*.json`、图片/音频不计入源码行数。
4. **日志编码**：`.e2e/*.log` 是控制台重定向的 GBK 字节，直接用 UTF-8 读会乱码；本说明里的数字按末行数字解析（e2e 末行「106 项通过，0 项不通过」；部署末行「95 个文件」）。
5. **e2e / check:api 依赖本机环境**：check:api 会尝试发 QQ 邮件，可能以非 0 退出（本次 149 项通过 / 0 不通过是跑通的）；答辩前建议复跑一次。
6. **AI 作者**：提交作者是 GitHub 账号；Co-Authored-By 是 AI 协作痕迹（88+5 条），不等于「AI 独立提交」。
7. **PR 空号**：#6/7/9/12/13 没有合并记录，所以编号到 39 但只有 34 条。

---

## 4. 复跑命令

```powershell
$repo = "E:\走软小组\_repo-team-web"

# 提交数
git -C $repo rev-list --all --count
git -C $repo rev-list --count origin/main

# 按天提交
git -C $repo log --all --date=short --pretty=format:"%ad %h %an %s"

# 作者统计
git -C $repo log --all --format="%an" | Group-Object | Sort-Object Count -Descending

# 增删行（全仓，origin/main）
git -C $repo log origin/main --pretty=format: --numstat

# 跟踪文件数
git -C $repo ls-tree -r --name-only origin/main | Measure-Object -Line

# 产品源码行数（PowerShell，排除 node_modules/dist 等）
$p = "E:\走软小组\_repo-team-web\.claude\worktrees\tingjian-yiwan\people\naruto7\tingjian"
Get-ChildItem $p -Recurse -File -Include *.js,*.vue,*.mjs,*.css,*.html |
  Where-Object { $_.FullName -notmatch 'node_modules|\\dist\\|\\.data\\|\\.e2e\\|\\.deploy\\' } |
  Get-Content | Measure-Object -Line

# 测试与部署（工作目录在 tingjian）
$env:TEMP = "E:\走软小组\_handoff\tmp"   # 沙箱下 Temp 不可写时
node scripts/check-api.mjs
node scripts/e2e.mjs
```

> 一键重生成 CSV/JSON：`python E:\走软小组\_handoff\wip-20261130\build-git-data.py`（需要本机 Python + git 仓库）。

---

## 5. 与 GitHub 页面的对应

- 仓库：`https://github.com/soft-web-buaa/team-web`（公开）
- 提交历史 / PR 列表 / Contributors / Insights 与本地 `origin/main` 对应；本地 `github.json` 里的 `origin_main` 即 GitHub main 当前提交（`43016f5`）。
- `prs.csv` 的 `hash` 是合并/squash 提交的短 hash，可在 GitHub 上反查；`branch` 是 merge 提交里的源分支（squash 条目没有 branch 字段）。
- Contributors 页的提交数可能与本表略有差异（GitHub 按邮箱归并作者），以 `authors.csv` 的 `%an` 口径为准，并在材料里注明。

---

*工程组整理，2026-11-30；数字口径如有更新，以本文件 §2 与 `数据/` 下 CSV/JSON 为准。*
