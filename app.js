import { store } from "./store.js";
import { esc, md, drawChart, fmtTime, tally, resultsHTML, compileExpr, texProblems, parseFnLines, legendHTML, fnLetter, fnLabel, color } from "./render.js";
import { uid } from "./adapters/common.js";
import { stickerImg, pickSticker, embedHTML, makeGroups, BACKGROUNDS, applyBackground, shrinkImage, FOLDER_COLORS, folderIcon, BLOCK_COLORS, blockColorStyle } from "./features.js";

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
let firstRoute = true;
function route() {
  teardown();
  applyBackground(null);
  const q = new URLSearchParams(location.search).get("b");
  if (q && !location.hash) { location.replace(`#/join/${q.toUpperCase()}`); return; }
  const savedRoom = ls.get("kb:room", "");
  if (firstRoute && savedRoom && !location.hash.replace(/^#\/?/, "")) { firstRoute = false; location.replace(`#/room/${savedRoom}`); return; }
  firstRoute = false;
  const parts = location.hash.replace(/^#\/?/, "").split("/");
  document.body.className = "";
  if (parts[0] === "join" && parts[1]) return parts[1].length === 5 ? location.replace(`#/room/${parts[1].toUpperCase()}`) : studentView(parts[1].toUpperCase());
  if (parts[0] === "room" && parts[1]) return roomView(parts[1].toUpperCase());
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
  const last = ls.get("kb:room", "") || ls.get("kb:lastjoin", "");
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
    if (c) location.hash = c.length === 5 ? `#/room/${c}` : `#/join/${c}`;
  };
}

// Board-Datei prüfen und für ein neues Board vorbereiten (neue IDs, nicht geteilt, Umfragen zurückgesetzt)
function boardFromFile(obj) {
  const d = obj && obj.board ? obj.board : obj;
  if (!d || !Array.isArray(d.blocks)) throw new Error("Keine Board-Datei");
  const blocks = d.blocks.filter((b) => b && BLOCKS[b.type]).map((b) => {
    const c = JSON.parse(JSON.stringify(b)); c.id = uid();
    (c.items || []).forEach((it) => { it.id = uid(); });
    if (Array.isArray(c.options)) { const map = {}; c.options.forEach((o) => { const n = uid(); map[o.id] = n; o.id = n; }); c.correct = (c.correct || []).map((x) => map[x]).filter(Boolean); }
    (c.teams || []).forEach((t) => { t.id = uid(); });
    if (c.type === "poll") { c.open = false; c.reveal = false; c.showCorrect = false; c.round = 1; }
    if (c.type === "timer") { c.endsAt = null; c.paused = null; }
    if (c.type === "groups") { c.groups = (c.groups || []).map((g) => ({ n: g.n ?? (g.names || []).length })); c.publishNames = false; c.classId = ""; }
    return c;
  });
  if (!blocks.length) throw new Error("Das Board enthält keine bekannten Felder");
  const keep = ["title", "accent", "bg", "blockbg", "blockop"];
  const out = { live: false, blocks, updatedAt: Date.now() };
  keep.forEach((k) => { if (d[k] != null) out[k] = d[k]; });
  out.title = String(out.title || "Importiertes Board").slice(0, 120);
  return out;
}

// ------------------------------------------------------------- LP: Übersicht
async function teacherHome() {
  const A = store.teacherAuth;
  app.innerHTML = `<main class="home"><p class="muted">Lade …</p></main>`;
  try { await store.ready(); } catch (e) { return joinError("Verbindung fehlgeschlagen: " + e.message); }
  if (A && !A.current()) return loginView();
  let list = [], prefs = {};
  try { [list, prefs] = await Promise.all([store.listMyBoards(), store.getPrefs()]); } catch (e) { toast(e.message); }
  prefs.folders ||= []; prefs.map ||= {};
  const F = prefs.folders, byId = Object.fromEntries(F.map((f) => [f.id, f]));
  F.forEach((f) => { if (f.parent && (!byId[f.parent] || f.parent === f.id)) delete f.parent; });
  const coll = new Intl.Collator("de", { numeric: true, sensitivity: "base" });
  const kids = (id) => F.filter((f) => (f.parent || null) === (id || null)).sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || coll.compare(a.name, b.name));
  list.sort((a, b) => coll.compare(a.title || "", b.title || ""));
  const desc = (id) => { const out = []; const walk = (i, d) => { if (d > 30) return; kids(i).forEach((k) => { out.push(k.id); walk(k.id, d + 1); }); }; walk(id, 0); return out; };
  const pathOf = (id) => { const p = []; let f = byId[id]; while (f && p.length < 30) { p.unshift(f); f = byId[f.parent]; } return p; };
  const pathName = (id) => pathOf(id).map((f) => f.name).join(" › ");
  const folderOf = (b) => (byId[prefs.map[b.code]] ? prefs.map[b.code] : null);
  let cur = ls.get("kb:folder", "all");
  if (cur !== "all" && cur !== "none" && !byId[cur]) cur = "all";
  const curF = byId[cur];
  const count = (id) => { if (id === "none") return list.filter((b) => !folderOf(b)).length; const set = new Set([id, ...desc(id)]); return list.filter((b) => set.has(folderOf(b))).length; };
  const direct = cur === "all" ? list : cur === "none" ? list.filter((b) => !folderOf(b)) : list.filter((b) => folderOf(b) === cur);
  const flat = (pid, d = 0) => d > 30 ? [] : kids(pid).flatMap((f) => [{ f, d }, ...flat(f.id, d + 1)]);
  const folderOptions = (sel, skip = new Set()) => flat(null).filter(({ f }) => !skip.has(f.id))
    .map(({ f, d }) => `<option value="${f.id}" ${sel === f.id ? "selected" : ""}>${"\u00a0\u00a0\u00a0".repeat(d)}📁 ${esc(f.name)}</option>`).join("");
  const open = new Set(curF ? pathOf(cur).map((f) => f.id) : []);
  const tree = (pid, d) => d > 30 ? "" : kids(pid).map((f) => `<button class="folder ${cur === f.id ? "sel" : ""}" style="--d:${d}" data-folder="${f.id}"><i class="caret">${kids(f.id).length ? (open.has(f.id) ? "▾" : "▸") : ""}</i>${folderIcon(f.color)}<span>${esc(f.name)}</span><small>${count(f.id)}</small></button>${open.has(f.id) ? tree(f.id, d + 1) : ""}`).join("");
  const boardItem = (b, withPath) => `
        <div class="card boarditem">
          <div><strong>${esc(b.title || "Ohne Titel")}</strong><div class="muted small">Code <b class="mono">${b.code}</b>${withPath && folderOf(b) ? ` · 📁 ${esc(pathName(folderOf(b)))}` : ""}</div></div>
          <div class="btns">
            ${F.length ? `<select class="movesel small" data-move="${b.code}" title="In Ordner verschieben"><option value="">📁 kein Ordner</option>${folderOptions(folderOf(b))}</select>` : ""}
            <a class="btn" href="#/lp/${b.code}">Bearbeiten</a><a class="btn" href="#/show/${b.code}">Präsentieren</a>
            <button class="btn ghost" data-copy="${b.code}" title="Kopie erstellen">⧉</button>
            <button class="btn ghost" data-export="${b.code}" title="Als Datei speichern (zum Weitergeben oder Sichern)">⬇</button>
            <button class="btn ghost danger" data-del="${b.code}" title="Löschen">🗑</button></div>
        </div>`;
  const norm = (t) => (t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const listHTML = (q) => {
    if (q) {
      const hits = list.filter((b) => norm(b.title).includes(norm(q)) || b.code.toLowerCase().includes(norm(q)) || norm(pathName(folderOf(b))).includes(norm(q)));
      return hits.length ? hits.map((b) => boardItem(b, true)).join("") : `<p class="muted">Kein Board gefunden.</p>`;
    }
    const sub = curF ? kids(cur) : [];
    const tiles = curF ? `<div class="subfolders">${sub.map((f) => `<button class="card subfolder" data-folder="${f.id}">${folderIcon(f.color)}<span>${esc(f.name)}</span><small>${count(f.id)} ${count(f.id) === 1 ? "Board" : "Boards"}${kids(f.id).length ? ` · ${kids(f.id).length} Ordner` : ""}</small></button>`).join("")}
        <button class="card subfolder add" id="newsub">＋ Unterordner</button></div>` : "";
    return tiles + (direct.length ? direct.map((b) => boardItem(b, cur === "all")).join("")
      : `<p class="muted">${list.length ? (sub.length ? "Direkt in diesem Ordner liegen keine Boards. Öffne einen Unterordner oder lege hier ein Board an." : "In diesem Ordner sind noch keine Boards.") : "Noch keine Boards. Lege oben dein erstes an."}</p>`);
  };
  const savePrefs = async () => { try { await store.savePrefs(prefs); } catch (e) { toast(e.message); } teacherHome(); };
  app.innerHTML = `${demoBanner()}
  <header class="bar"><a href="#/" class="btn ghost">← Start</a><h1>Meine Boards</h1>
    ${A ? `<button id="logout" class="btn ghost small" title="${esc(A.current().email)}">Abmelden</button>` : "<span></span>"}</header>
  <div class="lphome">
    <nav class="folders">
      <button class="folder ${cur === "all" ? "sel" : ""}" data-folder="all"><i class="caret"></i>${folderIcon("#94a3b8")}<span>Alle Boards</span><small>${list.length}</small></button>
      ${tree(null, 0)}
      ${F.length ? `<button class="folder ${cur === "none" ? "sel" : ""}" data-folder="none"><i class="caret"></i>${folderIcon("#cbd5e1")}<span>Ohne Ordner</span><small>${count("none")}</small></button>` : ""}
      <button class="btn ghost small" id="newfolder">＋ Neuer Ordner</button>
    </nav>
    <main class="wrap">
      ${curF ? `<nav class="crumbs"><a href="#" data-folder="all">Alle Boards</a>${pathOf(cur).map((f) => ` <span>›</span> <a href="#" data-folder="${f.id}">${esc(f.name)}</a>`).join("")}</nav>
        <div class="row folderhead">${folderIcon(curF.color)}<h2>${esc(curF.name)}</h2>
        <span class="colors">${FOLDER_COLORS.map((c) => `<button class="swatch ${c === curF.color ? "sel" : ""}" style="background:${c}" data-color="${c}" title="Farbe"></button>`).join("")}</span>
        <select id="movefolder" class="small" title="Ordner verschieben nach …"><option value="">⬆ liegt auf oberster Ebene</option>${folderOptions(curF.parent, new Set([cur, ...desc(cur)]))}</select>
        <span class="orderbtns"><button class="btn ghost small" id="fup" title="Ordner nach oben">▲</button><button class="btn ghost small" id="fdown" title="Ordner nach unten">▼</button><button class="btn ghost small" id="faz" title="Ordner auf dieser Ebene wieder nach Namen sortieren (01, 02, … 10)">A–Z</button></span>
        <button class="btn ghost small" id="renfolder">Umbenennen</button><button class="btn ghost small danger" id="delfolder">Ordner löschen</button></div>` : ""}
      <div class="card roomcard">${prefs.room
        ? `<div><b>🏫 Dein Klassenzimmer-Code: <span class="mono bigcode">${prefs.room}</span></b>
            <div class="small muted">SuS scannen ihn einmal. Danach zeigt ihre App beim Öffnen automatisch das Board, das du gerade teilst.</div></div>
            <button class="btn" id="roomqr">QR anzeigen</button>`
        : `<div><b>🏫 Klassenzimmer-Code</b><div class="small muted">Ein fester Code für alle Klassen: SuS öffnen die App und sehen sofort dein gerade geteiltes Board, ohne jedes Mal einen neuen Code.</div></div>
            <button class="btn primary" id="mkroom">Erstellen</button>`}</div>
      <div class="row"><input id="search" type="search" placeholder="🔍 Alle Boards durchsuchen …" autocomplete="off"></div>
      <div class="row"><input id="newtitle" placeholder="Titel, z.B. 3a Mathe – Funktionen"><button id="create" class="btn primary">+ Neues Board${curF ? ` in „${esc(curF.name)}“` : ""}</button>
        <label class="btn" title="Board-Datei (.json) einlesen, z.B. von einer Kollegin oder von Claude">⬆ Board-Datei importieren<input type="file" accept=".json,application/json" id="importboard" hidden></label></div>
      <div class="boardlist">${listHTML("")}</div>
      ${store.keys ? `<details class="card"><summary>Boards auf anderes Gerät übertragen</summary>
        <p class="small muted">Dein Bearbeitungsrecht ist ein geheimer Schlüssel, der nur auf diesem Gerät liegt. Kopiere den Text und füge ihn auf dem anderen Gerät ein. Nicht an SuS weitergeben!</p>
        <textarea id="keys" rows="3" class="mono small">${esc(store.keys.exportText())}</textarea>
        <div class="row"><button id="copykeys" class="btn">Kopieren</button><button id="importkeys" class="btn">Eingefügten Text importieren</button></div>
      </details>` : ""}
      <p class="muted small credits">Symbole: <a href="https://openmoji.org" target="_blank" rel="noopener">OpenMoji</a> (CC BY-SA 4.0)</p>
    </main>
  </div>`;
  const go = (id) => { ls.set("kb:folder", id); teacherHome(); };
  $(".lphome").addEventListener("click", (e) => {
    const f = e.target.closest("[data-folder]"); if (f) { e.preventDefault(); return go(f.dataset.folder); }
  });
  $("#mkroom")?.addEventListener("click", async () => {
    try { prefs.room = await store.createRoom(); await savePrefs(); } catch (e) { toast(e.message, 5000); }
  });
  $("#roomqr")?.addEventListener("click", () => {
    const m = document.createElement("div"); m.className = "modal";
    m.innerHTML = `<div class="card modalbox"><h2>🏫 Klassenzimmer</h2><div class="qr">${qrSVG(joinURL(prefs.room), 7)}</div>
      <p>Code: <b class="mono bigcode">${prefs.room}</b></p><input readonly value="${esc(joinURL(prefs.room))}" class="mono small" onclick="this.select()">
      <div class="row center"><button class="btn" data-close>Schliessen</button></div></div>`;
    document.body.appendChild(m); m.onclick = (e) => { if (e.target === m || e.target.dataset.close !== undefined) m.remove(); };
  });
  const newFolder = (parent) => {
    const name = prompt(parent ? `Unterordner in „${byId[parent].name}“, z.B. Kinematik:` : "Name des Ordners, z.B. Physik:"); if (!name) return;
    const id = uid(); const f = { id, name, color: parent ? byId[parent].color : FOLDER_COLORS[kids(null).length % FOLDER_COLORS.length] };
    if (parent) f.parent = parent;
    F.push(f); ls.set("kb:folder", id); savePrefs();
  };
  $("#newfolder").onclick = () => newFolder(null);
  const shift = (dir) => {
    const sib = kids(curF.parent || null), i = sib.indexOf(curF), j = i + dir;
    if (j < 0 || j >= sib.length) return;
    [sib[i], sib[j]] = [sib[j], sib[i]]; sib.forEach((f, k) => { f.order = k; }); savePrefs();
  };
  $("#fup")?.addEventListener("click", () => shift(-1));
  $("#fdown")?.addEventListener("click", () => shift(1));
  $("#faz")?.addEventListener("click", () => { kids(curF.parent || null).forEach((f) => delete f.order); savePrefs(); });
  $("#renfolder")?.addEventListener("click", () => { const n = prompt("Neuer Name:", curF.name); if (n) { curF.name = n; savePrefs(); } });
  $("#movefolder")?.addEventListener("change", (e) => { if (e.target.value) curF.parent = e.target.value; else delete curF.parent; savePrefs(); });
  $("#delfolder")?.addEventListener("click", () => {
    const up = curF.parent || null;
    const where = up ? `in „${byId[up].name}“` : "auf die oberste Ebene";
    if (!confirm(`Ordner „${curF.name}“ löschen? Boards und Unterordner darin werden ${where} verschoben, nichts geht verloren.`)) return;
    kids(cur).forEach((k) => { if (up) k.parent = up; else delete k.parent; });
    Object.keys(prefs.map).forEach((k) => { if (prefs.map[k] === curF.id) { if (up) prefs.map[k] = up; else delete prefs.map[k]; } });
    prefs.folders = F.filter((f) => f !== curF);
    ls.set("kb:folder", up || "all"); savePrefs();
  });
  $$("[data-color]").forEach((x) => x.onclick = () => { curF.color = x.dataset.color; savePrefs(); });
  const blist = $(".boardlist");
  $("#search").oninput = (e) => { blist.innerHTML = listHTML(e.target.value.trim()); };
  blist.addEventListener("change", (e) => {
    const x = e.target.closest("[data-move]"); if (!x) return;
    if (x.value) prefs.map[x.dataset.move] = x.value; else delete prefs.map[x.dataset.move]; savePrefs();
  });
  blist.addEventListener("click", async (e) => {
    if (e.target.closest("#newsub")) return newFolder(cur);
    const ex = e.target.closest("[data-export]");
    if (ex) {
      try {
        const data = await store.getBoard(ex.dataset.export); if (!data) return;
        const out = { klassenboard: 1, board: { ...data, live: false } };
        const blob = new Blob([JSON.stringify(out, null, 2)], { type: "application/json" });
        const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
        a.download = (data.title || "board").replace(/[^\wäöüÄÖÜ -]+/g, "").trim().replace(/\s+/g, "-") + ".klassenboard.json";
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      } catch (err) { toast(err.message); }
      return;
    }
    const c = e.target.closest("[data-copy]"), d = e.target.closest("[data-del]");
    if (c) {
      try {
        const data = await store.getBoard(c.dataset.copy); if (!data) return;
        data.title = (data.title || "Board") + " (Kopie)"; data.live = false;
        data.blocks.forEach((b) => { b.id = uid(); if (b.type === "poll") { b.open = false; b.reveal = false; b.round = 1; } if (b.type === "timer") { b.endsAt = null; b.paused = null; } });
        const code = await store.createBoard(data);
        if (prefs.map[c.dataset.copy]) { prefs.map[code] = prefs.map[c.dataset.copy]; await store.savePrefs(prefs); }
        toast("Kopie erstellt"); teacherHome();
      } catch (err) { toast(err.message); }
    }
    if (d) {
      const code = d.dataset.del;
      if (!confirm(`Board ${code} endgültig löschen? SuS verlieren den Zugang.`)) return;
      try { await store.deleteBoard(code); } catch (err) { toast(err.message); }
      teacherHome();
    }
  });
  $("#importboard").onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      if (file.size > 900000) throw new Error("Datei zu gross (max. 900 KB)");
      const data = boardFromFile(JSON.parse(await file.text()));
      const code = await store.createBoard(data);
      if (curF) { prefs.map[code] = curF.id; await store.savePrefs(prefs).catch(() => {}); }
      toast(`„${data.title}“ importiert`); teacherHome();
    } catch (err) { toast("Import fehlgeschlagen: " + err.message, 6000); }
  };
  $("#logout")?.addEventListener("click", async () => { await A.signOut(); teacherHome(); });
  $("#create").onclick = async () => {
    const title = $("#newtitle").value.trim() || "Neues Board";
    const data = { title, accent: "#2563eb", live: false, blocks: [
      { id: uid(), type: "text", md: "## Willkommen!\nHeute arbeiten wir mit $f(x) = ax^2 + bx + c$." },
      { id: uid(), type: "todo", title: "Auftrag", items: [{ id: uid(), text: "Theorie lesen" }, { id: uid(), text: "A13 lösen" }, { id: uid(), text: "Mindmap erstellen" }] },
    ], updatedAt: Date.now() };
    try {
      const code = await store.createBoard(data);
      if (curF) { prefs.map[code] = curF.id; await store.savePrefs(prefs).catch(() => {}); }
      location.hash = `#/lp/${code}`;
    }
    catch (e) { toast("Fehler: " + e.message, 5000); }
  };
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
  timer: { label: "Timer", icon: "⏱", make: () => ({ label: "Arbeitszeit", seconds: 600, endsAt: null, paused: null, studentTimer: true, style: "visual" }) },
  chart: { label: "Diagramm", icon: "📈", make: () => ({ title: "", kind: "function", functions: "x^2\n2x+1", xmin: -5, xmax: 5, ymin: "", ymax: "", labels: "Mo; Di; Mi", values: "Reihe A: 3; 5; 2", xlabel: "", ylabel: "" }) },
  groups: { label: "Gruppen", icon: "👥", make: () => ({ title: "Gruppen", mode: "size", n: 3, classId: "", groups: [], publishNames: false }) },
  image: { label: "Bild", icon: "🖼", make: () => ({ url: "", caption: "" }) },
  link: { label: "Link", icon: "🔗", make: () => ({ title: "", url: "", desc: "" }) },
  embed: { label: "Video / Einbetten", icon: "▶", make: () => ({ title: "", src: "", height: 450 }) },
  score: { label: "Punktetafel", icon: "🏆", make: () => ({ title: "Punktestand", step: 1, teams: [{ id: uid(), name: "Team A", score: 0 }, { id: uid(), name: "Team B", score: 0 }] }) },
};
// Breite eines Feldes im Querformat (Laptop, Beamer, Tablet quer). Auf dem Handy immer untereinander.
const WIDTHS = { full: "Ganze Breite", two: "Zwei Drittel", half: "Halbe Breite", third: "Ein Drittel" };
const ALIGNS = { center: "Mittig", left: "Linksbündig", right: "Rechtsbündig" };
const HEIGHTS = { auto: "Höhe automatisch", full: "Ganze Höhe", two: "Zwei Drittel hoch", half: "Halbe Höhe", third: "Ein Drittel hoch" };
// Farbe so anpassen, dass sie auf den Karten lesbar ist (dunkler Modus: aufhellen, heller Modus: abdunkeln)
const darkUI = () => window.matchMedia?.("(prefers-color-scheme: dark)").matches;
function readable(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex || "")) return hex;
  let [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const lum = (r2, g2, b2) => (0.2126 * r2 + 0.7152 * g2 + 0.0722 * b2) / 255;
  const dark = darkUI();
  for (let k = 0; k < 12; k++) {
    const L = lum(r, g, b);
    if (dark ? L >= 0.5 : L <= 0.55) break;
    const t = dark ? 255 : 0; r += (t - r) * 0.18; g += (t - g) * 0.18; b += (t - b) * 0.18;
  }
  return "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
}
const setAccent = (c) => document.documentElement.style.setProperty("--accent", readable(c || "#2563eb"));
const TEAM_COLORS = ["#2563eb", "#e11d48", "#16a34a", "#d97706", "#7c3aed", "#0891b2", "#db2777", "#65a30d"];

