import { $, el, n, pct, UNITS, day, ago, theme, load, fail, stamp } from "./common.js";
import { drawHistory } from "./chart.js";
import { pipkin, brand } from "./pipkin.js";

const NAMES = { genel: "Genel", abd: "ABD borsası", kripto: "Kripto" };
const HEADLINE = {
  riskli: { genel: "Ortam riskli", abd: "ABD borsasında ortam riskli", kripto: "Kriptoda ortam riskli" },
  temkinli: { genel: "Ortam karışık", abd: "ABD borsasında ortam karışık", kripto: "Kriptoda ortam karışık" },
  uygun: { genel: "Ortam risk almaya uygun", abd: "ABD borsasında ortam uygun", kripto: "Kriptoda ortam uygun" },
};
let D, market = "genel", range = "3", horizon = "90";

const pressed = (box, attr, val) => box.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset[attr] === val));

function renderHero(v) {
  $("#hero").className = `hero b-${v.band}`;
  $("#walk").replaceChildren(pipkin(v.band));
  $("#walk").style.left = `${v.score}%`;
  $("#big").textContent = n(v.score);
  $("#scale").setAttribute("aria-label", `${NAMES[market]} skoru 100 üzerinden ${n(v.score)}, ${D.band[v.band].label}. Dün ${n(v.prev)}.`);
  $("#headline").textContent = HEADLINE[v.band][market];
  const diff = v.score - v.prev;
  const move = Math.abs(diff) < 0.05 ? "Dünden bu yana değişmedi." : `Dün ${n(v.prev, 1)} idi, ${n(Math.abs(diff), 1)} puan ${diff > 0 ? "yükseldi" : "düştü"}.`;
  const price = (k) => { const p = D.markets[k].price; return `${D.meta.markets[k].price} ${k === "kripto" ? "$" : ""}${n(p.value)} (${pct((p.value / p.prev - 1) * 100, 1, true)})`; };
  const prices = (market === "genel" ? ["abd", "kripto"] : [market]).map(price).join(", ");
  $("#sub").textContent = `${move} ${prices}. Skor bugünkü durumu ölçer, fiyatı tahmin etmez.`;
  const pull = v.items.filter((i) => i.score != null).map((i) => ({ ...i, pull: i.weight * (i.score - 50) }));
  const fill = (id, list, key) => $(id).replaceChildren(...(list.length ? list.map((i) =>
    el("li", {}, el("span", { text: D.ind[i.key][key] }), el("b", { class: i.pull > 0 ? "pos num" : "neg num", text: n(i.pull, 1, true) })))
    : [el("li", { class: "muted", text: "Belirgin bir etken yok." })]));
  fill("#plus", pull.filter((i) => i.pull > 0.05).sort((a, b) => b.pull - a.pull).slice(0, 4), "good");
  fill("#minus", pull.filter((i) => i.pull < -0.05).sort((a, b) => a.pull - b.pull).slice(0, 4), "bad");

  /* Bir göstergenin skoru 0–100 olduğundan etkisi en çok ağırlığının 50 katıdır. */
  const caps = pull.map((i) => i.weight * 50), low = n(Math.min(...caps), 1), top = n(Math.max(...caps), 1);
  const peak = (s) => n(Math.max(0, ...pull.map((i) => i.pull * s)), 1);
  const note = (id, sign, does, end, x) => $(id).replaceChildren(
    el("p", {}, el("b", { text: "Ne demek? " }), `Skor 50'den başlar. ${sign}${x}, o göstergenin skor${does} demek.`),
    el("p", {}, el("b", { text: "Aralığı: " }), `0 ile ${sign}${top} arası. 0 etkisiz, ${sign}${top} ${end}. Sınır göstergenin ağırlığına bağlı: en hafifinde ${sign}${low}, en ağırında ${sign}${top}.`));
  note("#plus-note", "+", `a ${peak(1)} puan eklediği`, "en güçlü destek", peak(1));
  note("#minus-note", "−", `dan ${peak(-1)} puan götürdüğü`, "en güçlü baskı", peak(-1));
  const r1 = (x) => Math.round(x * 10) / 10, plus = r1(pull.reduce((a, i) => a + Math.max(0, i.pull), 0));
  $("#pull-sum").textContent = `Listelerde en güçlü dörder gösterge var. Hepsi toplanınca skor çıkar: 50\u00a0+\u00a0${n(plus, 1)}\u00a0−\u00a0${n(r1(50 + plus - r1(v.score)), 1)}\u00a0=\u00a0${n(v.score, 1)}.`;
}

const bandOf = (s) => D.meta.bands.find((b) => s < b.max)?.key ?? "uygun";
const meter = (s) => el("div", { class: `meter c-${bandOf(s)}` }, el("i", { style: { width: `${s}%` } }));

function renderPillars(v) {
  $("#pillars").replaceChildren(...Object.entries(D.meta.pillars).map(([k, p]) => {
    const { score, prev } = v.pillars[k], d = score - prev;
    return el("li", {}, pipkin(bandOf(score)), el("div", {}, el("h3", { text: p.label }), el("p", { text: p.question })),
      el("div", { class: "v" }, n(score), el("small", { text: `${D.band[bandOf(score)].label}, ${Math.abs(d) < 0.05 ? "dünle aynı" : `dünden ${n(d, 1, true)}`}` })));
  }));
}

