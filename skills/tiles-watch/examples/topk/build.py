#!/usr/bin/env python3
"""Rebuild the standalone TopK page from bundled, frozen source snapshots."""

import argparse
import html
import json
from pathlib import Path


def render(directory: Path) -> str:
    manifest = json.loads((directory / "source-manifest.json").read_text(encoding="utf-8"))
    source = (directory / "template.html").read_text(encoding="utf-8")
    replacements = {
        "/* EXPLORER_CSS */": (directory / "explorer.css").read_text(encoding="utf-8"),
        "/* MODEL_JS */": (directory / "timeline-model.js").read_text(encoding="utf-8"),
        "/* CONTROLLER_JS */": (directory / "timeline-controller.js").read_text(encoding="utf-8"),
        "/* EXPLORER_JS */": (directory / "explorer.js").read_text(encoding="utf-8"),
        "/* SOURCE_SNAPSHOTS */": json.dumps(manifest["snapshots"], ensure_ascii=False).replace("</", "<\\/"),
        "<!-- SOURCE_NOTICE -->": '<details class="source-license"><summary>源码出处与许可</summary><pre>' + html.escape((directory / "NOTICE.txt").read_text(encoding="utf-8")) + "</pre></details>",
    }
    for marker, value in replacements.items():
        if source.count(marker) != 1:
            raise ValueError(f"Expected exactly one template marker: {marker}")
        source = source.replace(marker, value)
    return source


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, help="Exact output HTML path")
    parser.add_argument("--check", action="store_true", help="Check that bundled index.html matches maintained sources without writing")
    parser.add_argument("--force", action="store_true", help="Replace the explicitly selected output")
    args = parser.parse_args()
    directory = Path(__file__).resolve().parent
    if args.check and args.output:
        parser.error("Choose either --check or --output")
    if not args.check and not args.output:
        parser.error("Supply --output PATH or --check")
    try:
        page = render(directory)
        if args.check:
            if (directory / "index.html").read_text(encoding="utf-8") != page:
                parser.exit(1, "Bundled index.html is stale; rebuild it from the maintained sources\n")
            print("TopK standalone page matches maintained sources")
            return
        inputs = [directory / name for name in ["template.html", "explorer.css", "timeline-model.js", "timeline-controller.js", "explorer.js", "source-manifest.json", "NOTICE.txt", "build.py"]]
        if args.output.is_symlink() or args.output.resolve() in [path.resolve() for path in inputs]:
            parser.error("Output must be a regular file distinct from maintained inputs")
        if args.output.exists() and not args.force:
            parser.error("Output exists; select another path or explicitly pass --force")
        args.output.parent.mkdir(parents=True, exist_ok=True)
        with args.output.open("w" if args.force else "x", encoding="utf-8") as destination:
            destination.write(page)
        print(args.output)
    except (OSError, ValueError) as error:
        parser.exit(1, f"topk build: {error}\n")


if __name__ == "__main__":
    main()