// ------------------------------------------------------------- Gemeinsame Block-Darstellung
// role: "teacher" | "student" | "present"
function blockHTML(b, role, code) {
  const T = role !== "student";
  switch (b.type) {
    case "text": return `<div class="md">${md(b.md)}</div>`;
    case "task": return `<div class="tasktitle">${stickerImg(b.icon, "sticker title-sticker")}${esc(b.title)}</div><div class="md">${md(b.md)}</div>`;
    case "link": return `<a class="linkcard" href="${esc(safeURL(b.url))}" target="_blank" rel="noopener noreferrer">
        <span class="linkicon">${stickerImg(b.icon || "1F517", "sticker")}</span>
        <span><b>${esc(b.title || b.url || "Link (noch keine Adresse)")}</b>${b.desc ? `<span class="md small">${md(b.desc)}</span>` : ""}<span class="muted small">${esc(hostOf(b.url))} ↗</span></span></a>`;
    case "embed": return embedHTML(b);
    case "score": {
      const teams = b.teams || [];
      const max = Math.max(...teams.map((t) => +t.score || 0));
      const leaders = teams.filter((t) => (+t.score || 0) === max).length;
      return `<div class="tasktitle">${esc(b.title)}</div><div class="scoreboard">${teams.map((t, k) => `
        <div class="team" style="--tc:${TEAM_COLORS[k % TEAM_COLORS.length]}">
          <div class="teamname">${max > 0 && leaders === 1 && +t.score === max ? "👑 " : ""}${esc(t.name)}</div>
          <div class="teamscore">${+t.score || 0}</div>
          ${T ? `<div class="row center"><button class="btn" data-score="${t.id}" data-d="-1">−${b.step || 1}</button><button class="btn primary" data-score="${t.id}" data-d="1">+${b.step || 1}</button></div>` : ""}
        </div>`).join("")}</div>
        ${T ? `<div class="row center small"><span class="muted">Schritt</span>${[1, 5, 10].map((v) => `<button class="btn ghost ${+b.step === v ? "active-step" : ""}" data-step="${v}">${v}</button>`).join("")}<button class="btn ghost" data-act="sreset">↺ Auf 0</button></div>` : ""}`;
    }
    case "image": return b.url ? `<figure><img src="${esc(b.url)}" alt="${esc(b.caption)}" loading="lazy" referrerpolicy="no-referrer"><figcaption class="md">${md(b.caption)}</figcaption></figure>` : `<p class="muted">Kein Bild gewählt.</p>`;
    case "todo": {
      const done = (id) => ls.get(`kb:todo:${code}:${id}`, false);
      const items = b.items || [];
      const n = items.filter((i) => done(i.id)).length;
      return `<div class="tasktitle">${esc(b.title)}</div>
        <ul class="todo">${items.map((i) => `<li><label class="${done(i.id) ? "done" : ""}">${stickerImg(i.icon)}<span class="md">${md(i.text)}</span><input type="checkbox" data-todo="${i.id}" ${done(i.id) ? "checked" : ""}></label></li>`).join("")}</ul>
        ${role === "student" && items.length ? `<div class="progress"><div style="width:${(100 * n / items.length).toFixed(0)}%"></div></div><div class="muted small">${n} von ${items.length} erledigt${n === items.length ? " 🎉" : ""}</div>` : ""}
        ${role === "teacher" ? `<p class="muted small">Abhaken gilt nur auf dem jeweiligen Gerät: SuS haken bei sich ab, du vorne bei dir.</p>` : ""}`;
    }
    case "chart": return `${b.title ? `<div class="tasktitle">${esc(b.title)}</div>` : ""}${b.kind === "function" ? `<div class="chartlegend"></div>` : ""}<div class="chartbox"><canvas></canvas></div>`;
    case "groups": {
      // Namen: bei der LP aus dem Gerätespeicher; an SuS nur, wenn ausdrücklich freigegeben
      const local = T ? ls.get(`kb:groupres:${code}:${b.id}`, null) : null;
      const groups = (b.groups || []).map((g, k) => ({ n: g.n ?? (g.names || []).length, names: (local && local[k]) || g.names || null }));
      if (!groups.length) return `<div class="tasktitle">${esc(b.title)}</div><p class="muted">Noch keine Gruppen eingeteilt.</p>`;
      return `<div class="tasktitle">${esc(b.title)}</div><div class="groups">${groups.map((g, k) => `<div class="group" style="--gc:${groupColor(b, k)}"><b>${esc(groupName(b, k))}</b>${g.names
        ? g.names.map((n) => `<div>${esc(n)}</div>`).join("") : `<div class="muted">${g.n} Personen</div>`}</div>`).join("")}</div>
        ${role === "teacher" && !b.publishNames ? `<p class="muted small">🔒 Namen sind nur auf deinem Gerät. SuS sehen nur die Anzahl pro Gruppe.</p>` : ""}
        ${!T && !groups[0].names ? `<p class="muted small">Wer in welcher Gruppe ist, zeigt die Lehrperson vorne.</p>` : ""}`;
    }
    case "timer": {
      return `<div class="timerbox" ${/^#[0-9a-f]{6}$/i.test(b.color || "") ? `style="--tc:${readable(b.color)}"` : ""}><div class="tasktitle">${esc(b.label)}</div>
        ${b.style === "visual" ? dialSVG(b, T && !b.endsAt) : ""}
        <div class="timer ${b.style === "visual" ? "small-timer" : ""}" data-timer="${b.id}">${fmtTime(b.seconds)}</div>
        ${T ? `<div class="row center">
            ${b.endsAt ? `<button class="btn" data-act="tpause">⏸ Pause</button>` : `<button class="btn primary" data-act="tstart">▶ ${b.paused != null ? "Weiter" : "Start für alle"}</button>`}
            <button class="btn" data-act="treset">↺ Zurücksetzen</button>
            <button class="btn ghost" data-act="tplus">+1 min</button></div>`
          : (b.endsAt || b.paused != null) ? `<p class="muted small center">Timer der Lehrperson</p>`
          : b.studentTimer ? `<div class="row center"><button class="btn primary" data-act="mystart">▶ Eigenen Timer starten</button><button class="btn" data-act="myreset">↺</button></div>` : ""}</div>`;
    }
    case "poll": {
      let body = `<div class="md question">${md(b.question)}</div>`;
      if (role === "student") {
        const mine = ls.get(`kb:vote:${code}:${b.id}:${b.round}`, null);
        if (!b.open) body += `<p class="pill">${mine ? "Abstimmung beendet. Deine Antwort ist gespeichert." : "Abstimmung ist geschlossen."}</p>`;
        if (b.kind === "single" || b.kind === "multi") {
          const sel = new Set(mine?.ids || []);
          body += `<div class="options ${hasGraphs(b) ? "graphopts" : ""}">${(b.options || []).map((o, k) => `<button class="opt ${sel.has(o.id) ? "sel" : ""} ${b.showCorrect && b.correct?.includes(o.id) ? "correct" : ""}" data-opt="${o.id}" ${b.open ? "" : "disabled"}>${optInner(b, o, k)}</button>`).join("")}</div>
          ${b.open ? `<button class="btn primary" data-act="vote">${mine ? "Antwort ändern" : "Abschicken"}</button>${b.kind === "multi" ? ` <span class="muted small">Mehrfachauswahl möglich</span>` : ""}` : ""}`;
        } else if (b.kind === "scale") {
          body += `<div class="scale">${range(+b.min || 1, +b.max || 5).map((v) => `<button class="opt ${mine?.value === v ? "sel" : ""}" data-scale="${v}" ${b.open ? "" : "disabled"}>${v}</button>`).join("")}</div>
          ${b.open ? `<button class="btn primary" data-act="vote">${mine ? "Antwort ändern" : "Abschicken"}</button>` : ""}`;
        } else {
          const n = Math.max(1, Math.min(5, +b.perPerson || 1));
          const prev = mine ? (mine.texts || [mine.text]) : [];
          body += b.open ? `<div class="wordinputs">${Array.from({ length: n }, (_, k) => `<input data-text maxlength="40" placeholder="${n > 1 ? `Wort ${k + 1}` : "Deine Antwort"}" value="${esc(prev[k] || "")}">`).join("")}</div>
            <button class="btn primary" data-act="vote">${mine ? "Ändern" : "Senden"}</button>` : (mine ? `<p>Deine Antwort: <b>${esc(prev.join(", "))}</b></p>` : "");
        }
        if (mine && b.open) body += `<p class="muted small">✓ Antwort gesendet</p>`;
        body += `<div class="results" ${b.reveal ? "" : "hidden"}></div>`;
      } else {
        if (b.kind === "single" || b.kind === "multi") body += `<div class="options ${hasGraphs(b) ? "graphopts" : ""} preview">${(b.options || []).map((o, k) => `<div class="opt ${b.showCorrect && b.correct?.includes(o.id) ? "correct" : ""}">${optInner(b, o, k)}</div>`).join("")}</div>`;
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
const hasGraphs = (b) => (b.kind === "single" || b.kind === "multi") && (b.options || []).some((o) => (o.fn || "").trim());
const optInner = (b, o, k) => `${o.fn && o.fn.trim() ? `<div class="minichart"><canvas data-mini="${k}"></canvas></div>` : ""}<span class="md">${o.text ? md(o.text) : (o.fn ? `<b>${fnLetter(k)}</b>` : "")}</span>`;
// Mini-Graphen einer Umfrage zeichnen, alle mit derselben y-Skala (sonst verrät die Skala die Lösung)
function drawMinis(el, b) {
  const xmin = b.gxmin === "" || b.gxmin == null || isNaN(+b.gxmin) ? -5 : +b.gxmin, xmax = b.gxmax === "" || b.gxmax == null || isNaN(+b.gxmax) ? 5 : +b.gxmax;
  let ymin = b.gymin === "" || b.gymin == null || isNaN(+b.gymin) ? null : +b.gymin, ymax = b.gymax === "" || b.gymax == null || isNaN(+b.gymax) ? null : +b.gymax;
  let ystep = null;
  if (ymin == null || ymax == null) {
    let lo = Infinity, hi = -Infinity;
    (b.options || []).forEach((o) => parseFnLines(o.fn).forEach((fn) => { if (!fn.f) return; for (let j = 0; j <= 100; j++) { const y = fn.f(xmin + (xmax - xmin) * j / 100); if (isFinite(y) && Math.abs(y) < 1e6) { lo = Math.min(lo, y); hi = Math.max(hi, y); } } }));
    if (lo === Infinity) { lo = -1; hi = 1; }
    if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
    const raw = (hi - lo) / 4, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw);
    if (ymin == null) ymin = Math.floor(lo / step - 0.05) * step; if (ymax == null) ymax = Math.ceil(hi / step + 0.05) * step;
    ystep = (ymax - ymin) / step <= 6 ? step : step * 2;
  }
  $$("canvas[data-mini]", el).forEach((c) => {
    const o = b.options[+c.dataset.mini]; if (!o) return;
    drawChart(c, { kind: "function", functions: o.fn, xmin, xmax, ymin, ymax }, { mini: true, ystep });
  });
}
const localOff = {};
// Gruppennamen: eigene Namen (z.B. Farben oder Themen), sonst „Gruppe 1, 2 …“
const GROUP_WORDS = { rot: "#dc2626", blau: "#2563eb", grün: "#16a34a", gruen: "#16a34a", gelb: "#ca8a04", orange: "#ea580c", violett: "#7c3aed", lila: "#9333ea",
  pink: "#db2777", rosa: "#ec4899", türkis: "#0891b2", tuerkis: "#0891b2", braun: "#92400e", grau: "#6b7280", schwarz: "#111827", weiss: "#94a3b8", weiß: "#94a3b8", gold: "#b45309", silber: "#64748b" };
const groupNames = (b) => String(b.gnames || "").split("\n").map((x) => x.trim()).filter(Boolean);
const groupName = (b, k) => groupNames(b)[k] || `Gruppe ${k + 1}`;
const FAMILY = { rot: "rot", rosa: "pink", pink: "pink", blau: "blau", grün: "grün", gruen: "grün", orange: "orange", gelb: "orange", gold: "orange", braun: "orange", violett: "violett", lila: "violett", türkis: "türkis", tuerkis: "türkis" };
const TEAM_FAMILY = ["blau", "rot", "grün", "orange", "violett", "türkis", "pink", "grün"];
const colorKey = (name) => name.toLowerCase().split(/[^a-zäöüß]+/).find((x) => GROUP_WORDS[x]);
const groupColor = (b, k) => {
  const own = colorKey(groupName(b, k)); if (own) return readable(GROUP_WORDS[own]);
  // Automatische Farben: keine, die schon per Farbwort vergeben ist (sonst zwei rote Gruppen)
  const n = Math.max(k + 1, (b.groups || []).length);
  const taken = new Set(Array.from({ length: n }, (_, i) => FAMILY[colorKey(groupName(b, i))]).filter(Boolean));
  const pal = TEAM_COLORS.filter((c, i) => !taken.has(TEAM_FAMILY[i]));
  const autoIdx = Array.from({ length: k }, (_, i) => i).filter((i) => !colorKey(groupName(b, i))).length;
  return readable((pal.length ? pal : TEAM_COLORS)[autoIdx % (pal.length || TEAM_COLORS.length)]);
};
const safeURL = (u) => /^https?:\/\//i.test(u || "") ? u : "#";
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
const range = (a, b) => { const r = []; for (let i = a; i <= b && r.length < 11; i++) r.push(i); return r; };

// Visuelle Uhr (Zifferblatt 0–60 min, rote Fläche läuft gegen den Uhrzeigersinn ab)
const DIAL_R = 100;
function wedgePath(min) {
  const m = Math.max(0, Math.min(60, min));
  if (m >= 59.999) return `M0 ${-DIAL_R}A${DIAL_R} ${DIAL_R} 0 1 0 0 ${DIAL_R}A${DIAL_R} ${DIAL_R} 0 1 0 0 ${-DIAL_R}Z`;
  if (m <= 0) return "";
  const a = (m / 60) * 2 * Math.PI;
  const x = -DIAL_R * Math.sin(a), y = -DIAL_R * Math.cos(a);
  return `M0 0L0 ${-DIAL_R}A${DIAL_R} ${DIAL_R} 0 ${m > 30 ? 1 : 0} 0 ${x.toFixed(2)} ${y.toFixed(2)}Z`;
}
function dialSVG(b, draggable) {
  let ticks = "", labels = "";
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * 2 * Math.PI, big = i % 5 === 0;
    const r1 = DIAL_R + 6, r2 = DIAL_R + (big ? 18 : 12);
    ticks += `<line x1="${(-r1 * Math.sin(a)).toFixed(1)}" y1="${(-r1 * Math.cos(a)).toFixed(1)}" x2="${(-r2 * Math.sin(a)).toFixed(1)}" y2="${(-r2 * Math.cos(a)).toFixed(1)}" stroke-width="${big ? 2.5 : 1.3}"/>`;
    if (big) labels += `<text x="${(-(DIAL_R + 34) * Math.sin(a)).toFixed(1)}" y="${(-(DIAL_R + 34) * Math.cos(a) + 6).toFixed(1)}">${i}</text>`;
  }
  return `<div class="dialwrap"><svg class="dial ${draggable ? "draggable" : ""}" data-dial="${b.id}" viewBox="-150 -150 300 300" role="img" aria-label="Visuelle Uhr">
    <circle r="${DIAL_R}" class="dialface"/><path class="wedge" d="${wedgePath(b.seconds / 60)}"/>
    <g class="ticks">${ticks}</g><g class="labels">${labels}</g><circle r="6" class="hub"/></svg>
    ${draggable ? `<div class="muted small center">Ziehe auf der Uhr, um die Zeit einzustellen</div>` : ""}</div>`;
}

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
      const dial = $(`[data-dial="${b.id}"]`);
      if (dial && !dial.dataset.dragging) {
        const w = $(".wedge", dial); w.setAttribute("d", wedgePath(rem / 60));
        dial.classList.toggle("low", !!running && rem > 0 && rem <= 60);
        dial.classList.toggle("over", !!over);
      }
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
    const sig = JSON.stringify(b) + "|" + (board.blockbg || "") + "|" + (opts.sigExtra ? opts.sigExtra(b) : "");
    let el = existing.get(b.id);
    if (!el || el.dataset.sig !== sig) {
      const fresh = document.createElement("section");
      fresh.className = `block card type-${b.type}${b.hidden ? " hiddenblock" : ""} w-${WIDTHS[b.width] ? b.width : "half"} h-${HEIGHTS[b.height] ? b.height : "auto"} al-${ALIGNS[b.align] ? b.align : "center"}`;
      const bc = blockColorStyle(b.bg || board.blockbg, b.op ?? board.blockop);
      if (bc.cls) fresh.className += " " + bc.cls;
      if (bc.style) fresh.style.cssText = bc.style;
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
  if (container.classList.contains("grid")) centerSolo(container);
}
// Zeilen wie das Raster (12 Spalten) nachbilden; ein Feld allein in seiner Zeile wird zentriert
const SPAN = { full: 12, two: 8, half: 6, third: 4 };
function centerSolo(container) {
  const rows = []; let row = [], used = 0;
  [...container.children].forEach((el) => {
    const w = (el.className.match(/\bw-(full|two|half|third)\b/) || [])[1] || "half"; const sp = SPAN[w];
    if (used + sp > 12 && row.length) { rows.push(row); row = []; used = 0; }
    row.push([el, sp]); used += sp;
  });
  if (row.length) rows.push(row);
  rows.forEach((r) => r.forEach(([el, sp]) => {
    const solo = r.length === 1 && sp < 12;
    el.classList.toggle("solo", solo);
    if (solo) { el.style.setProperty("--cs", (12 - sp) / 2 + 1); el.style.setProperty("--sp", sp); }
  }));
}

function hydrate(el, b, role, code, opts) {
  if (b.type === "chart") requestAnimationFrame(() => {
    const c = $("canvas", el); if (!c) return;
    const key = `${code}:${b.id}`;
    const offSet = () => new Set([...(b.off || []), ...(role === "student" ? localOff[key] || [] : [])]);
    const paint = () => {
      const off = offSet(); drawChart(c, b, { off });
      const lg = $(".chartlegend", el); if (!lg) return;
      lg.innerHTML = legendHTML(b, off, role);
      $$("[data-fn]", lg).forEach((x) => x.onclick = () => {
        const k = +x.dataset.fn;
        if (role !== "student" && opts.update) opts.update(b.id, (y) => { const s = new Set(y.off || []); s.has(k) ? s.delete(k) : s.add(k); y.off = [...s].sort((p, q) => p - q); }, true);
        else { const s = new Set(localOff[key] || []); s.has(k) ? s.delete(k) : s.add(k); localOff[key] = [...s]; paint(); }
      });
    };
    paint();
  });
  if (b.type === "poll" && hasGraphs(b)) requestAnimationFrame(() => drawMinis(el, b));
  if (b.type === "poll" && opts.votes) updateResults(el, b, opts.votes());
  // Abhaken: auf jedem Gerät nur lokal (auch bei der LP, z.B. vorne am Beamer)
  if (b.type === "todo") $$("[data-todo]", el).forEach((cb) => cb.onchange = () => {
    ls.set(`kb:todo:${code}:${cb.dataset.todo}`, cb.checked);
    cb.closest("label")?.classList.toggle("done", cb.checked);
    if (role === "student") { el.dataset.sig = ""; opts.rerender?.(); }
  });
  if (role === "student") {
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
        if (b.kind === "text") {
          const ts = $$("[data-text]", el).map((i) => i.value.trim()).filter(Boolean);
          if (!ts.length) return toast("Bitte etwas eingeben");
          answer = ts.length === 1 ? { text: ts[0] } : { texts: ts };
        }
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
    const dial = $(".dial.draggable", el);
    if (dial) {
      const minutesAt = (ev) => {
        const r = dial.getBoundingClientRect();
        const dx = ev.clientX - (r.left + r.width / 2), dy = ev.clientY - (r.top + r.height / 2);
        let a = Math.atan2(-dx, -dy); if (a < 0) a += 2 * Math.PI;
        let m = Math.round((a / (2 * Math.PI)) * 60); if (m === 0 && dx > 0) m = 60;
        return Math.max(1, Math.min(60, m));
      };
      let m = null;
      const move = (ev) => {
        m = minutesAt(ev);
        $(".wedge", dial).setAttribute("d", wedgePath(m));
        const t = $("[data-timer]", el); if (t) t.textContent = fmtTime(m * 60);
      };
      dial.addEventListener("pointerdown", (ev) => { dial.dataset.dragging = 1; dial.setPointerCapture(ev.pointerId); move(ev); ev.preventDefault(); });
      dial.addEventListener("pointermove", (ev) => { if (dial.dataset.dragging) move(ev); });
      const end = () => {
        if (!dial.dataset.dragging) return; delete dial.dataset.dragging;
        if (m != null) opts.update(b.id, (x) => { x.seconds = m * 60; x.paused = null; x.endsAt = null; }, true);
      };
      dial.addEventListener("pointerup", end); dial.addEventListener("pointercancel", end);
    }
    const act = (name, fn) => $$(`[data-act=${name}]`, el).forEach((x) => x.onclick = () => opts.update(b.id, fn, true));
    act("tstart", (x) => { x.endsAt = Date.now() + (x.paused ?? x.seconds) * 1000; x.paused = null; });
    act("tpause", (x) => { x.paused = Math.max(0, (x.endsAt - Date.now()) / 1000); x.endsAt = null; });
    act("treset", (x) => { x.endsAt = null; x.paused = null; });
    act("tplus", (x) => { if (x.endsAt) x.endsAt += 60000; else if (x.paused != null) x.paused += 60; else x.seconds += 60; });
    act("popen", (x) => { x.open = !x.open; });
    act("preveal", (x) => { x.reveal = !x.reveal; });
    act("pcorrect", (x) => { x.showCorrect = !x.showCorrect; });
    act("preset", (x) => { x.round = (x.round || 1) + 1; x.reveal = false; x.showCorrect = false; x.open = true; });
    act("sreset", (x) => { if (confirm("Alle Punkte auf 0 setzen?")) x.teams.forEach((t) => t.score = 0); });
    $$("[data-score]", el).forEach((btn) => btn.onclick = () => opts.update(b.id, (x) => {
      const t = x.teams.find((y) => y.id === btn.dataset.score); if (t) t.score = (+t.score || 0) + (+btn.dataset.d) * (+x.step || 1);
    }, true));
    $$("[data-step]", el).forEach((btn) => btn.onclick = () => opts.update(b.id, (x) => { x.step = +btn.dataset.step; }, true));
  }
}

function updateResults(el, b, votes) {
  const r = $(".results", el); if (!r) return;
  r.innerHTML = resultsHTML(b, tally(b, votes));
}

// Klassenzimmer der LP (fester Code). Teilen eines Boards stellt das Klassenzimmer darauf um.
async function myRoom() { try { return (await store.getPrefs()).room || null; } catch { return null; } }
async function syncRoom(room, code, live, roomBoard) {
  if (!room) return;
  try {
    if (live) await store.setRoomBoard(room, code);
    else if (roomBoard === code) await store.setRoomBoard(room, null);
  } catch (e) { toast("Klassenzimmer: " + e.message); }
}

// Gut sichtbare Anzeige, ob SuS das Board gerade sehen
// Präsentation: nur grüner Rahmen + kleiner Schalter in der Kopfzeile
function livePill(el, board, toggle, roomInfo) {
  if (!el) return;
  const live = board.live !== false, ri = roomInfo || {};
  document.body.classList.toggle("is-live", live);
  document.body.classList.toggle("is-private", !live);
  el.innerHTML = live
    ? `<button class="livepill on" title="SuS sehen dieses Board${ri.room && !ri.here ? " (Klassenzimmer zeigt ein anderes Board)" : ""}. Klicken = Teilen beenden">● LIVE${ri.room && !ri.here ? " ⚠" : ""}</button>`
    : `<button class="livepill off" title="SuS sehen dieses Board nicht. Klicken = teilen">⏸ Nicht geteilt</button>`;
  $("button", el).onclick = toggle;
}

function liveBar(el, board, toggle, roomInfo) {
  if (!el) return;
  const live = board.live !== false;
  const visible = board.blocks.filter((b) => !b.hidden).length;
  const ri = roomInfo || {};
  const roomTxt = ri.room ? (ri.here ? ` · Klassenzimmer 🏫 ${ri.room} zeigt dieses Board` : ` · Klassenzimmer 🏫 ${ri.room} zeigt ein anderes Board`) : "";
  document.body.classList.toggle("is-live", live);
  document.body.classList.toggle("is-private", !live);
  el.className = "livebar " + (live ? "live" : "private");
  el.innerHTML = live
    ? `<span class="dot"></span><b>LIVE</b><span>SuS sehen dieses Board (${visible} von ${board.blocks.length} Blöcken sichtbar)${roomTxt}</span><button class="btn">⏸ Teilen beenden</button>`
    : `<span class="dot"></span><b>NICHT GETEILT</b><span>SuS sehen nur einen Wartebildschirm</span><button class="btn primary">▶ Mit SuS teilen</button>`;
  $("button", el).onclick = toggle;
}

function joinError(msg) {
  app.innerHTML = `<main class="home"><div class="logo">▦</div><h1>Hoppla</h1><p>${esc(msg)}</p><a class="btn primary" href="#/">Zurück</a></main>`;
}

// ------------------------------------------------------------- SuS-Ansicht
const roomHeader = (room, title) => `<header class="bar"><button class="btn ghost" data-leave title="Klassenzimmer verlassen">←</button><h1 id="btitle">${esc(title)}</h1><span class="code mono" title="Klassenzimmer">🏫 ${room}</span></header>`;
function wireLeave(room) {
  $("[data-leave]")?.addEventListener("click", () => {
    if (!confirm(`Klassenzimmer ${room} verlassen? Beim nächsten Öffnen musst du den Code neu eingeben.`)) return;
    ls.del("kb:room"); location.hash = "#/";
  });
}

// Klassenzimmer: folgt automatisch dem Board, das die LP gerade teilt
async function roomView(room) {
  app.innerHTML = `<main class="home"><p class="muted">Verbinde mit Klassenzimmer ${esc(room)} …</p></main>`;
  try { await store.ready(); } catch (e) { return joinError("Verbindung fehlgeschlagen: " + e.message); }
  let current, inner = [], seq = 0, known = false;
  const stopInner = () => { inner.forEach((fn) => { try { fn(); } catch {} }); inner = []; };
  const waiting = () => {
    applyBackground(null); document.body.className = "student";
    app.innerHTML = `${demoBanner()}${roomHeader(room, "Klassen-Board")}<main class="wrap"><div class="waiting card"><div class="pulse">⏸</div><h2>Gerade nichts geteilt</h2>
      <p class="muted">Sobald die Lehrperson ein Board teilt, erscheint es hier automatisch. Du musst nichts tun.</p></div></main>`;
    wireLeave(room);
  };
  const show = async (code) => {
    const my = ++seq; stopInner();
    if (!code) return waiting();
    const before = cleanup.length;
    await studentView(code, room);
    const added = cleanup.splice(before);
    if (my !== seq) added.forEach((fn) => fn()); else inner = added;
  };
  cleanup.push(store.subscribeRoom(room, (r) => {
    if (!r) { if (!known) { ls.del("kb:room"); joinError(`Kein Klassenzimmer mit Code „${room}“ gefunden.`); } return; }
    if (!known) { known = true; ls.set("kb:room", room); }
    if (r.board !== current) { current = r.board; show(current); }
  }));
  cleanup.push(() => { seq++; stopInner(); });
}

async function studentView(code, room) {
  app.innerHTML = `<main class="home"><p class="muted">Lade Board ${esc(code)} …</p></main>`;
  let board, votes = [];
  try { board = await store.getBoard(code); } catch (e) { return joinError("Verbindung fehlgeschlagen: " + e.message); }
  if (!board) return joinError(`Kein Board mit Code „${code}“ gefunden.`);
  if (!room) ls.set("kb:lastjoin", code);
  document.body.className = "student";
  app.innerHTML = `${demoBanner()}${room ? roomHeader(room, "") : `<header class="bar"><a href="#/" class="btn ghost" title="Verlassen">←</a><h1 id="btitle"></h1><span class="code mono">${code}</span></header>`}
    <main class="wrap wide"><div id="blocks" class="blocks grid"></div><p class="muted small center" id="status"></p></main>`;
  const container = $("#blocks");
  const opts = { votes: () => votes, rerender: () => draw() };
  const draw = () => {
    $("#btitle").textContent = board.title; document.title = board.title;
    setAccent(board.accent);
    applyBackground(board);
    if (board.live === false) {
      container.innerHTML = `<div class="waiting card"><div class="pulse">⏸</div><h2>Gerade nicht geteilt</h2><p class="muted">Sobald die Lehrperson das Board freigibt, erscheint es hier automatisch.</p></div>`;
      return;
    }
    if ($(".waiting", container)) container.innerHTML = "";
    renderBlocks(container, board, "student", code, opts);
    if (!board.blocks.some((b) => !b.hidden)) container.innerHTML = `<div class="waiting card"><p class="muted">Die Lehrperson hat noch nichts sichtbar gemacht.</p></div>`;
  };
  draw();
  if (room) wireLeave(room);
  cleanup.push(store.subscribeBoard(code, (nb) => { if (nb) { board = nb; draw(); } else if (!room) joinError("Das Board wurde gelöscht."); }));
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
  const room = await myRoom(); let roomBoard = null;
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
    <p class="muted small layouthint">Tipp: Mit „▭ Breite“ und „↕ Höhe“ oben in jedem Feld legst du fest, wie die Felder im Präsentationsmodus angeordnet sind (Höhe = Anteil des Bildschirms, damit nichts scrollt). Auf dem Handy stehen sie immer untereinander. Die Reihenfolge änderst du mit ▲▼.</p>
    <div id="blocks" class="blocks"></div>
    <div class="addbar card"><span class="muted small">Hinzufügen:</span>${Object.entries(BLOCKS).map(([k, v]) => `<button class="btn" data-add="${k}">${v.icon} ${v.label}</button>`).join("")}</div>
    <details class="card settings"><summary>🎨 Aussehen: Hintergrund und Farbe</summary>
      ${[...new Set(Object.values(BACKGROUNDS).map((v) => v.group))].map((g) => `<div class="bggroup">${g}</div>
      <div class="bgpicker">${Object.entries(BACKGROUNDS).filter(([, v]) => v.group === g).map(([k, v]) => `<button class="bgopt ${(board.bg?.value || "none") === k ? "sel" : ""}" data-bg="${k}" title="${v.label}"><span class="bgprev" style="${esc(v.css.replace(/background-size:\d+px/, "background-size:90px"))}"></span>${v.label}</button>`).join("")}</div>`).join("")}
      <div class="row wrap-row">
        <label class="small">Eigene Farbe <input type="color" id="bgcolor" value="${esc(board.bg?.kind === "color" ? board.bg.value : "#e0e7ff")}"></label>
        <label class="btn small">📷 Eigenes Bild <input type="file" accept="image/*" id="bgfile" hidden></label>
        <input id="bgurl" class="small" placeholder="…oder Bild-Adresse https://" value="${esc(board.bg?.kind === "image" && board.bg.value.startsWith("https") ? board.bg.value : "")}" style="max-width:22em">
        <label class="small">Akzentfarbe <input type="color" id="accent" value="${esc(board.accent || "#2563eb")}"></label>
      </div>
      <div class="fld"><span>Farbe aller Felder (einzelne Felder kannst du im Feld mit 🎨 anders färben)</span>
        <label class="small opall">◐ Deckkraft aller Felder <input type="range" min="30" max="100" step="5" id="blockop" value="${board.blockop ?? 100}"> <span id="blockopv">${board.blockop ?? 100} %</span></label>
        <div class="bcpicker">${BLOCK_COLORS.map(([v, l]) => `<button class="bcopt ${(board.blockbg || "") === v ? "sel" : ""} ${v === "glass" ? "glass" : ""}" data-blockbg="${v}" title="${l}" style="${v && v !== "glass" ? `background:${v}` : ""}">${v ? "" : "W"}</button>`).join("")}</div>
      </div>
      <p class="muted small">Eigene Bilder werden verkleinert und mit dem Board gespeichert. Nimm nur Bilder, die du verwenden darfst.</p>
    </details>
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
        <select class="widthsel" data-width title="Breite im Querformat (Laptop/Beamer)">${Object.entries(WIDTHS).map(([k, v]) => `<option value="${k}" ${(b.width || "half") === k ? "selected" : ""}>▭ ${v}</option>`).join("")}</select>
        <select class="widthsel" data-height title="Höhe im Präsentationsmodus">${Object.entries(HEIGHTS).map(([k, v]) => `<option value="${k}" ${(b.height || "auto") === k ? "selected" : ""}>↕ ${v}</option>`).join("")}</select>
        <select class="widthsel" data-align title="Textausrichtung">${Object.entries(ALIGNS).map(([k, v]) => `<option value="${k}" ${(b.align || "center") === k ? "selected" : ""}>${k === "left" ? "⇤" : k === "right" ? "⇥" : "↔"} ${v}</option>`).join("")}</select>
        <select class="widthsel colorsel" data-bcolor title="Farbe dieses Feldes"><option value="" ${!b.bg ? "selected" : ""}>🎨 ${board.blockbg ? "wie alle Felder" : "Weiss"}</option>${BLOCK_COLORS.slice(1).map(([v, l]) => `<option value="${v}" ${b.bg === v ? "selected" : ""}>🎨 ${l}</option>`).join("")}</select>
        <label class="opsl" title="Deckkraft der Feldfarbe (30–100 %)">◐<input type="range" min="30" max="100" step="5" data-bop value="${b.op ?? board.blockop ?? ((b.bg || board.blockbg) === "glass" ? 60 : 100)}"></label>
        <button class="icon" data-tool="up" ${idx === 0 ? "disabled" : ""} title="Nach oben">▲</button>
        <button class="icon" data-tool="down" ${idx === n - 1 ? "disabled" : ""} title="Nach unten">▼</button>
        <button class="icon" data-tool="hide" title="Für SuS ein-/ausblenden">${b.hidden ? "🙈" : "👁"}</button>
        <button class="icon" data-tool="dup" title="Duplizieren">⧉</button>
        <button class="icon ${editing.has(b.id) ? "active" : ""}" data-tool="edit" title="Bearbeiten">✎</button>
        <button class="icon danger" data-tool="del" title="Löschen">🗑</button>
      </span></div>${editing.has(b.id) ? `<div class="editor">${editorForm(b, code)}</div>` : ""}`,
  };
  const draw = () => {
    liveBar($("#livebar"), board, () => {
      board.live = board.live === false; draw(); persist(true);
      syncRoom(room, code, board.live !== false, roomBoard);
    }, { room, here: roomBoard === code });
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
      const wsel = $("[data-width]", el);
      if (wsel) wsel.onchange = () => { const bb = board.blocks.find((x) => x.id === id); bb.width = wsel.value; draw(); persist(true); };
      const asel = $("[data-align]", el);
      if (asel) asel.onchange = () => { const bb = board.blocks.find((x) => x.id === id); if (asel.value === "center") delete bb.align; else bb.align = asel.value; draw(); persist(true); };
      const osl = $("[data-bop]", el);
      if (osl) {
        osl.oninput = () => { const bb = board.blocks.find((x) => x.id === id); const bc = blockColorStyle(bb.bg || board.blockbg, +osl.value); el.style.cssText = bc.style; el.className = el.className.replace(/\b(colored|glass|on-dark|on-light|transl|blur|lowop)\b/g, "").replace(/\s+/g, " ").trim() + (bc.cls ? " " + bc.cls : ""); };
        osl.onchange = () => { const bb = board.blocks.find((x) => x.id === id); bb.op = +osl.value; draw(); persist(true); };
      }
      const csel = $("[data-bcolor]", el);
      if (csel) csel.onchange = () => { const bb = board.blocks.find((x) => x.id === id); if (csel.value) bb.bg = csel.value; else delete bb.bg; draw(); persist(true); };
      const hsel = $("[data-height]", el);
      if (hsel) hsel.onchange = () => { const bb = board.blocks.find((x) => x.id === id); bb.height = hsel.value; draw(); persist(true); };
      const b = board.blocks.find((x) => x.id === id);
      if (editing.has(id)) { wireEditor(el, b, code, () => { refreshPreview(el, b); persist(); }); showTexProblems(el); }
    });
  };
  const refreshPreview = (el, b) => {
    const body = $(".blockbody", el); body.innerHTML = blockHTML(b, "teacher", code);
    hydrate(el, b, "teacher", code, opts);
    el.dataset.sig = JSON.stringify(b) + "|edit";
    showTexProblems(el);
    $(".blocktype", el).innerHTML = `${BLOCKS[b.type]?.icon || ""} ${BLOCKS[b.type]?.label}${b.hidden ? " · <i>für SuS verborgen</i>" : ""}`;
  };
  draw();
  $("#title").oninput = (e) => { board.title = e.target.value; persist(); };
  $("#accent").oninput = (e) => { board.accent = e.target.value; setAccent(board.accent); persist(); };
  $("#blockop").oninput = (e) => { $("#blockopv").textContent = e.target.value + " %"; };
  $("#blockop").onchange = (e) => { const v = +e.target.value; if (v >= 100) delete board.blockop; else board.blockop = v; board.blocks.forEach((b) => delete b.op); draw(); persist(true); };
  $$("[data-blockbg]").forEach((x) => x.onclick = () => {
    if (x.dataset.blockbg) board.blockbg = x.dataset.blockbg; else delete board.blockbg;
    $$("[data-blockbg]").forEach((y) => y.classList.toggle("sel", y === x)); draw(); persist(true);
  });
  const setBg = (bg) => { board.bg = bg; applyBackground(board); persist(true); };
  $$("[data-bg]").forEach((x) => x.onclick = () => { setBg(x.dataset.bg === "none" ? null : { kind: "preset", value: x.dataset.bg }); $$("[data-bg]").forEach((y) => y.classList.toggle("sel", y === x)); });
  $("#bgcolor").onchange = (e) => setBg({ kind: "color", value: e.target.value });
  $("#bgurl").onchange = (e) => { const v = e.target.value.trim(); if (/^https:\/\//.test(v)) setBg({ kind: "image", value: v }); else if (v) toast("Bitte eine https-Adresse"); };
  $("#bgfile").onchange = async (e) => { const file = e.target.files[0]; if (!file) return; try { setBg({ kind: "image", value: await shrinkImage(file) }); toast("Hintergrund gesetzt"); } catch (err) { toast(err.message); } };
  applyBackground(board);
  setAccent(board.accent);
  $$("[data-add]").forEach((btn) => btn.onclick = () => {
    const t = btn.dataset.add; const b = { id: uid(), type: t, ...BLOCKS[t].make() };
    board.blocks.push(b); editing.add(b.id); draw(); persist(true);
    $(`.block[data-id="${b.id}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  $("#share").onclick = () => shareModal(code, room);
  if (room) cleanup.push(store.subscribeRoom(room, (r) => { roomBoard = r?.board || null; liveBar($("#livebar"), board, $("#livebar button")?.onclick, { room, here: roomBoard === code }); }));
  cleanup.push(store.subscribeVotes(code, (v) => { votes = v; $$(".type-poll", container).forEach((el) => { const b = board.blocks.find((x) => x.id === el.dataset.id); if (b) updateResults(el, b, votes); }); }));
  startTicker(() => board);
}

// Rückmeldung im Editor, wenn LaTeX nicht dargestellt werden kann
function showTexProblems(el) {
  const ed = $(".editor", el); if (!ed) return;
  let box = $(".texwarn", ed);
  const { unknown, errs } = texProblems($(".blockbody", el));
  if (!unknown.length && !errs.length) { box?.remove(); return; }
  if (!box) { box = document.createElement("div"); box.className = "texwarn small"; ed.appendChild(box); }
  box.innerHTML = (unknown.length ? `⚠️ Unbekannt und darum als Text angezeigt: ${unknown.map((u) => `<code>${esc(u)}</code>`).join(" ")}. ` : "")
    + (errs.length ? `⚠️ Formelfehler: ${errs.map((e) => `<code>${esc(e)}</code>`).join(" ")}. ` : "")
    + `Unterstützt sind u. a. \\textbf, \\textit, \\underline, \\textcolor, \\Large, center, itemize, enumerate, tabular und alle Formeln zwischen $…$.`;
}

// Formulare je Blocktyp
const help = `<details class="help small"><summary>LaTeX-Hilfe</summary>
  <p><code>$x^2$</code> → Formel im Text · <code>$$\\frac{a}{b}$$</code> → abgesetzte Formel ·
  <code>\\sqrt{x}</code> <code>\\int_0^1</code> <code>\\sum_{i=1}^n</code> <code>\\vec{v}</code> <code>\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}</code> ·
  Chemie: <code>$\\ce{H2O}$</code> · Zentriert: <code>\\begin{center}…\\end{center}</code> · Farbe: <code>\\textcolor{red}{…}</code> · Grösse: <code>{\\Large …}</code> · Text: <code>\\textbf{fett}</code> oder <code>**fett**</code>, <code>\\textit{kursiv}</code> oder <code>*kursiv*</code>, <code>- Liste</code>, <code>## Titel</code></p></details>`;

function showFnPreview(ed, b) {
  const box = $(".fnpreview", ed); if (!box) return;
  box.innerHTML = parseFnLines(b.functions).map((fn) => fn.f
    ? `<span class="lg"><i style="background:${color(fn.k)}"></i>${fnLabel(fn, "formula")}</span>`
    : `<span class="fnerr">⚠ „${esc(fn.src)}“: ${esc(fn.error)}</span>`).join("");
}
function editorForm(b, code) {
  const f = (label, field, val, attrs = "") => `<label class="fld"><span>${label}</span><input data-f="${field}" value="${esc(val ?? "")}" ${attrs}></label>`;
  const ta = (label, field, val, rows = 4) => `<label class="fld"><span>${label}</span><textarea data-f="${field}" rows="${rows}" spellcheck="true">${esc(val ?? "")}</textarea></label>`;
  switch (b.type) {
    case "text": return ta("Text (mit LaTeX)", "md", b.md, 5) + help;
    case "task": return `<div class="row"><button class="stickerpick" data-pick="task" title="Symbol wählen">${b.icon ? stickerImg(b.icon) : "＋"}</button>${f("Titel", "title", b.title)}</div>` + ta("Aufgabenstellung (mit LaTeX)", "md", b.md, 6) + help;
    case "link": return f("Adresse", "url", b.url, 'placeholder="https://…"') + f("Titel", "title", b.title) + ta("Beschreibung (optional)", "desc", b.desc, 2);
    case "embed": return f("Titel (optional)", "title", b.title) + ta("YouTube-/Vimeo-Link, Webseite (GeoGebra, PhET, LearningApps …) oder Einbettungscode &lt;iframe …&gt;", "src", b.src, 3)
      + `<label class="fld small-fld"><span>Höhe (px, nicht für Videos)</span><input type="number" min="150" max="1200" data-f="height" value="${+b.height || 450}"></label>
      <p class="muted small">🔒 YouTube wird automatisch ohne Tracking-Cookies (youtube-nocookie) eingebettet. Eingebettete Seiten laufen abgeschottet.</p>`;
    case "score": return f("Titel", "title", b.title) + `<div class="fld"><span>Teams (keine Namen von SuS nötig)</span>
      ${(b.teams || []).map((t) => `<div class="row optrow"><input data-team="${t.id}" value="${esc(t.name)}"><input type="number" class="num" data-teamscore="${t.id}" value="${+t.score || 0}" title="Punkte"><button class="icon danger" data-delteam="${t.id}">✕</button></div>`).join("")}
      <button class="btn ghost" data-addteam>+ Team</button></div>`;
    case "image": return f("Bild-Adresse (https://…)", "url", b.url) + f("Bildunterschrift", "caption", b.caption);
    case "todo": return f("Titel", "title", b.title) + `<div class="fld"><span>Aufgaben (Symbol antippen zum Wählen)</span>
      ${(b.items || []).map((i) => `<div class="row optrow"><button class="stickerpick" data-pickitem="${i.id}" title="Symbol wählen">${i.icon ? stickerImg(i.icon) : "＋"}</button><input data-item="${i.id}" value="${esc(i.text)}"><button class="icon" data-itemup="${i.id}" title="nach oben">▲</button><button class="icon danger" data-delitem="${i.id}">✕</button></div>`).join("")}
      <button class="btn ghost" data-additem>+ Aufgabe</button></div>`;
    case "timer": return `<div class="row wrap-row">${f("Bezeichnung", "label", b.label)}
      <label class="fld small-fld"><span>Farbe</span><span class="row" style="margin:0">${["#2563eb", "#e11d48", "#16a34a", "#d97706", "#7c3aed", "#0891b2", "#db2777", "#111827"].map((c) => `<button type="button" class="swatch ${b.color === c ? "sel" : ""}" style="background:${c}" data-tcolor="${c}"></button>`).join("")}<input type="color" data-f="color" value="${esc(b.color || "#2563eb")}" title="Eigene Farbe"></span></label>
      <label class="fld small-fld"><span>Darstellung</span><select data-f="style"><option value="visual" ${b.style === "visual" ? "selected" : ""}>Visuelle Uhr</option><option value="digital" ${b.style !== "visual" ? "selected" : ""}>Nur Ziffern</option></select></label>
      <label class="fld small-fld"><span>Minuten</span><input type="number" min="0" step="0.5" data-f="minutes" value="${b.seconds / 60}"></label>
      <label class="chk"><input type="checkbox" data-f="studentTimer" ${b.studentTimer ? "checked" : ""}> SuS dürfen eigenen Timer starten</label></div>`;
    case "groups": {
      const classes = ls.get("kb:classes", []);
      const cl = classes.find((c) => c.id === b.classId);
      const names = cl ? cl.names.split("\n").map((x) => x.trim()).filter(Boolean) : [];
      const opt = (sel) => `<option value="">– wählen –</option>` + names.map((n) => `<option ${n === sel ? "selected" : ""}>${esc(n)}</option>`).join("");
      return `${f("Titel", "title", b.title)}
      <div class="localbox"><p class="small"><b>🔒 Nur auf diesem Gerät:</b> Namenslisten und Regeln werden nie hochgeladen.</p>
      <div class="row wrap-row"><label class="fld"><span>Namensliste</span><select data-class>
        <option value="">– Liste wählen –</option>${classes.map((c) => `<option value="${c.id}" ${c.id === b.classId ? "selected" : ""}>${esc(c.name)}</option>`).join("")}
        <option value="__new">＋ Neue Liste …</option></select></label>
        ${cl ? `<button class="btn ghost small" data-renameclass>Umbenennen</button><button class="btn ghost small danger" data-delclass>Liste löschen</button>` : ""}</div>
      ${cl ? `<label class="fld"><span>Namen, einer pro Zeile (${names.length})</span><textarea data-names rows="6">${esc(cl.names)}</textarea></label>
      <div class="fld"><span>Nicht in dieselbe Gruppe</span>
        ${(cl.rules || []).map(([a, c], k) => `<div class="rule">🚫 ${esc(a)} ↔ ${esc(c)} <button class="icon danger" data-delrule="${k}">✕</button></div>`).join("") || `<span class="muted small">Keine Regeln.</span>`}
        <div class="row wrap-row"><select data-ra>${opt()}</select><span>↔</span><select data-rb>${opt()}</select><button class="btn" data-addrule>+ Regel</button></div></div>` : ""}
      </div>
      <label class="fld"><span>Gruppennamen, einer pro Zeile (leer = Gruppe 1, 2, 3 …). Farbwörter wie „Rot“ färben die Gruppe ein.</span><textarea data-f="gnames" rows="3" placeholder="Kernkraftwerk&#10;Wasserkraftwerk&#10;Solaranlage">${esc(b.gnames || "")}</textarea></label>
      <div class="row wrap-row"><label class="fld small-fld"><span>Einteilen nach</span><select data-f="mode"><option value="size" ${b.mode !== "count" ? "selected" : ""}>Personen pro Gruppe</option><option value="count" ${b.mode === "count" ? "selected" : ""}>Anzahl Gruppen</option></select></label>
      <label class="fld small-fld"><span>${b.mode === "count" ? "Gruppen" : "Personen"}</span><input type="number" min="1" data-f="n" value="${b.n || 3}"></label>
      <button class="btn primary" data-shuffle ${cl ? "" : "disabled"}>🎲 Zufällig einteilen</button><button class="btn" data-ungroup>Leeren</button></div>
      <label class="chk"><input type="checkbox" data-f="publishNames" ${b.publishNames ? "checked" : ""}> Namen auch an SuS-Geräte senden (werden dann auf dem Server gespeichert)</label>`;
    }
    case "chart": return `<div class="row wrap-row"><label class="fld"><span>Art</span><select data-f="kind">
        ${[["function", "Funktionsgraph"], ["bar", "Balken"], ["line", "Linie"], ["pie", "Kreis"], ["doughnut", "Ring"], ["scatter", "Punktwolke"]].map(([v, l]) => `<option value="${v}" ${b.kind === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>${f("Titel", "title", b.title)}</div>
      ${b.kind === "function" ? `${ta("Funktionen, eine pro Zeile. Mit Namen: „A: -10“ oder „v(t) = -10t“ (z.B. 1/2*10*x^2, sin(x), sqrt(x), e^x)", "functions", b.functions, 4)}
        <div class="fnpreview small"></div>
        <label class="fld"><span>Legende</span><select data-f="legend">${[["formula", "Formeln anzeigen"], ["name", "Nur Namen (A, B, C …), Formeln verborgen"], ["none", "Keine Legende"]].map(([v, l]) => `<option value="${v}" ${(b.legend || "formula") === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <p class="muted small">Tipp: In der Legende auf eine Funktion klicken blendet sie für alle aus oder wieder ein.</p>
        <div class="row wrap-row">${f("x von", "xmin", b.xmin, 'type="number" class="num"')}${f("x bis", "xmax", b.xmax, 'type="number" class="num"')}${f("y von (leer=auto)", "ymin", b.ymin, 'type="number" class="num"')}${f("y bis", "ymax", b.ymax, 'type="number" class="num"')}</div>`
      : `${f(b.kind === "scatter" ? "x-Werte, mit ; getrennt" : "Beschriftungen, mit ; getrennt", "labels", b.labels)}
        ${ta("Datenreihen, eine pro Zeile: Name: 3; 5; 2", "values", b.values, 3)}`}
      <div class="row wrap-row">${f("x-Achse", "xlabel", b.xlabel)}${f("y-Achse", "ylabel", b.ylabel)}</div>`;
    case "poll": return `${ta("Frage (mit LaTeX)", "question", b.question, 3)}
      <label class="fld"><span>Art</span><select data-f="kind">
        ${[["single", "Einfachauswahl"], ["multi", "Mehrfachauswahl"], ["scale", "Skala (z.B. 1–5)"], ["text", "Freitext / Wortwolke"]].map(([v, l]) => `<option value="${v}" ${b.kind === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      ${b.kind === "single" || b.kind === "multi" ? `<div class="fld"><span>Antworten (✓ = richtig, optional)</span>
        ${(b.options || []).map((o) => `<div class="row optrow"><input type="checkbox" data-correct="${o.id}" ${b.correct?.includes(o.id) ? "checked" : ""} title="richtig"><input data-option="${o.id}" value="${esc(o.text)}" placeholder="Antwort (LaTeX möglich)"><input class="optfn" data-optfn="${o.id}" value="${esc(o.fn || "")}" placeholder="📈 Graph, z.B. -10x (optional)"><button class="icon danger" data-delopt="${o.id}">✕</button></div>`).join("")}
        <button class="btn ghost" data-addopt>+ Antwort</button></div>
        <details class="fld" ${hasGraphs(b) ? "open" : ""}><summary>📈 Graphen in den Antworten: Bereich</summary>
          <p class="muted small">Steht bei einer Antwort eine Formel im Feld 📈, sehen die SuS statt nur Text einen kleinen Graphen. Alle Graphen bekommen dieselbe Skala. Die Formel selbst wird den SuS nicht angezeigt.</p>
          <div class="row wrap-row">${f("x von", "gxmin", b.gxmin ?? -5, 'type="number" class="num"')}${f("x bis", "gxmax", b.gxmax ?? 5, 'type="number" class="num"')}${f("y von (leer=auto)", "gymin", b.gymin, 'type="number" class="num"')}${f("y bis", "gymax", b.gymax, 'type="number" class="num"')}</div></details>` : ""}
      ${b.kind === "scale" ? `<div class="row wrap-row">${f("von", "min", b.min, 'type="number" class="num"')}${f("bis", "max", b.max, 'type="number" class="num"')}</div>` : ""}
      ${b.kind === "text" ? `<label class="fld small-fld"><span>Wörter pro Person</span><select data-f="perPerson">${[1, 2, 3, 5].map((v) => `<option ${(+b.perPerson || 1) === v ? "selected" : ""}>${v}</option>`).join("")}</select></label>
        <p class="muted small">Gleiche Wörter werden zusammengezählt und grösser dargestellt (Gross-/Kleinschreibung egal).</p>` : ""}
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
      else if (k === "n") b.n = Math.max(1, parseInt(v || 1));
      else if (k === "publishNames") {
        if (v && !confirm("Die Namen werden dann auf dem Server gespeichert und auf allen SuS-Geräten angezeigt. Fortfahren?")) { inp.checked = false; return; }
        b.publishNames = v; const res = ls.get(`kb:groupres:${code}:${b.id}`, null);
        b.groups = (b.groups || []).map((g, i) => (v && res && res[i] ? { n: res[i].length, names: res[i] } : { n: g.n ?? (g.names || []).length }));
      }
      else if (k === "gnames") {
        b.gnames = v; const cnt = groupNames(b).length;
        if (cnt && b.mode === "count") { b.n = cnt; const ni = $("[data-f=n]", ed); if (ni) ni.value = cnt; }
      }
      else b[k] = v;
      if (b.type === "chart" && b.kind === "function") {
        showFnPreview(ed, b);
      }
      if (k === "kind" || k === "mode") { // Formular umbauen
        ed.innerHTML = editorForm(b, code); wireEditor(el, b, code, changed);
      }
      changed();
    });
  });
  const rebuild = () => { ed.innerHTML = editorForm(b, code); wireEditor(el, b, code, changed); changed(); };
  $$("[data-option]", ed).forEach((inp) => inp.oninput = () => { b.options.find((o) => o.id === inp.dataset.option).text = inp.value; changed(); });
  $$("[data-optfn]", ed).forEach((inp) => inp.oninput = () => { const o = b.options.find((x) => x.id === inp.dataset.optfn); o.fn = inp.value; changed(); });
  if (b.type === "chart" && b.kind === "function") showFnPreview(ed, b);
  $$("[data-correct]", ed).forEach((cb) => cb.onchange = () => {
    const s = new Set(b.correct || []); cb.checked ? s.add(cb.dataset.correct) : s.delete(cb.dataset.correct); b.correct = [...s]; changed();
  });
  $$("[data-delopt]", ed).forEach((x) => x.onclick = () => { b.options = b.options.filter((o) => o.id !== x.dataset.delopt); b.correct = (b.correct || []).filter((c) => c !== x.dataset.delopt); rebuild(); });
  $("[data-addopt]", ed)?.addEventListener("click", () => { b.options.push({ id: uid(), text: "" }); rebuild(); $$("[data-option]", ed).pop()?.focus(); });
  // ToDo-Einträge mit Symbol
  $$("[data-item]", ed).forEach((inp) => inp.oninput = () => { b.items.find((i) => i.id === inp.dataset.item).text = inp.value; changed(); });
  $$("[data-delitem]", ed).forEach((x) => x.onclick = () => { b.items = b.items.filter((i) => i.id !== x.dataset.delitem); rebuild(); });
  $$("[data-itemup]", ed).forEach((x) => x.onclick = () => { const k = b.items.findIndex((i) => i.id === x.dataset.itemup); if (k > 0) [b.items[k - 1], b.items[k]] = [b.items[k], b.items[k - 1]]; rebuild(); });
  $("[data-additem]", ed)?.addEventListener("click", () => { b.items.push({ id: uid(), text: "" }); rebuild(); $$("[data-item]", ed).pop()?.focus(); });
  $$("[data-pickitem]", ed).forEach((x) => x.onclick = async () => {
    const it = b.items.find((i) => i.id === x.dataset.pickitem); const h = await pickSticker(it.icon);
    if (h !== undefined) { if (h) it.icon = h; else delete it.icon; rebuild(); }
  });
  $("[data-pick=task]", ed)?.addEventListener("click", async () => { const h = await pickSticker(b.icon); if (h !== undefined) { if (h) b.icon = h; else delete b.icon; rebuild(); } });
  $$("[data-tcolor]", ed).forEach((x) => x.onclick = () => { b.color = x.dataset.tcolor; rebuild(); });
  // Punktetafel
  $$("[data-team]", ed).forEach((inp) => inp.oninput = () => { b.teams.find((t) => t.id === inp.dataset.team).name = inp.value; changed(); });
  $$("[data-teamscore]", ed).forEach((inp) => inp.oninput = () => { b.teams.find((t) => t.id === inp.dataset.teamscore).score = +inp.value || 0; changed(); });
  $$("[data-delteam]", ed).forEach((x) => x.onclick = () => { b.teams = b.teams.filter((t) => t.id !== x.dataset.delteam); rebuild(); });
  $("[data-addteam]", ed)?.addEventListener("click", () => { b.teams.push({ id: uid(), name: "Team " + String.fromCharCode(65 + b.teams.length), score: 0 }); rebuild(); });
  // Gruppen: Namenslisten + Regeln nur lokal
  const classes = () => ls.get("kb:classes", []);
  const saveClass = (fn) => { const all = classes(); const c = all.find((x) => x.id === b.classId); if (c) { fn(c); ls.set("kb:classes", all); } };
  $("[data-class]", ed)?.addEventListener("change", (e) => {
    let v = e.target.value;
    if (v === "__new") {
      const name = prompt("Name der Liste, z.B. 3a oder 4bW:"); if (!name) return rebuild();
      v = uid(); ls.set("kb:classes", [...classes(), { id: v, name, names: "", rules: [] }]);
    }
    b.classId = v; rebuild();
  });
  $("[data-renameclass]", ed)?.addEventListener("click", () => { const n = prompt("Neuer Name:"); if (n) { saveClass((c) => c.name = n); rebuild(); } });
  $("[data-delclass]", ed)?.addEventListener("click", () => { if (!confirm("Namensliste auf diesem Gerät löschen?")) return; ls.set("kb:classes", classes().filter((c) => c.id !== b.classId)); b.classId = ""; rebuild(); });
  const names = $("[data-names]", ed);
  if (names) names.onchange = () => { saveClass((c) => { c.names = names.value; const set = new Set(names.value.split("\n").map((x) => x.trim())); c.rules = (c.rules || []).filter(([a, d]) => set.has(a) && set.has(d)); }); rebuild(); };
  $("[data-addrule]", ed)?.addEventListener("click", () => {
    const a = $("[data-ra]", ed).value, d = $("[data-rb]", ed).value;
    if (!a || !d || a === d) return toast("Zwei verschiedene Namen wählen");
    saveClass((c) => { c.rules = [...(c.rules || []).filter(([x, y]) => !((x === a && y === d) || (x === d && y === a))), [a, d]]; }); rebuild();
  });
  $$("[data-delrule]", ed).forEach((x) => x.onclick = () => { saveClass((c) => c.rules.splice(+x.dataset.delrule, 1)); rebuild(); });
  $("[data-shuffle]", ed)?.addEventListener("click", () => {
    const c = classes().find((x) => x.id === b.classId); if (!c) return;
    const list = [...new Set(c.names.split("\n").map((x) => x.trim()).filter(Boolean))];
    if (!list.length) return toast("Zuerst Namen eintragen");
    const res = makeGroups(list, c.rules || [], +b.n || 3, b.mode);
    if (res === false) return toast("Mit diesen Regeln geht es nicht auf. Andere Gruppengrösse oder weniger Regeln wählen.", 5000);
    ls.set(`kb:groupres:${code}:${b.id}`, res);
    b.groups = res.map((g) => (b.publishNames ? { n: g.length, names: g } : { n: g.length }));
    b.shuffled = Date.now(); changed();
  });
  $("[data-ungroup]", ed)?.addEventListener("click", () => { b.groups = []; ls.del(`kb:groupres:${code}:${b.id}`); changed(); });
}

// ------------------------------------------------------------- Teilen
function qrSVG(text, cell = 6) {
  const q = window.qrcode(0, "M"); q.addData(text); q.make();
  return q.createSvgTag(cell, 2);
}
function shareModal(code, room) {
  const url = joinURL(room || code);
  const m = document.createElement("div"); m.className = "modal";
  m.innerHTML = `<div class="card modalbox">
    <h2>${room ? "🏫 Klassenzimmer" : "SuS beitreten lassen"}</h2>
    <div class="qr">${qrSVG(url, 7)}</div>
    <p>Code: <b class="mono bigcode">${room || code}</b></p>
    ${room ? `<p class="small muted">SuS scannen diesen Code nur einmal. Danach zeigt die App immer das Board, das du gerade teilst.<br>Nur dieses Board: Code <b class="mono">${code}</b></p>` : ""}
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
  const room = token ? await myRoom() : null; let roomBoard = null;
  let votes = [];
  document.body.className = "present";
  app.innerHTML = `<header class="bar presentbar" id="pbar">
      ${token ? `<a href="#/lp/${code}" class="btn ghost" title="Bearbeiten">✎</a>` : `<a href="#/" class="btn ghost">←</a>`}
      <h1 id="btitle"></h1>
      ${token ? `<span id="livepill"></span>` : ""}
      <div class="joininfo" title="Gross anzeigen"><span class="small muted">${room ? "🏫" : "Code"}</span><span class="mono pcode">${room || code}</span><span class="qrmini">${qrSVG(joinURL(room || code), 2)}</span></div>
      <button class="btn ghost" id="fs" title="Vollbild">⛶</button>
    </header><main class="wrap wide fit"><div id="blocks" class="blocks grid"></div></main>`;
  // verfügbare Höhe für "↕ Höhe" (ohne Scrollen)
  const fit = () => { const h = window.innerHeight - ($("#pbar")?.offsetHeight || 0) - 24; container.style.setProperty("--avail", Math.max(300, h) + "px"); };
  const container = $("#blocks");
  fit(); window.addEventListener("resize", fit); cleanup.push(() => window.removeEventListener("resize", fit));
  const save = () => store.saveBoard(code, board).catch((e) => toast(e.message));
  const update = token ? (id, fn) => { const b = board.blocks.find((x) => x.id === id); if (b) { fn(b); board.updatedAt = Date.now(); draw(); save(); } } : null;
  const opts = { votes: () => votes, update };
  const draw = () => {
    $("#btitle").textContent = board.title;
    setAccent(board.accent);
    applyBackground(board);
    if (token) livePill($("#livepill"), board, () => {
      board.live = board.live === false; board.updatedAt = Date.now(); draw(); save();
      syncRoom(room, code, board.live !== false, roomBoard);
    }, { room, here: roomBoard === code });
    renderBlocks(container, { ...board, blocks: board.blocks.filter((b) => !b.hidden) }, token ? "present" : "student", code, opts);
  };
  draw();
  $(".joininfo").onclick = () => shareModal(code, room);
  if (room) cleanup.push(store.subscribeRoom(room, (r) => { roomBoard = r?.board || null; draw(); }));
  $("#fs").onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
  cleanup.push(store.subscribeBoard(code, (nb) => { if (nb) { board = nb; draw(); } }));
  cleanup.push(store.subscribeVotes(code, (v) => { votes = v; $$(".type-poll", container).forEach((el) => { const b = board.blocks.find((x) => x.id === el.dataset.id); if (b) updateResults(el, b, votes); }); }));
  startTicker(() => board);
}

route();

// Automatische Updates: neue Version laden, sobald sie online ist (ohne manuelles Neuladen).
// Neu geladen wird erst, wenn niemand gerade tippt; Häkchen und Antworten bleiben im Gerät gespeichert.
function reloadWhenIdle() {
  const busy = () => { const a = document.activeElement; return a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };
  const go = () => { if (!busy()) location.reload(); else setTimeout(go, 3000); };
  go();
}
if ("serviceWorker" in navigator && window.isSecureContext) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((reg) => {
    const check = () => reg.update().catch(() => {});
    setInterval(check, 60000);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") check(); });
  }).catch(() => {});
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || reloading) return; // erster Start: nichts tun
    reloading = true; reloadWhenIdle();
  });
}
