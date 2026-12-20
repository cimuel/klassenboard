// Schulserver: spricht mit server/server.js (REST + Server-Sent Events).
import { deviceId, keyring } from "./common.js";

export function createSelfhost(base) {
  base = (base || "").replace(/\/$/, "");
  const keys = keyring("selfhost:" + (base || location.host));
  async function api(method, path, body, token) {
    const headers = { "Content-Type": "application/json" };
    if (token) headers["X-Board-Token"] = token;
    const pw = localStorage.getItem("kb:createpw");
    if (pw) headers["X-Create-Password"] = pw;
    const r = await fetch(base + "/api" + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 404 && method === "GET") return null;
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error || "Serverfehler " + r.status); e.status = r.status; throw e; }
    return j;
  }
  const roomTok = (r) => localStorage.getItem("kb:roomtoken:" + r);
  // Ein EventSource pro Board, mehrere Abonnenten
  const streams = {};
  function stream(code) {
    if (!streams[code]) {
      const es = new EventSource(base + "/api/boards/" + code + "/events");
      streams[code] = { es, subs: new Set() };
      ["board", "votes", "deleted"].forEach((ev) => es.addEventListener(ev, (e) => {
        const data = e.data ? JSON.parse(e.data) : null;
        streams[code]?.subs.forEach((fn) => fn(ev, data));
      }));
    }
    return streams[code];
  }
  function sub(code, fn) {
    const s = stream(code); s.subs.add(fn);
    return () => { s.subs.delete(fn); if (!s.subs.size) { s.es.close(); delete streams[code]; } };
  }
  return {
    mode: "selfhost",
    label: "Schulserver",
    teacherAuth: null,
    keys,
    async ready() {},
    // Ordner usw. der LP (nur auf diesem Gerät)
    async getPrefs() { try { return JSON.parse(localStorage.getItem("kb:prefs")) || {}; } catch { return {}; } },
    async savePrefs(p) { localStorage.setItem("kb:prefs", JSON.stringify(p)); },
    async listMyBoards() { return keys.all().map(({ code, title }) => ({ code, title })); },
    canEdit: async (code) => !!keys.token(code),
    async createBoard(data) {
      try {
        const { code, token } = await api("POST", "/boards", { data });
        keys.add(code, token, data.title); return code;
      } catch (e) {
        if (e.status === 401) {
          const pw = prompt("Passwort zum Erstellen von Boards (vom Schulserver):");
          if (pw) { localStorage.setItem("kb:createpw", pw); return this.createBoard(data); }
        }
        throw e;
      }
    },
    async saveBoard(code, data) { await api("PUT", "/boards/" + code, { data }, keys.token(code)); keys.setTitle(code, data.title); },
    async deleteBoard(code) { await api("DELETE", "/boards/" + code, null, keys.token(code)); keys.remove(code); },
    async createRoom() {
      try {
        const { code, token } = await api("POST", "/rooms", {});
        localStorage.setItem("kb:roomtoken:" + code, token); return code;
      } catch (e) {
        if (e.status === 401) { const pw = prompt("Passwort zum Erstellen (vom Schulserver):"); if (pw) { localStorage.setItem("kb:createpw", pw); return this.createRoom(); } }
        throw e;
      }
    },
    async getRoom(r) { return await api("GET", "/rooms/" + r); },
    async setRoomBoard(r, board) {
      const headers = { "Content-Type": "application/json", "X-Board-Token": roomTok(r) || "" };
      const res = await fetch(base + "/api/rooms/" + r, { method: "PUT", headers, body: JSON.stringify({ board }) });
      if (!res.ok) throw new Error("Klassenzimmer konnte nicht aktualisiert werden");
    },
    subscribeRoom(r, cb) {
      const es = new EventSource(base + "/api/rooms/" + r + "/events");
      es.addEventListener("room", (e) => cb(JSON.parse(e.data)));
      es.addEventListener("missing", () => cb(null));
      return () => es.close();
    },
    async getBoard(code) { const r = await api("GET", "/boards/" + code); return r ? r.data : null; },
    subscribeBoard(code, cb) { return sub(code, (ev, d) => { if (ev === "board") cb(d); if (ev === "deleted") cb(null); }); },
    async castVote(code, pollId, round, answer) {
      await api("POST", "/boards/" + code + "/votes", { poll: pollId, round, device: deviceId(), answer });
    },
    subscribeVotes(code, cb) {
      api("GET", "/boards/" + code + "/votes").then((v) => v && cb(v)).catch(() => {});
      return sub(code, (ev, d) => { if (ev === "votes") cb(d); });
    },
  };
}
