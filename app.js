import { store } from "./store.js";
import { esc, md, drawChart, fmtTime, tally, resultsHTML, compileExpr } from "./render.js";
import { uid } from "./adapters/common.js";

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const app = $("#app");
const ls = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } },
  set(k, v) { localStorage.setItem(k, JSON.stringify(v)); },
  del(k) { localStorage.removeItem(k); },
};
const joinURL = (code) => `${location.origin}${location.pathname}#/join/${code}`;

function toast(msg, ms = 2500) {
  const t = document.createElement("div"); t.className = "toast"; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), ms);
}

let cleanup = [];
function teardown() { cleanup.forEach((f) => { try { f(); } catch {} }); cleanup = []; }

// ------------------------------------------------------------- Router
function route() {
  teardown();
  const q = new URLSearchParams(location.search).get("b");
  if (q && !location.hash) { location.replace(`#/join/${q.toUpperCase()}`); return; }
  const parts = location.hash.replace(/^#\/?/, "").split("/");
  document.body.className = "";
  if (parts[0] === "join" && parts[1]) return studentView(parts[1].toUpperCase());
  if (parts[0] === "lp" && parts[1]) return editorView(parts[1].toUpperCase());
  if (parts[0] === "lp") return teacherHome();
  if (parts[0] === "show" && parts[1]) return presenterView(parts[1].toUpperCase());
  return home();
}
window.addEventListener("hashchange", route);

const demoBanner = () => store.mode === "demo"
  ? `<div class="demo">Demo-Modus: Daten bleiben auf diesem Gerät. Zum Testen Board in zwei Tabs öffnen (LP + SuS). Für den Unterricht Firebase oder Schulserver einrichten (ANLEITUNG.md).</div>` : "";

// ------------------------------------------------------------- Start
function home() {
  const last = ls.get("kb:lastjoin", "");
  app.innerHTML = `${demoBanner()}
  <main class="home">
    <div class="logo">▦</div>
    <h1>Klassen-Board</h1>
    <form id="join" class="card joincard">
      <label for="code">Code von der Lehrperson</label>
      <input id="code" autocomplete="off" autocapitalize="characters" maxlength="8" placeholder="z.B. K7QX3M" value="${esc(last)}" required>
      <button class="btn primary big">Beitreten</button>
    </form>
    <a class="lplink" href="#/lp">Ich bin Lehrperson →</a>
    <p class="muted small install-hint">Tipp: Im Browser-Menü „Zum Startbildschirm hinzufügen“ wählen, dann startet das Board wie eine App.</p>
  </main>`;
  $("#join").onsubmit = (e) => {
    e.preventDefault();
    const c = $("#code").value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (c) location.hash = `#/join/${c}`;
  };
}

// ------------------------------------------------------------- LP: Übersicht
async function teacherHome() {
  const A = store.teacherAuth;
  app.innerHTML = `<main class="home"><p class="muted">Lade …</p></main>`;
  try { await store.ready(); } catch (e) { return joinError("Verbindung fehlgeschlagen: " + e.message); }
  if (A && !A.current()) return loginView();
  let list = [];
  try { list = await store.listMyBoards(); } catch (e) { toast(e.message); }
  app.innerHTML = `${demoBanner()}
  <header class="bar"><a href="#/" class="btn ghost">← Start</a><h1>Meine Boards</h1>
    ${A ? `<button id="logout" class="btn ghost small" title="${esc(A.current().email)}">Abmelden</button>` : "<span></span>"}</header>
  <main class="wrap">
    <div class="row"><input id="newtitle" placeholder="Titel, z.B. 3a Mathe – Funktionen"><button id="create" class="btn primary">+ Neues Board</button></div>
    <div class="boardlist">${list.length ? list.map((b) => `
      <div class="card boarditem">
        <div><strong>${esc(b.title || "Ohne Titel")}</strong><div class="muted small">Code <b class="mono">${b.code}</b></div></div>
        <div class="btns"><a class="btn" href="#/lp/${b.code}">Bearbeiten</a><a class="btn" href="#/show/${b.code}">Präsentieren</a>
        <button class="btn ghost danger" data-del="${b.code}" title="Löschen">🗑</button></div>
      </div>`).join("") : `<p class="muted">Noch keine Boards. Lege oben dein erstes an.</p>`}
    </div>
    ${store.keys ? `<details class="card"><summary>Boards auf anderes Gerät übertragen</summary>
      <p class="small muted">Dein Bearbeitungsrecht ist ein geheimer Schlüssel, der nur auf diesem Gerät liegt. Kopiere den Text und füge ihn auf dem anderen Gerät ein. Nicht an SuS weitergeben!</p>
      <textarea id="keys" rows="3" class="mono small">${esc(store.keys.exportText())}</textarea>
      <div class="row"><button id="copykeys" class="btn">Kopieren</button><button id="importkeys" class="btn">Eingefügten Text importieren</button></div>
    </details>` : ""}
  </main>`;
  $("#logout")?.addEventListener("click", async () => { await A.signOut(); teacherHome(); });
  $("#create").onclick = async () => {
    const title = $("#newtitle").value.trim() || "Neues Board";
    const data = { title, accent: "#2563eb", live: false, blocks: [
      { id: uid(), type: "text", md: "## Willkommen!\nHeute arbeiten wir mit $f(x) = ax^2 + bx + c$." },
      { id: uid(), type: "todo", title: "Auftrag", items: [{ id: uid(), text: "Theorie lesen" }, { id: uid(), text: "A13 lösen" }, { id: uid(), text: "Mindmap erstellen" }] },
    ], updatedAt: Date.now() };
    try { const code = await store.createBoard(data); location.hash = `#/lp/${code}`; }
    catch (e) { toast("Fehler: " + e.message, 5000); }
  };
  $$("[data-del]").forEach((b) => b.onclick = async () => {
    const code = b.dataset.del;
    if (!confirm(`Board ${code} endgültig löschen? SuS verlieren den Zugang.`)) return;
    try { await store.deleteBoard(code); } catch (e) { toast(e.message); }
    teacherHome();
  });
  if (store.keys) {
    $("#copykeys").onclick = () => { navigator.clipboard?.writeText($("#keys").value); toast("Kopiert"); };
    $("#importkeys").onclick = () => {
      try { store.keys.importText($("#keys").value); toast("Importiert"); teacherHome(); } catch { toast("Text ungültig"); }
    };
  }
}

function loginView() {
  const A = store.teacherAuth;
  app.innerHTML = `<main class="home">
    <div class="logo">▦</div><h1>Login Lehrperson</h1>
    <form id="login" class="card joincard">
      <label>E-Mail<input id="email" type="email" autocomplete="username" required></label>
      <label>Passwort<input id="pw" type="password" autocomplete="current-password" required></label>
      <button class="btn primary big">Anmelden</button>
      <button type="button" id="reset" class="btn ghost small">Passwort vergessen</button>
    </form>
    <a class="lplink" href="#/">← Zurück</a>
    <p class="muted small">SuS brauchen kein Konto. Sie treten nur mit dem Code bei.</p></main>`;
  $("#login").onsubmit = async (e) => {
    e.preventDefault();
    try { await A.signIn($("#email").value.trim(), $("#pw").value); route(); } catch (err) { toast(err.message, 4000); }
  };
  $("#reset").onclick = async () => {
    const em = $("#email").value.trim(); if (!em) return toast("Zuerst E-Mail eingeben");
    try { await A.resetPassword(em); toast("E-Mail zum Zurücksetzen gesendet"); } catch (err) { toast(err.message); }
  };
}

// ------------------------------------------------------------- Block-Defaults
const BLOCKS = {
  text: { label: "Text", icon: "¶", make: () => ({ md: "Text mit Formel $a^2+b^2=c^2$" }) },
  task: { label: "Aufgabe", icon: "✎", make: () => ({ title: "Aufgabe 1", md: "Berechne $$\\int_0^1 x^2\\,dx$$" }) },
  todo: { label: "ToDo-Liste", icon: "☑", make: () => ({ title: "Auftrag", items: [{ id: uid(), text: "Theorie lesen" }] }) },
  poll: { label: "Umfrage", icon: "📊", make: () => ({ question: "Was ist $\\sqrt{16}$?", kind: "single", options: [{ id: uid(), text: "2" }, { id: uid(), text: "4" }, { id: uid(), text: "8" }], open: false, reveal: false, round: 1, correct: [], showCorrect: false, min: 1, max: 5 }) },
  timer: { label: "Timer", icon: "⏱", make: () => ({ label: "Arbeitszeit", seconds: 600, endsAt: null, paused: null, studentTimer: true }) },
  chart: { label: "Diagramm", icon: "📈", make: () => ({ title: "", kind: "function", functions: "x^2\n2x+1", xmin: -5, xmax: 5, ymin: "", ymax: "", labels: "Mo; Di; Mi", values: "Reihe A: 3; 5; 2", xlabel: "", ylabel: "" }) },
  groups: { label: "Gruppen", icon: "👥", make: () => ({ title: "Gruppen", size: 3, groups: [] }) },
  image: { label: "Bild", icon: "🖼", make: () => ({ url: "", caption: "" }) },
};

// ------------------------------------------------------------- Gemeinsame Block-Darstellung
// role: "teacher" | "student" | "present"
function blockHTML(b, role, code) {
  const T = role !== "student";
  switch (b.type) {
    case "text": return `<div class="md">${md(b.md)}</div>`;
    case "task": return `<div class="tasktitle">${esc(b.title)}</div><div class="md">${md(b.md)}</div>`;
    case "image": return b.url ? `<figure><img src="${esc(b.url)}" alt="${esc(b.caption)}" loading="lazy" referrerpolicy="no-referrer"><figcaption class="md">${md(b.caption)}</figcaption></figure>` : `<p class="muted">Kein Bild gewählt.</p>`;
    case "todo": {
      const done = (id) => role === "student" && ls.get(`kb:todo:${code}:${id}`, false);
      const items = b.items || [];
      const n = items.filter((i) => done(i.id)).length;
      return `<div class="tasktitle">${esc(b.title)}</div>
        <ul class="todo">${items.map((i) => `<li><label class="${done(i.id) ? "done" : ""}"><input type="checkbox" data-todo="${i.id}" ${done(i.id) ? "checked" : ""} ${T ? "disabled" : ""}><span class="md">${md(i.text)}</span></label></li>`).join("")}</ul>
        ${role === "student" && items.length ? `<div class="progress"><div style="width:${(100 * n / items.length).toFixed(0)}%"></div></div><div class="muted small">${n} von ${items.length} erledigt${n === items.length ? " 🎉" : ""}</div>` : ""}
        ${T ? `<p class="muted small">SuS haken auf ihrem eigenen Gerät ab.</p>` : ""}`;
    }
    case "chart": return `${b.title ? `<div class="tasktitle">${esc(b.title)}</div>` : ""}<div class="chartbox"><canvas></canvas></div>`;
    case "groups": return `<div class="tasktitle">${esc(b.title)}</div>${(b.groups || []).length ? `<div class="groups">${b.groups.map((g, k) => `<div class="group"><b>Gruppe ${k + 1}</b>${(g.names || g).map((n) => `<div>${esc(n)}</div>`).join("")}</div>`).join("")}</div>` : `<p class="muted">Noch keine Gruppen eingeteilt.</p>`}`;
    case "timer": {
      return `<div class="tasktitle">${esc(b.label)}</div>
        <div class="timer" data-timer="${b.id}">${fmtTime(b.seconds)}</div>
        ${T ? `<div class="row center">
            ${b.endsAt ? `<button class="btn" data-act="tpause">⏸ Pause</button>` : `<button class="btn primary" data-act="tstart">▶ ${b.paused != null ? "Weiter" : "Start für alle"}</button>`}
            <button class="btn" data-act="treset">↺ Zurücksetzen</button>
            <button class="btn ghost" data-act="tplus">+1 min</button></div>`
          : (b.endsAt || b.paused != null) ? `<p class="muted small center">Timer der Lehrperson</p>`
          : b.studentTimer ? `<div class="row center"><button class="btn primary" data-act="mystart">▶ Eigenen Timer starten</button><button class="btn" data-act="myreset">↺</button></div>` : ""}`;
    }
    case "poll": {
      let body = `<div class="md question">${md(b.question)}</div>`;
      if (role === "student") {
        const mine = ls.get(`kb:vote:${code}:${b.id}:${b.round}`, null);
        if (!b.open) body += `<p class="pill">${mine ? "Abstimmung beendet. Deine Antwort ist gespeichert." : "Abstimmung ist geschlossen."}</p>`;
        if (b.kind === "single" || b.kind === "multi") {
          const sel = new Set(mine?.ids || []);
          body += `<div class="options">${(b.options || []).map((o) => `<button class="opt ${sel.has(o.id) ? "sel" : ""} ${b.showCorrect && b.correct?.includes(o.id) ? "correct" : ""}" data-opt="${o.id}" ${b.open ? "" : "disabled"}><span class="md">${md(o.text)}</span></button>`).join("")}</div>
          ${b.open ? `<button class="btn primary" data-act="vote">${mine ? "Antwort ändern" : "Abschicken"}</button>${b.kind === "multi" ? ` <span class="muted small">Mehrfachauswahl möglich</span>` : ""}` : ""}`;
        } else if (b.kind === "scale") {
          body += `<div class="scale">${range(+b.min || 1, +b.max || 5).map((v) => `<button class="opt ${mine?.value === v ? "sel" : ""}" data-scale="${v}" ${b.open ? "" : "disabled"}>${v}</button>`).join("")}</div>
          ${b.open ? `<button class="btn primary" data-act="vote">${mine ? "Antwort ändern" : "Abschicken"}</button>` : ""}`;
        } else {
          body += b.open ? `<div class="row"><input data-text maxlength="120" placeholder="Deine Antwort" value="${esc(mine?.text || "")}"><button class="btn primary" data-act="vote">${mine ? "Ändern" : "Senden"}</button></div>` : (mine ? `<p>Deine Antwort: <b>${esc(mine.text)}</b></p>` : "");
        }
        if (mine && b.open) body += `<p class="muted small">✓ Antwort gesendet</p>`;
        body += `<div class="results" ${b.reveal ? "" : "hidden"}></div>`;
      } else {
        body += `<div class="row wrap-row pollctl">
          <span class="pill ${b.open ? "on" : ""}">${b.open ? "● offen" : "geschlossen"}</span>
          <button class="btn ${b.open ? "" : "primary"}" data-act="popen">${b.open ? "Schliessen" : "Öffnen"}</button>
          <button class="btn" data-act="preveal">${b.reveal ? "Ergebnis vor SuS verbergen" : "Ergebnis für SuS zeigen"}</button>
          ${b.correct?.length ? `<button class="btn" data-act="pcorrect">${b.showCorrect ? "Lösung verbergen" : "Lösung zeigen"}</button>` : ""}
          <button class="btn ghost" data-act="preset" title="Neue Runde, alte Antworten verwerfen">↺ Neue Runde</button></div>
          <div class="results"></div>`;
      }
      return body;
    }
  }
  return "";
}
const range = (a, b) => { const r = []; for (let i = a; i <= b && r.length < 11; i++) r.push(i); return r; };

// Timer-Logik (geteilt: endsAt im Board; persönlich: im Speicher)
const myTimers = {};
function timerRemaining(b) {
  if (b.endsAt) return (b.endsAt - Date.now()) / 1000;
  if (b.paused != null) return b.paused;
  const my = myTimers[b.id];
  if (my) return my.endsAt ? (my.endsAt - Date.now()) / 1000 : b.seconds;
  return b.seconds;
}
const rang = new Set();
function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.25, 0.5].forEach((t) => { const o = ctx.createOscillator(); const g = ctx.createGain(); o.frequency.value = 880; o.connect(g); g.connect(ctx.destination); g.gain.setValueAtTime(0.2, ctx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.2); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.22); });
    navigator.vibrate?.([200, 100, 200]);
  } catch {}
}
function startTicker(getBoard) {
  const iv = setInterval(() => {
    const board = getBoard(); if (!board) return;
    for (const el of $$("[data-timer]")) {
      const b = board.blocks.find((x) => x.id === el.dataset.timer); if (!b) continue;
      const rem = timerRemaining(b);
      el.textContent = fmtTime(rem);
      const running = b.endsAt || myTimers[b.id]?.endsAt;
      const over = running && rem <= 0;
      el.classList.toggle("over", !!over);
      el.classList.toggle("low", !!running && rem > 0 && rem <= 10);
      const key = b.id + ":" + (b.endsAt || myTimers[b.id]?.endsAt);
      if (over && !rang.has(key)) { rang.add(key); beep(); }
    }
  }, 250);
  cleanup.push(() => clearInterval(iv));
}

