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

// ---------- LaTeX-Textbefehle (ausserhalb von $…$) ----------
const TEXCOLORS = { red: "#dc2626", blue: "#2563eb", green: "#16a34a", orange: "#ea580c", purple: "#7c3aed", violet: "#7c3aed",
  yellow: "#ca8a04", brown: "#92400e", gray: "#6b7280", grey: "#6b7280", black: "#111827", white: "#ffffff", cyan: "#0891b2",
  magenta: "#c026d3", pink: "#db2777", teal: "#0d9488", olive: "#4d7c0f", lime: "#65a30d", darkgray: "#374151", lightgray: "#d1d5db" };
const texColor = (c) => { c = String(c || "").trim(); return /^#[0-9a-f]{3,6}$/i.test(c) ? c : TEXCOLORS[c.toLowerCase()] || null; };
const SIZES = { tiny: ".6em", scriptsize: ".7em", footnotesize: ".8em", small: ".9em", normalsize: "1em", large: "1.2em", Large: "1.44em", LARGE: "1.73em", huge: "2.07em", Huge: "2.49em" };
const ENVS = { center: "tx-center", flushleft: "tx-left", flushright: "tx-right", quote: "tx-quote", quotation: "tx-quote" };
const IGNORE = new Set(["noindent", "centering", "raggedright", "raggedleft", "indent", "normalfont", "maketitle", "clearpage", "newpage", "pagebreak", "linebreak", "vfill", "hfill", "smallskip", "medskip", "bigskip", "displaystyle", "selectfont"]);

// Ersetzt Textbefehle durch Platzhalter; tag(open, close) liefert Marken, die nach dem Escapen zu HTML werden.
function latexText(s, tag, keep) {
  const wrap = (open, close, inner) => { const [a, b] = tag(open, close); return a + inner + b; };
  // Sonderzeichen und einfache Ersetzungen
  s = s.replace(/\\(%|&|#|_|\{|\}|\$)/g, (_, c) => ({ "{": "\u0005", "}": "\u0006", "&": "\u0008" }[c] || c))
    .replace(/\\(?:ldots|dots|textellipsis)\b\s?/g, "…").replace(/\\LaTeX\b\s?/g, "LaTeX").replace(/\\TeX\b\s?/g, "TeX")
    .replace(/\\glqq\b\s?|"`/g, "„").replace(/\\grqq\b\s?|"'/g, "“").replace(/\\(?:euro|EUR)\b(\{\})?/g, "€")
    .replace(/\\S\b\s?/g, "§").replace(/\\today\b/g, new Date().toLocaleDateString("de-CH"))
    .replace(/(^|[^\\])\\(?:,|;|:|!)/g, "$1 ").replace(/\\(?:quad|qquad)\b\s?/g, "  ");
  // Aufzählungen
  for (let k = 0; k < 3; k++) {
    s = s.replace(/\\begin\{(itemize|enumerate|description)\}((?:(?!\\begin\{(?:itemize|enumerate|description)\})[\s\S])*?)\\end\{\1\}/g, (_, env, body) =>
      "\n" + body.replace(/\s*\\item\s*(?:\[([^\]]*)\])?\s*/g, (m, lab) =>
        "\n" + (env === "enumerate" ? "1. " : "- ") + (lab ? wrap("<strong>", "</strong>", lab) + " " : "")).trim() + "\n");
  }
  // Befehle mit Argumenten (innen zuerst)
  for (let k = 0; k < 6; k++) {
    const before = s;
    s = s.replace(/\\textcolor\{([^{}]*)\}\{([^{}]*)\}/g, (m, c, t) => { const col = texColor(c); return col ? wrap(`<span style="color:${col}">`, "</span>", t) : t; })
      .replace(/\\colorbox\{([^{}]*)\}\{([^{}]*)\}/g, (m, c, t) => { const col = texColor(c); return col ? wrap(`<span class="tx-box" style="background:${col}">`, "</span>", t) : t; })
      .replace(/\{\\color\{([^{}]*)\}\s*([^{}]*)\}/g, (m, c, t) => { const col = texColor(c); return col ? wrap(`<span style="color:${col}">`, "</span>", t) : t; })
      .replace(/\\textbf\{([^{}]*)\}/g, (m, t) => wrap("<strong>", "</strong>", t))
      .replace(/\{\\(?:bfseries|bf)\s+([^{}]*)\}/g, (m, t) => wrap("<strong>", "</strong>", t))
      .replace(/\\(?:textit|emph|textsl)\{([^{}]*)\}/g, (m, t) => wrap("<em>", "</em>", t))
      .replace(/\{\\(?:itshape|it|em)\s+([^{}]*)\}/g, (m, t) => wrap("<em>", "</em>", t))
      .replace(/\\underline\{([^{}]*)\}/g, (m, t) => wrap("<u>", "</u>", t))
      .replace(/\\(?:sout|st)\{([^{}]*)\}/g, (m, t) => wrap("<s>", "</s>", t))
      .replace(/\\texttt\{([^{}]*)\}/g, (m, t) => wrap("<code>", "</code>", t))
      .replace(/\\textsc\{([^{}]*)\}/g, (m, t) => wrap('<span class="tx-sc">', "</span>", t))
      .replace(/\\(?:fbox|framebox)\{([^{}]*)\}/g, (m, t) => wrap('<span class="tx-fbox">', "</span>", t))
      .replace(/\\(?:textrm|textsf|textnormal|textup|mbox|text|hbox)\{([^{}]*)\}/g, "$1")
      .replace(/\\textsuperscript\{([^{}]*)\}/g, (m, t) => wrap("<sup>", "</sup>", t))
      .replace(/\\textsubscript\{([^{}]*)\}/g, (m, t) => wrap("<sub>", "</sub>", t))
      .replace(/\\href\{(https?:\/\/[^{}\s]*)\}\{([^{}]*)\}/g, (m, u, t) => wrap(`<a href="${esc(u)}" target="_blank" rel="noopener">`, "</a>", t))
      .replace(/\\url\{(https?:\/\/[^{}\s]*)\}/g, (m, u) => wrap(`<a href="${esc(u)}" target="_blank" rel="noopener">`, "</a>", u))
      .replace(/\{\\(tiny|scriptsize|footnotesize|small|normalsize|large|Large|LARGE|huge|Huge)\s+([^{}]*)\}/g, (m, z, t) => wrap(`<span style="font-size:${SIZES[z]}">`, "</span>", t))
      .replace(/\\(tiny|scriptsize|footnotesize|small|normalsize|large|Large|LARGE|huge|Huge)\{([^{}]*)\}/g, (m, z, t) => wrap(`<span style="font-size:${SIZES[z]}">`, "</span>", t))
      .replace(/\\(section|subsection|subsubsection|paragraph)\*?\{([^{}]*)\}/g, (m, c, t) => "\n" + ({ section: "## ", subsection: "### ", subsubsection: "### " }[c] || "") + (c === "paragraph" ? wrap("<strong>", "</strong>", t) : t) + "\n")
      .replace(/\\(?:vspace|hspace|vskip)\*?\{[^{}]*\}/g, (m) => (m.startsWith("\\v") ? "\n\n" : " "));
    if (s === before) break;
  }
  // Grösse ohne Klammern: gilt bis Zeilenende
  s = s.replace(/\\(tiny|scriptsize|footnotesize|small|normalsize|large|Large|LARGE|huge|Huge)\b\s*([^\n]*)/g, (m, z, t) => wrap(`<span style="font-size:${SIZES[z]}">`, "</span>", t))
    .replace(/\\(?:bfseries|bf)\b\s*([^\n]*)/g, (m, t) => wrap("<strong>", "</strong>", t))
    .replace(/\\(?:itshape|it)\b\s*([^\n]*)/g, (m, t) => wrap("<em>", "</em>", t));
  // Tabellen
  s = s.replace(/\\begin\{tabular\}\{[^{}]*\}([\s\S]*?)\\end\{tabular\}/g, (_, body) => {
    const rows = body.split(/\\\\/).map((r) => r.replace(/\\hline|\\toprule|\\midrule|\\bottomrule|\\cline\{[^}]*\}/g, "").trim()).filter(Boolean);
    return "\n" + keep(`<table class="tx-table">${rows.map((r) => `<tr>${r.split("&").map((c) => `<td>${inline(esc(c.trim()))}</td>`).join("")}</tr>`).join("")}</table>`) + "\n";
  });
  // Umgebungen center/flushright/quote … als eigene Zeilen-Marken
  s = s.replace(/\\begin\{(center|flushleft|flushright|quote|quotation)\}/g, (_, e) => `\n\u0002${e}\n`)
    .replace(/\\end\{(center|flushleft|flushright|quote|quotation)\}/g, (_, e) => `\n\u0002/${e}\n`)
    .replace(/\\begin\{(?:minipage|document)\}(\{[^{}]*\})?|\\end\{(?:minipage|document)\}/g, "")
    .replace(/\\(?:hline|hrule|rule\{[^{}]*\}\{[^{}]*\})/g, "\n\u0002hr\n")
    .replace(/\\\\(\[[^\]]*\])?/g, "\n").replace(/\\(?:newline|par|break)\b\s*/g, "\n");
  // Unbekannte Befehle sichtbar markieren
  s = s.replace(/\\([a-zA-Z]+)\*?/g, (m, name) => IGNORE.has(name) ? "" : wrap(`<span class="tex-unknown" title="Unbekannter LaTeX-Befehl">`, "</span>", "\u0007" + name));
  return s;
}

// Mini-Markdown mit LaTeX: $...$ inline, $$...$$ abgesetzt, \( \) und \[ \] ebenfalls,
// dazu gängige LaTeX-Textbefehle (\textbf, center, itemize, tabular, \textcolor …).
export function md(src) {
  const math = [], tags = [];
  let s = String(src ?? "");
  const keep = (html) => { math.push(html); return `\u0000${math.length - 1}\u0000`; };
  const tag = (open, close) => { tags.push(open, close); return [`\u0001${tags.length - 2}\u0001`, `\u0001${tags.length - 1}\u0001`]; };
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, m) => keep(tex(m.trim(), true)));
  s = s.replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => keep(tex(m.trim(), true)));
  s = s.replace(/\\\(([\s\S]+?)\\\)/g, (_, m) => keep(tex(m, false)));
  s = s.replace(/\\begin\{(equation|align|gather|multline)(\*?)\}([\s\S]+?)\\end\{\1\2\}/g, (_, e, st, m) => keep(tex(e === "align" ? `\\begin{aligned}${m}\\end{aligned}` : m.trim(), true)));
  s = s.replace(/(^|[^\\])\$([^\n$]+?)\$/g, (_, pre, m) => pre + keep(tex(m, false)));
  s = latexText(s, tag, keep)
    .replace(/\n*(\u0002[^\n]*)\n*/g, "\n$1\n")   // keine Leerzeilen um center/hr …
    .replace(/\n{3,}/g, "\n\n").replace(/^\s*\n|\n\s*$/g, "");
  s = esc(s).replace(/\\\$/g, "$");

  const lines = s.split("\n");
  const out = [];
  let list = null;
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const raw of lines) {
    const line = raw.trimEnd();
    let m;
    if ((m = line.match(/^\s*\u0000(\d+)\u0000\s*$/)) && /^<table/.test(math[+m[1]])) {
      closeList(); out.push(math[+m[1]]);
    } else if ((m = line.match(/^\s*\u0002(\/?)(center|flushleft|flushright|quote|quotation|hr)\s*$/))) {
      closeList();
      if (m[2] === "hr") out.push("<hr>");
      else out.push(m[1] ? "</div>" : `<div class="${ENVS[m[2]]}">`);
    } else if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) {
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
  let html = out.join("").replace(/(<div class="gap"><\/div>)+/g, '<div class="gap"></div>');
  for (let k = 0; k < 3 && /[\u0000\u0001]/.test(html); k++) {
    html = html.replace(/\u0001(\d+)\u0001/g, (_, i) => tags[+i]).replace(/\u0000(\d+)\u0000/g, (_, i) => math[+i]);
  }
  return html.replace(/\u0005/g, "{").replace(/\u0006/g, "}").replace(/\u0007/g, "\\").replace(/\u0008/g, "&amp;");
}

