"""Build the public visitor map and post counts from the site's GA4 property."""

import argparse
from datetime import date
from html import unescape
from http.client import HTTPException
import json
import os
from pathlib import Path
import re
from urllib.request import Request, urlopen


HOST = "zywhy9.github.io"
SITE = Path("_site")
OUTPUT = SITE / "assets/traffic/stats.json"
ARTICLE = re.compile(r"/(?:(?:en|zh)/)?(?:blog|post)/([a-z0-9-]+)(?:/([\w-]+\.html)?)?")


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


def with_posts(posts, totals):
    """Use current titles and wait for a report before showing a new article's first count."""
    result = {}
    for slug, (title, versions) in posts.items():
        if slug in totals and totals[slug]["views"] > 0:
            result[slug] = {"title": title, **totals[slug]}
            if len(versions) > 1:
                result[slug]["versions"] = True
    return result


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
    """Ask the fixed Apps Script deployment for public counts only."""
    deployment = os.environ["GA4_SCRIPT_DEPLOYMENT"]
    key = os.environ["GA4_SCRIPT_KEY"]
    if not re.fullmatch(r"[A-Za-z0-9_-]+", deployment) or not re.fullmatch(r"[a-f0-9]{64}", key):
        raise ValueError("Invalid Apps Script configuration")
    posts = published_posts()
    versions = {slug: sorted(files) for slug, (_, files) in posts.items()}
    req = Request(
        f"https://script.google.com/macros/s/{deployment}/exec",
        data=json.dumps({"key": key, "posts": versions}).encode(),
        headers={"Content-Type": "application/json"},
    )
    try:
        with urlopen(req, timeout=90) as response:
            snapshot = json.load(response)
    except (OSError, HTTPException, ValueError):
        # Do not log the redirect URL or error response from Google.
        raise RuntimeError("Apps Script did not return a readable report") from None
    if not isinstance(snapshot, dict) or "error" in snapshot:
        raise ValueError("Apps Script rejected the request or GA4 returned an incomplete report")
    data = carry_forward(snapshot, posts)
    baseline = json.loads(OUTPUT.read_text(encoding="utf-8"))
    if data["since"] != baseline["since"] or data["through"] < baseline["through"]:
        raise ValueError("Unexpected GA4 reporting window")
    if not data["posts"] or sum(post["views"] for post in data["posts"].values()) > data["views"]:
        raise ValueError("Empty or inconsistent post totals")
    if data == baseline:
        print("Report matches the dated snapshot for every article and region.")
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
