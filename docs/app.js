// The technician's daily early-warning list, and why each drive is on it: the web version of the Streamlit app
// (streamlit_dashboard_github/streamlit_app.py), as a static page.
//
// The browser does everything: it downloads data/meta.json and, for the chosen day, the file of its month
// (data/months/<month>.json, written by the project from the same tables as the Streamlit app), and draws the list,
// the facts of the chosen drive, why it is on the list and its risk score day by day. There is no server behind it,
// so it never falls asleep.
//
// It shows the same as the Streamlit app:
// - one day from 1 July 2025 to 15 June 2026, "as if" today were that day, 1 January 2026 by default;
// - the drive lives that reach the alert line for the first time that day, ordered by that day's risk score;
// - for the chosen drive (a click on its row), its facts, why it entered the list (the ten facts that weigh most
//   in its score, from SHAP) and its daily risk score with the alert line;
// - what happened next behind a switch, off by default; in Spanish and English, Spanish by default.
//
// Everything written on the page is put in as text, never as HTML, so nothing in the data can become code.
"use strict";

// Colours of the chart, the same as COLORS in the Streamlit app
const COLORS = {
  up: "#f72585", down: "#4361ee", line: "#3a0ca3", area: "#7209b7", alertLine: "#f72585",
  muted: "#8d99ae", failure: "#b5179e", ink: "#2b2d42", grid: "#e2dfea",
};

const state = {
  lang: "es",
  day: null,             // the day of the list, YYYY-MM-DD
  showOutcome: false,    // the switch for what happened next
  chosen: new Map(),     // the chosen row of each day's list (the first one by default)
  periods: new Map(),    // the period of the chart of each drive life, [first, last] in days since the first day
};
let meta = null;
let reviewedBefore = new Map();  // number of alerts before each day of the list
const monthFiles = new Map();    // the data of each month, downloaded once
let chartObserver = null;        // redraws the chart when its box changes width

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------------------------------------------

/** An HTML element with its attributes and children (texts are put in as text). */
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) node.append(c);
  return node;
}

/** An SVG element with its attributes. */
function svgEl(tag, attrs = {}, textContent = null) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) node.setAttribute(k, String(v));
  if (textContent !== null) node.textContent = textContent;
  return node;
}

/** A small ⓘ that shows an explanation when the pointer is over it, or after a click on it. */
function tip(key, values = {}, extraClass = "") {
  const words = text(state.lang, key, values);
  return el("span", { class: `tip ${extraClass}`.trim(), tabindex: "0", role: "note", "data-tip": words,
    "aria-label": words }, "i");
}

/** The two bits of Markdown the texts use, **bold** and [links](url), as elements. */
function inline(words) {
  const out = [];
  const pattern = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  let m;
  while ((m = pattern.exec(words)) !== null) {
    if (m.index > last) out.push(words.slice(last, m.index));
    if (m[1] !== undefined) out.push(el("strong", { text: m[1] }));
    else out.push(el("a", { href: m[3], target: "_blank", rel: "noopener noreferrer", text: m[2] }));
    last = pattern.lastIndex;
  }
  out.push(words.slice(last));
  return out;
}

/** A day (YYYY-MM-DD) moved by a number of days. */
function addDays(day, n) {
  return new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
}

async function getJSON(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.json();
}

/** The data of a month, downloaded the first time one of its days is needed. */
function monthData(month) {
  if (!monthFiles.has(month)) {
    monthFiles.set(month, getJSON(`data/months/${month}.json`).catch((error) => {
      monthFiles.delete(month);
      throw error;
    }));
  }
  return monthFiles.get(month);
}

/** The data of a day: {day, alerts}, from the file of its month. */
async function dayData(day) {
  const month = await monthData(day.slice(0, 7));
  return { day, alerts: month.days[day] ?? [] };
}

// ---------------------------------------------------------------------------------------------------------------
// The top of the page: language, header, day, figures and the switch
// ---------------------------------------------------------------------------------------------------------------

