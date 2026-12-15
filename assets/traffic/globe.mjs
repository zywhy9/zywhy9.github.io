import {geoContains, geoDistance, geoGraticule, geoOrthographic, geoPath} from "./globe-geo.mjs";

const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const wrap = angle => angle - 360 * Math.floor((angle + 180) / 360);
const tau = 2 * Math.PI;

// Keep each flight on the short side of the antimeridian.
export function orientation(start, end, t) {
  const u = t * t * (3 - 2 * t);
  return [wrap(start[0] + wrap(end[0] - start[0]) * u), start[1] + (end[1] - start[1]) * u];
}

// Prefer the space below a light, but keep nearby lights visible on small screens.
export function labelPosition({x, y, code}, dots, width, height, w, h) {
  const left = clamp(x - w / 2, 6, width - w - 6);
  const middle = clamp(y - h / 2, 6, height - h - 6);
  const options = [[left, y + 18], [left, y - 18 - h], [x + 18, middle], [x - 18 - w, middle]];
  const fits = ([a, b]) => a >= 5 && b >= 5 && a + w <= width - 5 && b + h <= height - 5;
  const clear = ([a, b]) => !dots.some(d => d.code !== code &&
    d.x > a - 9 && d.x < a + w + 9 && d.y > b - 9 && d.y < b + h + 9);
  const candidates = options.filter(fits);
  return candidates.find(clear) || candidates[0] || [left, middle];
}