// Board in Container rendern, unveränderte Blöcke behalten (Eingaben bleiben erhalten)
function renderBlocks(container, board, role, code, opts = {}) {
  const blocks = board.blocks.filter((b) => role !== "student" || !b.hidden);
  const existing = new Map($$(":scope > .block", container).map((el) => [el.dataset.id, el]));
  const keep = new Set();
  blocks.forEach((b, idx) => {
    const sig = JSON.stringify(b) + "|" + (opts.sigExtra ? opts.sigExtra(b) : "");
    let el = existing.get(b.id);
    if (!el || el.dataset.sig !== sig) {
      const fresh = document.createElement("section");
      fresh.className = `block card type-${b.type}${b.hidden ? " hiddenblock" : ""}`;
      fresh.dataset.id = b.id; fresh.dataset.sig = sig;
      fresh.innerHTML = (opts.wrap ? opts.wrap(b, idx, blocks.length) : "") + `<div class="blockbody">${blockHTML(b, role, code)}</div>`;
      if (el) el.replaceWith(fresh); else container.appendChild(fresh);
      el = fresh;
      hydrate(el, b, role, code, opts);
    }
    keep.add(b.id);
    if (container.children[idx] !== el) container.insertBefore(el, container.children[idx] || null);
  });
  existing.forEach((el, id) => { if (!keep.has(id)) el.remove(); });
}

