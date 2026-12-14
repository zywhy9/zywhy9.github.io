import io
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from scripts.traffic import carry_forward, refresh, reuse_published


class TrafficTest(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "stats.json"
        self.snapshot = {
            "since": "2023-11-01", "through": "2024-01-01",
            "views": 12, "regions": {"CA": 12},
            "posts": {"sample": {"title": "Old", "views": 12, "regions": {"CA": 12}}},
        }
        self.original = json.dumps(self.snapshot)
        self.path.write_text(self.original, encoding="utf-8")
        self.posts = {"sample": ("Updated", {"index.html"}), "unreported": ("New", {"index.html"})}
        self.enterContext(patch("scripts.traffic.OUTPUT", self.path))
        self.enterContext(patch("scripts.traffic.published_posts", return_value=self.posts))
        self.fetch = self.enterContext(patch("scripts.traffic.urlopen"))
        self.enterContext(patch.dict(os.environ, {"GA4_SCRIPT_DEPLOYMENT": "example", "GA4_SCRIPT_KEY": "a"*64}))
        self.enterContext(patch("builtins.print"))

    def test_content_push_preserves_dates_and_uses_current_listing(self):
        self.snapshot["posts"]["sample"]["other"] = "ignore"
        result = carry_forward(self.snapshot, self.posts)
        self.assertEqual(result["through"], "2024-01-01")
        self.assertEqual(result["posts"], {
            "sample": {"title": "Updated", "views": 12, "regions": {"CA": 12}}})
        self.snapshot["regions"]["GB"] = 2
        with self.assertRaises(ValueError):
            carry_forward(self.snapshot, self.posts)

    def test_site_unreachable_keeps_dated_snapshot_without_calling_ga4(self):
        self.fetch.side_effect = TimeoutError
        reuse_published()
        self.fetch.assert_called_once_with("https://zywhy9.github.io/assets/traffic/stats.json", timeout=15)
        saved = json.loads(self.path.read_text(encoding="utf-8"))
        self.assertEqual((saved["through"], saved["views"]), ("2024-01-01", 12))

    def test_report_only_publishes_expected_fields(self):
        self.snapshot.update(through="2024-01-02", private="ignore")
        self.fetch.return_value = io.BytesIO(json.dumps(self.snapshot).encode())
        refresh()
        request = self.fetch.call_args.args[0]
        self.assertEqual(request.get_method(), "POST")
        self.assertEqual(request.full_url, "https://script.google.com/macros/s/example/exec")
        self.assertEqual(json.loads(request.data), {
            "key": "a"*64, "posts": {"sample": ["index.html"], "unreported": ["index.html"]}})
        saved = self.path.read_text(encoding="utf-8")
        self.assertNotIn("a"*64, saved)
        self.assertNotIn("private", saved)
        self.assertEqual(json.loads(saved)["through"], "2024-01-02")

    def test_rejected_incomplete_or_older_reports_do_not_replace_counts(self):
        for reply in [{"error": "denied"}, {**self.snapshot, "posts": {}},
                      {**self.snapshot, "through": "2023-12-10"},
                      {**self.snapshot, "since": "2024-01-01"}]:
            self.fetch.return_value = io.BytesIO(json.dumps(reply).encode())
            with self.assertRaises(ValueError):
                refresh()
            self.assertEqual(self.path.read_text(encoding="utf-8"), self.original)

    def test_non_json_response_keeps_the_existing_file(self):
        self.fetch.return_value = io.BytesIO(b"<html>sign in</html>")
        with self.assertRaises(RuntimeError):
            refresh()
        self.assertEqual(self.path.read_text(encoding="utf-8"), self.original)
