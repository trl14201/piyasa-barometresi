import { $, el, n, pct, UNITS, day, theme, load, fail, stamp } from "./common.js";
import { pipkin, brand } from "./pipkin.js";

const MARKET = { abd: "ABD", kripto: "Kripto" };

async function start() {
  theme();
  let D;
  try { D = await load(); } catch (e) { console.error(e); return fail($("#main")); }
  const { bands, pillars, indicators, sources, feeds, lags, quarter_lag } = D.meta;
  $("#bands").textContent = bands.map((b) => `${b.label}: ${b.min}–${b.max}`).join(", ") + ". Sınır değer üst banda girer.";
  $("#stamp").textContent = stamp(D);
  brand(D.markets.genel.band);
  const SAY = { uygun: "İki kulağı dik. Rahat.", temkinli: "Bir kulağı kırık. Etrafa bakıyor.", riskli: "Kulakları inik. Yere sinmiş." };
  $("#moods").append(...bands.map((b) => el("div", { class: `b-${b.key}` }, pipkin(b.key), el("b", { text: b.label }), el("span", { text: `${b.min}–${b.max}` }), el("p", { text: SAY[b.key] }))));

  // Canlı örnek: VIX, ABD borsası
  const v = D.markets.abd, vix = v.items.find((i) => i.key === "vix"), p = v.pillars.stres;
  if (vix?.score != null) $("#example").append(
    el("p", { text: `VIX, ${day(vix.asof)} kapanışında ${n(vix.value, 1)}. Bu, son 5 yıldaki günlerin %${n(100 - vix.score, 1)} kadarından yüksek. Yüksek VIX kötü olduğu için sayı ters çevrilir.` }),
    el("div", { class: "eq" }, `VIX skoru = 100 − ${n(100 - vix.score, 1)} = ${n(vix.score, 1)}`, el("br"), `VIX katkısı = ${n(vix.score, 1)} × ${pct(vix.weight * 100, 2)} = ${n(vix.contrib, 1)} puan`, el("br"),
      `ABD skoru = (${Object.values(v.pillars).map((x) => n(x.score, 1)).join(" + ")}) ÷ 4 = ${n(v.score, 1)}`),
    el("p", { text: `Son satırdaki dört sayı sırasıyla ${Object.values(pillars).map((x) => x.label.toLocaleLowerCase("tr")).join(", ")} skorlarıdır. Stres skoru bugün ${n(p.score, 1)}.` }));

  const lagOf = { netlik: "WALCL", nfci: "NFCI", reelfaiz: "DFII10", dolar: "DTWEXBGS", issizlik: "ICSA", stablecoin: "STABLE", kredi: "BAA10Y", mvrv: "MVRV", cot: "COT", funding: "FUNDING" };
  for (const [k, pl] of Object.entries(pillars)) {
    $("#defs").append(el("div", { class: "scroll", style: { "margin-bottom": "28px" } }, el("table", { class: "defs" },
      el("thead", {}, el("tr", {}, el("th", { text: pl.label }), el("th", { text: "Formül ve gerekçe" }), el("th", { text: "Yüksekse" }), el("th", { text: "Piyasa" }), el("th", { text: "Kaynak" }), el("th", { class: "r", text: "Gecikme" }))),
      el("tbody", {}, ...indicators.filter((i) => i.pillar === k).map((i) => el("tr", {}, el("td", { text: i.label }), el("td", { class: "f" }, i.formula, el("span", { text: i.why })),
        el("td", { class: i.direction > 0 ? "pos" : "neg", text: i.direction > 0 ? "İyi" : "Kötü" }), el("td", { text: i.markets.map((m) => MARKET[m]).join(", ") }),
        el("td", {}, el("a", { href: sources[i.source].url, target: "_blank", rel: "noopener noreferrer", text: sources[i.source].name }), el("div", { class: "muted", text: i.series })),
        el("td", { class: "r", text: i.key === "buffett" ? `${quarter_lag} gün` : lags[lagOf[i.key]] ? `${lags[lagOf[i.key]]} gün` : "Aynı gün" })))))));
  }

  const ci = (c) => `${n(c[0], 2)} … ${n(c[1], 2)}`;
  $("#results").append(el("table", {}, el("thead", {}, el("tr", {}, ...["Piyasa", "Süre", "Getiriyle ilişki", "%90 aralık", "Düşüşle ilişki", "%90 aralık", "Bağımsız dönem"].map((t, i) => el("th", { class: i > 1 ? "r" : "", text: t })))),
    el("tbody", {}, ...["abd", "kripto"].flatMap((m) => Object.entries(D.backtest[m].horizons).map(([h, x]) => el("tr", {}, el("td", { text: MARKET[m] }), el("td", { text: `${h} gün` }),
      el("td", { class: "r", text: n(x.rho, 2) }), el("td", { class: "r", text: ci(x.ci) }), el("td", { class: "r", text: n(x.rho_dd, 2) }), el("td", { class: "r", text: ci(x.ci_dd) }), el("td", { class: "r", text: n(x.independent) })))))));
  $("#results").after(el("p", { class: "muted", style: { "margin-top": "10px" }, text: "İlişki −1 ile +1 arasındadır, 0 ilişki yok demektir. Düşüş sütununda artı değer, yüksek skorun ardından düşüşlerin daha sığ kaldığını gösterir." }));

  $("#data-sources").append(...Object.entries(sources).map(([k, s]) => {
    const used = indicators.filter((i) => i.source === k).map((i) => i.label);
    return el("li", {}, el("a", { href: s.url, target: "_blank", rel: "noopener noreferrer", text: s.name }), `: ${used.length ? used.join(", ") : "gün içi Bitcoin fiyatı"}`);
  }));
  $("#feeds").append(...[["kripto", "Kripto"], ["abd", "ABD borsası"], ["makro", "Makro ve resmî kurumlar"]].map(([c, t]) => el("div", {}, el("h3", { text: t }),
    el("ul", {}, ...feeds.filter((f) => f.cat === c).map((f) => el("li", {}, el("a", { href: f.home, target: "_blank", rel: "noopener noreferrer", text: f.name }), f.ok ? "" : el("span", { class: "off", text: " (son denemede yanıt vermedi)" })))))));
  if (location.hash) $(location.hash)?.scrollIntoView();
}
start();