function renderLedger(v) {
  const body = $("#ledger tbody"), rows = [];
  for (const [k, p] of Object.entries(D.meta.pillars)) {
    const items = v.items.filter((i) => i.pillar === k);
    rows.push(el("tr", { class: "group" }, el("td", { colspan: 3, text: p.label }), el("td", { class: "w" }), el("td", { class: "r", text: n(items.reduce((a, i) => a + i.contrib, 0), 1) })));
    for (const it of items) {
      const m = D.ind[it.key], id = `m-${it.key}`, src = D.meta.sources[m.source];
      const more = el("tr", { class: "more", id, hidden: true }, el("td", { colspan: 4 }, el("dl", {},
        ...[["Formül", m.formula], ["Neden", m.why], ["Yönü", m.direction > 0 ? "Yüksek değer skoru artırır" : "Yüksek değer skoru düşürür"],
          ["Kaynak", `${src.name}, ${m.series}`], ["Veri tarihi", day(it.asof)]].flatMap(([a, b]) => [el("dt", { text: a }), el("dd", { text: b })]))), el("td", { class: "w" }));
      const btn = el("button", { "aria-expanded": "false", "aria-controls": id, text: m.label, onclick: () => { more.hidden = !more.hidden; btn.setAttribute("aria-expanded", String(!more.hidden)); } });
      rows.push(el("tr", {}, el("td", { class: "name" }, btn), el("td", { class: "r", text: it.value == null ? "yok" : UNITS[m.unit](it.value) }),
        el("td", { class: "bar" }, it.score == null ? el("span", { class: "muted", text: "Veri eski, skora girmedi" }) : el("div", { class: "barcell" }, el("span", { text: n(it.score) }), meter(it.score))),
        el("td", { class: "r w", text: pct(it.weight * 100, 1) }), el("td", { class: "r", text: n(it.contrib, 1) })), more);
    }
  }
  rows.push(el("tr", { class: "total" }, el("td", { colspan: 3, text: "Toplam skor" }), el("td", { class: "w" }), el("td", { class: "r", text: n(v.score, 1) })));
  body.replaceChildren(...rows);
}

function renderChange(v) {
  const moves = v.items.map((i) => ({ k: i.key, d: i.contrib - i.prev_contrib, i })).filter((m) => Math.abs(m.d) >= 0.05).sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
  const top = moves.slice(0, 8), rest = v.score - v.prev - top.reduce((a, m) => a + m.d, 0);
  const max = Math.max(1, ...top.map((m) => Math.abs(m.d)));
  const row = (name, d, title) => el("div", { class: "row", title }, el("div", { text: name }),
    el("div", { class: "track" }, el("i", { class: d < 0 ? "n" : "", style: { width: `${(Math.abs(d) / max) * 48}%` } })), el("div", { class: "val", text: n(d, 1, true) }));
  const end = (name, x) => el("div", { class: "row end" }, el("div", { text: name }), el("div", {}), el("div", { class: "val", text: n(x, 1) }));
  const lead = moves[0];
  $("#change-say").textContent = !lead ? "Hiçbir gösterge skoru belirgin biçimde oynatmadı."
    : `En çok ${D.ind[lead.k].label} etkiledi: ${UNITS[D.ind[lead.k].unit](lead.i.prev_value)} iken ${UNITS[D.ind[lead.k].unit](lead.i.value)} oldu, skoru ${n(Math.abs(lead.d), 1)} puan ${lead.d > 0 ? "yukarı" : "aşağı"} çekti.`;
  $("#bridge").replaceChildren(end("Dün", v.prev),
    ...top.map((m) => row(D.ind[m.k].label, m.d, `${UNITS[D.ind[m.k].unit](m.i.prev_value)} → ${UNITS[D.ind[m.k].unit](m.i.value)}`)),
    ...(Math.abs(rest) >= 0.05 ? [row("Diğerleri", rest)] : []), end("Bugün", v.score));
}

function renderHistory() {
  const h = D.history[market], label = market === "genel" ? null : D.meta.markets[market].price;
  drawHistory($("#history"), h, { bands: D.meta.bands, years: range, price: label, currency: market === "kripto" ? "$" : "" });
}

