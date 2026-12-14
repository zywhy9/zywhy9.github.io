"""Build the public visitor map and post counts from the site's GA4 property."""

from collections import Counter, defaultdict
from datetime import datetime, timedelta
from html import unescape
import json
import os
from pathlib import Path
import re
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo


HOST = "zywhy9.github.io"
SITE = Path("_site")
OUTPUT = SITE / "assets/traffic/stats.json"
ARTICLE = re.compile(r"/(?:(?:en|zh)/)?(?:blog|post)/([a-z0-9-]+)(?:/([\w-]+\.html)?)?")


def report(dimensions, metrics, **options):
    prop = os.environ["GA4_PROPERTY_ID"]
    if not prop.isdigit():
        raise ValueError("A numeric GA4 property ID is required")
    body = {
        "dimensions": [{"name": name} for name in dimensions],
        "metrics": [{"name": name} for name in metrics],
        "dateRanges": [{"startDate": "2021-01-01", "endDate": "yesterday"}],
        "dimensionFilter": {"filter": {
            "fieldName": "hostName",
            "stringFilter": {"matchType": "EXACT", "value": HOST},
        }},
        **options,
    }
    req = Request(
        f"https://analyticsdata.googleapis.com/v1beta/properties/{prop}:runReport",
        data=json.dumps(body).encode(),
        headers={"Authorization": "Bearer " + os.environ["GA4_ACCESS_TOKEN"],
                 "Content-Type": "application/json"},
    )
    with urlopen(req, timeout=75) as response:
        result = json.load(response)
    if not result.get("rows") or result.get("metadata", {}).get("dataLossFromOtherRow"):
        raise ValueError("GA4 returned an empty or incomplete report")
    return result


def published_posts():
    """Use the built listing so drafts and unrelated page paths are never published."""
    listings = json.loads((SITE / "listings.json").read_text(encoding="utf-8"))
    listing = next(item for item in listings if item["listing"] == "/blog/index.html")
    posts = {}
    for path in listing["items"]:
        slug = ARTICLE.fullmatch(path)[1]
        folder = SITE / "blog" / slug
        html = (folder / "index.html").read_text(encoding="utf-8")
        title = unescape(re.search(r"<title>(.+?)</title>", html, re.S)[1])
        versions = {f.name for f in folder.glob("*.html")}
        posts[slug] = (title.removesuffix(" – Yiran Wang"), versions)
    return posts


class Counts:
    def __init__(self):
        self.total = 0
        self.regions = Counter()
        self.eligible = set()

    def add(self, region, views, active_users):
        self.total += views
        if not re.fullmatch("[A-Z]{2}", region) or region == "ZZ":
            return
        self.regions[region] += views
        # Readers may visit several URLs. Never sum user counts across them.
        if active_users >= 3:
            self.eligible.add(region)

    def public(self):
        return {"views": self.total, "regions": {
            key: n for key, n in sorted(self.regions.items()) if n >= 5 and key in self.eligible
        }}


def aggregate(rows, posts, since, through):
    site = Counts()
    articles = defaultdict(Counts)
    for path, region, views, users in rows:
        site.add(region, views, users)
        match = ARTICLE.fullmatch(path.lower())
        if not match or match[1] not in posts:
            continue
        slug, page = match.groups()
        if page and page not in posts[slug][1]:
            continue
        articles[slug].add(region, views, users)

    if not articles or not site.total or since > through:
        raise ValueError("No matching articles or invalid period. Keeping the previous site.")
    result = {"since": since.isoformat(), "through": through.isoformat(), **site.public(), "posts": {}}
    for slug, (title, versions) in posts.items():
        result["posts"][slug] = {"title": title, **articles[slug].public()}
        if len(versions) > 1:
            result["posts"][slug]["versions"] = True
    return result


def refresh():
    first = report(["date"], ["screenPageViews"], limit=1,
                   metricFilter={"filter": {"fieldName": "screenPageViews",
                                             "numericFilter": {"operation": "GREATER_THAN",
                                                               "value": {"int64Value": "0"}}}},
                   orderBys=[{"dimension": {"dimensionName": "date"}}])
    since = datetime.strptime(first["rows"][0]["dimensionValues"][0]["value"], "%Y%m%d").date()
    result = report(["pagePath", "countryId"], ["screenPageViews", "activeUsers"], limit=250000)
    if len(result["rows"]) != result["rowCount"]:
        raise ValueError("Truncated GA4 report")
    through = datetime.now(ZoneInfo(result["metadata"]["timeZone"])).date() - timedelta(days=1)
    rows = ((r["dimensionValues"][0]["value"], r["dimensionValues"][1]["value"],
             int(r["metricValues"][0]["value"]), int(r["metricValues"][1]["value"]))
            for r in result["rows"])
    data = aggregate(rows, published_posts(), since, through)
    if OUTPUT.exists():
        old = json.loads(OUTPUT.read_text(encoding="utf-8"))
        if data["through"] < old["through"] or data["since"] > old["since"]:
            raise ValueError("The reporting window unexpectedly shrank")
    OUTPUT.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Verified {len(data['posts'])} posts, {data['views']} site views, "
          f"{data['since']} through {data['through']}.")


if __name__ == "__main__":
    refresh()
