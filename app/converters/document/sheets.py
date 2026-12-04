from __future__ import annotations

import csv
import datetime as dt
import html as html_lib
import json
import re
import xml.etree.ElementTree as ET

from defusedxml.ElementTree import ParseError as SafeParseError
from defusedxml.ElementTree import fromstring as safe_fromstring
from pathlib import Path
from typing import Any, Iterable

from ..base import ConversionError
from .markup import read_text

Table = list[list[Any]]


def read_workbook(path: Path) -> list[tuple[str, Table]]:
    from python_calamine import CalamineWorkbook

    try:
        wb = CalamineWorkbook.from_path(str(path))
    except Exception as exc:
        raise ConversionError("This spreadsheet could not be read.") from exc
    sheets: list[tuple[str, Table]] = []
    for name in wb.sheet_names:
        rows = wb.get_sheet_by_name(name).to_python(skip_empty_area=True)
        sheets.append((name, rows))
    return sheets


def read_csv(path: Path) -> Table:
    text = read_text(path)
    sample = text[:64_000]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
    except csv.Error:
        dialect = csv.excel
    return [row for row in csv.reader(text.splitlines(), dialect)]


def read_json_records(path: Path) -> Table:
    try:
        data = json.loads(read_text(path))
    except json.JSONDecodeError as exc:
        raise ConversionError(f"Invalid JSON at line {exc.lineno}.") from exc
    if isinstance(data, dict):
        # {"items": [...]} is the most common wrapper shape
        lists = [v for v in data.values() if isinstance(v, list)]
        data = lists[0] if len(lists) == 1 else [data]
    if not isinstance(data, list):
        data = [data]
    rows = [_flatten(r) if isinstance(r, dict) else {"value": r} for r in data]
    headers = list(dict.fromkeys(k for r in rows for k in r))
    return [headers, *[[r.get(h, "") for h in headers] for r in rows]]


def _flatten(obj: dict[str, Any], prefix: str = "") -> dict[str, Any]:
    flat: dict[str, Any] = {}
    for k, v in obj.items():
        key = f"{prefix}{k}"
        if isinstance(v, dict):
            flat.update(_flatten(v, f"{key}."))
        elif isinstance(v, list):
            flat[key] = json.dumps(v, ensure_ascii=False)
        else:
            flat[key] = v
    return flat


def _cell(v: Any) -> Any:
    if isinstance(v, (dt.datetime, dt.date, dt.time)):
        return v.isoformat()
    if isinstance(v, dt.timedelta):
        return str(v)
    if isinstance(v, float) and v.is_integer():
        return int(v)
    return v


def _str(v: Any) -> str:
    v = _cell(v)
    return "" if v is None else str(v)


def write_csv(table: Table, out: Path, delimiter: str = ",") -> None:
    with out.open("w", newline="", encoding="utf-8") as fh:
        csv.writer(fh, delimiter=delimiter).writerows([[_str(c) for c in r] for r in table])


_NUMBER = re.compile(r"^-?(0|[1-9]\d{0,15})(\.\d+)?$")


def infer(v: Any) -> Any:
    """Typed value for untyped text cells; leading-zero codes stay strings."""
    if not isinstance(v, str):
        return _cell(v)
    if _NUMBER.match(v):
        return float(v) if "." in v else int(v)
    lowered = v.lower()
    if lowered in ("true", "false"):
        return lowered == "true"
    return v if v != "" else None


def write_json(table: Table, out: Path, typed: bool = False) -> None:
    if not table:
        out.write_text("[]", encoding="utf-8")
        return
    conv = infer if typed else _cell
    headers = [_str(h) or f"column_{i + 1}" for i, h in enumerate(table[0])]
    records = [{h: conv(r[i]) if i < len(r) else None for i, h in enumerate(headers)} for r in table[1:]]
    out.write_text(json.dumps(records, ensure_ascii=False, indent=2), encoding="utf-8")


def write_xml(table: Table, out: Path) -> None:
    root = ET.Element("rows")
    headers = [_xml_tag(_str(h), i) for i, h in enumerate(table[0])] if table else []
    for r in table[1:]:
        row = ET.SubElement(root, "row")
        for i, h in enumerate(headers):
            ET.SubElement(row, h).text = _str(r[i]) if i < len(r) else ""
    ET.indent(root)
    ET.ElementTree(root).write(out, encoding="utf-8", xml_declaration=True)


def _xml_tag(name: str, i: int) -> str:
    tag = "".join(c if c.isalnum() or c in "_-." else "_" for c in name) or f"column_{i + 1}"
    return tag if tag[0].isalpha() or tag[0] == "_" else f"_{tag}"


