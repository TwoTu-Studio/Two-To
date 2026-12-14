# Git 提交规范

提交由模型代办时，模型负责检查改动、选择前缀、计算编号和填写标题。用户无需手动查号。

## 按改动选择前缀

标题使用 `前缀-四位序号 中文摘要`，编号和摘要之间留一个半角空格。下表仅演示格式。

| 改动范围 | 前缀 | 标题示例 |
| --- | --- | --- |
| 前端代码及配套测试 | `taro` | `taro-0000 初始化前端工程` |
| 后端代码及配套测试 | `tutu` | `tutu-0000 初始化后端工程` |
| 文档、协作规则、部署配置、公共脚本等 | `66` | `66-0000 补充协作规范` |

先用 `git status --short --branch` 和 `git diff --cached` 核对提交范围。能独立验证的前后端改动分别提交，必须一起提交时按主要改动归类。只提交本次任务涉及的内容。

## 每次提交前自动查号

以北京时间 2026 年 12 月 14 日 00:00 为固定起点，按 Git 提交时间（committer date）筛选。保留此前的提交，排除它们的编号。三组各自从 `0000` 开始，随后依次为 `0001`、`0002`。一次提交只影响对应的组，换分支不重置。

1. 有远端时先执行 `git fetch --all` 更新引用。若无法同步，明确告知用户编号仅依据本地可见历史。浅克隆应先补全历史，避免误判为首次提交。
2. 在仓库内运行下方命令。它只统计起点以来所有可见分支的提交。每组若尚无记录则返回 `0000`，否则返回该组最大序号加一。
3. 用本次改动对应的编号生成标题。多次提交逐次重算，尤其是多个模型同时工作时。查号不会预留编号，发现冲突先刷新历史再重算。查号失败时先排查原因，禁止猜号或从头计数。

```sh
python3 - <<'PY'
import re
import subprocess

def git(*args):
    return subprocess.check_output(["git", *args], encoding="utf-8", errors="replace")

if git("rev-parse", "--is-shallow-repository").strip() == "true":
    raise SystemExit("当前为浅克隆，请先补全提交历史")

start = "2026-12-14T00:00:00+08:00"
highest = {"taro": -1, "tutu": -1, "66": -1}
for title in git("log", "--all", f"--since-as-filter={start}", "--format=%s").splitlines():
    match = re.match(r"^(taro|tutu|66)-([0-9]{4})(?:\s|$)", title)
    if match:
        prefix, number = match.groups()
        highest[prefix] = max(highest[prefix], int(number))

for prefix, number in highest.items():
    if number == 9999:
        print(f"{prefix} 四位序号已用尽，不能归零复用")
    else:
        print(f"{prefix}-{number + 1:04d}")
PY
```

新建提交后用 `git log -1 --format=%s` 核对实际标题。提交失败或取消时不消耗编号，无需在文件中记录最新值。