function hydrate(el, b, role, code, opts) {
  if (b.type === "chart") requestAnimationFrame(() => { const c = $("canvas", el); if (c) drawChart(c, b); });
  if (b.type === "poll" && opts.votes) updateResults(el, b, opts.votes());
  if (role === "student") {
    if (b.type === "todo") $$("[data-todo]", el).forEach((cb) => cb.onchange = () => {
      ls.set(`kb:todo:${code}:${cb.dataset.todo}`, cb.checked);
      el.dataset.sig = ""; opts.rerender?.();
    });
    if (b.type === "timer") {
      $("[data-act=mystart]", el)?.addEventListener("click", () => { myTimers[b.id] = { endsAt: Date.now() + b.seconds * 1000 }; });
      $("[data-act=myreset]", el)?.addEventListener("click", () => { delete myTimers[b.id]; });
    }
    if (b.type === "poll") {
      const sel = new Set((ls.get(`kb:vote:${code}:${b.id}:${b.round}`, null)?.ids) || []);
      let scale = ls.get(`kb:vote:${code}:${b.id}:${b.round}`, null)?.value;
      $$("[data-opt]", el).forEach((btn) => btn.onclick = () => {
        const id = btn.dataset.opt;
        if (b.kind === "single") { sel.clear(); sel.add(id); } else sel.has(id) ? sel.delete(id) : sel.add(id);
        $$("[data-opt]", el).forEach((x) => x.classList.toggle("sel", sel.has(x.dataset.opt)));
      });
      $$("[data-scale]", el).forEach((btn) => btn.onclick = () => {
        scale = +btn.dataset.scale; $$("[data-scale]", el).forEach((x) => x.classList.toggle("sel", +x.dataset.scale === scale));
      });
      $("[data-act=vote]", el)?.addEventListener("click", async (ev) => {
        let answer;
        if (b.kind === "text") { const t = $("[data-text]", el).value.trim(); if (!t) return toast("Bitte etwas eingeben"); answer = { text: t }; }
        else if (b.kind === "scale") { if (scale == null) return toast("Bitte einen Wert wählen"); answer = { value: scale }; }
        else { if (!sel.size) return toast("Bitte eine Antwort wählen"); answer = { ids: [...sel] }; }
        ev.target.disabled = true;
        try {
          await store.castVote(code, b.id, b.round, answer);
          ls.set(`kb:vote:${code}:${b.id}:${b.round}`, answer); toast("Antwort gesendet ✓");
          el.dataset.sig = ""; opts.rerender?.();
        } catch (e) { toast(e.message); ev.target.disabled = false; }
      });
    }
  } else if (opts.update) {
    const act = (name, fn) => $$(`[data-act=${name}]`, el).forEach((x) => x.onclick = () => opts.update(b.id, fn, true));
    act("tstart", (x) => { x.endsAt = Date.now() + (x.paused ?? x.seconds) * 1000; x.paused = null; });
    act("tpause", (x) => { x.paused = Math.max(0, (x.endsAt - Date.now()) / 1000); x.endsAt = null; });
    act("treset", (x) => { x.endsAt = null; x.paused = null; });
    act("tplus", (x) => { if (x.endsAt) x.endsAt += 60000; else if (x.paused != null) x.paused += 60; else x.seconds += 60; });
    act("popen", (x) => { x.open = !x.open; });
    act("preveal", (x) => { x.reveal = !x.reveal; });
    act("pcorrect", (x) => { x.showCorrect = !x.showCorrect; });
    act("preset", (x) => { x.round = (x.round || 1) + 1; x.reveal = false; x.showCorrect = false; x.open = true; });
  }
}

