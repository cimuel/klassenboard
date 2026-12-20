// Demo: alles im Browser (localStorage). Synchronisiert nur Tabs auf demselben Gerät.
import { newCode, newRoomCode, uid, deviceId, keyring, openPolls } from "./common.js";

export function createDemo() {
  const keys = keyring("demo");
  const bc = "BroadcastChannel" in window ? new BroadcastChannel("kb-demo") : null;
  const listeners = new Set();
  const emit = (m) => listeners.forEach((fn) => fn(m));
  if (bc) bc.onmessage = (e) => emit(e.data);
  const send = (m) => { bc?.postMessage(m); emit(m); };
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const own = (code) => { if (!keys.token(code)) throw new Error("Keine Berechtigung"); };

  return {
    mode: "demo",
    label: "Demo (nur dieses Gerät)",
    teacherAuth: null,
    keys,
    async ready() {},
    // Ordner usw. der LP (nur auf diesem Gerät)
    async getPrefs() { try { return JSON.parse(localStorage.getItem("kb:prefs")) || {}; } catch { return {}; } },
    async savePrefs(p) { localStorage.setItem("kb:prefs", JSON.stringify(p)); },
    async listMyBoards() { return keys.all().map(({ code, title }) => ({ code, title })); },
    canEdit: async (code) => !!keys.token(code),
    async createBoard(data) {
      const code = newCode();
      localStorage.setItem("kbdemo:board:" + code, JSON.stringify(data));
      keys.add(code, uid(24), data.title);
      return code;
    },
    async saveBoard(code, data) {
      own(code);
      localStorage.setItem("kbdemo:board:" + code, JSON.stringify(data));
      keys.setTitle(code, data.title);
      send({ kind: "board", code });
    },
    async deleteBoard(code) {
      own(code);
      localStorage.removeItem("kbdemo:board:" + code); localStorage.removeItem("kbdemo:votes:" + code);
      keys.remove(code); send({ kind: "board", code });
    },
    async getBoard(code) { return read("kbdemo:board:" + code, null); },
    // Klassenzimmer: zeigt immer das gerade geteilte Board
    async createRoom() { const r = newRoomCode(); localStorage.setItem("kbdemo:room:" + r, JSON.stringify({ board: null })); return r; },
    async getRoom(r) { return read("kbdemo:room:" + r, null); },
    async setRoomBoard(r, board) { localStorage.setItem("kbdemo:room:" + r, JSON.stringify({ board })); send({ kind: "room", code: r }); },
    subscribeRoom(r, cb) {
      const fn = (m) => { if (m.kind === "room" && m.code === r) cb(read("kbdemo:room:" + r, null)); };
      listeners.add(fn); cb(read("kbdemo:room:" + r, null)); return () => listeners.delete(fn);
    },
    subscribeBoard(code, cb) {
      const fn = async (m) => { if (m.kind === "board" && m.code === code) cb(await this.getBoard(code)); };
      listeners.add(fn); return () => listeners.delete(fn);
    },
    async castVote(code, pollId, round, answer) {
      const board = await this.getBoard(code);
      if (!board || openPolls(board)[pollId] !== round) throw new Error("Umfrage ist geschlossen");
      const dev = deviceId();
      const votes = read("kbdemo:votes:" + code, []).filter((v) => !(v.poll_id === pollId && v.round === round && v.device_id === dev));
      votes.push({ poll_id: pollId, round, device_id: dev, answer });
      localStorage.setItem("kbdemo:votes:" + code, JSON.stringify(votes));
      send({ kind: "votes", code });
    },
    subscribeVotes(code, cb) {
      const fn = (m) => { if (m.kind === "votes" && m.code === code) cb(read("kbdemo:votes:" + code, [])); };
      listeners.add(fn); cb(read("kbdemo:votes:" + code, []));
      return () => listeners.delete(fn);
    },
  };
}
