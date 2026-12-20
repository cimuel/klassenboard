#!/usr/bin/env node
// Klassen-Board Schulserver – ohne Zusatzpakete (nur Node.js >= 18).
//   Start:  node server/server.js
//   Optionen (Umgebungsvariablen):
//     PORT=8080                 Port
//     CREATE_PASSWORD=geheim    Nur wer dieses Passwort kennt, darf Boards erstellen (empfohlen!)
//     DATA_DIR=./data           Speicherort der Daten (eine JSON-Datei)
//     MAX_AGE_DAYS=180          Boards ohne Änderung werden danach gelöscht
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = +process.env.PORT || 8080;
const ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, "data"));
const DB_FILE = path.join(DATA_DIR, "boards.json");
const CREATE_PASSWORD = process.env.CREATE_PASSWORD || "";
const MAX_AGE = (+process.env.MAX_AGE_DAYS || 180) * 864e5;

fs.mkdirSync(DATA_DIR, { recursive: true });
let db = { boards: {}, rooms: {} }; // code -> { data, tokenHash, votes: {key: vote}, updatedAt }
try { db = JSON.parse(fs.readFileSync(DB_FILE, "utf8")); } catch {}
db.rooms ||= {};
const roomClients = {}; // room -> Set(res)
let saveT = null;
const persist = () => {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    const tmp = DB_FILE + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(db)); fs.renameSync(tmp, DB_FILE);
  }, 500);
};
const cleanup = () => {
  const now = Date.now(); let n = 0;
  for (const [c, b] of Object.entries(db.boards)) if (now - (b.updatedAt || 0) > MAX_AGE) { delete db.boards[c]; n++; }
  if (n) persist();
};
cleanup(); setInterval(cleanup, 864e5);

const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
const safeEq = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const newCode = () => Array.from(crypto.randomBytes(6), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");
const openPolls = (data) => Object.fromEntries((data.blocks || [])
  .filter((b) => b.type === "poll" && b.open && data.live !== false).map((b) => [b.id, b.round]));
const votesOf = (b) => Object.values(b.votes || {});

// Live-Verbindungen (Server-Sent Events)
const clients = {}; // code -> Set(res)
function broadcast(code, event, payload) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  (clients[code] || []).forEach((res) => res.write(msg));
}
setInterval(() => [...Object.values(clients), ...Object.values(roomClients)].forEach((set) => set.forEach((res) => res.write(": ping\n\n"))), 25000);

// Einfache Begrenzung gegen Spam: max. 120 Schreibzugriffe pro Minute und IP
const hits = new Map();
const limited = (ip) => {
  const now = Date.now(); const h = hits.get(ip) || { t: now, n: 0 };
  if (now - h.t > 60000) { h.t = now; h.n = 0; }
  h.n++; hits.set(ip, h); return h.n > 120;
};
setInterval(() => hits.clear(), 600000);

function send(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(obj));
}
function body(req) {
  return new Promise((resolve, reject) => {
    let s = ""; req.on("data", (c) => { s += c; if (s.length > 600000) { reject(new Error("zu gross")); req.destroy(); } });
    req.on("end", () => { try { resolve(s ? JSON.parse(s) : {}); } catch (e) { reject(e); } });
  });
}

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png",
  ".woff2": "font/woff2", ".ico": "image/x-icon", ".md": "text/plain; charset=utf-8" };

