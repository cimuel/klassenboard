// Wählt den Datenadapter gemäss config.js. Alle Adapter haben dieselbe Schnittstelle,
// dadurch lässt sich das Backend austauschen, ohne die App anzufassen.
import { createDemo } from "./adapters/demo.js";
import { createFirebase } from "./adapters/firebase.js";
import { createSelfhost } from "./adapters/selfhost.js";

const cfg = window.KB_CONFIG || {};
let backend = cfg.BACKEND || "auto";
if (backend === "auto") {
  if (window.KB_SERVER) backend = "selfhost"; // App wird vom Schulserver ausgeliefert: dieser hat Vorrang
  else if (cfg.FIREBASE && cfg.FIREBASE.apiKey) backend = "firebase";
  else backend = "demo";
}

export const store =
  backend === "firebase" ? createFirebase(cfg.FIREBASE)
  : backend === "selfhost" ? createSelfhost(cfg.SERVER_URL || "")
  : createDemo();
