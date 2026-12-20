// Zusatzfunktionen: Sticker-Auswahl, Einbetten, Gruppen mit Regeln, Hintergründe, Ordner-Symbol.
import { STICKERS, stickerURL } from "./stickers.js";
import { esc } from "./render.js";

// ---------------------------------------------------------------- Sticker
export const stickerImg = (h, cls = "sticker") => h ? `<img class="${cls}" src="${stickerURL(esc(h))}" alt="" draggable="false">` : "";

export function pickSticker(current) {
  return new Promise((resolve) => {
    const cats = [...new Set(STICKERS.map((s) => s.c))];
    const m = document.createElement("div"); m.className = "modal";
    m.innerHTML = `<div class="card modalbox stickerbox">
      <div class="row"><input type="search" placeholder="Suchen, z.B. lesen, video, gruppe" data-q><button class="btn ghost" data-close>✕</button></div>
      <div class="stickergrid" data-grid></div>
      <div class="row center"><button class="btn" data-none>Kein Symbol</button></div>
      <p class="muted small">Symbole: <a href="https://openmoji.org" target="_blank" rel="noopener">OpenMoji</a>, Lizenz CC BY-SA 4.0</p></div>`;
    document.body.appendChild(m);
    const grid = m.querySelector("[data-grid]");
    const draw = (q) => {
      q = (q || "").toLowerCase().trim();
      grid.innerHTML = cats.map((c) => {
        const list = STICKERS.filter((s) => s.c === c && (!q || s.k.includes(q)));
        if (!list.length) return "";
        return `<div class="stickercat">${c}</div>` + list.map((s) =>
          `<button class="stickerbtn ${s.h === current ? "sel" : ""}" data-h="${s.h}" title="${esc(s.k)}">${stickerImg(s.h, "")}</button>`).join("");
      }).join("") || `<p class="muted">Nichts gefunden.</p>`;
    };
    draw("");
    const done = (v) => { m.remove(); resolve(v); };
    m.querySelector("[data-q]").oninput = (e) => draw(e.target.value);
    m.onclick = (e) => {
      const b = e.target.closest("[data-h]");
      if (b) return done(b.dataset.h);
      if (e.target === m || e.target.closest("[data-close]")) return done(undefined);
      if (e.target.closest("[data-none]")) return done(null);
    };
    setTimeout(() => m.querySelector("[data-q]").focus(), 50);
  });
}

// ---------------------------------------------------------------- Einbetten
// Gibt {src} oder {srcdoc} zurück. Nur https. YouTube immer über youtube-nocookie.
export function parseEmbed(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  let url = s;
  const m = s.match(/<iframe[^>]*\ssrc=["']([^"']+)["']/i);
  if (m) url = m[1].replace(/&amp;/g, "&");
  else if (s.startsWith("<")) return { srcdoc: s };
  let u; try { u = new URL(url); } catch { return null; }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.replace(/^www\.|^m\./, "");
  let yt = null;
  if (host === "youtu.be") yt = u.pathname.slice(1);
  else if (/(^|\.)youtube(-nocookie)?\.com$/.test(host)) {
    yt = u.searchParams.get("v") || (u.pathname.match(/^\/(embed|shorts|live)\/([\w-]+)/) || [])[2];
  }
  if (yt && /^[\w-]{6,20}$/.test(yt)) {
    const start = u.searchParams.get("t") || u.searchParams.get("start");
    return { src: `https://www.youtube-nocookie.com/embed/${yt}?rel=0${start ? "&start=" + parseInt(start) : ""}`, video: true };
  }
  const vm = host === "vimeo.com" && u.pathname.match(/^\/(\d+)/);
  if (vm) return { src: `https://player.vimeo.com/video/${vm[1]}?dnt=1`, video: true };
  if (host === "srf.ch" || host === "play.srf.ch") return { src: u.href, video: true };
  return { src: u.href };
}

export function embedHTML(b) {
  const e = parseEmbed(b.src);
  if (!e) return `<p class="muted">${b.src ? "Diese Adresse kann nicht eingebettet werden (nur https)." : "Noch nichts eingebettet."}</p>`;
  const h = e.video ? "" : `style="height:${Math.max(150, Math.min(1200, +b.height || 450))}px"`;
  const common = `title="${esc(b.title || "Eingebetteter Inhalt")}" loading="lazy" referrerpolicy="no-referrer" allowfullscreen`;
  const frame = e.srcdoc
    ? `<iframe ${common} sandbox="allow-scripts allow-popups" srcdoc="${esc(e.srcdoc)}" ${h}></iframe>`
    : `<iframe ${common} src="${esc(e.src)}" sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-forms" allow="fullscreen; picture-in-picture; encrypted-media" ${h}></iframe>`;
  return `${b.title ? `<div class="tasktitle">${esc(b.title)}</div>` : ""}<div class="embed ${e.video ? "video" : ""}">${frame}</div>
    ${e.src ? `<a class="small muted" href="${esc(e.src.replace("youtube-nocookie.com/embed/", "youtube.com/watch?v=").replace("?rel=0", ""))}" target="_blank" rel="noopener">In neuem Fenster öffnen ↗</a>` : ""}`;
}