function renderTop(data) {
  const lang = state.lang;
  document.documentElement.lang = lang;
  document.title = text(lang, "page_title");

  for (const button of $("lang").querySelectorAll("button")) {
    button.textContent = LANGUAGES[button.dataset.lang];
    button.setAttribute("aria-pressed", String(button.dataset.lang === lang));
  }
  $("title").textContent = text(lang, "title");
  $("intro").textContent = text(lang, "intro");

  $("previous").textContent = text(lang, "previous");
  $("next").textContent = text(lang, "next");
  $("previous").disabled = state.day <= meta.first_day;
  $("next").disabled = state.day >= meta.last_list_day;
  $("day-label").textContent = text(lang, "day");
  $("day-tip").replaceChildren(tip("day_help", {}, "left"));
  const input = $("day-input");
  input.min = meta.first_day;
  input.max = meta.last_list_day;
  if (input.value !== state.day) input.value = state.day;

  const n = data.alerts.length;
  const firstDay = $("first-day");
  firstDay.hidden = state.day !== meta.first_day;
  firstDay.replaceChildren("⚡ ", ...inline(text(lang, "first_day", { day: dayLabel(state.day, lang), n: number(n, lang) })));

  $("new-label").textContent = text(lang, "metric_new");
  $("new-value").textContent = number(n, lang);
  $("reviewed-label").replaceChildren(text(lang, "metric_reviewed"), tip("metric_reviewed_help"));
  $("reviewed-value").textContent = number(reviewedBefore.get(state.day), lang);

  $("outcome").checked = state.showOutcome;
  $("outcome-label").textContent = text(lang, "outcome_toggle");
  $("outcome-tip").replaceChildren(tip("outcome_help"));

  $("footer").textContent = text(lang, "footer");
  $("credit").replaceChildren(...inline(text(lang, "photo_credit")));
}

// ---------------------------------------------------------------------------------------------------------------
// The list of the day
// ---------------------------------------------------------------------------------------------------------------

function renderList(data) {
  const lang = state.lang;
  const line = meta.threshold;
  const chosen = state.chosen.get(state.day) ?? 0;
  const titleDay = lang === "es" ? dayNumbers(state.day, lang) : dayLabel(state.day, lang);

  const columns = [
    ["col_rank", null, "rank"], ["col_drive"], ["col_model"], ["col_capacity"], ["col_age"],
    ["col_score", "col_score_help"], ["col_rise", "col_rise_help"],
  ];
  if (state.showOutcome) columns.push(["col_outcome", "col_outcome_help"]);
  const head = el("tr", {}, columns.map(([key, help, cls]) => el("th", { class: cls, scope: "col" },
    text(lang, key), help ? tip(help, { line: score(line, lang) }) : null)));

  const rows = data.alerts.map((a, i) => {
    const cells = [
      [String(i + 1), "rank"],
      [a.serial],
      [a.model],
      [variableValue("capacity_tb", a.capacity, lang)],
      [variableValue("physical_age_hours", a.age_hours, lang)],
      [score(a.score, lang)],
      [a.previous === null ? "—" : number(a.score - a.previous, lang, 3, true)],
    ];
    if (state.showOutcome) cells.push([outcome(data.day, a.failure_day, a.last_day, a.is_episode, lang)[0]]);
    const tr = el("tr", { tabindex: "0", "aria-selected": String(i === chosen), "data-row": i },
      cells.map(([value, cls]) => el("td", { class: cls, text: value })));
    return tr;
  });
  const tbody = el("tbody", {}, rows);
  tbody.addEventListener("click", (event) => {
    const tr = event.target.closest("tr");
    if (tr) choose(Number(tr.dataset.row), data);
  });
  tbody.addEventListener("keydown", (event) => {
    const tr = event.target.closest("tr");
    if (!tr) return;
    const i = Number(tr.dataset.row);
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(i, data);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = tbody.children[i + (event.key === "ArrowDown" ? 1 : -1)];
      if (next) next.focus();
    }
  });

  return el("section", { class: "box", "aria-labelledby": "list-title" },
    el("h4", { id: "list-title", text: text(lang, "list_title", { day: titleDay }) }),
    el("p", { text: text(lang, "pick_hint") }),
    el("div", { class: "list-wrap" }, el("table", { class: "list" }, el("thead", {}, head), tbody)));
}

/** A click on a row of the list: that drive becomes the chosen one of the day. */
function choose(i, data) {
  state.chosen.set(state.day, i);
  for (const tr of document.querySelectorAll("table.list tbody tr")) {
    tr.setAttribute("aria-selected", String(Number(tr.dataset.row) === i));
  }
  $("drive").replaceWith(renderDrive(data));
}