def write_xlsx(sheets: Iterable[tuple[str, Table]], out: Path) -> None:
    import xlsxwriter

    wb = xlsxwriter.Workbook(str(out), {"constant_memory": True, "strings_to_numbers": False})
    bold = wb.add_format({"bold": True, "bg_color": "#F1F1F3", "border": 1})
    for name, table in sheets:
        ws = wb.add_worksheet(name[:31] or None)
        widths: dict[int, int] = {}
        for r_i, row in enumerate(table):
            for c_i, v in enumerate(row):
                v = _cell(v)
                widths[c_i] = max(widths.get(c_i, 0), min(60, len(_str(v))))
                if r_i == 0:
                    ws.write(r_i, c_i, v, bold)
                else:
                    ws.write(r_i, c_i, v)
        for c_i, w in widths.items():
            ws.set_column(c_i, c_i, max(8, w + 2))
        if table:
            ws.freeze_panes(1, 0)
            ws.autofilter(0, 0, max(0, len(table) - 1), max(0, len(table[0]) - 1))
    wb.close()


def tables_to_html(sheets: Iterable[tuple[str, Table]]) -> str:
    parts: list[str] = []
    for name, table in sheets:
        parts.append(f"<h2>{html_lib.escape(name)}</h2>")
        if not table:
            parts.append("<p><em>Empty sheet</em></p>")
            continue
        parts.append("<table><thead><tr>")
        parts.extend(f"<th>{html_lib.escape(_str(h))}</th>" for h in table[0])
        parts.append("</tr></thead><tbody>")
        for row in table[1:]:
            parts.append("<tr>" + "".join(f"<td>{html_lib.escape(_str(c))}</td>" for c in row) + "</tr>")
        parts.append("</tbody></table>")
    return "".join(parts)


def tables_to_markdown(sheets: Iterable[tuple[str, Table]]) -> str:
    out: list[str] = []
    for name, table in sheets:
        out.append(f"## {name}\n")
        if not table:
            continue
        width = max(len(r) for r in table)
        esc = lambda v: _str(v).replace("|", "\\|").replace("\n", " ")  # noqa: E731
        norm = [[esc(r[i]) if i < len(r) else "" for i in range(width)] for r in table]
        out.append("| " + " | ".join(norm[0]) + " |")
        out.append("|" + "---|" * width)
        out.extend("| " + " | ".join(r) + " |" for r in norm[1:])
        out.append("")
    return "\n".join(out)


def xml_to_table(path: Path) -> Table:
    try:
        root = safe_fromstring(read_text(path))
    except (SafeParseError, ValueError) as exc:
        raise ConversionError("Invalid XML.") from exc
    records = [
        {**child.attrib, **{g.tag: (g.text or "").strip() for g in child}} or {child.tag: (child.text or "").strip()}
        for child in root
    ]
    headers = list(dict.fromkeys(k for r in records for k in r))
    return [headers, *[[r.get(h, "") for h in headers] for r in records]]


def xml_to_json(path: Path, out: Path) -> None:
    def walk(el: ET.Element) -> Any:
        children = list(el)
        if not children and not el.attrib:
            return (el.text or "").strip()
        node: dict[str, Any] = {f"@{k}": v for k, v in el.attrib.items()}
        for child in children:
            value = walk(child)
            if child.tag in node:
                if not isinstance(node[child.tag], list):
                    node[child.tag] = [node[child.tag]]
                node[child.tag].append(value)
            else:
                node[child.tag] = value
        text = (el.text or "").strip()
        if text:
            node["#text"] = text
        return node

    try:
        root = safe_fromstring(read_text(path))
    except (SafeParseError, ValueError) as exc:
        raise ConversionError("Invalid XML.") from exc
    out.write_text(json.dumps({root.tag: walk(root)}, ensure_ascii=False, indent=2), encoding="utf-8")


def json_to_xml(path: Path, out: Path) -> None:
    def build(parent: ET.Element, key: str, value: Any) -> None:
        tag = _xml_tag(key, 0)
        if isinstance(value, list):
            for item in value:
                build(parent, key, item)
            return
        el = ET.SubElement(parent, tag)
        if isinstance(value, dict):
            for k, v in value.items():
                if k.startswith("@"):
                    el.set(_xml_tag(k[1:], 0), _str(v))
                elif k == "#text":
                    el.text = _str(v)
                else:
                    build(el, k, v)
        else:
            el.text = _str(value)

    try:
        data = json.loads(read_text(path))
    except json.JSONDecodeError as exc:
        raise ConversionError(f"Invalid JSON at line {exc.lineno}.") from exc
    if isinstance(data, dict) and len(data) == 1 and isinstance(next(iter(data.values())), dict):
        key, value = next(iter(data.items()))
        holder = ET.Element("tmp")
        build(holder, key, value)
        root = holder[0]
    else:
        root = ET.Element("root")
        if isinstance(data, list):
            for item in data:
                build(root, "item", item)
        elif isinstance(data, dict):
            for k, v in data.items():
                build(root, k, v)
        else:
            root.text = _str(data)
    ET.indent(root)
    ET.ElementTree(root).write(out, encoding="utf-8", xml_declaration=True)
