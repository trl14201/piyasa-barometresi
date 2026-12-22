const E = "#25222e";
const C = { uygun: "#22c08e", temkinli: "#ffc02e", riskli: "#ff7364" };
const ear = (d, c) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="34" stroke-linecap="round" stroke-linejoin="round"/>`;
const line = (d) => `<path d="${d}" fill="none" stroke="${E}" stroke-width="6" stroke-linecap="round"/>`;
const box = (x, y, w, h, r, f) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}"/>`;
const up = (c, eye, right, mouth) => ear("M66 100V48", c) + ear(right, c) + box(62, 150, 28, 40, 10, c) + box(110, 150, 28, 40, 10, c) + box(34, 78, 132, 94, 34, c) + box(68 + eye, 104, 12, 25, 6, E) + box(120 + eye, 104, 12, 25, 6, E) + line(mouth);
/* İki kulak dik: uygun. Biri kırık: temkinli. İkisi inik: riskli. */
const DRAW = {
  uygun: (c) => up(c, 0, "M134 100V28", "M89 137q11 11 22 0"),
  temkinli: (c) => up(c, 7, "M134 100V44L166 56", "M97 142h20"),
  riskli: (c) => ear("M62 118Q38 92 20 128", c) + ear("M138 118Q162 92 180 128", c) + box(58, 160, 28, 30, 10, c) + box(114, 160, 28, 30, 10, c) + box(28, 98, 144, 82, 34, c) + box(68, 126, 13, 21, 6.5, E) + box(119, 126, 13, 21, 6.5, E) + line("M62 117l17-7M138 117l-17-7") + line("M90 162q10-9 20 0"),
};
const markup = (band) => `<svg xmlns="http://www.w3.org/2000/svg" class="fig" viewBox="0 6 200 186" aria-hidden="true">${DRAW[band](C[band])}</svg>`;
export function pipkin(band) {
  const t = document.createElement("template");
  t.innerHTML = markup(band);
  return t.content.firstChild;
}
/** Logo ve sekme simgesi Genel skorun durumunu gösterir. */
export function brand(band) {
  document.querySelector(".brand .fig")?.replaceWith(pipkin(band));
  document.querySelector('link[rel="icon"]').href = `data:image/svg+xml,${encodeURIComponent(markup(band))}`;
}