function updateResults(el, b, votes) {
  const r = $(".results", el); if (!r) return;
  r.innerHTML = resultsHTML(b, tally(b, votes));
}

// Gut sichtbare Anzeige, ob SuS das Board gerade sehen
function liveBar(el, board, toggle) {
  if (!el) return;
  const live = board.live !== false;
  const visible = board.blocks.filter((b) => !b.hidden).length;
  document.body.classList.toggle("is-live", live);
  document.body.classList.toggle("is-private", !live);
  el.className = "livebar " + (live ? "live" : "private");
  el.innerHTML = live
    ? `<span class="dot"></span><b>LIVE</b><span>SuS sehen dieses Board (${visible} von ${board.blocks.length} Blöcken sichtbar)</span><button class="btn">⏸ Teilen beenden</button>`
    : `<span class="dot"></span><b>NICHT GETEILT</b><span>SuS sehen nur einen Wartebildschirm</span><button class="btn primary">▶ Mit SuS teilen</button>`;
  $("button", el).onclick = toggle;
}

function joinError(msg) {
  app.innerHTML = `<main class="home"><div class="logo">▦</div><h1>Hoppla</h1><p>${esc(msg)}</p><a class="btn primary" href="#/">Zurück</a></main>`;
}

// ------------------------------------------------------------- SuS-Ansicht
async function studentView(code) {
  app.innerHTML = `<main class="home"><p class="muted">Lade Board ${esc(code)} …</p></main>`;
  let board, votes = [];
  try { board = await store.getBoard(code); } catch (e) { return joinError("Verbindung fehlgeschlagen: " + e.message); }
  if (!board) return joinError(`Kein Board mit Code „${code}“ gefunden.`);
  ls.set("kb:lastjoin", code);
  document.body.className = "student";
  app.innerHTML = `${demoBanner()}<header class="bar"><a href="#/" class="btn ghost" title="Verlassen">←</a><h1 id="btitle"></h1><span class="code mono">${code}</span></header>
    <main class="wrap"><div id="blocks" class="blocks"></div><p class="muted small center" id="status"></p></main>`;
  const container = $("#blocks");
  const opts = { votes: () => votes, rerender: () => draw() };
  const draw = () => {
    $("#btitle").textContent = board.title; document.title = board.title;
    document.documentElement.style.setProperty("--accent", board.accent || "#2563eb");
    if (board.live === false) {
      container.innerHTML = `<div class="waiting card"><div class="pulse">⏸</div><h2>Gerade nicht geteilt</h2><p class="muted">Sobald die Lehrperson das Board freigibt, erscheint es hier automatisch.</p></div>`;
      return;
    }
    if ($(".waiting", container)) container.innerHTML = "";
    renderBlocks(container, board, "student", code, opts);
    if (!board.blocks.some((b) => !b.hidden)) container.innerHTML = `<div class="waiting card"><p class="muted">Die Lehrperson hat noch nichts sichtbar gemacht.</p></div>`;
  };
  draw();
  cleanup.push(store.subscribeBoard(code, (nb) => { if (nb) { board = nb; draw(); } else joinError("Das Board wurde gelöscht."); }));
  cleanup.push(store.subscribeVotes(code, (v) => { votes = v; $$(".type-poll", container).forEach((el) => { const b = board.blocks.find((x) => x.id === el.dataset.id); if (b) updateResults(el, b, votes); }); }));
  startTicker(() => board);
}

