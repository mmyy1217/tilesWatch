#!/usr/bin/env python3
"""Bundle trusted local HTML/CSS/JS into a self-contained, offline page."""

import argparse
import html
from pathlib import Path
import re


def build(fragment: Path, styles: list[Path], scripts: list[Path], title: str, lang: str) -> str:
    body = fragment.read_text(encoding="utf-8")
    if re.search(r"<!doctype\b|<(?:html|head|body)(?:\s|>)", body, re.I):
        raise ValueError("Input must be an HTML fragment, not a complete document")
    css = "\n".join(path.read_text(encoding="utf-8") for path in styles)
    if re.search(r"</style\b", css, re.I):
        raise ValueError("A stylesheet contains a closing style tag")
    code = []
    for path in scripts:
        source = path.read_text(encoding="utf-8")
        if re.search(r"</script\b", source, re.I):
            raise ValueError(f"Escape literal closing script tags in {path}")
        code.append(f"<script>\n{source}\n</script>")
    policy = (
        "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
        "img-src data:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'"
    )
    return (
        f'<!doctype html>\n<html lang="{html.escape(lang, quote=True)}">\n<head>\n'
        '<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n'
        f'<meta http-equiv="Content-Security-Policy" content="{html.escape(policy, quote=True)}">\n'
        f"<title>{html.escape(title)}</title>\n<style>\n{css}\n</style>\n</head>\n<body>\n"
        + body + "\n" + "\n".join(code) + "\n</body>\n</html>\n"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("fragment", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--style", type=Path, action="append", default=[], help="Local CSS file; repeatable")
    parser.add_argument("--script", type=Path, action="append", default=[], help="Local JS file; repeatable, runs after the fragment in argument order")
    parser.add_argument("--title", default="tilesWatch")
    parser.add_argument("--lang", default="zh-CN")
    parser.add_argument("--force", action="store_true", help="Replace the exact output file if it exists")
    args = parser.parse_args()
    inputs = [args.fragment, *args.style, *args.script]
    if args.output.is_symlink():
        parser.error("Refusing a symlink output; select the intended regular file explicitly")
    if args.output.resolve() in [path.resolve() for path in inputs]:
        parser.error("Output must not overwrite an input")
    if args.output.exists() and not args.force:
        parser.error("Output exists; select another path or explicitly pass --force")
    try:
        page = build(args.fragment, args.style, args.script, args.title, args.lang)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        with args.output.open("w" if args.force else "x", encoding="utf-8") as destination:
            destination.write(page)
    except (OSError, ValueError) as error:
        parser.exit(1, f"build_html: {error}\n")
    print(args.output)


if __name__ == "__main__":
    main()