// Für den Editor: welche Befehle konnten nicht dargestellt werden?
export function texProblems(el) {
  const unknown = [...new Set([...el.querySelectorAll(".tex-unknown")].map((x) => x.textContent))];
  const errs = [...el.querySelectorAll(".katex-error, .tex-err")].map((x) => x.getAttribute("title") || x.textContent).slice(0, 3);
  return { unknown, errs };
}

// ---------- Sicherer Formel-Parser für Funktionsgraphen ----------
const FN = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  arcsin: Math.asin, arccos: Math.acos, arctan: Math.atan, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
  sqrt: Math.sqrt, abs: Math.abs, ln: Math.log, log: Math.log10, lg: Math.log10, exp: Math.exp,
  floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign,
};
const CONST = { pi: Math.PI, e: Math.E };

// Formel-Parser: liefert eine Funktion f(x) mit f.tex = schöne LaTeX-Darstellung.
const TEXFN = { sin: "\\sin", cos: "\\cos", tan: "\\tan", asin: "\\arcsin", acos: "\\arccos", atan: "\\arctan", arcsin: "\\arcsin",
  arccos: "\\arccos", arctan: "\\arctan", sinh: "\\sinh", cosh: "\\cosh", tanh: "\\tanh", ln: "\\ln", log: "\\log", lg: "\\lg",
  floor: "\\operatorname{floor}", ceil: "\\operatorname{ceil}", round: "\\operatorname{round}", sign: "\\operatorname{sgn}" };
