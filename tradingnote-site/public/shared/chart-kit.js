// One look for every line chart in TradingNote (equity curves, ROI, Monte Carlo, simulations).
// Recessive grid and axes, "nice" round ticks, thin 2px lines, a soft area under the main series,
// the latest value pinned on the right edge, and a crosshair + tooltip on hover.
//
//   TradingNoteCharts.line(canvas, {
//     series: [{ values, color, width?, dash?, area?, label? }],   // first series with area:true gets the fill
//     height?, yFormat?(v), xLabels?[], refs?[{ value, label, color }], tooltip? (default true),
//     band?: [lowerIndex, upperIndex]   // shade between two series (e.g. P10–P90)
//   }) -> geometry { px(i), py(v), left, right, top, bottom, width, height, length }
(function (root) {
  // Pure: round tick values covering [min, max] (1-2-5 steps).
  function niceTicks(min, max, count = 5) {
    if (!Number.isFinite(min) || !Number.isFinite(max)) return [0];
    if (min === max) { const pad = Math.abs(min) * 0.1 || 1; min -= pad; max += pad; }
    const raw = (max - min) / Math.max(1, count - 1);
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || 10 * mag;
    const start = Math.floor(min / step) * step;
    const ticks = [];
    for (let v = start; v <= max + step * 0.5 && ticks.length < 12; v += step) ticks.push(Number(v.toFixed(10)));
    if (ticks[ticks.length - 1] < max) ticks.push(Number((ticks[ticks.length - 1] + step).toFixed(10)));
    return ticks;
  }
  // Pure: 1234567 -> "1.23M", 12500 -> "12.5K", 3383 -> "3,383", 0 -> "0", 1.5 -> "1.5", 0.123 -> "0.12".
  function compact(value) {
    const abs = Math.abs(value);
    const sign = value < 0 ? "-" : "";
    const trim = (n, digits) => String(Number(n.toFixed(digits)));
    if (abs >= 1e6) return `${sign}${trim(abs / 1e6, abs >= 1e7 ? 1 : 2)}M`;
    if (abs >= 1e4) return `${sign}${trim(abs / 1e3, abs >= 1e5 ? 0 : 1)}K`;
    if (abs >= 1000) return `${sign}${Math.round(abs).toLocaleString("en-US")}`;
    if (abs >= 100) return `${sign}${abs.toFixed(0)}`;
    if (abs >= 10) return `${sign}${trim(abs, 1)}`;
    return `${sign}${trim(abs, 2)}`;
  }
  root.TradingNoteCharts = { niceTicks, compact };
  if (typeof document === "undefined") return;

  const FONT_FALLBACK = '"Inter", "Noto Sans TC", -apple-system, "Segoe UI", sans-serif';
  function tokens(el) {
    const css = getComputedStyle(el || document.documentElement);
    const doc = getComputedStyle(document.documentElement);
    const get = (name, fallback) => (css.getPropertyValue(name) || doc.getPropertyValue(name)).trim() || fallback;
    return {
      ink: get("--tn-ink", "#e6edf3"),
      muted: get("--tn-muted", "#8b98a8"),
      grid: get("--tn-chart-grid", "rgba(139,152,168,.14)"),
      axis: get("--tn-chart-axis", "rgba(139,152,168,.35)"),
      surface: get("--tn-surface", "#121821"),
      accent: get("--tn-accent", "#5b9cff"),
      pos: get("--tn-pos", "#3ccf91"),
      neg: get("--tn-neg", "#f0616d"),
      font: get("--tn-font-num", FONT_FALLBACK),
      // Chart style comes from the theme, so a theme restyles every chart at once:
      //   --tn-chart-stroke-2  second colour: the main line becomes a left→right gradient
      //   --tn-chart-glow      blur radius (px) of a soft glow under the main line, 0 = none
      //   --tn-chart-fill      gradient | split (profit green above 0, loss red below) | none
      //   --tn-chart-grid-style  solid | dashed | dots | none
      //   --tn-chart-smooth    1 = curved line, 0 = straight segments
      //   --tn-chart-pill      solid | outline
      stroke2: get("--tn-chart-stroke-2", "none") === "none" ? "" : get("--tn-chart-stroke-2", ""),
      glow: Number(get("--tn-chart-glow", "0")) || 0,
      fill: get("--tn-chart-fill", "gradient"),
      gridStyle: get("--tn-chart-grid-style", "solid"),
      smooth: get("--tn-chart-smooth", "0") === "1",
      pill: get("--tn-chart-pill", "solid"),
      fillAlpha: Number(get("--tn-chart-fill-alpha", ".22")) || 0.22,
      //   --tn-chart-crosshair  x (vertical line only) | full (adds a horizontal line + a value tag on the axis)
      //   --tn-chart-last-line  1 = dashed line across the plot at the latest value
      //   --tn-chart-candle     solid | hollow (rising candles drawn as outlines)
      //   --tn-chart-bar-radius corner radius of P&L bars and candles, px
      crosshair: get("--tn-chart-crosshair", "x"),
      ma: get("--tn-chart-ma", ""),
      pillInk: get("--tn-chart-pill-ink", "#fff"),
      lastLine: get("--tn-chart-last-line", "0") === "1",
      candle: get("--tn-chart-candle", "solid"),
      barRadius: Number.isFinite(Number(get("--tn-chart-bar-radius", "3"))) ? Number(get("--tn-chart-bar-radius", "3")) : 3,
    };
  }
  // Trace a series as a path: straight segments, or a gentle curve through segment midpoints.
  function trace(ctx, pts, smooth) {
    if (!pts.length) return;
    ctx.moveTo(pts[0][0], pts[0][1]);
    if (!smooth || pts.length < 3) { for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]); return; }
    for (let i = 1; i < pts.length - 1; i += 1) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    ctx.lineTo(pts.at(-1)[0], pts.at(-1)[1]);
  }
  function gridLine(ctx, t, x1, x2, y, isZero) {
    if (t.gridStyle === "none" && !isZero) return;
    ctx.strokeStyle = isZero ? t.axis : t.grid;
    ctx.fillStyle = t.grid;
    ctx.lineWidth = 1;
    if (t.gridStyle === "dots" && !isZero) {
      for (let x = x1; x <= x2; x += 6) { ctx.fillRect(Math.round(x), Math.round(y) - 0.5, 1.2, 1.2); }
      return;
    }
    ctx.setLineDash(t.gridStyle === "dashed" && !isZero ? [3, 5] : []);
    ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke();
    ctx.setLineDash([]);
  }
  function withAlpha(color, alpha) {
    const c = color.trim();
    if (c.startsWith("#")) {
      const hex = c.length === 4 ? c.slice(1).split("").map((h) => h + h).join("") : c.slice(1, 7);
      const n = parseInt(hex, 16);
      return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
    }
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (m) { const [r, g, b] = m[1].split(",").map((s) => s.trim()); return `rgba(${r}, ${g}, ${b}, ${alpha})`; }
    return c;
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function line(canvas, options = {}) {
    if (!canvas) return null;
    const series = (options.series || []).filter((s) => s && Array.isArray(s.values));
    const t = tokens(canvas);
    // spark: a bare trend line (KPI tiles) — no axes, labels, grid or pill, edge to edge
    const spark = !!options.spark;
    const dpr = window.devicePixelRatio || 1;
    const width = spark ? Math.max(20, canvas.clientWidth || 80) : Math.max(260, canvas.clientWidth || canvas.parentElement?.clientWidth || 600);
    const height = options.height || canvas.clientHeight || 300;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    if (options.height) canvas.style.height = `${height}px`;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const fmt = options.yFormat || compact;
    const font = (size, weight = 500) => `${weight} ${size}px ${t.font}`;

    const values = series.flatMap((s) => s.values).filter(Number.isFinite);
    const refs = (options.refs || []).filter((r) => Number.isFinite(r.value));
    if (!values.length) {
      ctx.fillStyle = t.muted; ctx.font = font(13); ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(options.emptyText || "尚無資料", width / 2, height / 2);
      detach(canvas);
      return null;
    }
    const ticks = spark ? [Math.min(...values), Math.max(...values) === Math.min(...values) ? Math.min(...values) + 1 : Math.max(...values)] : niceTicks(Math.min(...values, ...refs.map((r) => r.value), options.zero === false ? Infinity : 0),
      Math.max(...values, ...refs.map((r) => r.value), options.zero === false ? -Infinity : 0), height < 240 ? 4 : 5);
    const low = ticks[0];
    const high = ticks[ticks.length - 1];
    const length = Math.max(...series.map((s) => s.values.length), 2);

    ctx.font = font(11);
    const labelW = Math.max(...ticks.map((v) => ctx.measureText(fmt(v)).width));
    const lastMain = series[0]?.values.filter(Number.isFinite).at(-1);
    const pillW = !spark && Number.isFinite(lastMain) && options.lastLabel !== false ? ctx.measureText(fmt(lastMain)).width + 16 : 0;
    const left = spark ? 1 : Math.ceil(labelW) + 14;
    const right = spark ? 3 : Math.max(12, pillW + 8);
    const top = spark ? 2 : 12;
    const bottom = spark ? 2 : options.xLabels ? 28 : 14;
    const plotW = width - left - right;
    const plotH = height - top - bottom;
    const px = (i) => left + (i / Math.max(length - 1, 1)) * plotW;
    const py = (v) => top + (1 - (v - low) / (high - low || 1)) * plotH;

    // grid + y labels
    ctx.textAlign = "right"; ctx.textBaseline = "middle";
    for (const v of spark ? [] : ticks) {
      const y = Math.round(py(v)) + 0.5;
      gridLine(ctx, t, left, width - right, y, v === 0);
      ctx.fillStyle = t.muted;
      ctx.fillText(fmt(v), left - 8, y);
    }
    // x labels: evenly spaced, never colliding
    if (!spark && options.xLabels?.length) {
      ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
      const sample = ctx.measureText(String(options.xLabels.find(Boolean) || "0000-00-00")).width + 24;
      const slots = Math.max(2, Math.min(7, Math.floor(plotW / sample)));
      const seen = new Set();
      for (let k = 0; k < slots; k += 1) {
        const i = Math.round((k / (slots - 1)) * (length - 1));
        const text = options.xLabels[i];
        if (!text || seen.has(i)) continue;
        seen.add(i);
        ctx.textAlign = k === 0 ? "left" : k === slots - 1 ? "right" : "center";
        ctx.fillText(text, px(i), height - 8);
      }
    }
    // band between two series
    if (options.band) {
      const [a, b] = options.band.map((i) => series[i]?.values);
      if (a && b) {
        ctx.beginPath();
        a.forEach((v, i) => (i ? ctx.lineTo(px(i), py(v)) : ctx.moveTo(px(i), py(v))));
        for (let i = b.length - 1; i >= 0; i -= 1) ctx.lineTo(px(i), py(b[i]));
        ctx.closePath();
        ctx.fillStyle = withAlpha(series[0].color || t.accent, 0.08);
        ctx.fill();
      }
    }
    // reference lines
    for (const ref of refs) {
      const y = Math.round(py(ref.value)) + 0.5;
      ctx.strokeStyle = withAlpha(ref.color || t.muted, 0.7); ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(width - right, y); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = ref.color || t.muted; ctx.font = font(10.5, 600); ctx.textAlign = "left"; ctx.textBaseline = "bottom";
      ctx.fillText(ref.label, left + 6, y - 3);
    }
    // area under the main series, faded towards the zero line
    const areaSeries = t.fill === "none" ? null : series.find((s) => s.area);
    if (areaSeries) {
      const zeroY = spark ? top + plotH : py(Math.max(low, Math.min(high, 0)));
      const pts = areaSeries.values.map((v, i) => [px(i), Number.isFinite(v) ? py(v) : zeroY]);
      const area = () => { ctx.beginPath(); ctx.moveTo(pts[0][0], zeroY); ctx.lineTo(pts[0][0], pts[0][1]); trace(ctx, pts, t.smooth); ctx.lineTo(pts.at(-1)[0], zeroY); ctx.closePath(); };
      if (t.fill === "split") {
        // profit side fades up from the zero line in green, loss side fades down in red
        const up = ctx.createLinearGradient(0, top, 0, zeroY);
        up.addColorStop(0, withAlpha(t.pos, t.fillAlpha)); up.addColorStop(1, withAlpha(t.pos, 0.02));
        const down = ctx.createLinearGradient(0, zeroY, 0, top + plotH);
        down.addColorStop(0, withAlpha(t.neg, 0.02)); down.addColorStop(1, withAlpha(t.neg, t.fillAlpha));
        ctx.save(); ctx.beginPath(); ctx.rect(left, top, plotW, zeroY - top); ctx.clip(); area(); ctx.fillStyle = up; ctx.fill(); ctx.restore();
        ctx.save(); ctx.beginPath(); ctx.rect(left, zeroY, plotW, top + plotH - zeroY); ctx.clip(); area(); ctx.fillStyle = down; ctx.fill(); ctx.restore();
      } else {
        const gradient = ctx.createLinearGradient(0, top, 0, top + plotH);
        gradient.addColorStop(0, withAlpha(areaSeries.color, t.fillAlpha));
        gradient.addColorStop(1, withAlpha(t.stroke2 || areaSeries.color, 0));
        area(); ctx.fillStyle = gradient; ctx.fill();
      }
    }
    // lines (main series drawn last so it sits on top); the main one takes the theme's gradient + glow
    [...series].reverse().forEach((s, k) => {
      const main = k === series.length - 1;
      let stroke = s.color || t.accent;
      if (main && t.stroke2) {
        stroke = ctx.createLinearGradient(left, 0, width - right, 0);
        stroke.addColorStop(0, s.color || t.accent); stroke.addColorStop(1, t.stroke2);
      }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = spark ? 1.25 : s.width ? Math.min(s.width, 2.25) : 2;
      ctx.lineJoin = "round"; ctx.lineCap = "round";
      ctx.setLineDash(s.dash || []);
      const runs = [];
      let run = [];
      s.values.forEach((v, i) => { if (Number.isFinite(v)) run.push([px(i), py(v)]); else if (run.length) { runs.push(run); run = []; } });
      if (run.length) runs.push(run);
      const strokeRuns = () => { ctx.beginPath(); runs.forEach((r) => trace(ctx, r, t.smooth && !s.dash)); ctx.stroke(); };
      if (main && t.glow > 0) {
        ctx.save(); ctx.shadowColor = withAlpha(s.color || t.accent, 0.75); ctx.shadowBlur = t.glow; strokeRuns(); ctx.restore();
      }
      strokeRuns();
    });
    ctx.setLineDash([]);
    // latest value pill on the right edge (TradingView style)
    if (pillW) {
      const color = t.stroke2 || series[0].color || t.accent;
      const lastIndex = series[0].values.length - 1 - [...series[0].values].reverse().findIndex(Number.isFinite);
      const y = py(lastMain);
      if (t.lastLine) {
        ctx.strokeStyle = withAlpha(color, 0.55); ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
        ctx.beginPath(); ctx.moveTo(left, Math.round(y) + 0.5); ctx.lineTo(width - right, Math.round(y) + 0.5); ctx.stroke(); ctx.setLineDash([]);
      }
      if (t.glow > 0) { ctx.save(); ctx.shadowColor = color; ctx.shadowBlur = t.glow * 1.5; }
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(px(lastIndex), y, 3.5, 0, Math.PI * 2); ctx.fill();
      if (t.glow > 0) ctx.restore();
      ctx.strokeStyle = t.surface; ctx.lineWidth = 2; ctx.stroke();
      ctx.font = font(11, 600);
      roundRect(ctx, width - right + 4, y - 10, pillW, 20, Math.min(6, t.barRadius * 2));
      if (t.pill === "outline") {
        ctx.fillStyle = withAlpha(color, 0.14); ctx.fill();
        ctx.strokeStyle = withAlpha(color, 0.7); ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = color;
      } else {
        ctx.fillStyle = color; ctx.fill();
        ctx.fillStyle = t.pillInk;
      }
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillText(fmt(lastMain), width - right + 12, y + 0.5);
    }

    const geometry = { px, py, left, right, top, bottom, width, height, length, series, fmt, xLabels: options.xLabels, yValue: (y) => high - ((y - top) / plotH) * (high - low) };
    if (options.tooltip !== false) attach(canvas, geometry, t); else detach(canvas);
    return geometry;
  }

  // Profit / loss bars around a zero line (daily P&L, R per trade): green up, red down, rounded tips.
  //   TradingNoteCharts.bars(canvas, { values, labels?, height?, yFormat?, label? })
  function bars(canvas, options = {}) {
    if (!canvas) return null;
    const values = (options.values || []).map(Number);
    const t = tokens(canvas);
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(260, canvas.clientWidth || canvas.parentElement?.clientWidth || 600);
    const height = options.height || canvas.clientHeight || 220;
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
    if (options.height) canvas.style.height = `${height}px`;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const fmt = options.yFormat || compact;
    const font = (size, weight = 500) => `${weight} ${size}px ${t.font}`;
    if (!values.length) { detach(canvas); return null; }
    const ticks = niceTicks(Math.min(0, ...values), Math.max(0, ...values), 4);
    const low = ticks[0], high = ticks.at(-1);
    ctx.font = font(11);
    const left = Math.ceil(Math.max(...ticks.map((v) => ctx.measureText(fmt(v)).width))) + 14;
    const right = 12, top = 10, bottom = options.labels ? 26 : 10;
    const plotW = width - left - right, plotH = height - top - bottom;
    const slot = plotW / values.length;
    const barW = Math.max(1.5, Math.min(18, slot * 0.68));
    const px = (i) => left + slot * (i + 0.5);
    const py = (v) => top + (1 - (v - low) / (high - low || 1)) * plotH;
    ctx.textAlign = "right"; ctx.textBaseline = "middle";
    for (const v of ticks) { const y = Math.round(py(v)) + 0.5; gridLine(ctx, t, left, width - right, y, v === 0); ctx.fillStyle = t.muted; ctx.fillText(fmt(v), left - 8, y); }
    const zeroY = py(0);
    values.forEach((v, i) => {
      if (!Number.isFinite(v) || v === 0) return;
      const color = v > 0 ? t.pos : t.neg;
      const y = py(v), h = Math.max(1.5, Math.abs(y - zeroY));
      const x = px(i) - barW / 2;
      const r = Math.min(t.barRadius, barW / 2, h);
      const g = ctx.createLinearGradient(0, v > 0 ? y : zeroY, 0, v > 0 ? zeroY : y + h);
      g.addColorStop(0, v > 0 ? color : withAlpha(color, 0.55)); g.addColorStop(1, v > 0 ? withAlpha(color, 0.55) : color);
      ctx.fillStyle = g;
      ctx.beginPath();
      if (v > 0) { ctx.moveTo(x, zeroY); ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r); ctx.lineTo(x + barW - r, y); ctx.arcTo(x + barW, y, x + barW, y + r, r); ctx.lineTo(x + barW, zeroY); }
      else { ctx.moveTo(x, zeroY); ctx.lineTo(x, zeroY + h - r); ctx.arcTo(x, zeroY + h, x + r, zeroY + h, r); ctx.lineTo(x + barW - r, zeroY + h); ctx.arcTo(x + barW, zeroY + h, x + barW, zeroY + h - r, r); ctx.lineTo(x + barW, zeroY); }
      ctx.closePath();
      if (t.glow > 0) { ctx.save(); ctx.shadowColor = withAlpha(color, 0.6); ctx.shadowBlur = t.glow * 0.7; ctx.fill(); ctx.restore(); } else ctx.fill();
    });
    if (options.labels?.length) {
      ctx.fillStyle = t.muted; ctx.textBaseline = "alphabetic";
      const slots = Math.max(2, Math.min(7, Math.floor(plotW / 90)));
      for (let k = 0; k < slots; k += 1) {
        const i = Math.round((k / (slots - 1)) * (values.length - 1));
        ctx.textAlign = k === 0 ? "left" : k === slots - 1 ? "right" : "center";
        ctx.fillText(options.labels[i] || "", k === 0 ? left : k === slots - 1 ? width - right : px(i), height - 7);
      }
    }
    const geometry = {
      px, py, left, right, top, bottom, width, height, length: values.length, fmt, xLabels: options.labels,
      series: [{ values, color: t.accent, label: options.label || "" }],
      indexAt: (x) => Math.max(0, Math.min(values.length - 1, Math.floor((x - left) / slot))),
      colorAt: (i) => (values[i] >= 0 ? t.pos : t.neg),
      yValue: (y) => high - ((y - top) / plotH) * (high - low),
    };
    if (options.tooltip !== false) attach(canvas, geometry, t); else detach(canvas);
    return geometry;
  }

  // Candlesticks: one candle per period (e.g. the equity curve per trading day), optional moving average.
  //   TradingNoteCharts.candles(canvas, { candles: [{ o, h, l, c }], labels?, ma?, height?, yFormat?, label? })
  function candles(canvas, options = {}) {
    if (!canvas) return null;
    const list = (options.candles || []).filter((k) => [k.o, k.h, k.l, k.c].every(Number.isFinite));
    const t = tokens(canvas);
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(260, canvas.clientWidth || canvas.parentElement?.clientWidth || 600);
    const height = options.height || canvas.clientHeight || 300;
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
    if (options.height) canvas.style.height = `${height}px`;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const fmt = options.yFormat || compact;
    const font = (size, weight = 500) => `${weight} ${size}px ${t.font}`;
    if (!list.length) { detach(canvas); return null; }
    const ma = (options.ma || []).slice(0, list.length);
    const all = [...list.flatMap((k) => [k.h, k.l]), ...ma.filter(Number.isFinite)];
    const ticks = niceTicks(Math.min(...all), Math.max(...all), height < 240 ? 4 : 5);
    const low = ticks[0], high = ticks.at(-1);
    ctx.font = font(11);
    const last = list.at(-1).c;
    const labelW = Math.max(...ticks.map((v) => ctx.measureText(fmt(v)).width));
    const pillW = ctx.measureText(fmt(last)).width + 16;
    const left = Math.ceil(labelW) + 14, right = pillW + 8, top = 12, bottom = options.labels ? 28 : 12;
    const plotW = width - left - right, plotH = height - top - bottom;
    const slot = plotW / list.length;
    const bodyW = Math.max(1, Math.min(14, slot * 0.62));
    const px = (i) => left + slot * (i + 0.5);
    const py = (v) => top + (1 - (v - low) / (high - low || 1)) * plotH;
    const snap = (v) => Math.round(v) + 0.5;
    ctx.textAlign = "right"; ctx.textBaseline = "middle";
    for (const v of ticks) { const y = snap(py(v)); gridLine(ctx, t, left, width - right, y, v === 0); ctx.fillStyle = t.muted; ctx.fillText(fmt(v), left - 8, y); }
    if (options.labels?.length) {
      ctx.fillStyle = t.muted; ctx.textBaseline = "alphabetic";
      const slots = Math.max(2, Math.min(7, Math.floor(plotW / 90)));
      for (let k = 0; k < slots; k += 1) {
        const i = Math.round((k / (slots - 1)) * (list.length - 1));
        ctx.textAlign = k === 0 ? "left" : k === slots - 1 ? "right" : "center";
        ctx.fillText(options.labels[i] || "", k === 0 ? left : k === slots - 1 ? width - right : px(i), height - 8);
      }
    }
    list.forEach((k, i) => {
      const up = k.c >= k.o;
      const color = up ? t.pos : t.neg;
      const x = px(i);
      ctx.strokeStyle = color; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(snap(x), py(k.h)); ctx.lineTo(snap(x), py(k.l)); ctx.stroke();
      const yTop = py(Math.max(k.o, k.c)), h = Math.max(1, Math.abs(py(k.o) - py(k.c)));
      const r = Math.min(t.barRadius, bodyW / 3, h / 2);
      if (up && t.candle === "hollow") {
        ctx.fillStyle = t.surface; roundRect(ctx, x - bodyW / 2 + 0.5, yTop + 0.5, bodyW - 1, Math.max(1, h - 1), r); ctx.fill(); ctx.stroke();
      } else {
        ctx.fillStyle = color; roundRect(ctx, x - bodyW / 2, yTop, bodyW, h, r);
        if (t.glow > 0) { ctx.save(); ctx.shadowColor = withAlpha(color, 0.55); ctx.shadowBlur = t.glow * 0.6; ctx.fill(); ctx.restore(); } else ctx.fill();
      }
    });
    if (ma.length) {
      ctx.strokeStyle = t.ma || t.stroke2 || t.accent; ctx.lineWidth = 1.5; ctx.lineJoin = "round";
      ctx.beginPath(); let started = false;
      ma.forEach((v, i) => { if (!Number.isFinite(v)) return; if (started) ctx.lineTo(px(i), py(v)); else { ctx.moveTo(px(i), py(v)); started = true; } });
      ctx.stroke();
    }
    // latest close: dashed line + tag on the right axis
    const color = list.at(-1).c >= list.at(-1).o ? t.pos : t.neg;
    const ly = py(last);
    ctx.strokeStyle = withAlpha(color, 0.6); ctx.setLineDash([2, 3]);
    ctx.beginPath(); ctx.moveTo(left, snap(ly)); ctx.lineTo(width - right, snap(ly)); ctx.stroke(); ctx.setLineDash([]);
    ctx.font = font(11, 600);
    roundRect(ctx, width - right + 4, ly - 10, pillW, 20, Math.min(6, t.barRadius * 2));
    if (t.pill === "outline") { ctx.fillStyle = withAlpha(color, 0.14); ctx.fill(); ctx.strokeStyle = withAlpha(color, 0.7); ctx.stroke(); ctx.fillStyle = color; }
    else { ctx.fillStyle = color; ctx.fill(); ctx.fillStyle = t.pillInk; }
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText(fmt(last), width - right + 12, ly + 0.5);

    const zh = document.documentElement.lang !== "en";
    const geometry = {
      px, py, left, right, top, bottom, width, height, length: list.length, fmt, xLabels: options.labels, noDots: true,
      series: [
        { label: zh ? "開" : "O", values: list.map((k) => k.o), color: t.muted },
        { label: zh ? "高" : "H", values: list.map((k) => k.h), color: t.muted },
        { label: zh ? "低" : "L", values: list.map((k) => k.l), color: t.muted },
        { label: zh ? "收" : "C", values: list.map((k) => k.c), color: t.accent },
        ...(ma.length ? [{ label: options.maLabel || "MA", values: ma, color: t.ma || t.stroke2 || t.accent }] : []),
      ],
      indexAt: (x) => Math.max(0, Math.min(list.length - 1, Math.floor((x - left) / slot))),
      colorAt: (i) => (list[i].c >= list[i].o ? t.pos : t.neg),
      yValue: (y) => high - ((y - top) / plotH) * (high - low),
    };
    if (options.tooltip !== false) attach(canvas, geometry, t); else detach(canvas);
    return geometry;
  }

  // ---- hover: crosshair line, a dot per series and a tooltip, all HTML on top of the canvas --------
  function layer(canvas) {
    const host = canvas.parentElement;
    if (getComputedStyle(host).position === "static") host.style.position = "relative";
    let el = host.querySelector(":scope > .tn-chart-hover");
    if (!el) {
      el = document.createElement("div");
      el.className = "tn-chart-hover";
      el.innerHTML = '<i class="tn-chart-x"></i><div class="tn-chart-tip"></div>';
      host.appendChild(el);
    }
    if (!el.querySelector(".tn-chart-y")) el.insertAdjacentHTML("afterbegin", '<i class="tn-chart-y"></i><b class="tn-chart-ytag"></b>');
    return el;
  }
  function detach(canvas) {
    canvas.onpointermove = null; canvas.onpointerleave = null;
    canvas.parentElement?.querySelector(":scope > .tn-chart-hover")?.classList.remove("on");
  }
  function attach(canvas, g, t) {
    const el = layer(canvas);
    const tip = el.querySelector(".tn-chart-tip");
    const xLine = el.querySelector(".tn-chart-x");
    canvas.onpointermove = (event) => {
      const rect = canvas.getBoundingClientRect();
      const offX = canvas.offsetLeft, offY = canvas.offsetTop;
      const localX = event.clientX - rect.left;
      const i = g.indexAt ? g.indexAt(localX) : Math.max(0, Math.min(g.length - 1, Math.round(((localX - g.left) / (g.width - g.left - g.right)) * (g.length - 1))));
      const rows = g.series.filter((s) => Number.isFinite(s.values[i]));
      if (!rows.length) return;
      el.querySelectorAll(".tn-chart-dot").forEach((d) => d.remove());
      // full crosshair: horizontal line at the pointer and its value on the y axis
      const full = t.crosshair === "full" && g.yValue;
      el.classList.toggle("full", !!full);
      if (full) {
        const localY = Math.max(g.top, Math.min(g.height - g.bottom, event.clientY - rect.top));
        el.querySelector(".tn-chart-y").style.cssText = `left:${offX + g.left}px;top:${offY + localY}px;width:${g.width - g.left - g.right}px`;
        const tag = el.querySelector(".tn-chart-ytag");
        tag.textContent = g.fmt(g.yValue(localY));
        tag.style.cssText = `right:${(canvas.parentElement.clientWidth - offX - g.left) + 4}px;top:${offY + localY}px`;
      }
      (g.noDots ? [] : rows).forEach((s) => {
        const dot = document.createElement("b");
        dot.className = "tn-chart-dot";
        dot.style.cssText = `left:${offX + g.px(i)}px;top:${offY + g.py(s.values[i])}px;background:${g.colorAt ? g.colorAt(i) : s.color || t.accent}`;
        el.appendChild(dot);
      });
      xLine.style.cssText = `left:${offX + g.px(i)}px;top:${offY + g.top}px;height:${g.height - g.top - g.bottom}px`;
      const title = g.xLabels?.[i] || (document.documentElement.lang === "en" ? `#${i}` : `第 ${i} 筆`);
      tip.innerHTML = `<small>${title}</small>${rows.map((s) => `<span><i style="background:${s.color || t.accent}"></i>${s.label ? `${s.label}` : ""}<b>${g.fmt(s.values[i])}</b></span>`).join("")}`;
      const tipW = tip.offsetWidth || 120;
      const x = offX + g.px(i);
      tip.style.left = `${x + 14 + tipW > offX + g.width ? x - 14 - tipW : x + 14}px`;
      tip.style.top = `${offY + Math.max(g.top, Math.min(g.py(rows[0].values[i]) - 24, g.height - g.bottom - 60))}px`;
      el.classList.add("on");
    };
    canvas.onpointerleave = () => el.classList.remove("on");
  }

  // Redraw once the web fonts arrive so canvas text uses them.
  document.fonts?.ready?.then(() => window.dispatchEvent(new Event("resize")));

  Object.assign(root.TradingNoteCharts, { line, bars, candles, tokens, withAlpha });
})(typeof window !== "undefined" ? window : globalThis);
