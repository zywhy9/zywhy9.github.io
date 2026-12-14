"""Build the public visitor map and post counts from the site's GA4 property."""

import argparse
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from html import unescape
from http.client import HTTPException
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


def with_posts(posts, totals):
    """Use current titles and wait for a report before showing a new article's first count."""
    result = {}
    for slug, (title, versions) in posts.items():
        if slug in totals and totals[slug]["views"] > 0:
            result[slug] = {"title": title, **totals[slug]}
            if len(versions) > 1:
                result[slug]["versions"] = True
    return result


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
    totals = {slug: counts.public() for slug, counts in articles.items()}
    return {"since": since.isoformat(), "through": through.isoformat(), **site.public(),
            "posts": with_posts(posts, totals)}


def carry_forward(snapshot, posts):
    """Keep only public counts. Titles and the article list come from this build."""
    def counts(entry):
        views, regions = entry["views"], entry["regions"]
        if type(views) is not int or views < 0 or not isinstance(regions, dict):
            raise ValueError("Invalid totals")
        if any(not re.fullmatch("[A-Z]{2}", code) or type(n) is not int or n < 5
               for code, n in regions.items()) or sum(regions.values()) > views:
            raise ValueError("Invalid regions")
        return {"views": views, "regions": regions}

    since, through = (date.fromisoformat(snapshot[k]) for k in ("since", "through"))
    if since > through or through > date.today() or not isinstance(snapshot["posts"], dict):
        raise ValueError("Invalid public snapshot")
    totals = {slug: counts(entry) for slug, entry in snapshot["posts"].items() if slug in posts}
    return {"since": since.isoformat(), "through": through.isoformat(), **counts(snapshot),
            "posts": with_posts(posts, totals)}


def reuse_published():
    posts = published_posts()
    baseline = carry_forward(json.loads(OUTPUT.read_text(encoding="utf-8")), posts)
    try:
        with urlopen(f"https://{HOST}/assets/traffic/stats.json", timeout=15) as response:
            current = carry_forward(json.load(response), posts)
        if current["through"] < baseline["through"] or current["since"] > baseline["since"]:
            raise ValueError("Reporting window shrank")
    except (OSError, HTTPException, KeyError, ValueError, TypeError):
        print("::warning::Could not verify the live statistics. Using the dated repository snapshot.")
        current = baseline
    save(current)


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
    save(data)


def save(data):
    OUTPUT.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Verified {len(data['posts'])} posts, {data['views']} site views, "
          f"{data['since']} through {data['through']}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reuse-published", action="store_true")
    if parser.parse_args().reuse_published:
        reuse_published()
    else:
        refresh()
