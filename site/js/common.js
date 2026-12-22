export const $ = (s, r = document) => r.querySelector(s);

/** DOM öğesi üretir. Metinler her zaman textContent ile yazılır. */
export function el(tag, props = {}, ...kids) {
  const svg = ["svg", "g", "path", "line", "circle", "text", "textPath", "rect", "defs", "polygon"].includes(tag);
  const n = svg ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "text") n.textContent = v;
    else if (k === "style") for (const [p, x] of Object.entries(v)) n.style.setProperty(p, x);
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? "" : v);
  }
  n.append(...kids.flat().filter((k) => k != null && k !== false));
  return n;
}

const nf = (d) => new Intl.NumberFormat("tr-TR", { minimumFractionDigits: d, maximumFractionDigits: d });
/** Türkçe sayı; eksi işareti gerçek eksi. "-0,0" yazılmaz. */
export function n(x, d = 0, sign = false) {
  if (x == null) return "yok";
  const zero = Math.abs(x) < 0.5 * 10 ** -d;
  const s = nf(d).format(Math.abs(x));
  return (zero ? "" : x < 0 ? "−" : sign ? "+" : "") + s;
}
export function pct(x, d = 1, sign = false) {
  if (x == null) return "yok";
  const s = n(x, d, sign);
  return /^[−+]/.test(s) ? s[0] + "%" + s.slice(1) : "%" + s;
}
export const UNITS = {
  pct: (x) => pct(x, 1, true), pctlevel: (x) => pct(x, 1), pct2level: (x) => pct(x, 2),
  ppchg: (x) => n(x, 2, true) + " puan", pp: (x) => n(x, 2) + " puan",
  num1: (x) => n(x, 1), num2: (x) => n(x, 2), int: (x) => n(x, 0),
};
export const day = (s, opt = { day: "numeric", month: "short", year: "numeric" }) =>
  new Date(s + "T00:00:00Z").toLocaleDateString("tr-TR", { timeZone: "UTC", ...opt });
export function ago(ts) {
  const m = Math.max(0, Math.round((Date.now() / 1000 - ts) / 60));
  if (m < 60) return `${m} dk önce`;
  if (m < 1440) return `${Math.round(m / 60)} saat önce`;
  return `${Math.round(m / 1440)} gün önce`;
}

export function theme() {
  const root = document.documentElement;
  const dark = () => (root.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark";
  const btn = $("#theme");
  const label = () => btn.setAttribute("aria-label", dark() ? "Açık temaya geç" : "Koyu temaya geç");
  label();
  btn.addEventListener("click", () => {
    root.dataset.theme = dark() ? "light" : "dark";
    try { localStorage.setItem("tema", root.dataset.theme); } catch {}
    label();
  });
}

export async function load() {
  const r = await fetch("data/data.json", { cache: "no-cache" });
  if (!r.ok) throw new Error(`data.json: ${r.status}`);
  const d = await r.json();
  d.ind = Object.fromEntries(d.meta.indicators.map((i) => [i.key, i]));
  d.band = Object.fromEntries(d.meta.bands.map((b) => [b.key, b]));
  return d;
}
export function fail(where) {
  where.replaceChildren(el("div", { class: "notice", role: "alert", text: "Veri yüklenemedi. Sayfayı yenile; sürerse son güncelleme görevi başarısız olmuş olabilir." }));
}
export function stamp(d) {
  const t = new Date(d.generated);
  const s = t.toLocaleString("tr-TR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  return `${s} (${ago(t / 1000)})`;
}