// ---------------------------------------------------------------------------------------------------------------
// The chosen drive: its facts, why it is on the list and its daily risk score
// ---------------------------------------------------------------------------------------------------------------

function metric(labelKey, value, helpKey) {
  return el("div", { class: "box metric" },
    el("span", { class: "label" }, text(state.lang, labelKey), helpKey ? tip(helpKey) : null),
    el("span", { class: "value", title: value, text: value }));
}

function renderDrive(data) {
  const lang = state.lang;
  const line = meta.threshold;
  const a = data.alerts[state.chosen.get(state.day) ?? 0];

  const facts = el("div", { class: "row facts" },
    metric("fact_model", a.model),
    metric("fact_manufacturer", a.manufacturer),
    metric("fact_capacity", variableValue("capacity_tb", a.capacity, lang)),
    metric("fact_age", a.age_hours === null ? "—" : number(a.age_hours / 24 / 365.25, lang, 1), "fact_age_help"),
    metric("fact_life", String(a.life), "fact_life_help"),
    metric("fact_score", score(a.score, lang), "fact_score_help"));

  const why = el("section", { class: "box" },
    el("h4", { text: text(lang, "why") }),
    whyTable(a, lang));

  const history = el("section", { class: "box" },
    el("h4", {}, text(lang, "history"), tip("history_tip", { line: score(line, lang) }, "left")),
    el("p", { text: text(lang, "history_subtitle", { line: score(line, lang) }) }),
    historyBlock(a, data.day, lang));

  return el("div", { id: "drive", class: "drive" },
    el("h3", { class: "drive-title", text: text(lang, "drive", { serial: a.serial }) }),
    facts,
    state.showOutcome
      ? el("div", { class: "note info", text: outcome(data.day, a.failure_day, a.last_day, a.is_episode, lang)[1] })
      : null,
    el("div", { class: "columns" }, why, history));
}

/** The facts that weigh most in an alert's score, as a small table with a bar per fact: in pink what raises the
 * score, in blue what lowers it. The ten facts and their weights come from the export, as in the Streamlit app. */
function whyTable(a, lang) {
  const widest = Math.max(...a.why.map(([, share]) => Math.abs(share)));
  const head = el("tr", {},
    el("th", { class: "num" }, text(lang, "why_number"), tip("why_number_tip")),
    el("th", { class: "attribute" }, text(lang, "why_attribute"), tip("why_attribute_tip")),
    el("th", { class: "bar" }, text(lang, "why_weight"), tip("why_weight_tip")),
    el("th", { class: "share" }),
    el("th", { class: "value", text: text(lang, "why_value") }));
  const rows = a.why.map(([name, share, raw]) => {
    const [attribute, label, kind] = variableParts(name, lang);
    const width = (50 * Math.abs(share)) / widest;
    const fill = el("div", { class: "fill" });
    fill.style.left = `${(share > 0 ? 50 : 50 - width).toFixed(1)}%`;
    fill.style.width = `${width.toFixed(1)}%`;
    fill.style.background = share > 0 ? COLORS.up : COLORS.down;
    const value = variableValue(name, raw, lang);
    return el("tr", {},
      el("td", { class: "num", text: attribute || "—" }),
      el("td", { class: "attribute" }, label, el("span", { class: "kind", text: kind })),
      el("td", { class: "bar" }, el("div", { class: "track" }, el("div", { class: "zero" }), fill)),
      el("td", { class: "share", text: `${number(100 * share, lang, 0, true)} %` }),
      el("td", { class: "value", title: value, text: value }));
  });
  return el("div", { class: "why-wrap" }, el("table", { class: "why" }, el("thead", {}, head), el("tbody", {}, rows)));
}

/** The daily risk score of a life as [day, score] points (days since the first day of the timeline). */
function points(a) {
  const out = [];
  for (const [start, ...scores] of a.history) scores.forEach((s, i) => out.push([start + i, s / 1000]));
  return out;
}

