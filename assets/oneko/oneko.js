// Adapted from adryd's oneko.js (MIT). See LICENSE.txt in this directory.
(() => {
  const theme = document.querySelector(".quarto-navbar-tools .quarto-color-scheme-toggle");
  if (!theme || document.querySelector(".oneko-toggle")) return;

  const sprite = new URL("ginger.png", document.currentScript.src);
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const preference = "yw.oneko.enabled";
  const zh = document.documentElement.lang.startsWith("zh");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "oneko-toggle";
  button.setAttribute("aria-label", zh ? "切换小猫" : "Toggle cat");
  button.innerHTML = `<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3.8 11 4 3.6q.05-1 1-.45L10 6q2-.4 4 0l5-2.85q.95-.55 1 .45l.2 7.4c2.7 6-2.1 10-8.2 10S1.1 17 3.8 11Z"/>
    <path d="M8.5 12v1m7-1v1m-4.25 2.4.75.55.75-.55M1 14.5l4 .55M23 14.5l-4 .55"/>
  </svg>`;
  theme.before(button);
  const navbar = button.closest(".navbar");

  // Column and row of each 32px frame in the bundled Oneko sprite sheet.
  const frames = {
    idle: [[3, 3]], alert: [[7, 3]], tired: [[3, 2]],
    sleeping: [[2, 0], [2, 1]], scratch: [[5, 0], [6, 0], [7, 0]],
    N: [[1, 2], [1, 3]], NE: [[0, 2], [0, 3]], E: [[3, 0], [3, 1]],
    SE: [[5, 1], [5, 2]], S: [[6, 3], [7, 2]], SW: [[5, 3], [6, 1]],
    W: [[4, 2], [4, 3]], NW: [[1, 0], [1, 1]]
  };

  function startCat() {
    const cat = document.createElement("div");
    cat.id = "oneko";
    cat.setAttribute("aria-hidden", "true");
    cat.style.backgroundImage = `url("${sprite.href}")`;
    const listeners = new AbortController();
    const options = {signal: listeners.signal, passive: true};
    const origin = button.getBoundingClientRect();
    let x = origin.left + origin.width / 2;
    let y = origin.bottom + 42;
    let targetX = x, targetY = y;
    let step = 0, idle = 0, timer;

    function pose(name, index = 0) {
      const sequence = frames[name];
      const [col, row] = sequence[index % sequence.length];
      cat.style.backgroundPosition = `${-32 * col}px ${-32 * row}px`;
    }

    function place() {
      x = Math.max(16, Math.min(x, document.documentElement.clientWidth - 16));
      y = Math.max(16, Math.min(y, innerHeight - 16));
      cat.style.transform = `translate(${Math.round(x) - 16}px, ${Math.round(y) - 16}px)`;
    }

    function follow(event) {
      // Keep the cat from disappearing behind the pinned navigation bar.
      if (navbar?.contains(event.target)) return;
      targetX = event.clientX;
      targetY = event.clientY;
    }

    function tick() {
      const dx = targetX - x, dy = targetY - y;
      const distance = Math.hypot(dx, dy);
      if (distance <= 42) {
        idle++;
        if (idle >= 80) pose("sleeping", Math.floor(idle / 5));
        else if (idle >= 70) pose("tired");
        else if (idle >= 22 && idle < 31) pose("scratch", idle);
        else pose("idle");
        return;
      }
      if (idle > 1) {
        pose("alert");
        idle = Math.min(4, idle) - 1;
        return;
      }
      idle = 0;
      const vertical = Math.abs(dy) > distance / 2 ? (dy < 0 ? "N" : "S") : "";
      const horizontal = Math.abs(dx) > distance / 2 ? (dx < 0 ? "W" : "E") : "";
      pose(vertical + horizontal, step++);
      // Catch up across a wide screen, then slow down near the pointer.
      const speed = Math.min(36, Math.max(9, distance / 10));
      x += dx / distance * speed;
      y += dy / distance * speed;
      place();
    }

    function fit() {
      if (document.documentElement.clientWidth < 32 || innerHeight < 32) return;
      if (reducedMotion.matches) {
        x = document.documentElement.clientWidth - 36;
        y = innerHeight - 36;
      } else if (navbar) {
        y = Math.max(y, navbar.getBoundingClientRect().bottom + 16);
      }
      place();
      targetX = x;
      targetY = y;
    }

    function syncMotion() {
      clearInterval(timer);
      if (document.hidden) return;
      fit();
      pose(reducedMotion.matches ? "sleeping" : "idle");
      if (!reducedMotion.matches) timer = setInterval(tick, 100);
    }

    // A tap sets a destination. Touch scrolling should never move the cat.
    document.addEventListener("pointermove", event => {
      if (event.pointerType !== "touch") follow(event);
    }, options);
    document.addEventListener("pointerup", event => {
      if (event.pointerType === "touch") follow(event);
    }, options);
    window.addEventListener("resize", fit, options);
    document.addEventListener("visibilitychange", syncMotion, options);
    reducedMotion.addEventListener("change", syncMotion, options);
    syncMotion();
    document.body.append(cat);
    return () => {
      clearInterval(timer);
      listeners.abort();
      cat.remove();
    };
  }

  let stopCat;
  function toggle(enabled) {
    if (enabled && !stopCat) stopCat = startCat();
    if (!enabled && stopCat) {
      stopCat();
      stopCat = null;
    }
    button.setAttribute("aria-pressed", String(enabled));
    button.title = zh ? (enabled ? "收起小猫" : "召唤小猫") : (enabled ? "Hide cat" : "Show cat");
  }

  function restore() {
    let enabled = false;
    try { enabled = localStorage.getItem(preference) === "1"; } catch {}
    toggle(enabled);
  }

  button.addEventListener("click", () => {
    toggle(!stopCat);
    try {
      if (stopCat) localStorage.setItem(preference, "1");
      else localStorage.removeItem(preference);
    } catch {} // The button still works when browser storage is disabled.
  });
  window.addEventListener("pageshow", event => { if (event.persisted) restore(); });
  window.addEventListener("storage", event => { if (event.key === preference) restore(); });
  restore();
})();
