from pathlib import Path

from app.common.errors import BusinessError
from app.modules.region.schemas import RegionList, RegionOption


def _load() -> dict[str | None, dict[str, str]]:
    children: dict[str | None, dict[str, str]] = {}
    for line in Path(__file__).with_name("regions.tsv").read_text(encoding="utf-8").splitlines():
        parent, code, name = line.split("\t")
        children.setdefault(None if parent == "-" else parent, {})[code] = name
    return children


_children = _load()


def options(parent: str | None) -> RegionList:
    return RegionList(
        items=[
            RegionOption(code=code, name=name, has_children=code in _children)
            for code, name in _children.get(parent, {}).items()
        ]
    )


def validate(country: str | None, province: str | None, city: str | None) -> None:
    parent = None
    for level, code in enumerate((country, province, city)):
        if code is not None and (
            (level > 0 and parent is None) or code not in _children.get(parent, {})
        ):
            raise BusinessError(422, "12001", "所在地区与上级地区不匹配，请重新选择。")
        parent = code
