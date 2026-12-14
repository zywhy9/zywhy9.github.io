// Both the blog listing (including detached Quarto pages) and the article header
// read the same totals. No events or identifiers are sent by this script.
(async () => {
  const base = new URL(".", document.currentScript.src);
  const zh = document.documentElement.lang.startsWith("zh");
  const slug = path => path.match(/\/blog\/([^/]+)\//)?.[1];
  const listing = document.querySelector("#listing-listing");
  const meta = document.querySelector("#title-block-header .quarto-title-meta");
  if (!listing && !meta) return;

  try {
    const response = await fetch(new URL("stats.json", base));
    if (!response.ok) return;
    const data = await response.json();
    const hasViews = id => Number.isSafeInteger(data.posts[id]?.views) && data.posts[id].views > 0;
    const fmt = new Intl.DateTimeFormat(zh ? "zh-CN" : "en-US", {dateStyle: "long", timeZone: "UTC"});
    const since = fmt.format(new Date(data.since));
    const through = fmt.format(new Date(data.through));
    function link(id, compact) {
      const {views} = data.posts[id];
      const a = document.createElement("a");
      const label = views.toLocaleString("en-US") + (views === 1 ? " view" : " views");
      a.textContent = compact ? label : views.toLocaleString("en-US");
      a.href = new URL("/more/?post=" + encodeURIComponent(id) + "#visitor-map", base);
      a.className = "post-view-count";
      a.title = zh ? `查看地图 · ${since}至${through}` : `View map · ${since} – ${through}`;
      a.setAttribute("aria-label", zh ? `${views} 次浏览，查看地图` : `${label}, view map for ${data.posts[id].title}`);
      return a;
    }
    if (listing) {
      const rows = window["quarto-listings"]?.["listing-listing"]?.items?.map(item => item.elm)
        || listing.querySelectorAll(".quarto-post");
      let shown = false;
      for (const row of rows) {
        const id = slug(row.querySelector(".listing-title a")?.pathname || "");
        const host = row.querySelector(".metadata");
        if (!hasViews(id) || !host || host.querySelector(".post-view-count")) continue;
        host.append(link(id, true));
        shown = true;
      }
      if (!shown) return;
      const note = document.createElement("p");
      note.className = "views-period";
      note.textContent = `Views since ${since} · Updated through ${through}`;
      document.querySelector(".page-heading")?.append(note);
      return;
    }
    const id = slug(location.pathname);
    if (!hasViews(id) || meta.querySelector(".post-view-count")) return;
    const group = document.createElement("div");
    const heading = document.createElement("div");
    heading.className = "quarto-title-meta-heading";
    heading.textContent = zh ? "浏览量" : "Views";
    const value = document.createElement("div");
    value.className = "quarto-title-meta-contents";
    const note = document.createElement("small");
    note.className = "views-period";
    note.textContent = zh ? `自${since}起` : `Since ${since}`;
    if (data.posts[id].versions) note.textContent += zh ? " · 含所有版本" : " · All versions";
    value.append(link(id, false), note);
    group.append(heading, value);
    meta.classList.add("with-views");
    meta.append(group);
  } catch {
    // A statistics outage must not interfere with reading an article.
  }
})();
