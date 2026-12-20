// Darstellung: Markdown + LaTeX, Funktionsgraphen, Diagramme, Blöcke.

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function tex(src, display) {
  try {
    return window.katex.renderToString(src, { displayMode: display, throwOnError: false, strict: "ignore", trust: false });
  } catch (e) {
    return `<code class="tex-err">${esc(src)}</code>`;
  }
}

function inline(s) {
  return s
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*(?!\s)(.+?)\*/g, "$1<em>$2</em>")
    .replace(/__(.+?)__/g, "<u>$1</u>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
}

// Mini-Markdown mit LaTeX: $...$ inline, $$...$$ abgesetzt, \( \) und \[ \] ebenfalls.
export function md(src) {
  const math = [];
  let s = String(src ?? "");
  const keep = (html) => { math.push(html); return `\u0000${math.length - 1}\u0000`; };
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, m) => keep(tex(m.trim(), true)));
  s = s.replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => keep(tex(m.trim(), true)));
  s = s.replace(/\\\(([\s\S]+?)\\\)/g, (_, m) => keep(tex(m, false)));
  s = s.replace(/(^|[^\\])\$([^\n$]+?)\$/g, (_, pre, m) => pre + keep(tex(m, false)));
  // LaTeX-Textbefehle ausserhalb von $…$ (z.B. \textbf{Viel Erfolg}) in Markdown übersetzen
  for (let k = 0; k < 3; k++) {
    s = s.replace(/\\textbf\{([^{}]*)\}/g, "\u0001B$1\u0001b")
      .replace(/\\(?:textit|emph)\{([^{}]*)\}/g, "\u0001I$1\u0001i")
      .replace(/\\underline\{([^{}]*)\}/g, "\u0001U$1\u0001u")
      .replace(/\\texttt\{([^{}]*)\}/g, "\u0001T$1\u0001t")
      .replace(/\\(?:textrm|textsf|mbox|text)\{([^{}]*)\}/g, "$1");
  }
  s = s.replace(/\\(?:section|subsection)\*?\{([^{}]*)\}/g, (m, t) => (m.includes("subsection") ? "### " : "## ") + t)
    .replace(/\\begin\{(?:itemize|enumerate)\}|\\end\{(?:itemize|enumerate)\}/g, "")
    .replace(/^\s*\\item\s*/gm, "- ")
    .replace(/\\\\(\s*)/g, "\n")
    .replace(/\\(?:newline|par)\b\s*/g, "\n")
    .replace(/\\(?:quad|qquad)\b/g, " ")
    .replace(/\\%/g, "%").replace(/\\&/g, "&");
  s = esc(s).replace(/\\\$/g, "$");

  const lines = s.split("\n");
  const out = [];
  let list = null;
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const raw of lines) {
    const line = raw.trimEnd();
    let m;
    if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) {
      if (list !== "ul") { closeList(); out.push("<ul>"); list = "ul"; }
      out.push(`<li>${inline(m[1])}</li>`);
    } else if ((m = line.match(/^\s*(\d+)[.)]\s+(.*)$/))) {
      if (list !== "ol") { closeList(); out.push(`<ol start="${m[1]}">`); list = "ol"; }
      out.push(`<li>${inline(m[2])}</li>`);
    } else if ((m = line.match(/^(#{1,3})\s+(.*)$/))) {
      closeList(); const n = m[1].length + 2;
      out.push(`<h${n}>${inline(m[2])}</h${n}>`);
    } else if (line.trim() === "") {
      closeList(); out.push('<div class="gap"></div>');
    } else {
      closeList(); out.push(`<p>${inline(line)}</p>`);
    }
  }
  closeList();
  const TAGS = { B: "<strong>", b: "</strong>", I: "<em>", i: "</em>", U: "<u>", u: "</u>", T: "<code>", t: "</code>" };
  return out.join("").replace(/\u0001([BbIiUuTt])/g, (_, k) => TAGS[k]).replace(/\u0000(\d+)\u0000/g, (_, i) => math[+i]);
}

// ---------- Sicherer Formel-Parser für Funktionsgraphen ----------
const FN = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  arcsin: Math.asin, arccos: Math.acos, arctan: Math.atan, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
  sqrt: Math.sqrt, abs: Math.abs, ln: Math.log, log: Math.log10, lg: Math.log10, exp: Math.exp,
  floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign,
};
const CONST = { pi: Math.PI, e: Math.E };

