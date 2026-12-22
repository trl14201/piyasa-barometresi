import { el, n, day } from "./common.js";

const DAY = 864e5;
let last = "";

function ticks(lo, hi, count, log) {
  if (log) {
    const out = [];
    for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) for (const m of [1, 2, 5]) out.push(m * 10 ** e);
    const inside = out.filter((v) => v >= lo && v <= hi);
    return inside.length >= 2 ? inside : ticks(lo, hi, count, false);
  }
  const raw = (hi - lo) / count, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].find((m) => m * p >= raw) * p;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v);
  return out;
}

/** Skor ve fiyat iki ayrı grafikte, ortak zaman ekseninde. Çift eksen kullanılmaz. */
export function drawHistory(box, h, { bands, years, price, currency }) {
  const W = Math.floor(box.clientWidth);
  const id = [W, h.start, h.day.length, years, price].join();
  if (!W || id === last) return;
  last = id;
  const t0 = Date.parse(h.start + "T00:00:00Z"), end = h.day.at(-1);
  const from = years === "all" ? 0 : Math.max(0, h.day.findIndex((d) => d >= end - years * 365));
  const X = h.day.slice(from), S = h.score.slice(from), P = price ? h.price.slice(from) : null;
  const L = 8, R = 68, w = W - L - R, x0 = X[0], span = X.at(-1) - x0 || 1;
  const x = (d) => L + ((d - x0) / span) * w;
  const iso = (d) => new Date(t0 + d * DAY).toISOString().slice(0, 10);
  const line = (y) => X.map((d, i) => `${i ? "L" : "M"}${x(d).toFixed(1)} ${y(i).toFixed(1)}`).join("");

  const H1 = 230, y1 = (s) => 10 + (1 - s / 100) * (H1 - 20);
  const a = el("svg", { viewBox: `0 0 ${W} ${H1}`, height: H1, role: "img", tabindex: 0, "aria-label": `Skor geçmişi, ${day(iso(x0))} ile ${day(iso(X.at(-1)))} arası. Sağ ve sol ok tuşlarıyla gezilebilir.` });
  for (const b of bands) {
    a.append(el("rect", { x: L, y: y1(b.max), width: w, height: y1(b.min) - y1(b.max), fill: `color-mix(in srgb, var(--${b.key}) var(--tint), transparent)` }));
    if (b.min) a.append(el("line", { class: "ref", x1: L, x2: L + w, y1: y1(b.min), y2: y1(b.min) }), el("text", { x: L + w + 8, y: y1(b.min), "dominant-baseline": "central", text: b.min }));
  }
  a.append(el("text", { x: L + w + 8, y: y1(100) + 4, "dominant-baseline": "central", text: 100 }), el("text", { x: L + w + 8, y: y1(0) - 4, "dominant-baseline": "central", text: 0 }),
    el("path", { d: line((i) => y1(S[i])), fill: "none", stroke: "var(--ink)", "stroke-width": S.length > 1500 ? 1.25 : 2, "stroke-linejoin": "round" }));
  for (const b of bands) a.append(el("text", { x: L + w + 8, y: y1((b.min + b.max) / 2), "dominant-baseline": "central", text: b.label }));
  const ca = el("line", { class: "cross", y1: 0, y2: H1, visibility: "hidden" }), da = el("circle", { r: 5, fill: "var(--ink)", stroke: "var(--surface)", "stroke-width": 2, visibility: "hidden" });
  a.append(ca, da);

  const H2 = price ? 190 : 26, T = H2 - 24;
  const b = el("svg", { viewBox: `0 0 ${W} ${H2}`, height: H2, "aria-hidden": "true" });
  let y2, cb, db;
  if (price) {
    const lo = Math.min(...P), hi = Math.max(...P), log = hi / lo > 4, f = log ? Math.log : (v) => v, pad = (f(hi) - f(lo)) * 0.06;
    y2 = (v) => 6 + (1 - (f(v) - f(lo) + pad) / (f(hi) - f(lo) + 2 * pad)) * (T - 10);
    for (const v of ticks(lo, hi, 4, log)) b.append(el("line", { class: "grid", x1: L, x2: L + w, y1: y2(v), y2: y2(v) }), el("text", { x: L + w + 8, y: y2(v), "dominant-baseline": "central", text: v >= 1e4 ? `${n(v / 1000)}B` : n(v) }));
    b.append(el("path", { d: line((i) => y2(P[i])), fill: "none", stroke: "var(--price)", "stroke-width": P.length > 1500 ? 1.25 : 2, "stroke-linejoin": "round" }));
    cb = el("line", { class: "cross", y1: 0, y2: T, visibility: "hidden" }); db = el("circle", { r: 5, fill: "var(--price)", stroke: "var(--surface)", "stroke-width": 2, visibility: "hidden" });
    b.append(cb, db);
    box.dataset.log = log ? "1" : "";
  }
  const A = new Date(t0 + x0 * DAY), Z = new Date(t0 + X.at(-1) * DAY), months = (Z - A) / DAY / 30.4;
  const step = [1, 2, 3, 6, 12, 24, 48].find((s) => (months / s) * 74 <= w) || 60;
  for (let d = new Date(Date.UTC(A.getUTCFullYear(), step >= 12 ? 0 : A.getUTCMonth(), 1)); d <= Z; d.setUTCMonth(d.getUTCMonth() + step)) {
    const px = x((d - t0) / DAY);
    if (px >= L + 20 && px <= L + w - 10) b.append(el("text", { x: px, y: H2 - 6, "text-anchor": "middle", text: step >= 12 ? d.getUTCFullYear() : d.toLocaleDateString("tr-TR", { month: "short", year: "2-digit", timeZone: "UTC" }) }));
  }

  const tip = el("div", { class: "tip", hidden: true });
  let cur = X.length - 1;
  const show = (i) => {
    cur = Math.max(0, Math.min(X.length - 1, i));
    const px = x(X[cur]), set = (c, dot, y) => { c.setAttribute("x1", px); c.setAttribute("x2", px); dot.setAttribute("cx", px); dot.setAttribute("cy", y); c.setAttribute("visibility", "visible"); dot.setAttribute("visibility", "visible"); };
    set(ca, da, y1(S[cur])); if (price) set(cb, db, y2(P[cur]));
    tip.replaceChildren(el("div", { text: day(iso(X[cur])) }), el("div", { text: `Skor ${n(S[cur], 1)}, ${bands.find((q) => S[cur] < q.max)?.label ?? bands.at(-1).label}` }), ...(price ? [el("div", { text: `${price} ${currency}${n(P[cur])}` })] : []));
    tip.hidden = false;
    tip.style.left = `${Math.max(0, px + 14 + tip.offsetWidth > W ? px - tip.offsetWidth - 14 : px + 14)}px`;
  };
  const hide = () => { tip.hidden = true; for (const o of [ca, da, cb, db]) o?.setAttribute("visibility", "hidden"); };
  const move = (e) => {
    const d = x0 + ((e.clientX - a.getBoundingClientRect().left - L) / w) * span;
    let lo = 0, hi = X.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (X[m] < d) lo = m + 1; else hi = m; }
    show(lo && d - X[lo - 1] < X[lo] - d ? lo - 1 : lo);
  };
  for (const s of [a, b]) { s.addEventListener("pointermove", move); s.addEventListener("pointerdown", move); s.addEventListener("pointerleave", hide); }
  a.addEventListener("focus", () => a.matches(":focus-visible") && show(cur)); a.addEventListener("blur", hide);
  a.addEventListener("keydown", (e) => { const s = { ArrowLeft: -1, ArrowRight: 1, PageUp: -30, PageDown: 30 }[e.key]; if (s) { e.preventDefault(); show(cur + s); } });

  const rows = [];
  X.forEach((d, i) => { if (i === X.length - 1 || iso(X[i + 1]).slice(0, 7) !== iso(d).slice(0, 7)) rows.unshift(el("tr", {}, el("td", { text: day(iso(d)) }), el("td", { class: "r", text: n(S[i], 1) }), price && el("td", { class: "r", text: currency + n(P[i]) }))); });
  box.replaceChildren(el("p", { class: "cap", text: "Skor (0–100)" }), a, price ? el("p", { class: "cap", text: `${price}${box.dataset.log ? ", logaritmik ölçek" : ""}` }) : "", b, tip,
    el("details", { class: "table" }, el("summary", { text: "Ay sonu değerlerini tablo olarak göster" }), el("div", { class: "scroll" }, el("table", {}, el("thead", {}, el("tr", {}, el("th", { text: "Tarih" }), el("th", { class: "r", text: "Skor" }), price && el("th", { class: "r", text: price }))), el("tbody", {}, ...rows)))));
}
