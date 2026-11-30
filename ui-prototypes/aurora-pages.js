(function () {
  "use strict";

  const data = window.AURORA_DATA || {};
  const toastEl = document.createElement("div");
  toastEl.className = "toast";
  document.body.appendChild(toastEl);
  let toastTimer = null;

  function toast(message) {
    clearTimeout(toastTimer);
    toastEl.textContent = message;
    toastEl.classList.add("show");
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2400);
  }

  function formatAmount(value) {
    const n = Number(value || 0);
    const abs = Math.abs(n);
    if (abs >= 1e12) return (n / 1e12).toFixed(2) + " 万亿";
    if (abs >= 1e8) return (n / 1e8).toFixed(2) + " 亿";
    if (abs >= 1e4) return (n / 1e4).toFixed(2) + " 万";
    return Math.round(n).toLocaleString("zh-CN");
  }

  function formatCompact(value) {
    const n = Number(value || 0);
    if (Math.abs(n) >= 1e8) return (n / 1e8).toFixed(1) + " 亿";
    if (Math.abs(n) >= 1e4) return (n / 1e4).toFixed(1) + " 万";
    return Math.round(n).toLocaleString("zh-CN");
  }

  function formatPct(value, digits = 2, signed = true) {
    const n = Number(value || 0);
    return (signed && n >= 0 ? "+" : "") + n.toFixed(digits) + "%";
  }

  function pctClass(value) {
    const n = Number(value || 0);
    return n > 0 ? "up-text" : n < 0 ? "down-text" : "flat-text";
  }

  function heatColor(value) {
    const pct = Number(value || 0);
    const strength = Math.min(1, Math.abs(pct) / 6);
    if (pct > 0) return `rgba(${Math.round(112 + 56 * strength)}, ${Math.round(29 + 12 * strength)}, ${Math.round(43 + 15 * strength)}, ${.34 + strength * .56})`;
    if (pct < 0) return `rgba(${Math.round(12 + 12 * strength)}, ${Math.round(88 + 54 * strength)}, ${Math.round(68 + 44 * strength)}, ${.32 + strength * .54})`;
    return "rgba(77, 90, 109, .55)";
  }

  function worstRatio(row, side) {
    if (!row.length) return Infinity;
    const sum = row.reduce((n, item) => n + item.area, 0);
    const max = Math.max.apply(null, row.map((item) => item.area));
    const min = Math.min.apply(null, row.map((item) => item.area));
    if (min <= 0 || sum <= 0) return Infinity;
    return Math.max(side * side * max / (sum * sum), sum * sum / (side * side * min));
  }

  function squarify(items, rect) {
    if (!items.length || rect.w <= 0 || rect.h <= 0) return [];
    const total = items.reduce((sum, item) => sum + item.value, 0) || 1;
    const scale = rect.w * rect.h / total;
    const queue = items.slice().sort((a, b) => b.value - a.value).map((item) => Object.assign({}, item, { area: Math.max(1, item.value * scale) }));
    const result = [];

    function layoutRow(row, areaRect) {
      const rowArea = row.reduce((sum, item) => sum + item.area, 0);
      let x = areaRect.x;
      let y = areaRect.y;
      if (areaRect.w >= areaRect.h) {
        const rowWidth = Math.min(areaRect.w, rowArea / Math.max(1, areaRect.h));
        row.forEach((item) => {
          const height = Math.min(areaRect.h, item.area / Math.max(1, rowWidth));
          result.push({ data: item.data, x: x, y: y, w: rowWidth, h: height });
          y += height;
        });
        return { x: areaRect.x + rowWidth, y: areaRect.y, w: Math.max(0, areaRect.w - rowWidth), h: areaRect.h };
      }
      const rowHeight = Math.min(areaRect.h, rowArea / Math.max(1, areaRect.w));
      row.forEach((item) => {
        const width = Math.min(areaRect.w, item.area / Math.max(1, rowHeight));
        result.push({ data: item.data, x: x, y: y, w: width, h: rowHeight });
        x += width;
      });
      return { x: areaRect.x, y: areaRect.y + rowHeight, w: areaRect.w, h: Math.max(0, areaRect.h - rowHeight) };
    }

    function recurse(remaining, areaRect) {
      if (!remaining.length) return;
      if (remaining.length === 1) {
        result.push({ data: remaining[0].data, x: areaRect.x, y: areaRect.y, w: areaRect.w, h: areaRect.h });
        return;
      }
      const side = Math.min(areaRect.w, areaRect.h);
      const row = [];
      let index = 0;
      while (index < remaining.length) {
        const candidate = row.concat(remaining[index]);
        if (!row.length || worstRatio(candidate, side) <= worstRatio(row, side)) {
          row.push(remaining[index]);
          index += 1;
        } else break;
      }
      const nextRect = layoutRow(row, areaRect);
      recurse(remaining.slice(index), nextRect);
    }

    recurse(queue, rect);
    return result;
  }

  const tooltip = document.createElement("div");
  tooltip.className = "chart-tooltip";
  tooltip.hidden = true;
  document.body.appendChild(tooltip);

  function renderTreemap(container, items, options) {
    if (!container) return;
    const opts = options || {};
    const draw = () => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const source = items.map((item) => ({ data: item, value: Math.max(1, Number(opts.sizeBy === "turnover" ? item.turnover : item.marketCap) || 1) }));
      const tiles = squarify(source, { x: 0, y: 0, w: rect.width, h: rect.height });
      container.innerHTML = "";
      tiles.forEach((tile) => {
        const item = tile.data;
        const w = Math.max(0, tile.w - 2);
        const h = Math.max(0, tile.h - 2);
        if (w < 4 || h < 4) return;
        const el = document.createElement("button");
        el.type = "button";
        el.className = "heat-tile" + (w < 90 || h < 52 ? " tiny" : w < 145 || h < 76 ? " small" : "") + (opts.selectedCode === item.code ? " selected" : "");
        el.style.left = tile.x + 1 + "px";
        el.style.top = tile.y + 1 + "px";
        el.style.width = w + "px";
        el.style.height = h + "px";
        el.style.background = heatColor(item.pct);
        el.dataset.code = item.code;
        el.innerHTML = `<span class="tile-name">${item.name}</span><span class="tile-pct">${formatPct(item.pct)}</span><span class="tile-meta">${formatAmount(item.marketCap)} · ${item.up}涨/${item.down}跌</span>`;
        el.addEventListener("pointerenter", (event) => {
          tooltip.innerHTML = `<strong>${item.name}</strong><span>涨跌幅 ${formatPct(item.pct)} · 换手 ${formatPct(item.turnover, 2, false)}</span><span>总市值 ${formatAmount(item.marketCap)}</span><span>上涨 ${item.up} / 下跌 ${item.down} · 领涨 ${item.leader} ${formatPct(item.leaderPct)}</span>`;
          tooltip.hidden = false;
          moveTooltip(event);
        });
        el.addEventListener("pointermove", moveTooltip);
        el.addEventListener("pointerleave", () => { tooltip.hidden = true; });
        el.addEventListener("click", () => {
          if (opts.onSelect) opts.onSelect(item);
          toast(`已选择板块：${item.name}`);
        });
        container.appendChild(el);
      });
    };
    draw();
    if (container._auroraResizeObserver) container._auroraResizeObserver.disconnect();
    container._auroraResizeObserver = new ResizeObserver(draw);
    container._auroraResizeObserver.observe(container);
    container._auroraDraw = draw;
  }

  function moveTooltip(event) {
    const pad = 15;
    const maxX = window.innerWidth - tooltip.offsetWidth - pad;
    const maxY = window.innerHeight - tooltip.offsetHeight - pad;
    tooltip.style.left = Math.max(pad, Math.min(maxX, event.clientX + 14)) + "px";
    tooltip.style.top = Math.max(pad, Math.min(maxY, event.clientY + 14)) + "px";
  }

  let commandState = null;
  function initCommandPalette(input) {
    if (!input || commandState) return;
    const backdrop = document.createElement("div");
    backdrop.className = "command-backdrop";
    backdrop.hidden = true;
    const panel = document.createElement("div");
    panel.className = "command-panel";
    panel.hidden = true;
    panel.innerHTML = `<div class="command-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg><input type="search" placeholder="搜索股票、板块或代码" aria-label="全局搜索"><span class="hotkey">Esc</span></div><div class="command-results"></div>`;
    document.body.appendChild(backdrop);
    document.body.appendChild(panel);
    const commandInput = panel.querySelector("input");
    const resultsEl = panel.querySelector(".command-results");
    let selected = 0;
    let results = [];
    const stockList = (data.stocks || []).concat(data.stock ? [data.stock] : []);
    const uniqueStocks = Array.from(new Map(stockList.map((item) => [item.code, item])).values());
    const boards = [].concat(data.boards && data.boards.industry || [], data.boards && data.boards.concept || []);

    function close() {
      backdrop.hidden = true;
      panel.hidden = true;
      input.blur();
    }
    function open() {
      backdrop.hidden = false;
      panel.hidden = false;
      commandInput.value = input.value || "";
      render();
      requestAnimationFrame(() => commandInput.focus());
    }
    function makeResults(query) {
      const q = query.trim().toLowerCase();
      const stockResults = uniqueStocks.filter((item) => !q || item.name.toLowerCase().includes(q) || item.code.includes(q)).slice(0, 7).map((item) => ({
        type: "stock", title: item.name, meta: `${item.code}.${item.exchange || (item.code.startsWith("6") ? "SH" : "SZ")} · ${item.industry || "股票"}`, href: `aurora-stock-research.html?code=${item.code}`, icon: item.name.slice(0, 1)
      }));
      const boardResults = boards.filter((item) => !q || item.name.toLowerCase().includes(q) || item.code.toLowerCase().includes(q)).slice(0, 5).map((item) => ({
        type: "board", title: item.name, meta: `${item.code} · 板块 ${formatPct(item.pct)}`, href: `aurora-sector-heatmap.html?board=${item.code}`, icon: "板"
      }));
      return stockResults.concat(boardResults);
    }
    function render() {
      results = makeResults(commandInput.value);
      selected = Math.min(selected, Math.max(0, results.length - 1));
      if (!results.length) {
        resultsEl.innerHTML = `<div class="command-empty">没有找到匹配结果</div>`;
        return;
      }
      resultsEl.innerHTML = `<div class="command-group-label">搜索结果</div>` + results.map((item, index) => `<a class="command-item ${index === selected ? "selected" : ""}" href="${item.href}"><span class="cmd-icon">${item.icon}</span><span class="cmd-copy"><strong>${item.title}</strong><small>${item.meta}</small></span><span class="cmd-type">${item.type === "stock" ? "STOCK" : "BOARD"}</span></a>`).join("");
      resultsEl.querySelectorAll(".command-item").forEach((el, index) => {
        el.addEventListener("pointerenter", () => {
          selected = index;
          resultsEl.querySelectorAll(".command-item").forEach((item, itemIndex) => item.classList.toggle("selected", itemIndex === selected));
        });
      });
    }
    input.addEventListener("focus", open);
    commandInput.addEventListener("input", () => { selected = 0; render(); });
    commandInput.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown") { event.preventDefault(); selected = Math.min(results.length - 1, selected + 1); render(); }
      else if (event.key === "ArrowUp") { event.preventDefault(); selected = Math.max(0, selected - 1); render(); }
      else if (event.key === "Enter" && results[selected]) { event.preventDefault(); window.location.href = results[selected].href; }
      else if (event.key === "Escape") { event.preventDefault(); close(); }
    });
    backdrop.addEventListener("click", close);
    document.addEventListener("keydown", (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); open(); }
      if (event.key === "Escape" && !panel.hidden) close();
    });
    commandState = { open: open, close: close };
  }

  function initNavigation() {
    const page = document.body.dataset.page;
    document.querySelectorAll(".rail-link[data-page]").forEach((link) => link.classList.toggle("active", link.dataset.page === page));
    const search = document.getElementById("globalSearch");
    initCommandPalette(search);
  }

  window.Aurora = {
    data: data,
    toast: toast,
    formatAmount: formatAmount,
    formatCompact: formatCompact,
    formatPct: formatPct,
    pctClass: pctClass,
    heatColor: heatColor,
    squarify: squarify,
    renderTreemap: renderTreemap,
    initCommandPalette: initCommandPalette
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initNavigation);
  else initNavigation();
})();
