// Firebase (Firestore + Auth). LP meldet sich mit E-Mail/Passwort an, SuS anonym (keine Personendaten).
import { newCode, newRoomCode, openPolls } from "./common.js";

function loadScript(src) {
  return new Promise((res, rej) => {
    const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("Konnte " + src + " nicht laden"));
    document.head.appendChild(s);
  });
}

// Firestore erlaubt kein undefined und keine verschachtelten Arrays: JSON-sauber machen
const clean = (d) => JSON.parse(JSON.stringify(d));

export function createFirebase(config) {
  let fb, db, auth, readyP;
  const authSubs = new Set();
  const ready = () => readyP || (readyP = (async () => {
    await loadScript("vendor/firebase/firebase-app-compat.js");
    await Promise.all([loadScript("vendor/firebase/firebase-auth-compat.js"), loadScript("vendor/firebase/firebase-firestore-compat.js")]);
    fb = window.firebase; fb.initializeApp(config);
    auth = fb.auth(); db = fb.firestore();
    await new Promise((res) => { const off = auth.onAuthStateChanged(() => { off(); res(); }); });
    auth.onAuthStateChanged((u) => authSubs.forEach((fn) => fn(u && !u.isAnonymous ? u : null)));
  })());
  const boardRef = (code) => db.collection("boards").doc(code);
  const ensureUser = async () => { await ready(); if (!auth.currentUser) await auth.signInAnonymously(); return auth.currentUser; };
  const teacher = () => { const u = auth?.currentUser; return u && !u.isAnonymous ? u : null; };
  const needTeacher = () => { const u = teacher(); if (!u) throw new Error("Bitte als Lehrperson anmelden"); return u; };
  const errText = (e) => {
    const m = String(e && (e.code || e.message));
    if (m.includes("permission")) return "Keine Berechtigung (ist deine E-Mail in den Firestore-Regeln eingetragen?)";
    if (m.includes("invalid-credential") || m.includes("wrong-password") || m.includes("user-not-found")) return "E-Mail oder Passwort falsch";
    if (m.includes("admin-restricted") || m.includes("operation-not-allowed")) return "Anmeldeart in Firebase nicht aktiviert (siehe Anleitung)";
    return e.message || m;
  };
  const wrap = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { throw new Error(errText(e)); } };

  return {
    mode: "firebase",
    label: "Firebase",
    keys: null,
    ready,
    // Ordner usw. der LP: im eigenen Dokument teachers/{uid}, damit sie auf allen Geräten gleich sind
    getPrefs: wrap(async () => {
      await ready(); const u = needTeacher();
      const d = await db.collection("teachers").doc(u.uid).get();
      return (d.exists && d.data().prefs) || {};
    }),
    savePrefs: wrap(async (p) => {
      await ready(); const u = needTeacher();
      await db.collection("teachers").doc(u.uid).set({ prefs: clean(p) });
    }),
    teacherAuth: {
      current: () => teacher(),
      onChange(cb) { authSubs.add(cb); return () => authSubs.delete(cb); },
      signIn: wrap(async (email, pw) => { await ready(); await auth.signInWithEmailAndPassword(email, pw); }),
      resetPassword: wrap(async (email) => { await ready(); await auth.sendPasswordResetEmail(email); }),
      signOut: async () => { await ready(); await auth.signOut(); },
    },
    listMyBoards: wrap(async () => {
      await ready(); const u = needTeacher();
      const snap = await db.collection("boards").where("owner", "==", u.uid).get();
      return snap.docs.map((d) => ({ code: d.id, title: d.data().data?.title, updatedAt: d.data().updatedAt }))
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    }),
    async canEdit(code) {
      await ready(); const u = teacher(); if (!u) return false;
      const d = await boardRef(code).get(); return d.exists && d.data().owner === u.uid;
    },
    createBoard: wrap(async (data) => {
      await ready(); const u = needTeacher();
      for (let i = 0; i < 5; i++) {
        const code = newCode(); const ref = boardRef(code);
        if ((await ref.get()).exists) continue;
        data = clean(data); await ref.set({ owner: u.uid, data, openPolls: openPolls(data), updatedAt: Date.now() });
        return code;
      }
      throw new Error("Kein freier Code gefunden");
    }),
    saveBoard: wrap(async (code, data) => {
      await ready(); needTeacher();
      data = clean(data); await boardRef(code).update({ data, openPolls: openPolls(data), updatedAt: Date.now() });
    }),
    deleteBoard: wrap(async (code) => {
      await ready(); needTeacher();
      const votes = await boardRef(code).collection("votes").get();
      const batch = db.batch(); votes.docs.forEach((d) => batch.delete(d.ref)); batch.delete(boardRef(code));
      await batch.commit();
    }),
    createRoom: wrap(async () => {
      await ready(); const u = needTeacher();
      for (let i = 0; i < 5; i++) {
        const r = newRoomCode(); const ref = db.collection("rooms").doc(r);
        if ((await ref.get()).exists) continue;
        await ref.set({ owner: u.uid, board: null, updatedAt: Date.now() }); return r;
      }
      throw new Error("Kein freier Code gefunden");
    }),
    getRoom: wrap(async (r) => { await ready(); const d = await db.collection("rooms").doc(r).get(); return d.exists ? { board: d.data().board || null } : null; }),
    setRoomBoard: wrap(async (r, board) => { await ready(); needTeacher(); await db.collection("rooms").doc(r).update({ board: board || null, updatedAt: Date.now() }); }),
    subscribeRoom(r, cb) {
      let off = () => {}, dead = false;
      ready().then(() => { if (!dead) off = db.collection("rooms").doc(r).onSnapshot((d) => cb(d.exists ? { board: d.data().board || null } : null), () => cb(null)); });
      return () => { dead = true; off(); };
    },
    getBoard: wrap(async (code) => { await ready(); const d = await boardRef(code).get(); return d.exists ? d.data().data : null; }),
    subscribeBoard(code, cb) {
      let off = () => {}, dead = false;
      ready().then(() => { if (!dead) off = boardRef(code).onSnapshot((d) => cb(d.exists ? d.data().data : null), () => {}); });
      return () => { dead = true; off(); };
    },
    castVote: wrap(async (code, pollId, round, answer) => {
      const u = await ensureUser();
      await boardRef(code).collection("votes").doc(`${pollId}_${round}_${u.uid}`)
        .set({ poll: pollId, round, device: u.uid, answer, at: Date.now() });
    }),
    subscribeVotes(code, cb) {
      let off = () => {}, dead = false;
      ready().then(() => {
        if (dead) return;
        off = boardRef(code).collection("votes").onSnapshot((snap) => cb(snap.docs.map((d) => {
          const v = d.data(); return { poll_id: v.poll, round: v.round, device_id: v.device, answer: v.answer };
        })), () => {});
      });
      return () => { dead = true; off(); };
    },
  };
}
