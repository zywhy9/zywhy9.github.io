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

## Optional site cat

The cat button next to the theme switch shows or hides the same ginger cat on every page. The cat follows the mouse or a tap. With reduced motion enabled it stays asleep in the corner. The feature starts off and stores only the visitor's on/off choice in local browser storage.

The site serves the adapted [Oneko script](https://github.com/adryd325/oneko.js) and the [Ginger sprite](https://github.com/0xdhrv/oneko/blob/main/docs/skins.md#generated-coat-variants) from `assets/oneko/`. See the [artwork credits and script license](assets/oneko/LICENSE.txt).

## Page views and the visitor map

The Blog listing and article headers share one count per post. Each count links to the corresponding map on More. Views include repeat visits to published pages, including legacy Hugo URLs and translations. The reporting period starts on the first day with recorded views for this hostname.

Local builds and pull requests use the dated public snapshot in `assets/traffic/stats.json`. A push to main reuses the latest published counts and falls back to that snapshot if the site is unreachable. Posts appear in the map selector and display a view count once a report records their first view.

GitHub Actions refreshes the statistics daily at 15:27 UTC. You can also select **Refresh view counts via Apps Script** when running the workflow manually. Only main publishes. A manual refresh from a feature branch checks the integration without deploying. A successful report updates the Pages artifact through yesterday in the GA4 property's time zone. A failed report leaves the last deployment in place.

The standalone Google Apps Script in [scripts/apps-script](scripts/apps-script) uses the Analytics Data advanced service with the `analytics.readonly` scope. GitHub sends the filenames of listed posts over HTTPS. The script checks the request key before reading the report, filters to this site, and returns only aggregate counts. No Google sign-in credentials go into GitHub. GitHub handles scheduling, so the script needs no separate trigger.

To maintain this deployment, keep `GA4_PROPERTY_ID` and `REPORT_KEY_SHA256` in the project's Script Properties. The latter is the lowercase SHA-256 digest of the 64-character random hexadecimal key held in the GitHub Actions secret `GA4_SCRIPT_KEY`. Store the web app deployment ID in `GA4_SCRIPT_DEPLOYMENT` in Actions. Keep both values out of the website. Changes to the script source require updating the deployed Apps Script version.

The only public statistics are page-view totals. A region is shown for a given scope if it has at least five views and at least one contributing path has three or more active users. Smaller groups and unknown regions still count toward the totals. The site does not publish IP addresses or user identifiers. Run `node --test tests/traffic.test.cjs` and `python -m unittest discover -s tests` to check the script and the publishing workflow.

The [flat map](https://zywhy9.github.io/more/#visitor-map) and [interactive globe](https://zywhy9.github.io/more/?view=globe#visitor-map) share the article filter, regional totals and detail panel. Each light represents a published region, placed at a representative point within its main land mass. Selecting a post centers the globe on its leading reported region. Dragging, zooming or picking a region pauses rotation. Visitors can use the arrow keys, +/− and Home, or select a region below the globe. Reduced motion disables automatic rotation and animated transitions by default.

Both views use [Natural Earth boundaries](https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/) via [world-atlas 2.0.2](https://github.com/topojson/world-atlas) under the [ISC license](assets/traffic/world-LICENSE.txt). The map uses the Natural Earth projection with markers for small territories. The globe loads its simplified boundaries and [D3 projection code](assets/traffic/globe-geo-LICENSE.txt) locally on demand. The generated files are checked in. Only changes to the geometry or the projection library require [rebuilding those assets](scripts/build-globe.mjs).

## Repository history

The current `main` branch contains the English-only Quarto website. The final HugoBlox version is preserved in the `codex/archive-hugoblox-final` branch.

Changes merged into `main` are built and published automatically by GitHub Actions.