// ------------------------------------------------------------- LP: Editor
async function editorView(code) {
  app.innerHTML = `<main class="home"><p class="muted">Lade …</p></main>`;
  try { await store.ready(); } catch (e) { return joinError("Verbindung fehlgeschlagen: " + e.message); }
  if (store.teacherAuth && !store.teacherAuth.current()) return loginView();
  let board = await store.getBoard(code).catch(() => null);
  if (!board) return joinError("Board nicht gefunden.");
  if (!(await store.canEdit(code))) return joinError(store.keys
    ? "Auf diesem Gerät hast du keinen Schlüssel für dieses Board. Importiere ihn unter „Meine Boards“."
    : "Dieses Board gehört einem anderen Konto.");
  let votes = [], editing = new Set(), saveT = null;
  document.body.className = "teacher";
  app.innerHTML = `${demoBanner()}
  <div class="sticky"><header class="bar">
    <a href="#/lp" class="btn ghost">←</a>
    <input id="title" class="titleinput" value="${esc(board.title)}">
    <div class="btns"><span id="saved" class="muted small"></span>
      <button id="share" class="btn">QR / Link</button><a class="btn primary" href="#/show/${code}">▶ Präsentieren</a></div>
  </header>
  <div id="livebar"></div></div>
  <main class="wrap">
    <div id="blocks" class="blocks"></div>
    <div class="addbar card"><span class="muted small">Hinzufügen:</span>${Object.entries(BLOCKS).map(([k, v]) => `<button class="btn" data-add="${k}">${v.icon} ${v.label}</button>`).join("")}</div>
    <div class="row"><label class="small">Akzentfarbe <input type="color" id="accent" value="${esc(board.accent || "#2563eb")}"></label></div>
  </main>`;
  const container = $("#blocks");
  const saved = $("#saved");
  const persist = (now) => {
    clearTimeout(saveT); saved.textContent = "…";
    const go = async () => {
      board.updatedAt = Date.now();
      try { await store.saveBoard(code, board); saved.textContent = "✓ gespeichert"; }
      catch (e) { saved.textContent = "⚠ nicht gespeichert"; toast(e.message); }
    };
    if (now) go(); else saveT = setTimeout(go, 700);
  };
  const update = (id, fn, now) => { const b = board.blocks.find((x) => x.id === id); if (b) { fn(b); draw(); persist(now); } };
  const opts = {
    votes: () => votes, update,
    sigExtra: (b) => editing.has(b.id) ? "edit" : "",
    wrap: (b, idx, n) => `<div class="blocktools">
      <span class="blocktype">${BLOCKS[b.type]?.icon || ""} ${BLOCKS[b.type]?.label || b.type}${b.hidden ? " · <i>für SuS verborgen</i>" : ""}</span>
      <span class="btns">
        <button class="icon" data-tool="up" ${idx === 0 ? "disabled" : ""} title="Nach oben">▲</button>
        <button class="icon" data-tool="down" ${idx === n - 1 ? "disabled" : ""} title="Nach unten">▼</button>
        <button class="icon" data-tool="hide" title="Für SuS ein-/ausblenden">${b.hidden ? "🙈" : "👁"}</button>
        <button class="icon" data-tool="dup" title="Duplizieren">⧉</button>
        <button class="icon ${editing.has(b.id) ? "active" : ""}" data-tool="edit" title="Bearbeiten">✎</button>
        <button class="icon danger" data-tool="del" title="Löschen">🗑</button>
      </span></div>${editing.has(b.id) ? `<div class="editor">${editorForm(b, code)}</div>` : ""}`,
  };
  const draw = () => {
    liveBar($("#livebar"), board, () => { board.live = board.live === false; draw(); persist(true); });
    renderBlocks(container, board, "teacher", code, opts);
    $$(".block", container).forEach((el) => {
      if (el.dataset.wired) return; el.dataset.wired = 1;
      const id = el.dataset.id;
      $$("[data-tool]", el).forEach((t) => t.onclick = () => {
        const i = board.blocks.findIndex((x) => x.id === id); const b = board.blocks[i];
        const tool = t.dataset.tool;
        if (tool === "up" && i > 0) [board.blocks[i - 1], board.blocks[i]] = [board.blocks[i], board.blocks[i - 1]];
        if (tool === "down" && i < board.blocks.length - 1) [board.blocks[i + 1], board.blocks[i]] = [board.blocks[i], board.blocks[i + 1]];
        if (tool === "hide") b.hidden = !b.hidden;
        if (tool === "dup") { const c = JSON.parse(JSON.stringify(b)); c.id = uid(); (c.items || []).forEach((it) => it.id = uid()); if (c.options) c.options.forEach((o) => o.id = uid()), c.correct = []; if (c.type === "poll") { c.open = false; c.round = 1; } board.blocks.splice(i + 1, 0, c); }
        if (tool === "edit") { editing.has(id) ? editing.delete(id) : editing.add(id); draw(); return; }
        if (tool === "del") { if (!confirm("Block löschen?")) return; board.blocks.splice(i, 1); }
        draw(); persist(true);
      });
      const b = board.blocks.find((x) => x.id === id);
      if (editing.has(id)) wireEditor(el, b, code, () => { refreshPreview(el, b); persist(); });
    });
  };
  const refreshPreview = (el, b) => {
    const body = $(".blockbody", el); body.innerHTML = blockHTML(b, "teacher", code);
    hydrate(el, b, "teacher", code, opts);
    el.dataset.sig = JSON.stringify(b) + "|edit";
    $(".blocktype", el).innerHTML = `${BLOCKS[b.type]?.icon || ""} ${BLOCKS[b.type]?.label}${b.hidden ? " · <i>für SuS verborgen</i>" : ""}`;
  };
  draw();
  $("#title").oninput = (e) => { board.title = e.target.value; persist(); };
  $("#accent").oninput = (e) => { board.accent = e.target.value; document.documentElement.style.setProperty("--accent", board.accent); persist(); };
  document.documentElement.style.setProperty("--accent", board.accent || "#2563eb");
  $$("[data-add]").forEach((btn) => btn.onclick = () => {
    const t = btn.dataset.add; const b = { id: uid(), type: t, ...BLOCKS[t].make() };
    board.blocks.push(b); editing.add(b.id); draw(); persist(true);
    $(`.block[data-id="${b.id}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  $("#share").onclick = () => shareModal(code);
  cleanup.push(store.subscribeVotes(code, (v) => { votes = v; $$(".type-poll", container).forEach((el) => { const b = board.blocks.find((x) => x.id === el.dataset.id); if (b) updateResults(el, b, votes); }); }));
  startTicker(() => board);
}

// Formulare je Blocktyp
const help = `<details class="help small"><summary>LaTeX-Hilfe</summary>
  <p><code>$x^2$</code> → Formel im Text · <code>$$\\frac{a}{b}$$</code> → abgesetzte Formel ·
  <code>\\sqrt{x}</code> <code>\\int_0^1</code> <code>\\sum_{i=1}^n</code> <code>\\vec{v}</code> <code>\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}</code> ·
  Chemie: <code>$\\ce{H2O}$</code> · Text: <code>**fett**</code>, <code>*kursiv*</code>, <code>- Liste</code>, <code>## Titel</code></p></details>`;

function editorForm(b, code) {
  const f = (label, field, val, attrs = "") => `<label class="fld"><span>${label}</span><input data-f="${field}" value="${esc(val ?? "")}" ${attrs}></label>`;
  const ta = (label, field, val, rows = 4) => `<label class="fld"><span>${label}</span><textarea data-f="${field}" rows="${rows}" spellcheck="true">${esc(val ?? "")}</textarea></label>`;
  switch (b.type) {
    case "text": return ta("Text (mit LaTeX)", "md", b.md, 5) + help;
    case "task": return f("Titel", "title", b.title) + ta("Aufgabenstellung (mit LaTeX)", "md", b.md, 6) + help;
    case "image": return f("Bild-Adresse (https://…)", "url", b.url) + f("Bildunterschrift", "caption", b.caption);
    case "todo": return f("Titel", "title", b.title) + ta("Aufgaben, eine pro Zeile", "itemsText", (b.items || []).map((i) => i.text).join("\n"), 5);
    case "timer": return `<div class="row wrap-row">${f("Bezeichnung", "label", b.label)}
      <label class="fld small-fld"><span>Minuten</span><input type="number" min="0" step="0.5" data-f="minutes" value="${b.seconds / 60}"></label>
      <label class="chk"><input type="checkbox" data-f="studentTimer" ${b.studentTimer ? "checked" : ""}> SuS dürfen eigenen Timer starten</label></div>`;
    case "groups": {
      const names = ls.get(`kb:names:${code}`, "");
      return `${f("Titel", "title", b.title)}
      <label class="fld"><span>Namen (einer pro Zeile). Bleiben nur auf deinem Gerät; veröffentlicht wird nur die Einteilung.</span><textarea data-names rows="5">${esc(names)}</textarea></label>
      <div class="row wrap-row"><label class="fld small-fld"><span>Personen pro Gruppe</span><input type="number" min="1" data-f="size" value="${b.size}"></label>
      <button class="btn primary" data-shuffle>🎲 Zufällig einteilen</button><button class="btn" data-ungroup>Leeren</button></div>`;
    }
    case "chart": return `<div class="row wrap-row"><label class="fld"><span>Art</span><select data-f="kind">
        ${[["function", "Funktionsgraph"], ["bar", "Balken"], ["line", "Linie"], ["pie", "Kreis"], ["doughnut", "Ring"], ["scatter", "Punktwolke"]].map(([v, l]) => `<option value="${v}" ${b.kind === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>${f("Titel", "title", b.title)}</div>
      ${b.kind === "function" ? `${ta("Funktionen, eine pro Zeile (z.B. x^2, sin(x), 2x+1, sqrt(x), e^x, ln(x))", "functions", b.functions, 3)}
        <div class="row wrap-row">${f("x von", "xmin", b.xmin, 'type="number" class="num"')}${f("x bis", "xmax", b.xmax, 'type="number" class="num"')}${f("y von (leer=auto)", "ymin", b.ymin, 'type="number" class="num"')}${f("y bis", "ymax", b.ymax, 'type="number" class="num"')}</div><div class="fnerr small"></div>`
      : `${f(b.kind === "scatter" ? "x-Werte, mit ; getrennt" : "Beschriftungen, mit ; getrennt", "labels", b.labels)}
        ${ta("Datenreihen, eine pro Zeile: Name: 3; 5; 2", "values", b.values, 3)}`}
      <div class="row wrap-row">${f("x-Achse", "xlabel", b.xlabel)}${f("y-Achse", "ylabel", b.ylabel)}</div>`;
    case "poll": return `${ta("Frage (mit LaTeX)", "question", b.question, 3)}
      <label class="fld"><span>Art</span><select data-f="kind">
        ${[["single", "Einfachauswahl"], ["multi", "Mehrfachauswahl"], ["scale", "Skala (z.B. 1–5)"], ["text", "Freitext / Wortwolke"]].map(([v, l]) => `<option value="${v}" ${b.kind === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      ${b.kind === "single" || b.kind === "multi" ? `<div class="fld"><span>Antworten (✓ = richtig, optional)</span>
        ${(b.options || []).map((o) => `<div class="row optrow"><input type="checkbox" data-correct="${o.id}" ${b.correct?.includes(o.id) ? "checked" : ""} title="richtig"><input data-option="${o.id}" value="${esc(o.text)}"><button class="icon danger" data-delopt="${o.id}">✕</button></div>`).join("")}
        <button class="btn ghost" data-addopt>+ Antwort</button></div>` : ""}
      ${b.kind === "scale" ? `<div class="row wrap-row">${f("von", "min", b.min, 'type="number" class="num"')}${f("bis", "max", b.max, 'type="number" class="num"')}</div>` : ""}
      ${help}`;
  }
  return "";
}

function wireEditor(el, b, code, changed) {
  const ed = $(".editor", el); if (!ed) return;
  $$("[data-f]", ed).forEach((inp) => {
    const ev = inp.tagName === "SELECT" || inp.type === "checkbox" ? "change" : "input";
    inp.addEventListener(ev, () => {
      const k = inp.dataset.f;
      let v = inp.type === "checkbox" ? inp.checked : inp.value;
      if (k === "itemsText") {
        const lines = v.split("\n").map((s) => s.trim()).filter(Boolean);
        b.items = lines.map((t, i) => ({ id: (b.items[i] && b.items[i].text === t ? b.items[i].id : (b.items.find((x) => x.text === t)?.id || uid())), text: t }));
      } else if (k === "minutes") { b.seconds = Math.max(0, Math.round(parseFloat(v || 0) * 60)); }
      else if (k === "size") b.size = Math.max(1, parseInt(v || 1));
      else b[k] = v;
      if (b.type === "chart" && b.kind === "function") {
        const errs = String(b.functions).split(/[;\n]/).filter((s) => s.trim()).map((s) => { try { compileExpr(s); return null; } catch (e) { return `„${s.trim()}“: ${e.message}`; } }).filter(Boolean);
        const box = $(".fnerr", ed); if (box) box.textContent = errs.join(" · ");
      }
      if (k === "kind") { // Formular umbauen
        ed.innerHTML = editorForm(b, code); wireEditor(el, b, code, changed);
      }
      changed();
    });
  });
  const rebuild = () => { ed.innerHTML = editorForm(b, code); wireEditor(el, b, code, changed); changed(); };
  $$("[data-option]", ed).forEach((inp) => inp.oninput = () => { b.options.find((o) => o.id === inp.dataset.option).text = inp.value; changed(); });
  $$("[data-correct]", ed).forEach((cb) => cb.onchange = () => {
    const s = new Set(b.correct || []); cb.checked ? s.add(cb.dataset.correct) : s.delete(cb.dataset.correct); b.correct = [...s]; changed();
  });
  $$("[data-delopt]", ed).forEach((x) => x.onclick = () => { b.options = b.options.filter((o) => o.id !== x.dataset.delopt); b.correct = (b.correct || []).filter((c) => c !== x.dataset.delopt); rebuild(); });
  $("[data-addopt]", ed)?.addEventListener("click", () => { b.options.push({ id: uid(), text: "" }); rebuild(); $$("[data-option]", ed).pop()?.focus(); });
  const names = $("[data-names]", ed);
  if (names) names.oninput = () => ls.set(`kb:names:${code}`, names.value);
  $("[data-shuffle]", ed)?.addEventListener("click", () => {
    const list = (names.value || "").split("\n").map((s) => s.trim()).filter(Boolean);
    if (!list.length) return toast("Zuerst Namen eintragen");
    for (let i = list.length - 1; i > 0; i--) { const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1); [list[i], list[j]] = [list[j], list[i]]; }
    const nG = Math.max(1, Math.round(list.length / b.size));
    b.groups = Array.from({ length: nG }, () => ({ names: [] })); list.forEach((n, i) => b.groups[i % nG].names.push(n));
    changed();
  });
  $("[data-ungroup]", ed)?.addEventListener("click", () => { b.groups = []; changed(); });
}

// ------------------------------------------------------------- Teilen
function qrSVG(text, cell = 6) {
  const q = window.qrcode(0, "M"); q.addData(text); q.make();
  return q.createSvgTag(cell, 2);
}
function shareModal(code) {
  const url = joinURL(code);
  const m = document.createElement("div"); m.className = "modal";
  m.innerHTML = `<div class="card modalbox">
    <h2>SuS beitreten lassen</h2>
    <div class="qr">${qrSVG(url, 7)}</div>
    <p>Code: <b class="mono bigcode">${code}</b></p>
    <input readonly value="${esc(url)}" class="mono small" onclick="this.select()">
    <div class="row center"><button class="btn primary" data-copy>Link kopieren</button><button class="btn" data-close>Schliessen</button></div>
    ${store.mode === "demo" ? `<p class="demo small">Demo-Modus: Der Link funktioniert nur auf diesem Gerät.</p>` : ""}
  </div>`;
  document.body.appendChild(m);
  m.onclick = (e) => { if (e.target === m || e.target.dataset.close !== undefined) m.remove(); };
  $("[data-copy]", m).onclick = () => { navigator.clipboard?.writeText(url); toast("Link kopiert"); };
}

// ------------------------------------------------------------- Präsentationsmodus (Beamer)
async function presenterView(code) {
  try { await store.ready(); } catch (e) { return joinError("Verbindung fehlgeschlagen: " + e.message); }
  let board = await store.getBoard(code).catch(() => null);
  if (!board) return joinError("Board nicht gefunden.");
  const token = await store.canEdit(code);
  let votes = [];
  document.body.className = "present";
  app.innerHTML = `<div class="sticky"><header class="bar presentbar">
      ${token ? `<a href="#/lp/${code}" class="btn ghost">✎</a>` : `<a href="#/" class="btn ghost">←</a>`}
      <h1 id="btitle"></h1>
      <div class="joininfo"><div><div class="small muted">Beitreten mit Code</div><div class="mono bigcode">${code}</div></div><div class="qrmini" title="Gross anzeigen">${qrSVG(joinURL(code), 3)}</div>
      <button class="btn ghost" id="fs" title="Vollbild">⛶</button></div>
    </header>${token ? `<div id="livebar"></div>` : ""}</div><main class="wrap wide"><div id="blocks" class="blocks grid"></div></main>`;
  const container = $("#blocks");
  const save = () => store.saveBoard(code, board).catch((e) => toast(e.message));
  const update = token ? (id, fn) => { const b = board.blocks.find((x) => x.id === id); if (b) { fn(b); board.updatedAt = Date.now(); draw(); save(); } } : null;
  const opts = { votes: () => votes, update };
  const draw = () => {
    $("#btitle").textContent = board.title;
    document.documentElement.style.setProperty("--accent", board.accent || "#2563eb");
    if (token) liveBar($("#livebar"), board, () => { board.live = board.live === false; board.updatedAt = Date.now(); draw(); save(); });
    renderBlocks(container, { ...board, blocks: board.blocks.filter((b) => !b.hidden) }, token ? "present" : "student", code, opts);
  };
  draw();
  $(".qrmini").onclick = () => shareModal(code);
  $("#fs").onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
  cleanup.push(store.subscribeBoard(code, (nb) => { if (nb) { board = nb; draw(); } }));
  cleanup.push(store.subscribeVotes(code, (v) => { votes = v; $$(".type-poll", container).forEach((el) => { const b = board.blocks.find((x) => x.id === el.dataset.id); if (b) updateResults(el, b, votes); }); }));
  startTicker(() => board);
}

route();
if ("serviceWorker" in navigator && window.isSecureContext) navigator.serviceWorker.register("sw.js").catch(() => {});