export function createGlobe({land, get, choose, regionName, views, level}) {
  const canvas = get("earth"), ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  const pin = get("pin"), spin = get("spin");
  const projection = geoOrthographic().precision(0.45);
  const path = geoPath(projection, ctx);
  const countries = {type: "GeometryCollection", geometries: Object.values(land)};
  const grid = geoGraticule().step([15, 15])();
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const pointers = new Map();
  let width, height, radius, stars, palette;
  let center, selected, regions, codes, dots = [];
  let zoom = 1, hovering = null, flight, dragging = false;
  let active = false, visible = true, spinning = !motion.matches;
  let pending = 0, lastTime = 0, resumeAt = 0;
  let dark;

  function theme() {
    dark = document.body.classList.contains("quarto-dark");
    palette = [...document.querySelectorAll("#visitor-atlas .map-key i")].map(node => {
      const style = getComputedStyle(node);
      return {color: style.getPropertyValue("--heat").trim(), size: parseFloat(style.getPropertyValue("--diameter")) / 2};
    });
    request();
  }

  function resize() {
    // Resetting a canvas clears it. Change its backing size only inside the
    // frame that paints the replacement, never during a hidden layout pass.
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width === Math.round(width * ratio) && canvas.height === Math.round(height * ratio) && stars) return;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    projection.translate([width / 2, height / 2]);
    // Fixed positions keep the sky still as the earth turns beneath it.
    stars = new Path2D();
    for (let i = 1; i < width * height / 1700; i++) {
      const x = width * ((i * 0.75487766) % 1), y = height * ((i * 0.56984029) % 1);
      stars.moveTo(x, y);
      stars.arc(x, y, 0.35 + (i % 9) / 14, 0, tau);
    }
  }

  function gradient(x, y, r, colors) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    for (const [offset, color] of colors) g.addColorStop(offset, color);
    return g;
  }

  function disk(x, y, r, fill) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, tau);
    ctx.fillStyle = fill;
    ctx.fill();
  }

  function drawEarth() {
    const x = width / 2, y = height / 2, r = radius;
    ctx.clearRect(0, 0, width, height);
    if (dark) {
      ctx.fillStyle = "rgba(202,228,255,.65)";
      ctx.fill(stars);
    }
    disk(x, y, r * 1.16, gradient(x, y, r * 1.16, [
      [0.85, dark ? "#409cff73" : "#528ebe5c"], [0.92, "#589de41f"], [1, "#579fee00"]
    ]));
    ctx.save();
    disk(x, y, r, gradient(x - 0.35 * r, y - 0.58 * r, 1.65 * r, dark
      ? [[0, "#245d94"], [0.48, "#0e345f"], [1, "#06132c"]]
      : [[0, "#effbff"], [0.52, "#c5e3f7"], [1, "#81b8e1"]]));
    ctx.clip();
    ctx.beginPath();
    path(countries);
    ctx.fillStyle = gradient(x - 0.32 * r, y - 0.54 * r, 1.6 * r, dark
      ? [[0, "#74add5"], [0.48, "#4078a8"], [1, "#183d65"]]
      : [[0, "#9bc8e5"], [0.55, "#6c9ec4"], [1, "#376994"]]);
    ctx.fill();
    ctx.strokeStyle = dark ? "#102d54a1" : "#e7f5ffb0";
    ctx.lineWidth = 0.65;
    ctx.stroke();
    const highlight = land[hovering || selected];
    if (highlight) {
      ctx.beginPath();
      path(highlight);
      ctx.fillStyle = dark ? "#b7e8ff47" : "#335f8b40";
      ctx.fill();
    }
    ctx.beginPath();
    path(grid);
    ctx.lineWidth = 0.55;
    ctx.strokeStyle = dark ? "#bcdefd31" : "#33648e30";
    ctx.stroke();
    // Limb shading + a slim atmosphere, fixed in camera space.
    disk(x, y, r, gradient(x, y, r, dark
      ? [[0, "#04143700"], [.64, "#04143700"], [.92, "#04143755"], [.975, "#19569370"], [1, "#82d6ffd9"]]
      : [[0, "#1e588300"], [.7, "#1e588300"], [.96, "#1e588334"], [1, "#effbffcf"]]));
    ctx.restore();
    ctx.lineWidth = 1;
    ctx.strokeStyle = dark ? "#9bd9ffb0" : "#6e9fc580";
    ctx.stroke();
  }

  function drawLights() {
    dots = [];
    let label;
    for (const code of codes) {
      const point = land[code].center;
      const depth = Math.cos(geoDistance(center, point));
      if (depth <= 0) continue;
      const [x, y] = projection(point);
      if (x < 0 || x > width || y < 0 || y > height) continue;
      const {size, color} = palette[level(regions[code])];
      const focused = code === (hovering || selected);
      dots.push({code, x, y});
      ctx.globalAlpha = Math.min(1, depth * 8);
      const halo = size * 3.6;
      disk(x, y, halo, gradient(x, y, halo, [[0, "#ffac3cd4"], [.35, "#ff872354"], [1, "#ff761400"]]));
      disk(x, y, size + 0.85, dark ? "#69350c" : "#fff8e9");
      disk(x, y, size, color);
      if (focused && depth > 0.09) {
        ctx.beginPath();
        ctx.arc(x, y, size + 4, 0, tau);
        ctx.strokeStyle = dark ? "#ffe0a8" : "#ac4814";
        ctx.lineWidth = 1.4;
        ctx.stroke();
        label = {code, x, y};
      }
    }
    ctx.globalAlpha = 1;
    // A country may fill the zoomed viewport with its center just off screen.
    if (!label && hovering && pointer) label = {code: hovering, ...pointer};
    pin.hidden = !label || dragging;
    if (pin.hidden) return;
    const {code} = label;
    const text = regionName(code) + " · " + views(regions[code]);
    if (pin.textContent !== text) pin.textContent = text;
    const [left, top] = labelPosition(label, dots, width, height, pin.offsetWidth, pin.offsetHeight);
    pin.style.transform = "translate(" + Math.round(left) + "px," + Math.round(top) + "px)";
  }

  function draw() {
    radius = Math.min(width, height) * 0.452 * zoom;
    projection.scale(radius).rotate([-center[0], -center[1]]);
    drawEarth();
    drawLights();
  }

  // Paused, hidden and off-screen globes need no animation loop.
  let dirty = true;
  function request(redraw = true) {
    if (redraw) dirty = true;
    if (active && visible && !document.hidden && !pending) {
      pending = requestAnimationFrame(frame);
    }
  }
  function frame(now) {
    pending = 0;
    if (!active || !visible || document.hidden) return;
    const rotate = spinning && !hovering && !pointers.size;
    const elapsed = now - lastTime;
    if (flight) {
      const t = clamp((now - flight.start) / 900, 0, 1);
      center = orientation(flight.from, flight.to, t);
      if (t === 1) flight = null;
      dirty = true;
    } else if (rotate && now >= resumeAt && elapsed >= 1000 / 30) {
      center = [wrap(center[0] + Math.min(elapsed, 70) * 0.0035), center[1]];
      dirty = true;
    }
    if (dirty) {
      if (!canvas.clientWidth || !canvas.clientHeight) return;
      resize();
      draw();
      lastTime = now;
      dirty = false;
    }
    if (flight || rotate) request(false);
  }

  function setSpin(value) {
    spinning = value;
    const action = value ? "Pause" : "Rotate";
    spin.title = value ? "Pause rotation" : "Start rotation";
    spin.setAttribute("aria-label", spin.title);
    spin.querySelector("span").textContent = action;
    spin.querySelector("i").className = value ? "bi bi-pause-fill" : "bi bi-play-fill";
    resumeAt = 0;
    request();
  }

  function setZoom(value) {
    zoom = clamp(value, 1, 4);
    get("minus").disabled = zoom === 1;
    get("plus").disabled = zoom === 4;
    request();
  }

  function aim(code) {
    selected = code;
    hover(null);
    flight = null;
    const to = land[code]?.center;
    if (!to) {
      center ??= [0, 15];
    } else if (center && !motion.matches && geoDistance(center, to) > 0.001) {
      flight = {from: center, to, start: performance.now()};
    } else {
      center = to;
    }
    resumeAt = performance.now() + (flight ? 3400 : 1600);
    request();
  }

  let pointer = null;
  function hit(point, touch = false) {
    const distance = p => Math.hypot(p.x - point.x, p.y - point.y);
    let nearest, best = touch ? 23 : 13;
    for (const dot of dots) {
      const d = distance(dot);
      if (d < best) { nearest = dot.code; best = d; }
    }
    if (nearest) return nearest;
    if (Math.hypot(point.x - width / 2, point.y - height / 2) >= radius) return null;
    const coords = projection.invert([point.x, point.y]);
    return codes.find(code => geoContains(land[code], coords)) || null;
  }
  function hover(code) {
    if (hovering === code) return;
    hovering = code;
    canvas.classList.toggle("over-region", !!code);
    request();
  }
  function takeControl() {
    if (spinning) setSpin(false);
    flight = null;
    hover(null);
  }
  function position(event) {
    const rect = canvas.getBoundingClientRect();
    return {x: event.clientX - rect.left, y: event.clientY - rect.top};
  }
  function rotateBy(dx, dy) {
    center = [wrap(center[0] + dx), clamp(center[1] + dy, -89.9, 89.9)];
    request();
  }
  function pinchSpan() {
    const [a, b] = pointers.values();
    return Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
  }

  let origin;
  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0 || pointers.size >= 2 || !radius) return;
    canvas.setPointerCapture(event.pointerId);
    const p = position(event);
    pointers.set(event.pointerId, p);
    if (pointers.size === 1) origin = p;
    else {
      takeControl();
      dragging = true;
    }
  });
  canvas.addEventListener("pointermove", event => {
    const p = position(event);
    const old = pointers.get(event.pointerId);
    if (!old) {
      if (!pointers.size && !flight && event.pointerType !== "touch") {
        pointer = p;
        hover(hit(p));
      }
      return;
    }
    if (!dragging) {
      if (Math.hypot(p.x - origin.x, p.y - origin.y) < 4) return;
      takeControl();
      dragging = true;
    }
    if (pointers.size === 2) {
      const before = pinchSpan();
      pointers.set(event.pointerId, p);
      setZoom(zoom * pinchSpan() / before);
    } else {
      pointers.set(event.pointerId, p);
      const scale = 60 / radius;
      rotateBy((old.x - p.x) * scale, (p.y - old.y) * scale);
    }
  });
  function release(event) {
    if (!pointers.delete(event.pointerId) || pointers.size) return;
    if (!dragging && event.type === "pointerup") {
      const code = hit(position(event), event.pointerType === "touch");
      if (code) choose(code);
    }
    dragging = false;
    request();
  }
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    canvas.addEventListener(type, release);
  }
  canvas.addEventListener("pointerleave", () => hover(null));
  canvas.addEventListener("wheel", event => {
    if (event.ctrlKey || event.metaKey) return;
    const p = position(event);
    if (Math.hypot(p.x - width / 2, p.y - height / 2) > radius) return;
    const dy = event.deltaY * (event.deltaMode ? 16 : 1);
    const next = clamp(zoom * Math.exp(-clamp(dy, -180, 180) / 540), 1, 4);
    if (next === zoom) return;
    event.preventDefault();
    takeControl();
    setZoom(next);
  }, {passive: false});

  function reset() {
    takeControl();
    setZoom(1);
    aim(selected);
  }
  spin.addEventListener("click", () => { hover(null); setSpin(!spinning); });
  get("plus").addEventListener("click", () => { takeControl(); setZoom(zoom * 1.35); });
  get("minus").addEventListener("click", () => { takeControl(); setZoom(zoom / 1.35); });
  get("reset").addEventListener("click", reset);
  canvas.addEventListener("keydown", event => {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    const step = 12 / zoom;
    const keys = {
      ArrowLeft: () => rotateBy(-step, 0), ArrowRight: () => rotateBy(step, 0),
      ArrowUp: () => rotateBy(0, step), ArrowDown: () => rotateBy(0, -step),
      "+": () => setZoom(zoom * 1.35), "=": () => setZoom(zoom * 1.35),
      "-": () => setZoom(zoom / 1.35), Home: reset
    };
    if (!Object.hasOwn(keys, event.key)) return;
    event.preventDefault();
    takeControl();
    keys[event.key]();
  });

  new ResizeObserver(() => request()).observe(canvas);
  new IntersectionObserver(entries => {
    visible = entries[entries.length - 1].isIntersecting;
    if (visible) request();
  }).observe(canvas);
  new MutationObserver(() => {
    if (dark !== document.body.classList.contains("quarto-dark")) theme();
  }).observe(document.body, {attributes: true, attributeFilter: ["class"]});
  motion.addEventListener("change", () => {
    if (motion.matches) {
      if (flight) center = flight.to;
      takeControl();
      request();
    }
  });
  document.addEventListener("visibilitychange", () => request());
  setSpin(spinning);
  return {
    show(counts, code) {
      regions = counts;
      codes = Object.keys(counts).filter(key => land[key]?.center);
      active = true;
      theme();
      setZoom(1);
      aim(code);
    },
    focus(code) { takeControl(); aim(code); },
    hide() {
      active = false;
      flight = null;
      pointers.clear();
      dragging = false;
      hover(null);
    }
  };
}