async function api(req, res, parts) {
  const ip = req.socket.remoteAddress;
  const [, code, sub, extra] = parts; // ["boards", code, sub]
  if (req.method !== "GET" && limited(ip)) return send(res, 429, { error: "Zu viele Anfragen, kurz warten" });
  if (parts[0] === "rooms") return roomApi(req, res, code, sub);
  if (parts[0] !== "boards") return send(res, 404, { error: "Unbekannt" });

  if (!code && req.method === "POST") {
    if (CREATE_PASSWORD && !safeEq(sha(req.headers["x-create-password"] || ""), sha(CREATE_PASSWORD)))
      return send(res, 401, { error: "Passwort zum Erstellen nötig" });
    const { data } = await body(req);
    if (!data || !Array.isArray(data.blocks)) return send(res, 400, { error: "Ungültige Daten" });
    let c; do c = newCode(); while (db.boards[c]);
    const token = crypto.randomBytes(18).toString("base64url");
    db.boards[c] = { data, tokenHash: sha(token), votes: {}, updatedAt: Date.now() };
    persist(); return send(res, 200, { code: c, token });
  }

  const b = db.boards[code];
  if (!b) return send(res, 404, { error: "Board nicht gefunden" });
  const isOwner = () => safeEq(sha(req.headers["x-board-token"] || ""), b.tokenHash);

  if (!sub) {
    if (req.method === "GET") return send(res, 200, { data: b.data });
    if (!isOwner()) return send(res, 403, { error: "Keine Berechtigung" });
    if (req.method === "PUT") {
      const { data } = await body(req);
      if (!data || !Array.isArray(data.blocks)) return send(res, 400, { error: "Ungültige Daten" });
      b.data = data; b.updatedAt = Date.now(); persist();
      broadcast(code, "board", data); return send(res, 200, { ok: true });
    }
    if (req.method === "DELETE") {
      delete db.boards[code]; persist(); broadcast(code, "deleted", null); return send(res, 200, { ok: true });
    }
  }
  if (sub === "votes") {
    if (req.method === "GET") return send(res, 200, votesOf(b));
    if (req.method === "POST") {
      const { poll, round, device, answer } = await body(req);
      if (typeof device !== "string" || device.length > 64 || !answer || JSON.stringify(answer).length > 2000)
        return send(res, 400, { error: "Ungültige Antwort" });
      if (openPolls(b.data)[poll] !== round) return send(res, 409, { error: "Umfrage ist geschlossen" });
      b.votes[`${poll}_${round}_${device}`] = { poll_id: poll, round, device_id: device, answer };
      persist(); broadcast(code, "votes", votesOf(b)); return send(res, 200, { ok: true });
    }
  }
  if (sub === "events" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive", "X-Accel-Buffering": "no" });
    res.write(`event: board\ndata: ${JSON.stringify(b.data)}\n\n`);
    res.write(`event: votes\ndata: ${JSON.stringify(votesOf(b))}\n\n`);
    (clients[code] ||= new Set()).add(res);
    req.on("close", () => clients[code]?.delete(res));
    return;
  }
  send(res, 405, { error: "Nicht erlaubt" });
}

// Klassenzimmer: fester Code, zeigt immer das gerade geteilte Board
async function roomApi(req, res, room, sub) {
  if (!room && req.method === "POST") {
    if (CREATE_PASSWORD && !safeEq(sha(req.headers["x-create-password"] || ""), sha(CREATE_PASSWORD)))
      return send(res, 401, { error: "Passwort zum Erstellen nötig" });
    let c; do c = newCode().slice(0, 5); while (db.rooms[c]);
    const token = crypto.randomBytes(18).toString("base64url");
    db.rooms[c] = { board: null, tokenHash: sha(token), updatedAt: Date.now() };
    persist(); return send(res, 200, { code: c, token });
  }
  const r = db.rooms[room];
  if (sub === "events" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive", "X-Accel-Buffering": "no" });
    if (!r) { res.write("event: missing\ndata: null\n\n"); return res.end(); }
    res.write(`event: room\ndata: ${JSON.stringify({ board: r.board })}\n\n`);
    (roomClients[room] ||= new Set()).add(res);
    req.on("close", () => roomClients[room]?.delete(res));
    return;
  }
  if (!r) return send(res, 404, { error: "Klassenzimmer nicht gefunden" });
  if (req.method === "GET") return send(res, 200, { board: r.board });
  if (req.method === "PUT") {
    if (!safeEq(sha(req.headers["x-board-token"] || ""), r.tokenHash)) return send(res, 403, { error: "Keine Berechtigung" });
    const { board } = await body(req);
    r.board = typeof board === "string" && db.boards[board] ? board : null; r.updatedAt = Date.now(); persist();
    const msg = `event: room\ndata: ${JSON.stringify({ board: r.board })}\n\n`;
    (roomClients[room] || []).forEach((c) => c.write(msg));
    return send(res, 200, { ok: true });
  }
  send(res, 405, { error: "Nicht erlaubt" });
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://x");
    if (url.pathname.startsWith("/api/")) return await api(req, res, url.pathname.slice(5).split("/").filter(Boolean));
    if (url.pathname === "/server-info.js") {
      res.writeHead(200, { "Content-Type": "text/javascript", "Cache-Control": "no-store" });
      return res.end("window.KB_SERVER = true;");
    }
    // Statische Dateien (nur aus dem App-Ordner, nicht server/data)
    let p = decodeURIComponent(url.pathname); if (p.endsWith("/")) p += "index.html";
    const file = path.join(ROOT, path.normalize(p));
    if (!file.startsWith(ROOT + path.sep) || file.startsWith(path.join(ROOT, "server") + path.sep) || /(^|[\/\\])\./.test(p))
      return send(res, 403, { error: "Verboten" });
    fs.readFile(file, (err, buf) => {
      if (err) return send(res, 404, { error: "Nicht gefunden" });
      res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream",
        "Cache-Control": /\.(html|js|webmanifest)$/.test(file) ? "no-cache" : "public, max-age=86400" });
      res.end(buf);
    });
  } catch (e) {
    if (!res.headersSent) send(res, 500, { error: e.message });
  }
}).listen(PORT, () => {
  console.log(`Klassen-Board läuft auf http://localhost:${PORT}`);
  if (!CREATE_PASSWORD) console.log("Hinweis: Ohne CREATE_PASSWORD darf jede Person im Netz Boards erstellen.");
});
