import datetime
import unittest

from scripts.traffic import aggregate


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
        self.assertEqual(views["posts"]["new"]["views"], 0)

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
