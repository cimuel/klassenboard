// Hilfsfunktionen, die alle Adapter teilen.
export const uid = (n = 8) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
export const newRoomCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");
export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");
export const deviceId = () => {
  let d = localStorage.getItem("kb:device");
  if (!d) { d = uid(16); localStorage.setItem("kb:device", d); }
  return d;
};

// Für Adapter mit geheimem LP-Schlüssel pro Board (Demo, Schulserver)
export const keyring = (ns) => {
  const k = "kb:keys:" + ns;
  const all = () => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } };
  const save = (l) => localStorage.setItem(k, JSON.stringify(l));
  return {
    all, save,
    token: (code) => (all().find((b) => b.code === code) || {}).token,
    add: (code, token, title) => save([{ code, token, title }, ...all().filter((b) => b.code !== code)]),
    remove: (code) => save(all().filter((b) => b.code !== code)),
    setTitle: (code, title) => save(all().map((b) => (b.code === code ? { ...b, title } : b))),
    exportText: () => btoa(unescape(encodeURIComponent(JSON.stringify(all())))),
    importText(txt) {
      const imp = JSON.parse(decodeURIComponent(escape(atob(txt.trim()))));
      const cur = all();
      imp.forEach((b) => { if (b.code && b.token && !cur.find((c) => c.code === b.code)) cur.push(b); });
      save(cur);
    },
  };
};

// Welche Umfragen gerade offen sind (Server prüft damit Stimmen)
export const openPolls = (data) => Object.fromEntries(
  (data.blocks || []).filter((b) => b.type === "poll" && b.open && data.live !== false).map((b) => [b.id, b.round]));