function say(t, h) {
  const x = t.horizons[h], [lo, , hi] = x.rows;
  const ret = x.ci[0] <= 0 && x.ci[1] >= 0 ? `Skor, sonraki ${h} günün getirisini öngörmüyor; ilişki sıfırdan ayırt edilemiyor.`
    : x.rho > 0 ? `Yüksek skorun ardından getiri daha iyi olmuş (korelasyon ${n(x.rho, 2)}).` : `Yüksek skorun ardından getiri daha kötü olmuş (korelasyon ${n(x.rho, 2)}).`;
  if (!lo.n || !hi.n) return ret;
  const dd = x.ci_dd[0] > 0 ? ` Düşüş riskini ise ayırıyor: Riskli günlerden sonra ortalama en derin düşüş ${pct(Math.abs(lo.dd))}, Uygun günlerden sonra ${pct(Math.abs(hi.dd))}.`
    : " Düşüş riskini de ayırdığına dair kanıt yok.";
  return ret + dd;
}
function renderTests() {
  $("#tests").replaceChildren(...["abd", "kripto"].map((m) => {
    const t = D.backtest[m], x = t.horizons[horizon], all = [...x.rows, { ...x.all, band: null }].filter((r) => r.n);
    const lo = Math.min(...all.map((r) => r.p10), 0), hi = Math.max(...all.map((r) => r.p90), 0), pos = (v) => `${((v - lo) / (hi - lo)) * 100}%`;
    return el("div", {}, el("h3", { text: `${NAMES[m]} (${D.meta.markets[m].price})` }), el("p", { class: "say", text: say(t, horizon) }),
      el("div", { class: "scroll" }, el("table", {},
        el("thead", {}, el("tr", {}, el("th", { text: "Skor bandı" }), el("th", { class: "r opt", text: "Gün" }), el("th", { text: "Getiri aralığı (10–90. dilim, nokta medyan)" }),
          el("th", { class: "r", text: "Medyan" }), el("th", { class: "r opt", text: "Yükselen" }), el("th", { class: "r", text: "Ort. en derin düşüş" }))),
        el("tbody", {}, ...all.map((r) => el("tr", { class: r.band ? `c-${r.band}` : "" },
          el("td", {}, el("span", { class: "dot" }), r.band ? D.band[r.band].label : "Bütün günler"), el("td", { class: "r opt", text: n(r.n) }),
          el("td", {}, el("div", { class: "range", style: r.band ? {} : { "--c": "var(--axis)" }, title: `${pct(r.p10, 1, true)} ile ${pct(r.p90, 1, true)} arası` },
            el("i", { class: "zero", style: { left: pos(0) } }), el("i", { class: "span", style: { left: pos(r.p10), width: `${((r.p90 - r.p10) / (hi - lo)) * 100}%` } }), el("i", { class: "med", style: { left: pos(r.median) } }))),
          el("td", { class: "r", text: pct(r.median, 1, true) }), el("td", { class: "r opt", text: pct(r.up, 0) }), el("td", { class: "r", text: pct(r.dd, 1) })))))),
      el("p", { class: "muted", style: { "font-size": "14px", "margin-top": "8px" }, text: `${day(t.start)} – ${day(t.end)}. Günler iç içe geçtiği için ${horizon} günlük bağımsız dönem sayısı yalnızca ${n(x.independent)}.` }));
  }));
}

function renderNews() {
  const cats = [["kripto", "Kripto"], ["abd", "ABD borsası"], ["makro", "Makro ve resmî kurumlar"]];
  $("#news").replaceChildren(...cats.map(([c, title]) => {
    const items = D.news.filter((i) => i.cat === c), ul = el("ul");
    const add = (list) => ul.append(...list.map((i) => el("li", {}, el("a", { href: i.url, target: "_blank", rel: "noopener noreferrer", lang: "en", text: i.title }),
      el("div", { class: "m", text: [i.source, ago(i.ts), ...i.tags].join(" · ") }))));
    add(items.slice(0, 7));
    const btn = items.length > 7 && el("button", { class: "more-btn", text: `${items.length - 7} başlık daha`, onclick: () => { add(items.slice(7)); btn.remove(); } });
    return el("div", {}, el("h3", { text: title }), items.length ? ul : el("p", { class: "muted", text: "Son 72 saatte uygun başlık yok." }), btn);
  }));
}

function render() {
  const v = D.markets[market];
  pressed($("#switch"), "m", market);
  renderHero(v); renderPillars(v); renderLedger(v); renderChange(v); renderHistory();
}

async function start() {
  theme();
  try { D = await load(); } catch (e) { console.error(e); return fail($("#main")); }
  const hash = new URLSearchParams(location.search).get("piyasa");
  if (NAMES[hash]) market = hash;
  $("#switch").append(...Object.keys(NAMES).map((k) => {
    const v = D.markets[k];
    return el("button", { "data-m": k, class: `c-${v.band}`, onclick: () => { market = k; history.replaceState(null, "", k === "genel" ? location.pathname : `?piyasa=${k}`); render(); } },
      el("span", { text: NAMES[k] }), el("b", { text: n(v.score) }), el("em", {}, el("i", { class: "dot" }), D.band[v.band].label));
  }));
  for (const [id, set] of [["#range", (v) => { range = v; renderHistory(); }], ["#horizon", (v) => { horizon = v; renderTests(); }]]) {
    const box = $(id);
    box.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { pressed(box, "v", b.dataset.v); set(b.dataset.v); } });
  }
  $("#stamp").textContent = stamp(D);
  if (Date.now() - new Date(D.generated) > 12 * 3600e3) $("#stale").hidden = false;
  brand(D.markets.genel.band); render(); renderTests(); renderNews();
  new ResizeObserver(() => renderHistory()).observe($("#history"));
}
start();