export function compileExpr(src) {
  const s = String(src).replace(/\s+/g, "").replace(/·/g, "*").replace(/,/g, ".").replace(/π/g, "pi")
    .replace(/^(f\(x\)|y)=/i, "");
  let i = 0;
  const peek = () => s[i];
  const err = (msg) => { throw new Error(msg + " bei Position " + (i + 1)); };
  function number() {
    const m = s.slice(i).match(/^\d*\.?\d+(e[+-]?\d+)?/i);
    if (!m) err("Zahl erwartet"); i += m[0].length; const v = parseFloat(m[0]); return () => v;
  }
  function primary() {
    const c = peek();
    if (c === "(") { i++; const e = expr(); if (peek() !== ")") err(") fehlt"); i++; return e; }
    if (c === "|") { i++; const e = expr(); if (peek() !== "|") err("| fehlt"); i++; return (x) => Math.abs(e(x)); }
    if (/[\d.]/.test(c || "")) return number();
    const m = s.slice(i).match(/^[a-zA-Z]+/);
    if (!m) err("Unerwartetes Zeichen");
    let name = m[0].toLowerCase();
    // längsten bekannten Namen am Anfang nehmen (z.B. "xsin" -> x * sin)
    if (name === "x") { i++; return (x) => x; }
    const known = [...Object.keys(FN), ...Object.keys(CONST), "x"].sort((a, b) => b.length - a.length)
      .find((k) => name.startsWith(k));
    if (!known) err(`Unbekannt: "${m[0]}"`);
    i += known.length;
    if (known === "x") return (x) => x;
    if (known in CONST) { const v = CONST[known]; return () => v; }
    const f = FN[known];
    const arg = peek() === "-" ? unary() : primary();
    return (x) => f(arg(x));
  }
  function power() {
    const base = primary();
    if (peek() === "^") { i++; const ex = unary(); return (x) => Math.pow(base(x), ex(x)); }
    return base;
  }
  function unary() {
    if (peek() === "-") { i++; const u = unary(); return (x) => -u(x); }
    if (peek() === "+") { i++; return unary(); }
    return power();
  }
  function term() {
    let l = unary();
    for (;;) {
      const c = peek();
      if (c === "*" || c === "/") { i++; const r = unary(); const a = l; l = c === "*" ? (x) => a(x) * r(x) : (x) => a(x) / r(x); }
      else if (c && /[a-zA-Z(\d.]/.test(c)) { const r = unary(); const a = l; l = (x) => a(x) * r(x); }
      else return l;
    }
  }
  function expr() {
    let l = term();
    while (peek() === "+" || peek() === "-") {
      const c = s[i++]; const r = term(); const a = l;
      l = c === "+" ? (x) => a(x) + r(x) : (x) => a(x) - r(x);
    }
    return l;
  }
  if (!s) throw new Error("Leere Formel");
  const f = expr();
  if (i < s.length) err("Unerwartetes Zeichen");
  return f;
}

const PALETTE = ["#2563eb", "#e11d48", "#16a34a", "#d97706", "#7c3aed", "#0891b2", "#db2777", "#65a30d"];
export const color = (i) => PALETTE[i % PALETTE.length];

const charts = new WeakMap();
export function drawChart(canvas, b) {
  if (!window.Chart) return;
  const old = charts.get(canvas); if (old) old.destroy();
  const css = getComputedStyle(document.documentElement);
  const fg = css.getPropertyValue("--fg").trim() || "#222";
  const grid = css.getPropertyValue("--line").trim() || "#ddd";
  let cfg;
  const nums = (t) => String(t || "").split(/[;\n]/).map((v) => parseFloat(v.replace(",", "."))).filter((v) => !isNaN(v));
  const list = (t) => String(t || "").split(/[;\n]/).map((v) => v.trim()).filter(Boolean);
  if (b.kind === "function") {
    const xmin = +b.xmin || -5, xmax = +b.xmax || 5;
    const fns = list(b.functions);
    const datasets = fns.map((src, k) => {
      let f; try { f = compileExpr(src); } catch { return null; }
      const pts = []; const N = 400;
      for (let j = 0; j <= N; j++) {
        const x = xmin + (xmax - xmin) * j / N; const y = f(x);
        pts.push({ x, y: isFinite(y) && Math.abs(y) < 1e6 ? y : null });
      }
      return { label: src, data: pts, borderColor: color(k), backgroundColor: color(k), borderWidth: 2.5, pointRadius: 0, tension: 0, spanGaps: false };
    }).filter(Boolean);
    const scale = (min, max, title) => ({ type: "linear", min, max, title: { display: !!title, text: title, color: fg },
      grid: { color: (c) => (c.tick && c.tick.value === 0 ? fg : grid) }, ticks: { color: fg } });
    cfg = { type: "line", data: { datasets }, options: { animation: false, maintainAspectRatio: false, parsing: false,
      scales: { x: scale(xmin, xmax, b.xlabel || "x"), y: scale(b.ymin === "" || b.ymin == null ? undefined : +b.ymin, b.ymax === "" || b.ymax == null ? undefined : +b.ymax, b.ylabel || "y") },
      plugins: { legend: { labels: { color: fg } }, tooltip: { enabled: true } } } };
  } else {
    const labels = list(b.labels);
    const series = String(b.values || "").split("\n").filter((l) => l.trim()).map((line, k) => {
      const [name, vals] = line.includes(":") ? [line.split(":")[0].trim(), line.split(":").slice(1).join(":")] : ["Reihe " + (k + 1), line];
      return { name, data: nums(vals.replace(/,(?=\s)/g, ";")) };
    });
    const type = b.kind === "scatter" ? "scatter" : b.kind;
    const datasets = series.map((sr, k) => ({
      label: sr.name, data: type === "scatter" ? sr.data.map((y, j) => ({ x: parseFloat(labels[j]) || j, y })) : sr.data,
      backgroundColor: type === "pie" || type === "doughnut" ? labels.map((_, j) => color(j)) : color(k) + (type === "line" ? "" : "cc"),
      borderColor: type === "pie" || type === "doughnut" ? "#fff" : color(k), borderWidth: 2, tension: 0.2, pointRadius: type === "scatter" ? 5 : 3,
    }));
    const round = type === "pie" || type === "doughnut";
    cfg = { type, data: { labels, datasets }, options: { animation: false, maintainAspectRatio: false,
      scales: round ? {} : { x: { title: { display: !!b.xlabel, text: b.xlabel, color: fg }, ticks: { color: fg }, grid: { color: grid } },
        y: { beginAtZero: true, title: { display: !!b.ylabel, text: b.ylabel, color: fg }, ticks: { color: fg }, grid: { color: grid } } },
      plugins: { legend: { display: round || datasets.length > 1, labels: { color: fg } } } } };
  }
  charts.set(canvas, new window.Chart(canvas, cfg));
}

export function fmtTime(sec) {
  sec = Math.max(0, Math.ceil(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const p = (n) => String(n).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
}

// Umfrage-Ergebnisse auszählen
export function tally(poll, votes) {
  const vs = votes.filter((v) => v.poll_id === poll.id && v.round === poll.round);
  const counts = {}; (poll.options || []).forEach((o) => (counts[o.id] = 0));
  const texts = []; const nums = [];
  for (const v of vs) {
    const a = v.answer || {};
    if (poll.kind === "text") { (a.texts || [a.text]).forEach((t) => { if (t) texts.push(String(t).slice(0, 60)); }); }
    else if (poll.kind === "scale") { if (typeof a.value === "number") nums.push(a.value); }
    else (a.ids || []).forEach((id) => { if (id in counts) counts[id]++; });
  }
  return { n: vs.length, counts, texts, nums };
}

export function resultsHTML(poll, t) {
  if (!t.n) return `<p class="muted">Noch keine Antworten.</p>`;
  if (poll.kind === "text") {
    const freq = {};
    t.texts.forEach((x) => { const k = x.trim().toLowerCase(); freq[k] = (freq[k] || { text: x.trim(), n: 0 }); freq[k].n++; });
    const items = Object.values(freq).sort((a, b) => b.n - a.n);
    const max = items[0]?.n || 1;
    return `<div class="cloud">${items.map((it, k) =>
      `<span style="font-size:${(0.9 + 1.6 * it.n / max).toFixed(2)}em;color:${color(k)}">${esc(it.text)}${it.n > 1 ? ` <small>×${it.n}</small>` : ""}</span>`).join("")}</div>
      <p class="muted">${t.n} Antwort${t.n === 1 ? "" : "en"}</p>`;
  }
  if (poll.kind === "scale") {
    const min = +poll.min || 1, max = +poll.max || 5;
    const avg = t.nums.reduce((a, b) => a + b, 0) / (t.nums.length || 1);
    const bins = []; for (let v = min; v <= max; v++) bins.push({ v, n: t.nums.filter((x) => x === v).length });
    const top = Math.max(1, ...bins.map((b) => b.n));
    return `<div class="histo">${bins.map((b) => `<div class="hcol"><div class="hbar" style="height:${(100 * b.n / top).toFixed(0)}%"><span>${b.n || ""}</span></div><div class="hlab">${b.v}</div></div>`).join("")}</div>
      <p class="muted">Ø ${avg.toFixed(1).replace(".", ",")} · ${t.n} Antwort${t.n === 1 ? "" : "en"}</p>`;
  }
  const total = poll.kind === "multi" ? t.n : Object.values(t.counts).reduce((a, b) => a + b, 0) || 1;
  return `<div class="bars">${(poll.options || []).map((o, k) => {
    const c = t.counts[o.id] || 0; const pct = Math.round(100 * c / (total || 1));
    const ok = poll.showCorrect && poll.correct && poll.correct.includes(o.id);
    return `<div class="barrow ${ok ? "correct" : ""}"><div class="barlabel">${ok ? "✓ " : ""}${md(o.text)}</div>
      <div class="bartrack"><div class="barfill" style="width:${pct}%;background:${color(k)}"></div><span>${c} · ${pct}%</span></div></div>`;
  }).join("")}</div><p class="muted">${t.n} Teilnehmende</p>`;
}