/** The slider for the period of the chart (when there is more than one day) and the chart. */
function historyBlock(a, alertDay, lang) {
  const all = points(a);
  const first = all[0][0];
  const last = all[all.length - 1][0];
  const key = `${a.serial}|${a.life}`;
  const chart = el("div", { class: "chart" });
  const draw = () => {
    const [from, to] = state.periods.get(key) ?? [first, last];
    drawChart(chart, all.filter(([d]) => d >= from && d <= to), a, alertDay, lang);
  };
  // The chart takes the width of its box, also when the window changes size (one chart at a time)
  if (chartObserver) chartObserver.disconnect();
  chartObserver = new ResizeObserver(() => draw());
  chartObserver.observe(chart);
  if (first === last) return chart;

  const [from, to] = state.periods.get(key) ?? [first, last];
  const asText = (d) => dayNumbers(addDays(meta.first_day, d), lang);
  const start = el("span"), end = el("span");
  const span = el("div", { class: "span" });
  const low = el("input", { type: "range", min: first, max: last, step: 1, value: from,
    "aria-label": `${text(lang, "range")} (1)` });
  const high = el("input", { type: "range", min: first, max: last, step: 1, value: to,
    "aria-label": `${text(lang, "range")} (2)` });
  // The chosen dates above their handles, and the span between the handles in indigo
  const place = (lo, hi) => {
    const p = (d) => (100 * (d - first)) / (last - first);
    start.textContent = asText(lo);
    end.textContent = asText(hi);
    start.style.left = `${p(lo)}%`;
    start.style.transform = `translateX(-${p(lo)}%)`;
    end.style.left = `${p(hi)}%`;
    end.style.transform = `translateX(-${p(hi)}%)`;
    span.style.left = `${p(lo)}%`;
    span.style.right = `${100 - p(hi)}%`;
  };
  const update = (moved) => {
    let lo = Number(low.value), hi = Number(high.value);
    if (lo > hi) {  // the handles do not cross
      if (moved === low) lo = hi; else hi = lo;
      low.value = lo; high.value = hi;
    }
    state.periods.set(key, [lo, hi]);
    place(lo, hi);
    draw();
  };
  low.addEventListener("input", () => update(low));
  high.addEventListener("input", () => update(high));
  const slider = el("div", { class: "range", role: "group", "aria-label": text(lang, "range") },
    start, end, el("div", { class: "rail" }), span, low, high);
  place(from, to);
  return el("div", {}, slider, chart);
}

// ---------------------------------------------------------------------------------------------------------------
// The chart of the daily risk score, drawn as SVG: the score from 0 to 1 as a line over a light area, the alert
// line (dashed, with its value), the alert day and, with the switch on, the failure day. Pointing at the chart
// marks the nearest day and shows its date and score.
// ---------------------------------------------------------------------------------------------------------------

const MONTH_TICKS = [1, 2, 7, 30, 91, 365];  // days between ticks: as d3/Vega choose them

/** The days of the x axis ticks, chosen as Vega does: about one every 40 pixels, at whole days, weeks (Sundays),
 * months or quarters. */
function timeTicks(from, to, width) {
  const span = Math.max(to - from, 1);
  const target = span / Math.max(Math.ceil(width / 40), 1);
  let i = MONTH_TICKS.findIndex((d) => d >= target);
  if (i === -1) i = MONTH_TICKS.length - 1;
  if (i > 0 && target / MONTH_TICKS[i - 1] < MONTH_TICKS[i] / target) i -= 1;
  const step = MONTH_TICKS[i];
  const ticks = [];
  for (let d = Math.ceil(from); d <= to; d += 1) {
    const day = addDays(meta.first_day, d);
    const date = new Date(Date.parse(day));
    const dom = date.getUTCDate(), month = date.getUTCMonth();
    const keep = step === 1 || (step === 2 && (dom - 1) % 2 === 0) || (step === 7 && date.getUTCDay() === 0)
      || (step === 30 && dom === 1) || (step === 91 && dom === 1 && month % 3 === 0)
      || (step === 365 && dom === 1 && month === 0);
    if (keep) ticks.push(d);
  }
  return ticks;
}

function tickLabel(d, lang) {
  const [, m, dd] = addDays(meta.first_day, d).split("-");
  return lang === "es" ? `${dd}/${m}` : `${MONTHS.en[Number(m) - 1]} ${dd}`;
}