// ---------------------------------------------------------------- Gruppen mit Regeln
// names: [string], rules: [[a,b]] "nicht zusammen", mode: "size"|"count"
export function makeGroups(names, rules, n, mode) {
  const N = names.length;
  if (!N) return null;
  const k = Math.max(1, Math.min(N, mode === "count" ? n : Math.round(N / Math.max(1, n))));
  const bad = new Map(names.map((x) => [x, new Set()]));
  rules.forEach(([a, b]) => { bad.get(a)?.add(b); bad.get(b)?.add(a); });
  const cap = Math.ceil(N / k);
  const rnd = (i) => crypto.getRandomValues(new Uint32Array(1))[0] % i;
  for (let attempt = 0; attempt < 3000; attempt++) {
    const list = [...names];
    for (let i = list.length - 1; i > 0; i--) { const j = rnd(i + 1); [list[i], list[j]] = [list[j], list[i]]; }
    // Personen mit vielen Regeln zuerst platzieren
    list.sort((a, b) => bad.get(b).size - bad.get(a).size);
    const groups = Array.from({ length: k }, () => []);
    let ok = true;
    for (const p of list) {
      const options = groups.filter((g) => g.length < cap && !g.some((q) => bad.get(p).has(q)));
      if (!options.length) { ok = false; break; }
      const min = Math.min(...options.map((g) => g.length));
      const best = options.filter((g) => g.length === min);
      best[rnd(best.length)].push(p);
    }
    if (ok) return groups;
  }
  return false; // Regeln nicht erfüllbar
}

