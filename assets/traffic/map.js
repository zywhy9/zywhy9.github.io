// Read static aggregates. Only the build process ever contacts the reporting API.
(async () => {
  const base = new URL(".", document.currentScript.src);
  const get = id => document.getElementById("map-" + id);
  const scope = get("scope");
  const place = get("place");
  const svg = get("world");
  const tip = document.querySelector("#visitor-atlas .map-tip");
  const names = new Intl.DisplayNames(["en"], {type: "region"});
  const regionName = code => code === "CN" ? "China mainland" : names.of(code);
  const views = n => n.toLocaleString("en-US") + (n === 1 ? " view" : " views");
  const date = d => new Date(d).toLocaleDateString("en-US", {dateStyle: "long", timeZone: "UTC"});
  const read = async file => {
    const response = await fetch(new URL(file, base));
    if (!response.ok) throw new Error(file);
    return response.json();
  };
  let data, world;
  try {
    [data, world] = await Promise.all([read("stats.json"), read("world.json")]);
  } catch {
    get("summary").textContent = "Visitor statistics are temporarily unavailable.";
    return;
  }
  const posts = Object.entries(data.posts).filter(([, p]) => Number.isSafeInteger(p?.views) && p.views > 0);
  for (const [id, post] of posts) scope.add(new Option(post.title, id));
  scope.disabled = false;
  let current;
  const marks = new Map();
  function shape(tag, attrs) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    svg.append(node);
    return node;
  }
  svg.setAttribute("viewBox", world.box);
  shape("path", {class: "map-grid", d: world.grid});
  for (const [code, region] of Object.entries(world.shapes)) {
    marks.set(code, [shape("path", {d: region.d, "data-code": code})]);
  }
  // Mark small territories such as Singapore that would vanish at phone widths.
  for (const [code, region] of Object.entries(world.shapes)) {
    if (!region.dot) continue;
    const [cx, cy] = region.dot;
    marks.get(code).push(shape("circle", {cx, cy, r: 7, "data-code": code}));
  }

  function selectRegion() {
    const code = place.value;
    for (const [key, nodes] of marks) {
      for (const node of nodes) node.classList.toggle("chosen", key === code);
    }
    const detail = get("detail");
    detail.replaceChildren();
    if (!code) return;
    const label = document.createElement("strong");
    label.textContent = scope.value ? "Share of post views" : "Most viewed post in " + regionName(code);
    detail.append(label);
    if (scope.value) {
      const share = (100 * current.regions[code] / current.views).toFixed(1);
      detail.append(share + "% of all views for this post");
    } else {
      const top = posts.filter(([, p]) => p.regions[code])
        .sort(([, a], [, b]) => b.regions[code] - a.regions[code])[0];
      if (top) {
        const [id, post] = top;
        const a = document.createElement("a");
        a.href = "/blog/" + id + "/";
        a.textContent = post.title;
        detail.append(a, " (" + views(post.regions[code]) + ")");
      } else {
        label.textContent = regionName(code);
        detail.append("No individual post has enough data to display here.");
      }
    }
  }

  function render() {
    current = data.posts[scope.value] || data;
    const codes = Object.keys(current.regions);
    const selected = place.value;
    codes.sort((a, b) => current.regions[b] - current.regions[a]);
    place.replaceChildren(...codes.map(code => new Option(regionName(code) + " · " + views(current.regions[code]), code)));
    if (codes.includes(selected)) place.value = selected;
    for (const [code, nodes] of marks) {
      const n = current.regions[code];
      const level = n >= 1000 ? 5 : n >= 100 ? 4 : n >= 50 ? 3 : n >= 25 ? 2 : 1;
      for (const node of nodes) node.setAttribute("class", n ? "reported level-" + level : "");
    }
    get("summary").textContent = views(current.views) + " since " + date(data.since)
      + " · Updated through " + date(data.through);
    const note = get("note");
    const count = codes.length;
    note.textContent = count
      ? count + (count === 1 ? " country or region shown. " : " countries and regions shown. ")
      : "There are no regional totals to display yet. ";
    note.append("Totals include repeat views. Locations are approximate. Small groups and unknown locations are included only in the totals.");
    note.hidden = false;
    get("results").hidden = !count;
    selectRegion();
  }
  function fromURL() {
    const id = new URL(location.href).searchParams.get("post");
    scope.value = posts.some(([slug]) => slug === id) ? id : "";
    render();
  }
  scope.addEventListener("change", () => {
    const url = new URL(location.href);
    if (scope.value) url.searchParams.set("post", scope.value);
    else url.searchParams.delete("post");
    history.replaceState(null, "", url);
    render();
  });
  window.addEventListener("popstate", fromURL);
  place.addEventListener("change", selectRegion);
  svg.addEventListener("click", event => {
    const code = event.target.dataset.code;
    if (current.regions[code]) {
      place.value = code;
      selectRegion();
    }
  });
  svg.addEventListener("pointermove", event => {
    const code = event.target.dataset.code;
    tip.hidden = !current.regions[code] || event.pointerType === "touch";
    if (tip.hidden) return;
    tip.textContent = regionName(code) + " · " + views(current.regions[code]);
    const rect = svg.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width - tip.offsetWidth, event.clientX - rect.left + 12));
    tip.style.left = x + "px";
    tip.style.top = Math.max(0, event.clientY - rect.top - tip.offsetHeight - 10) + "px";
  });
  svg.addEventListener("pointerleave", () => { tip.hidden = true; });
  fromURL();
})();