function drawChart(container, pts, a, alertDay, lang) {
  const width = container.clientWidth;
  if (width === 0) return;
  const height = 340;
  const margin = { top: 8, right: 12, bottom: 73, left: 60 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const line = meta.threshold;

  // The x axis covers the days of the chart; a single day goes in the middle
  const from = pts.length ? pts[0][0] : 0;
  const to = pts.length ? pts[pts.length - 1][0] : 0;
  const x = (d) => margin.left + (to > from ? ((d - from) / (to - from)) * plotW : plotW / 2);
  const y = (v) => margin.top + (1 - v) * plotH;
  const ink = { fill: COLORS.ink, "font-size": 12 };

  const root = svgEl("svg", { viewBox: `0 0 ${width} ${height}`, role: "img",
    "aria-label": `${text(lang, "history")}: ${a.serial}` });

  // Grid, axes and their labels
  const grid = svgEl("g", { stroke: COLORS.grid, "stroke-width": 0.6 });
  for (let i = 0; i <= 10; i += 1) {
    const v = i / 10;
    grid.append(svgEl("line", { x1: margin.left, x2: margin.left + plotW, y1: y(v), y2: y(v) }));
    const label = svgEl("text", { ...ink, x: margin.left - 7, y: y(v), "text-anchor": "end",
      "dominant-baseline": i === 10 ? "hanging" : i === 0 ? "auto" : "middle" }, number(v, lang, 1));
    root.append(label);
  }
  const ticks = pts.length ? timeTicks(from, to, plotW) : [];
  const labels = ticks.map((d) => {
    grid.append(svgEl("line", { x1: x(d), x2: x(d), y1: margin.top, y2: margin.top + plotH }));
    const nearLeft = x(d) - margin.left < 15, nearRight = margin.left + plotW - x(d) < 15;
    const words = tickLabel(d, lang);
    const w = words.length * 6.6;  // about the width of the label at 12 px
    const anchor = nearLeft ? "start" : nearRight ? "end" : "middle";
    const left = anchor === "start" ? x(d) : anchor === "end" ? x(d) - w : x(d) - w / 2;
    return { d, words, anchor, left, right: left + w };
  });
  // Labels that would overlap: every other one is left out until none does, as Vega does on narrow charts
  let shown = labels;
  const overlaps = (list) => list.some((l, i) => i > 0 && l.left < list[i - 1].right + 3);
  while (shown.length > 1 && overlaps(shown)) shown = shown.filter((_, i) => i % 2 === 0);
  for (const l of shown) {
    root.append(svgEl("text", { ...ink, x: x(l.d), y: margin.top + plotH + 20, "text-anchor": l.anchor }, l.words));
  }
  root.prepend(grid);
  root.append(svgEl("text", { ...ink, "font-size": 14, "font-weight": 600, x: margin.left + plotW / 2,
    y: margin.top + plotH + 48, "text-anchor": "middle" }, text(lang, "date")));
  root.append(svgEl("text", { ...ink, "font-size": 14, "font-weight": 600, "text-anchor": "middle",
    transform: `translate(${margin.left - 44},${margin.top + plotH / 2}) rotate(-90)` }, text(lang, "score")));

  // The score: a light area and a line
  if (pts.length) {
    const path = pts.map(([d, v], i) => `${i ? "L" : "M"}${x(d).toFixed(2)},${y(v).toFixed(2)}`).join("");
    root.append(svgEl("path", { d: `${path}L${x(to).toFixed(2)},${y(0)}L${x(from).toFixed(2)},${y(0)}Z`,
      fill: COLORS.area, "fill-opacity": 0.15 }));
    root.append(svgEl("path", { d: path, fill: "none", stroke: COLORS.line, "stroke-width": 3,
      "stroke-linejoin": "round", "stroke-linecap": "round" }));
  }

  // The alert line, with its value
  root.append(svgEl("line", { x1: margin.left, x2: margin.left + plotW, y1: y(line), y2: y(line),
    stroke: COLORS.alertLine, "stroke-width": 2, "stroke-dasharray": "6 4" }));
  root.append(svgEl("text", { x: margin.left + 4, y: y(line) - 6, fill: COLORS.ink, "font-size": 11,
    "font-weight": "bold" }, text(lang, "line_label", { line: score(line, lang) })));

  // The alert day and the failure day, only if they fall inside the chart; each label on the side with room
  const offset = (day) => (day === null ? null : Math.round((Date.parse(day) - Date.parse(meta.first_day)) / 86400000));
  const marks = [[offset(alertDay), text(lang, "alert_mark"), COLORS.muted, COLORS.ink],
    [state.showOutcome ? offset(a.failure_day) : null, text(lang, "failure_mark"), COLORS.failure, COLORS.failure]]
    .filter(([d]) => d !== null && pts.length && d >= from && d <= to);
  const middle = from + (to - from) / 2;
  marks.forEach(([d, label, color, labelColor], row) => {
    const right = d > middle;
    root.append(svgEl("line", { x1: x(d), x2: x(d), y1: margin.top, y2: margin.top + plotH, stroke: color,
      "stroke-width": 2 }));
    root.append(svgEl("text", { x: x(d) + (right ? -4 : 4), y: margin.top + 11 + 14 * row, fill: labelColor,
      "font-size": 11, "font-weight": "bold", "text-anchor": right ? "end" : "start" }, label));
  });

  // Pointing at the chart: the nearest day, marked with a dot, and a box with its date and score
  const dot = svgEl("circle", { r: 5, fill: COLORS.line, visibility: "hidden" });
  root.append(dot);
  const box = el("div", { class: "tooltip", role: "status" });
  const hide = () => { dot.setAttribute("visibility", "hidden"); box.style.display = "none"; };
  root.addEventListener("pointermove", (event) => {
    if (!pts.length) return;
    const bounds = root.getBoundingClientRect();
    const px = ((event.clientX - bounds.left) / bounds.width) * width;
    let best = pts[0];
    for (const p of pts) if (Math.abs(x(p[0]) - px) < Math.abs(x(best[0]) - px)) best = p;
    dot.setAttribute("cx", x(best[0]));
    dot.setAttribute("cy", y(best[1]));
    dot.setAttribute("visibility", "visible");
    box.replaceChildren(
      el("div", {}, el("b", { text: text(lang, "date") }), dayLabel(addDays(meta.first_day, best[0]), lang)),
      el("div", {}, el("b", { text: text(lang, "score") }), score(best[1], lang)));
    box.style.display = "block";
    const left = (x(best[0]) / width) * bounds.width;
    box.style.left = `${Math.min(Math.max(left - box.offsetWidth / 2, 0), bounds.width - box.offsetWidth)}px`;
    box.style.top = `${(y(best[1]) / height) * bounds.height - box.offsetHeight - 12}px`;
  });
  root.addEventListener("pointerleave", hide);
  container.replaceChildren(root, box);
}

// ---------------------------------------------------------------------------------------------------------------
// Putting it together
// ---------------------------------------------------------------------------------------------------------------

let renderCount = 0;  // how many times the page was drawn: only the latest one is shown

async function render() {
  const thisRender = ++renderCount;
  let data;
  try {
    data = await dayData(state.day);
  } catch (error) {
    $("day-content").replaceChildren(el("p", { class: "loading", text: text(state.lang, "load_error") }));
    console.error(error);
    return;
  }
  if (thisRender !== renderCount) return;  // a newer day was chosen meanwhile
  renderTop(data);
  const content = data.alerts.length
    ? [renderList(data), renderDrive(data)]
    : [el("div", { class: "note info", text: text(state.lang, "no_alerts") })];
  $("day-content").replaceChildren(...content);
  // The days before and after, ready for the arrows: on the first or last day of a month, the next month's file
  for (const near of [addDays(state.day, -1), addDays(state.day, 1)]) {
    if (near >= meta.first_day && near <= meta.last_list_day) monthData(near.slice(0, 7)).catch(() => {});
  }
}

function setDay(day) {
  if (!day) return;
  state.day = day < meta.first_day ? meta.first_day : day > meta.last_list_day ? meta.last_list_day : day;
  render();
}

async function start() {
  try {
    meta = await getJSON("data/meta.json");
  } catch (error) {
    $("day-content").replaceChildren(el("p", { class: "loading", text: text(state.lang, "load_error") }));
    console.error(error);
    return;
  }
  let total = 0;
  for (const [day, n] of Object.entries(meta.new_alerts).sort()) {
    reviewedBefore.set(day, total);
    total += n;
  }
  state.day = meta.test_start;

  $("lang").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (button && button.dataset.lang !== state.lang) {
      state.lang = button.dataset.lang;
      render();
    }
  });
  $("previous").addEventListener("click", () => setDay(addDays(state.day, -1)));
  $("next").addEventListener("click", () => setDay(addDays(state.day, 1)));
  $("day-input").addEventListener("change", (event) => setDay(event.target.value));
  $("outcome").addEventListener("change", (event) => {
    state.showOutcome = event.target.checked;
    render();
  });
  render();
}

start();
