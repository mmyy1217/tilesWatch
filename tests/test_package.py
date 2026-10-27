import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
SKILL = ROOT / "skills/tiles-watch"


class PackageTests(unittest.TestCase):
    def test_entrypoint_links_resolve_inside_installable_skill(self):
        text = (SKILL / "SKILL.md").read_text(encoding="utf-8")
        self.assertIn("name: tiles-watch", text)
        for target in re.findall(r"\]\(([^)]+)\)", text):
            if "://" in target:
                continue
            resolved = (SKILL / target.split("#")[0]).resolve()
            self.assertTrue(resolved.is_file(), target)
            self.assertTrue(resolved.is_relative_to(SKILL.resolve()), target)

    def test_installed_skill_alone_can_build_its_example(self):
        with tempfile.TemporaryDirectory(prefix="tileswatch-install-") as folder:
            install = Path(folder) / "tiles-watch"
            shutil.copytree(SKILL, install, ignore=shutil.ignore_patterns("__pycache__"))
            example = install / "examples/fp4-transpose"
            output = Path(folder) / "example.html"
            result = subprocess.run([
                sys.executable, str(install / "scripts/build_html.py"), str(example / "view.html"), str(output),
                "--style", str(install / "assets/base.css"),
                "--script", str(example / "model.js"), "--script", str(example / "view.js"),
            ], capture_output=True, text=True, cwd=folder)
            self.assertEqual(result.returncode, 0, result.stderr)
            page = output.read_text(encoding="utf-8")
            self.assertIn("FP4TransposeModel", page)
            self.assertIn("Permission is hereby granted", page)
            self.assertIn("Copyright (c) Tile-AI.", page)
            self.assertNotIn("/home/", page)
            self.assertNotIn("window.openai", page)
            self.assertNotRegex(page, r'<script[^>]+src=|<link[^>]+rel=["\']stylesheet')

    def test_fixed_source_reference_and_license_are_bundled(self):
        example = SKILL / "examples/fp4-transpose"
        reference = json.loads((example / "source-reference.json").read_text(encoding="utf-8"))
        self.assertRegex(reference["commit"], r"^[0-9a-f]{40}$")
        self.assertIn(reference["commit"], reference["url"])
        self.assertTrue((example / reference["license_notice"]).resolve().is_file())
        self.assertEqual(len(reference["lines"]), 74)
        self.assertIn("kSimtVFLanes = 128", reference["lines"]["599"])

    def test_dependency_lock_matches_development_manifest(self):
        package = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
        lock = json.loads((ROOT / "package-lock.json").read_text(encoding="utf-8"))
        self.assertTrue(package["private"])
        self.assertEqual(package["devDependencies"], lock["packages"][""]["devDependencies"])
        self.assertEqual(package["devDependencies"]["playwright"], lock["packages"]["node_modules/playwright"]["version"])
        self.assertEqual(package["engines"], lock["packages"][""]["engines"])
        self.assertEqual(package["engines"]["node"], lock["packages"]["node_modules/playwright"]["engines"]["node"])


if __name__ == "__main__":
    unittest.main()
