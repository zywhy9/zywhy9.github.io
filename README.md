# Yiran Wang — Academic Website

Source repository for [zywhy9.github.io](https://zywhy9.github.io/), the personal academic website of Yiran Wang, a statistician working on Bayesian methods, causal inference, epidemiology, and population health.

The website brings together:

- a short academic biography and current research interests;
- peer-reviewed publications, preprints, and dissertation work;
- conference talks and posters organized by research project;
- a blog covering research, conferences, and life beyond academia; and
- a current curriculum vitae.

The site is built with [Quarto](https://quarto.org/) and published through GitHub Pages. It includes responsive light and dark themes, site search, publication records with APA citations and BibTeX files, blog categories and tags, RSS, and Giscus comments.

## Content authoring

On Windows, new content can be created by double-clicking `New Blog Post.cmd` or `New Publication.cmd` in the repository root. Each small wizard asks for a URL slug, title, and date before creating the appropriate draft from the repository's templates.

A Blog command creates a draft at `blog/<slug>/index.qmd`. A Publication command creates a draft detail page, a `cite.bib` starter, and a `_listing-entry.md` snippet for the appropriate section of the Publications page. The generated files contain a small number of `TODO` markers for article-specific details.

## Page views and the visitor map

The Blog listing and article headers share one count per post. Each count links to the corresponding map on More. Views include repeat visits to published pages, including legacy Hugo URLs and translations. The reporting period starts on the first day with recorded views for this hostname.

Local builds and pull requests use the dated public snapshot in `assets/traffic/stats.json`. A push to main reuses the latest published counts and falls back to that snapshot if the site is unreachable. Posts appear in the map selector and display a view count once a report records their first view.

Automatic statistics refreshes are paused. Pushes and default manual builds keep the existing counts and dates. Only a manual run on main with **Refresh view counts from GA4** selected requests a short-lived read-only token through Google Workload Identity Federation. This option requires Viewer access to the GA4 property and the repository variables `GA4_PROVIDER`, `GA4_SERVICE_ACCOUNT` and `GA4_PROPERTY_ID`. A successful report updates the deployment artifact through the previous day in the property's time zone. A failed report leaves the last deployment in place.

The only public statistics are page-view totals. A region is shown for a given scope if it has at least five views and at least one contributing path has three or more active users. Smaller groups and unknown regions still count toward the totals. The site does not publish IP addresses or user identifiers. Run `python -m unittest discover -s tests` to check aggregation.

The static map uses [Natural Earth boundaries](https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/) via [world-atlas 2.0.2](https://github.com/topojson/world-atlas) under the [ISC license](assets/traffic/world-LICENSE.txt). The paths use the Natural Earth projection, with markers for small territories.

## Repository history

The current `main` branch contains the English-only Quarto website. The final HugoBlox version is preserved in the `codex/archive-hugoblox-final` branch.

Changes merged into `main` are built and published automatically by GitHub Actions.
