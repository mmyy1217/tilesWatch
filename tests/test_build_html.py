import importlib.util
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "skills/tiles-watch/scripts/build_html.py"
SPEC = importlib.util.spec_from_file_location("build_html", SCRIPT)
BUILDER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(BUILDER)


class BuilderTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="tileswatch-builder-")
        self.addCleanup(self.temporary.cleanup)
        self.folder = Path(self.temporary.name)
        self.fragment = self.folder / "view.html"
        self.fragment.write_text('<main id="test">Example</main>', encoding="utf-8")
        self.css = self.folder / "style.css"
        self.css.write_text("main { color: currentColor; }", encoding="utf-8")
        self.js = self.folder / "model.js"
        self.js.write_text("globalThis.model = {answer: 42};", encoding="utf-8")

    def run_cli(self, *args):
        return subprocess.run([sys.executable, str(SCRIPT), *map(str, args)], capture_output=True, text=True)

    def test_inlines_local_assets_after_fragment_and_escapes_metadata(self):
        page = BUILDER.build(self.fragment, [self.css], [self.js], 'A < B & "C"', "en")
        self.assertIn("A &lt; B &amp; &quot;C&quot;", page)
        self.assertIn(self.css.read_text(), page)
        self.assertGreater(page.index("globalThis.model"), page.index('<main id="test">'))
        self.assertIn("connect-src &#x27;none&#x27;", page)
        self.assertNotIn("src=", page)

    def test_script_order_is_preserved(self):
        second = self.folder / "view.js"
        second.write_text("globalThis.render(model.answer);", encoding="utf-8")
        page = BUILDER.build(self.fragment, [], [self.js, second], "Test", "en")
        self.assertLess(page.index("globalThis.model"), page.index("globalThis.render"))

    def test_refuses_complete_document_and_tag_breakouts(self):
        self.fragment.write_text("<!doctype html><html></html>", encoding="utf-8")
        with self.assertRaises(ValueError):
            BUILDER.build(self.fragment, [], [], "Test", "en")
        self.fragment.write_text("<main>ok</main>", encoding="utf-8")
        self.js.write_text('const value = "</script>";', encoding="utf-8")
        with self.assertRaises(ValueError):
            BUILDER.build(self.fragment, [], [self.js], "Test", "en")

    def test_requires_explicit_overwrite(self):
        output = self.folder / "page.html"
        output.write_text("keep", encoding="utf-8")
        result = self.run_cli(self.fragment, output)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(output.read_text(), "keep")
        self.assertEqual(self.run_cli(self.fragment, output, "--force").returncode, 0)
        self.assertIn("<main", output.read_text())

    def test_never_overwrites_an_input_or_symlink(self):
        self.assertNotEqual(self.run_cli(self.fragment, self.fragment, "--force").returncode, 0)
        target = self.folder / "target.html"
        target.write_text("keep", encoding="utf-8")
        link = self.folder / "link.html"
        link.symlink_to(target)
        self.assertNotEqual(self.run_cli(self.fragment, link, "--force").returncode, 0)
        self.assertEqual(target.read_text(), "keep")

    def test_missing_input_has_actionable_error(self):
        result = self.run_cli(self.folder / "absent.html", self.folder / "page.html")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("build_html:", result.stderr)
        self.assertFalse((self.folder / "page.html").exists())


if __name__ == "__main__":
    unittest.main()
