"""只读计算当前仓库三组提交的下一个编号。规则见根目录 AGENTS.md。"""

import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
START = "2026-12-14T00:00:00+08:00"
TITLE = re.compile(r"^(taro|tutu|66)-([0-9]{4})(?:\s|$)")


def git(*args: str) -> str:
    return subprocess.check_output(
        ["git", *args], cwd=ROOT, encoding="utf-8", errors="replace"
    )


def main() -> None:
    if git("rev-parse", "--is-shallow-repository").strip() == "true":
        raise SystemExit("当前为浅克隆，查号前需补全提交历史。")

    highest = {"taro": -1, "tutu": -1, "66": -1}
    titles = git("log", "--all", f"--since-as-filter={START}", "--format=%s")
    for title in titles.splitlines():
        if match := TITLE.match(title):
            prefix, number = match.groups()
            highest[prefix] = max(highest[prefix], int(number))

    for prefix, number in highest.items():
        if number == 9999:
            print(f"{prefix} 四位序号已用尽，不能归零复用")
        else:
            print(f"{prefix}-{number + 1:04d}")


if __name__ == "__main__":
    main()
