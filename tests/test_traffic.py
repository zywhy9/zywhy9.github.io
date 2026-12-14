import datetime
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from scripts.traffic import aggregate, carry_forward, reuse_published


class TrafficTest(unittest.TestCase):
    def counts(self, rows):
        posts = {"sample": ("Sample", {"index.html", "zh.html", "interview.html"}),
                 "new": ("Another post", {"index.html"})}
        return aggregate(rows, posts, datetime.date(2023, 11, 1), datetime.date(2026, 12, 13))

    def test_aliases_and_exclusions(self):
        views = self.counts([
            ("/post/sample", "CA", 1, 1), ("/en/post/sample/", "CA", 2, 2),
            ("/zh/blog/sample/", "CA", 3, 3), ("/blog/sample/index.html", "CA", 4, 3),
            ("/blog/sample/zh.html", "CA", 5, 3), ("/blog/sample/interview.html", "CA", 6, 4),
            ("/blog/", "CA", 8, 4), ("/blog/sample/404.html", "CA", 7, 3),
            ("/blog/sample/123456/", "CA", 6, 4), ("/blog/not-listed/", "CA", 5, 4),
        ])
        self.assertEqual(views["views"], 47)
        self.assertEqual(views["posts"]["sample"]["views"], 21)
        self.assertEqual(views["posts"]["sample"]["regions"], {"CA": 21})
        self.assertNotIn("new", views["posts"])

    def test_zero_views_stay_hidden_until_the_first_view(self):
        rows = [("/blog/sample/", "CA", 8, 5), ("/blog/new/", "CA", 0, 0)]
        self.assertNotIn("new", self.counts(rows)["posts"])
        rows.append(("/blog/new/", "CA", 1, 1))
        self.assertEqual(self.counts(rows)["posts"]["new"], {"title": "Another post", "views": 1, "regions": {}})

    def test_small_groups_and_unknown_locations_only_contribute_to_totals(self):
        views = self.counts([
            ("/blog/sample/", "GB", 3, 2), ("/blog/sample/index.html", "GB", 4, 2),
            ("/blog/sample/", "FR", 4, 4), ("/blog/sample/", "(not set)", 7, 5),
            ("/", "GB", 8, 5), ("/blog/sample/", "SG", 5, 3),
        ])
        self.assertEqual(views["views"], 31)
        self.assertEqual(views["regions"], {"GB": 15, "SG": 5})
        self.assertEqual(views["posts"]["sample"]["views"], 23)
        self.assertEqual(views["posts"]["sample"]["regions"], {"SG": 5})

    def test_empty_report_does_not_replace_the_live_site(self):
        with self.assertRaises(ValueError):
            self.counts([])

    def test_content_push_keeps_dates_and_uses_current_listing(self):
        snapshot = self.counts([("/blog/sample/", "CA", 12, 5)])
        snapshot["through"] = "2024-01-01"
        snapshot["posts"]["sample"]["other"] = "ignore"
        posts = {"sample": ("Updated", {"index.html"}), "unreported": ("Just posted", {"index.html"})}
        result = carry_forward(snapshot, posts)
        self.assertEqual(result["through"], "2024-01-01")
        self.assertEqual(result["posts"], {
            "sample": {"title": "Updated", "views": 12, "regions": {"CA": 12}}})
        snapshot["regions"]["GB"] = 2
        with self.assertRaises(ValueError):
            carry_forward(snapshot, posts)

    def test_site_unreachable_keeps_dated_snapshot_without_calling_ga4(self):
        snapshot = self.counts([("/blog/sample/", "CA", 12, 5)])
        snapshot["through"] = "2024-01-01"
        with TemporaryDirectory() as folder:
            path = Path(folder) / "stats.json"
            path.write_text(json.dumps(snapshot), encoding="utf-8")
            with patch("scripts.traffic.OUTPUT", path), \
                    patch("scripts.traffic.published_posts", return_value={"sample": ("Test", {"index.html"})}), \
                    patch("scripts.traffic.urlopen", side_effect=TimeoutError) as fetch, \
                    patch("scripts.traffic.report") as report, patch("builtins.print"):
                reuse_published()
                report.assert_not_called()
                fetch.assert_called_once()
            saved = json.loads(path.read_text(encoding="utf-8"))
            self.assertEqual((saved["through"], saved["views"]), ("2024-01-01", 12))