// ---------------------------------------------------------------- Hintergründe
const svg = (s) => `url("data:image/svg+xml,${encodeURIComponent(s)}")`;
const tile = (file, color, size = 420) => `background:${color} url("backgrounds/${file}.svg") repeat;background-size:${size}px`;
const scene = (file, color) => `background:${color} url("backgrounds/${file}.svg") center bottom/cover no-repeat`;
export const BACKGROUNDS = {
  none: { label: "Standard", group: "Muster", css: "" },
  karo: { label: "Karopapier", group: "Muster", css: `background-color:#fbfcff;background-image:linear-gradient(#d7e3f4 1px,transparent 1px),linear-gradient(90deg,#d7e3f4 1px,transparent 1px);background-size:22px 22px` },
  linien: { label: "Liniert", group: "Muster", css: `background-color:#fffef8;background-image:linear-gradient(#cfe0f3 1px,transparent 1px);background-size:100% 30px` },
  punkte: { label: "Punkte", group: "Muster", css: `background-color:#f7f7fb;background-image:radial-gradient(#c3c8d8 1.5px,transparent 1.6px);background-size:20px 20px` },
  formeln: { label: "Formeln", group: "Muster", css: `background-color:#eef3fb;background-image:${svg(`<svg xmlns='http://www.w3.org/2000/svg' width='260' height='200' font-family='serif' font-size='20' fill='#b8c7e0' fill-opacity='.9'><text x='10' y='40'>E=mc²</text><text x='140' y='70'>∫f(x)dx</text><text x='30' y='120'>a²+b²=c²</text><text x='170' y='160'>π</text><text x='70' y='185'>F=m·a</text><text x='190' y='25'>√2</text></svg>`)}` },
  pastell: { label: "Pastell", group: "Muster", css: `background:linear-gradient(135deg,#fde2e4 0%,#e2ece9 50%,#dfe7fd 100%)` },
  schiefer: { label: "Schiefertafel", group: "Wandtafel", css: scene("schiefer", "#26332f").replace("center bottom/cover", "center/cover"), dark: true },
  kreide: { label: "Grüne Tafel", group: "Wandtafel", css: `background-color:#24463a;background-image:radial-gradient(rgba(255,255,255,.06) 1px,transparent 1px);background-size:6px 6px`, dark: true },
  tiere: { label: "Tiere", group: "Tiere", css: tile("tiere", "#fdf3e1") },
  pfoten: { label: "Pfoten", group: "Tiere", css: tile("pfoten", "#e8f1fb", 360) },
  fruehling: { label: "Frühling", group: "Jahreszeiten", css: tile("fruehling", "#eaf7e4") },
  sommer: { label: "Sommer", group: "Jahreszeiten", css: tile("sommer", "#e4f5fb") },
  herbst: { label: "Herbst", group: "Jahreszeiten", css: tile("herbst", "#fbeee0") },
  winter2: { label: "Winter", group: "Jahreszeiten", css: tile("winter2", "#e9f0fa") },
  weihnachten: { label: "Weihnachten", group: "Festtage", css: tile("weihnachten", "#f6c9cc") },
  winter: { label: "Schneeflocken", group: "Festtage", css: `background-color:#f6c9cc;background-image:${svg(`<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120' fill='none' stroke='#fff' stroke-opacity='.7' stroke-width='2.5' stroke-linecap='round'><g transform='translate(30 30)'><path d='M0-14V14M-12-7 12 7M-12 7 12-7'/></g><g transform='translate(90 85) scale(.7)'><path d='M0-14V14M-12-7 12 7M-12 7 12-7'/></g><circle cx='95' cy='25' r='3' fill='#fff' fill-opacity='.7' stroke='none'/><circle cx='25' cy='95' r='4' fill='#fff' fill-opacity='.6' stroke='none'/></svg>`)}` },
  ostern: { label: "Ostern", group: "Festtage", css: tile("ostern", "#f3eefc") },
  halloween: { label: "Halloween", group: "Festtage", css: tile("halloween", "#2b2140"), dark: true },
  silvester: { label: "Silvester", group: "Festtage", css: tile("silvester", "#141a33"), dark: true },
  geburtstag: { label: "Geburtstag", group: "Festtage", css: tile("geburtstag", "#fff4e6") },
  berge: { label: "Berge", group: "Landschaften", css: scene("berge", "#8ec5ff") },
  meer: { label: "Meer", group: "Landschaften", css: scene("meer", "#ffcf8b") },
  wald: { label: "Wald", group: "Landschaften", css: scene("wald", "#cfe8d8") },
  wueste: { label: "Wüste", group: "Landschaften", css: scene("wueste", "#ffd59e") },
  nordlicht: { label: "Nordlicht", group: "Landschaften", css: scene("nordlicht", "#050a1f"), dark: true },
  nacht: { label: "Nachthimmel", group: "Landschaften", css: `background:radial-gradient(ellipse at top,#1e3a8a,#0b1020 70%)`, dark: true },
};

export function applyBackground(board) {
  const bg = board?.bg || {};
  let css = "";
  if (bg.kind === "preset") css = BACKGROUNDS[bg.value]?.css || "";
  else if (bg.kind === "color" && /^#[0-9a-f]{6}$/i.test(bg.value)) css = `background:${bg.value}`;
  else if (bg.kind === "image" && /^(https:\/\/|data:image\/(jpeg|png|webp);base64,)/.test(bg.value || ""))
    css = `background:#334 url("${String(bg.value).replace(/["\\\n]/g, "")}") center/cover no-repeat`;
  let el = document.getElementById("kb-bg");
  if (!el) { el = document.createElement("style"); el.id = "kb-bg"; document.head.appendChild(el); }
  // Feste Ebene hinter allem (funktioniert auch auf iPhone/iPad, wo "background-attachment: fixed" fehlt)
  el.textContent = css ? `body{background:transparent}body::before{content:"";position:fixed;inset:0;z-index:-1;pointer-events:none;${css}}` : "";
  const dark = (bg.kind === "preset" && BACKGROUNDS[bg.value]?.dark) || bg.kind === "image" || (bg.kind === "color" && isDark(bg.value));
  document.body.classList.toggle("bg-dark", !!dark);
  document.body.classList.toggle("has-bg", !!css);
}
const isDark = (hex) => { const n = parseInt((hex || "#ffffff").slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 < 140; };

// Bild verkleinern (damit es in die Datenbank passt), Rückgabe: data-URL
export function shrinkImage(file, maxW = 1600, quality = 0.7) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, maxW / img.width);
      const c = document.createElement("canvas"); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      let q = quality, url = c.toDataURL("image/jpeg", q);
      while (url.length > 350000 && q > 0.3) { q -= 0.1; url = c.toDataURL("image/jpeg", q); }
      URL.revokeObjectURL(img.src);
      url.length > 400000 ? rej(new Error("Bild zu gross")) : res(url);
    };
    img.onerror = () => rej(new Error("Bild konnte nicht gelesen werden"));
    img.src = URL.createObjectURL(file);
  });
}

// ---------------------------------------------------------------- Ordner
export const FOLDER_COLORS = ["#22d3ee", "#475569", "#f97316", "#a855f7", "#facc15", "#22c55e", "#ef4444", "#3b82f6", "#ec4899"];
export const folderIcon = (color) => `<svg class="foldericon" viewBox="0 0 24 20" aria-hidden="true"><path fill="${esc(color)}" d="M2 2.5A2.5 2.5 0 0 1 4.5 0h5.2l2.4 2.6h7.4A2.5 2.5 0 0 1 22 5.1v12.4a2.5 2.5 0 0 1-2.5 2.5h-15A2.5 2.5 0 0 1 2 17.5z"/></svg>`;
