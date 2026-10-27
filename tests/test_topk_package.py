import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
EXAMPLE = ROOT / "skills/tiles-watch/examples/topk"
SPEC = importlib.util.spec_from_file_location("topk_build", EXAMPLE / "build.py")
BUILDER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(BUILDER)


class TopKPackageTests(unittest.TestCase):
    def test_bundled_page_matches_maintained_components(self):
        page = BUILDER.render(EXAMPLE)
        self.assertEqual(page, (EXAMPLE / "index.html").read_text(encoding="utf-8"))
        for name in ["timeline-model.js", "timeline-controller.js", "explorer.js", "explorer.css"]:
            self.assertIn((EXAMPLE / name).read_text(encoding="utf-8"), page)
        self.assertIn("Copyright (c) 2025 DeepSeek", page)
        self.assertIn("Copyright (c) Tile-AI.", page)
        self.assertNotIn("/home/", page)
        self.assertNotIn("window.openai", page)

    def test_source_manifest_carries_snapshot_and_original_page_identity(self):
        manifest = json.loads((EXAMPLE / "source-manifest.json").read_text(encoding="utf-8"))
        self.assertRegex(manifest["tilelang_ref"], r"^[0-9a-f]{40}$")
        self.assertRegex(manifest["imported_html_sha256"], r"^[0-9a-f]{64}$")
        self.assertEqual(manifest["provenance"]["kind"], "local-git-snapshot")
        self.assertEqual(len(manifest["snapshots"]), 12)
        for snapshot in manifest["snapshots"].values():
            self.assertRegex(snapshot["sha256"], r"^[0-9a-f]{64}$")
            self.assertEqual([line["number"] for line in snapshot["lines"]], list(range(snapshot["start"], snapshot["end"] + 1)))

    def test_example_builds_without_any_source_checkout(self):
        with tempfile.TemporaryDirectory(prefix="tileswatch-topk-") as folder:
            install = Path(folder) / "topk"
            shutil.copytree(EXAMPLE, install, ignore=shutil.ignore_patterns("__pycache__"))
            output = Path(folder) / "standalone.html"
            result = subprocess.run([sys.executable, str(install / "build.py"), "--output", str(output)], cwd=folder, text=True, capture_output=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(output.read_text(encoding="utf-8"), BUILDER.render(EXAMPLE))
            check = subprocess.run([sys.executable, str(install / "build.py"), "--check"], text=True, capture_output=True)
            self.assertEqual(check.returncode, 0, check.stderr)


if __name__ == "__main__":
    unittest.main()