const texNum = (m) => m.replace(/e([+-]?\d+)$/i, "\\cdot 10^{$1}").replace(".", "{,}");
export function compileExpr(src, v = "x") {
  v = String(v || "x").toLowerCase();
  const s = String(src).replace(/\s+/g, "").replace(/·|⋅/g, "*").replace(/,/g, ".").replace(/π/g, "pi")
    .replace(/^(f\(x\)|y)=/i, "");
  let i = 0;
  const peek = () => s[i];
  const err = (msg) => { throw new Error(msg + " bei Position " + (i + 1)); };
  const N = (f, t, extra = {}) => ({ f, t, ...extra });
  const strip = (n) => (n.inner ? n.inner.t : n.t);
  function number() {
    const m = s.slice(i).match(/^\d*\.?\d+(e[+-]?\d+)?/i);
    if (!m) err("Zahl erwartet"); i += m[0].length; const val = parseFloat(m[0]); return N(() => val, texNum(m[0]), { num: true });
  }
  function primary() {
    const c = peek();
    if (c === "(") { i++; const e = expr(); if (peek() !== ")") err(") fehlt"); i++; return N(e.f, `\\left(${e.t}\\right)`, { inner: e }); }
    if (c === "|") { i++; const e = expr(); if (peek() !== "|") err("| fehlt"); i++; return N((x) => Math.abs(e.f(x)), `\\left|${e.t}\\right|`); }
    if (/[\d.]/.test(c || "")) return number();
    const m = s.slice(i).match(/^[a-zA-Z]+/);
    if (!m) err("Unerwartetes Zeichen");
    const name = m[0].toLowerCase();
    if (name[0] === v && !Object.keys(FN).some((k) => name.startsWith(k))) { i++; return N((x) => x, v); }
    const known = [...Object.keys(FN), ...Object.keys(CONST)].sort((a, b) => b.length - a.length).find((k) => name.startsWith(k));
    if (!known) err(`Unbekannt: "${m[0]}"`);
    i += known.length;
    if (known in CONST) { const val = CONST[known]; return N(() => val, known === "pi" ? "\\pi" : "\\mathrm{e}"); }
    const f = FN[known];
    const arg = peek() === "-" ? unary() : primary();
    if (known === "sqrt") return N((x) => f(arg.f(x)), `\\sqrt{${strip(arg)}}`);
    if (known === "abs") return N((x) => f(arg.f(x)), `\\left|${strip(arg)}\\right|`);
    if (known === "exp") return N((x) => f(arg.f(x)), `\\mathrm{e}^{${strip(arg)}}`);
    const at = arg.inner || arg.num || arg.t.length === 1 ? (arg.inner ? arg.t : `${arg.t}`) : `\\left(${arg.t}\\right)`;
    return N((x) => f(arg.f(x)), `${TEXFN[known]}${arg.inner ? "" : " "}${at}`, { fn: true });
  }
  function power() {
    const base = primary();
    if (peek() === "^") {
      i++; const ex = unary();
      const bt = base.fn ? `\\left(${base.t}\\right)` : base.t;
      return N((x) => Math.pow(base.f(x), ex.f(x)), `${bt}^{${strip(ex)}}`);
    }
    return base;
  }
  function unary() {
    if (peek() === "-") { i++; const u = unary(); return N((x) => -u.f(x), `-${u.t}`, { neg: true }); }
    if (peek() === "+") { i++; return unary(); }
    return power();
  }
  function term() {
    let l = unary();
    for (;;) {
      const c = peek();
      if (c === "*" || c === "/") {
        i++; const r = unary(); const a = l;
        l = c === "*" ? N((x) => a.f(x) * r.f(x), `${a.t} \\cdot ${r.neg ? `\\left(${r.t}\\right)` : r.t}`)
          : N((x) => a.f(x) / r.f(x), `\\frac{${strip(a)}}{${strip(r)}}`);
      } else if (c && /[a-zA-Z(\d.]/.test(c)) {
        const r = unary(); const a = l;
        const sep = /^\d/.test(r.t) || r.num ? " \\cdot " : /^\\[a-zA-Z]/.test(r.t) ? " " : "";
        l = N((x) => a.f(x) * r.f(x), `${a.t}${sep}${r.t}`);
      } else return l;
    }
  }
  function expr() {
    let l = term();
    while (peek() === "+" || peek() === "-") {
      const c = s[i++]; const r = term(); const a = l;
      l = c === "+" ? N((x) => a.f(x) + r.f(x), `${a.t} ${r.neg ? "" : "+ "}${r.t}`) : N((x) => a.f(x) - r.f(x), `${a.t} - ${r.neg ? `\\left(${r.t}\\right)` : r.t}`);
    }
    return l;
  }
  if (!s) throw new Error("Leere Formel");
  const root = expr();
  if (i < s.length) err("Unerwartetes Zeichen");
  const f = root.f; f.tex = root.t; return f;
}

// Zeilen „A: -10“, „v(t) = -10t“ oder einfach „x^2“ zerlegen
export function parseFnLines(text) {
  return String(text || "").split(/[;\n]/).map((l) => l.trim()).filter(Boolean).map((line, k) => {
    let name = "", v = "x", src = line, m;
    if ((m = line.match(/^([A-Za-zÄÖÜäöü][\w']{0,5})\s*\(\s*([a-zA-Z])\s*\)\s*=\s*(.+)$/))) { name = m[1]; v = m[2]; src = m[3]; }
    else if ((m = line.match(/^([^:=]{1,12}):\s*(.+)$/))) { name = m[1].trim(); src = m[2]; }
    let f = null, error = "";
    try { f = compileExpr(src, v); } catch (e) { error = e.message; }
    if (f && v !== "x" && !/[a-z]/i.test(src.replace(new RegExp(v, "g"), ""))) { /* ok */ }
    return { k, name, v, src, f, error, call: m && line.includes("(") && line.includes("=") };
  });
}
export const fnLetter = (k) => String.fromCharCode(65 + (k % 26));
export function fnLabel(fn, mode) {
  if (mode === "name") return esc(fn.name || fnLetter(fn.k));
  if (!fn.f) return esc(fn.src);
  const lhs = fn.name ? (fn.call ? `${fn.name}(${fn.v})` : fn.name) : "";
  return tex(`${lhs ? lhs + " = " : ""}${fn.f.tex}`, false);
}
export function legendHTML(b, off, role) {
  if (b.legend === "none") return "";
  return parseFnLines(b.functions).map((fn) => {
    if (role === "student" && (b.off || []).includes(fn.k)) return "";
    return `<button class="lg ${off.has(fn.k) ? "off" : ""}" data-fn="${fn.k}" title="${role === "student" ? "Ein-/ausblenden (nur bei dir)" : "Für alle ein-/ausblenden"}"><i style="background:${color(fn.k)}"></i>${fnLabel(fn, b.legend)}</button>`;
  }).join("");
}

const PALETTE = ["#2563eb", "#e11d48", "#16a34a", "#d97706", "#7c3aed", "#0891b2", "#db2777", "#65a30d"];
export const color = (i) => PALETTE[i % PALETTE.length];

const charts = new WeakMap();
export function drawChart(canvas, b, opts = {}) {
  if (!window.Chart) return;
  const old = charts.get(canvas); if (old) old.destroy();
  const css = getComputedStyle(canvas.isConnected ? canvas : document.documentElement);
  const fg = css.getPropertyValue("--fg").trim() || "#222";
  const grid = css.getPropertyValue("--line").trim() || "#ddd";
  let cfg;
  const nums = (t) => String(t || "").split(/[;\n]/).map((v) => parseFloat(v.replace(",", "."))).filter((v) => !isNaN(v));
  const list = (t) => String(t || "").split(/[;\n]/).map((v) => v.trim()).filter(Boolean);
  if (b.kind === "function") {
    const mini = !!opts.mini, off = opts.off || new Set(b.off || []);
    const xmin = b.xmin === "" || b.xmin == null || isNaN(+b.xmin) ? -5 : +b.xmin;
    const xmax = b.xmax === "" || b.xmax == null || isNaN(+b.xmax) ? 5 : +b.xmax;
    const fns = parseFnLines(b.functions);
    const datasets = fns.filter((fn) => fn.f).map((fn) => {
      const pts = []; const N = mini ? 160 : 400;
      for (let j = 0; j <= N; j++) {
        const x = xmin + (xmax - xmin) * j / N; const y = fn.f(x);
        pts.push({ x, y: isFinite(y) && Math.abs(y) < 1e6 ? y : null });
      }
      const c = opts.color || color(fn.k);
      return { label: fn.name || fn.src, data: pts, borderColor: c, backgroundColor: c, borderWidth: mini ? 3 : 2.5, pointRadius: 0, tension: 0, spanGaps: false, hidden: off.has(fn.k) };
    });
    const v = fns[0]?.v || "x";
    const mathFont = { family: "KaTeX_Math, 'Times New Roman', serif", size: mini ? 13 : 18 };
    const numFont = { family: "KaTeX_Main, 'Times New Roman', serif", size: mini ? 11 : 15 };
    const ticks = { color: fg, font: numFont, maxTicksLimit: mini ? 5 : 11 };
    const scale = (min, max, title) => ({ type: "linear", min, max, title: { display: !mini && !!title, text: title, color: fg, font: mathFont },
      grid: { color: (c) => (c.tick && c.tick.value === 0 ? fg : grid) }, ticks });
    const num = (x) => (x === "" || x == null || isNaN(+x) ? undefined : +x);
    const yScale = scale(num(b.ymin), num(b.ymax), b.ylabel || (fns[0]?.call ? `${fns[0].name}(${v})` : "y"));
    if (opts.ystep) yScale.ticks = { ...ticks, stepSize: opts.ystep, maxTicksLimit: 12 };
    cfg = { type: "line", data: { datasets }, options: { animation: false, maintainAspectRatio: false, parsing: false,
      scales: { x: scale(xmin, xmax, b.xlabel || v), y: yScale },

      plugins: { legend: { display: false }, tooltip: { enabled: !mini } } } };
    if (document.fonts && !opts.fontsReady) document.fonts.load("16px KaTeX_Math").then(() => { if (charts.get(canvas)) drawChart(canvas, b, { ...opts, fontsReady: true }); }).catch(() => {});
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
