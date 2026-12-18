// OYA Studio : fiche de chaque cours (contenu, niveau, zones travaillées) et silhouette anatomique.

// Zones : 0 = peu sollicitée, 1 = sollicitée, 2 = travaillée, 3 = zone principale.
export const ZONES = {
  epaules: "Épaules", pectoraux: "Pectoraux", bras: "Bras", abdos: "Abdominaux", obliques: "Obliques",
  dos: "Dos", lombaires: "Lombaires", fessiers: "Fessiers", quadriceps: "Quadriceps",
  ischios: "Ischio-jambiers", adducteurs: "Adducteurs", mollets: "Mollets",
};

export const CLASSES = {
  "Full Body": {
    sub: "Tout le corps",
    level: "Tous niveaux", intensity: 4,
    pitch: "Le cours signature du studio. Tout le corps passe sur le Megaformer, des jambes aux épaules, avec un passage appuyé sur la sangle abdominale. Les mouvements sont lents, le muscle reste sous tension du début à la fin de chaque bloc.",
    zones: { quadriceps: 3, fessiers: 3, abdos: 3, obliques: 2, ischios: 2, adducteurs: 2, epaules: 2, bras: 2, dos: 2, pectoraux: 1, lombaires: 1, mollets: 1 },
    flow: [["Mise en route sur la machine", 5], ["Bas du corps : fentes et squats sur le chariot", 17], ["Gainage, abdos et obliques", 13], ["Haut du corps et bras", 10]],
  },
  "Express": {
    sub: "30 minutes intenses",
    level: "Intermédiaire", intensity: 5,
    pitch: "Une séance courte et dense, pensée pour la pause déjeuner. Les blocs s'enchaînent sans temps mort : jambes, fessiers et abdos travaillent jusqu'à la fatigue musculaire, sans jamais sauter ni courir.",
    zones: { fessiers: 3, quadriceps: 3, abdos: 3, obliques: 2, ischios: 2, adducteurs: 2, epaules: 2, bras: 1, dos: 1, mollets: 1 },
    flow: [["Mise en route", 3], ["Jambes et fessiers", 12], ["Gainage et abdos", 10], ["Bras et épaules", 5]],
  },
  "Core & Abs": {
    sub: "Sangle abdominale et gainage",
    level: "Intermédiaire", intensity: 4,
    pitch: "Tout se joue au centre du corps : abdominaux profonds, obliques et bas du dos. Planches, rotations et gainage dynamique sur le chariot, pour une sangle solide qui protège le dos au quotidien.",
    zones: { abdos: 3, obliques: 3, lombaires: 2, dos: 2, epaules: 2, fessiers: 1, adducteurs: 1, bras: 1, quadriceps: 1 },
    flow: [["Mise en route et respiration", 5], ["Planches et gainage", 15], ["Obliques et rotations", 13], ["Bas du dos et fessiers", 12]],
  },
  "Haut du corps": {
    sub: "Bras, épaules, dos",
    level: "Tous niveaux", intensity: 4,
    pitch: "Bras, épaules, pectoraux et dos travaillent sur les poignées et les sangles du Megaformer. Des mouvements lents qui sculptent le haut du corps et redressent la posture, avec la sangle abdominale gainée tout du long.",
    zones: { epaules: 3, bras: 3, pectoraux: 3, dos: 3, abdos: 2, obliques: 1, lombaires: 1 },
    flow: [["Mise en route sur la machine", 5], ["Bras : biceps et triceps sur les poignées", 12], ["Épaules et pectoraux", 12], ["Dos et posture", 10], ["Gainage", 6]],
  },
  "Jambes & Fessiers": {
    sub: "Bas du corps",
    level: "Tous niveaux", intensity: 5,
    pitch: "Fentes, squats et ponts sur le chariot, avec la plateforme et les ressorts pour garder les muscles sous tension sans à-coup. Fessiers, cuisses et mollets jusqu'à la brûlure, sans aucun impact sur les genoux.",
    zones: { fessiers: 3, quadriceps: 3, ischios: 3, adducteurs: 2, mollets: 2, abdos: 1, obliques: 1 },
    flow: [["Mise en route sur la machine", 5], ["Fentes et squats sur le chariot", 15], ["Fessiers : ponts et extensions de hanche", 13], ["Adducteurs et ischio-jambiers", 8], ["Mollets et gainage", 4]],
  },
  "Débutant": {
    sub: "Les bases, en douceur",
    level: "Débutant", intensity: 2,
    pitch: "Le meilleur point de départ. Zoé présente la machine et les ressorts en 5 minutes, puis c'est une vraie séance, à fond. Idéal pour une première fois ou une reprise.",
    zones: { quadriceps: 2, fessiers: 2, abdos: 2, obliques: 1, ischios: 1, adducteurs: 1, epaules: 1, bras: 1, dos: 1, mollets: 1 },
    flow: [["Prise en main du Megaformer et des ressorts", 5], ["Bas du corps : fentes et squats sur le chariot", 17], ["Gainage, abdos et obliques", 13], ["Haut du corps et bras", 10]],
  },
};
const FALLBACK = { sub: "", level: "Tous niveaux", intensity: 3, pitch: "Une séance de Lagree sur Megaformer : mouvements lents, contrôlés, sans impact, avec le muscle sous tension en continu.", zones: { quadriceps: 2, fessiers: 2, abdos: 2, obliques: 1, epaules: 1, bras: 1, dos: 1 }, flow: [] };
export const info = (type) => CLASSES[type] || FALLBACK;

/* ---------- Silhouette ---------- */
// Moitié gauche du corps (x < 60). La moitié droite est le miroir exact.
const NEUTRAL = {
  front: [
    "M60 6C53 6 49.5 11 49.5 18.5C49.5 26 54 31.5 60 31.5Z", // tête
    "M54.5 30L60 33L60 41L52 42Z", // cou
    "M27.5 125C25 130 25 136 27.5 139C30 140 32 137 31.5 125Z", // main
    "M30.5 93.5L38 93.5C37 105 34.5 115 32 122.5L27 122.5C27.5 112 28.5 102 30.5 93.5Z", // avant-bras
    "M45.5 180C48 178 53 178 56 180.5C56.5 184 56 187 55.5 188.5C52 189.5 48 189.5 45.5 188Z", // genou
    "M47.5 240.5L54.5 240.5L56 249C52 251.5 46 251.5 44.5 248.5Z", // pied
  ],
  back: [
    "M60 6C53 6 49.5 11 49.5 18.5C49.5 26 54 31.5 60 31.5Z",
    "M54.5 30L60 33L60 36L53.5 40Z",
    "M27.5 125C25 130 25 136 27.5 139C30 140 32 137 31.5 125Z",
    "M30.5 93.5L38 93.5C37 105 34.5 115 32 122.5L27 122.5C27.5 112 28.5 102 30.5 93.5Z",
    "M45.5 180C48 178 53 178 56 180.5C56.5 184 56 187 55.5 188.5C52 189.5 48 189.5 45.5 188Z",
    "M48 224L54 224C54.5 230 55 236 55.5 240L48 240C48 235 48 230 48 224Z", // tendon
    "M47.5 241.5L55 241.5L56 249C52 251.5 46 251.5 44.5 248.5Z",
  ],
};
const MUSCLES = {
  front: [
    ["epaules", "M45 43C37.5 43 31.5 47.5 30.5 56C30.2 60 31 63 32.5 65.5C35.5 58.5 40 53.5 46.5 50.5Z"],
    ["pectoraux", "M48 45.5C52.5 44 57 43.5 59 44L59 63.5C54 66.5 47 65.5 42.5 61.5C42 55.5 44 49.5 48 45.5Z"],
    ["bras", "M33.5 68C36 62 39.5 58.5 42 61.5C42.5 71.5 40.5 81.5 38.5 91C35.5 91.5 32.5 91.5 30.5 90C30.2 82 31 74 33.5 68Z"],
    ["abdos", "M51.5 67.5L59 66.5L59 79L51.5 79.5Z"],
    ["abdos", "M51.5 81.5L59 81L59 94L51.5 94Z"],
    ["abdos", "M51.5 96L59 96L59 113C55.5 112.5 53 110.5 51.5 108Z"],
    ["obliques", "M43.5 65C46 67.5 48.5 68.5 49.8 69.5L49.8 108C47 110 44.5 108 43.5 104C42.5 92 42.5 77 43.5 65Z"],
    ["quadriceps", "M43.5 111.5C47.5 115.5 51 118.5 52 123.5C53 141 55.5 158 57 174C54 177.5 49 178.5 45.5 176.5C42.5 159 41 132 43.5 111.5Z"],
    ["adducteurs", "M53.5 116.5C56 118.5 58.5 120.5 59.5 122.5L59 152C56.5 146 54.5 136 53.5 116.5Z"],
    ["mollets", "M45.5 191C48.5 192.5 53.5 192.5 56 191C57 206 56.5 222 54.5 238L48 238C46 222 44.5 206 45.5 191Z"],
  ],
  back: [
    ["dos", "M59.5 36.5C56 40.5 50.5 43 44.5 44.5C50.5 48.5 56 56.5 59.5 69.5Z"],
    ["epaules", "M43 45.5C36.5 45 31.5 49 30.5 56.5C30.2 60.5 31 63 32.5 65.5C35.5 59 39.5 53.5 45 50Z"],
    ["bras", "M33.5 68C36 62 39.5 58.5 42 61.5C42.5 71.5 40.5 81.5 38.5 91C35.5 91.5 32.5 91.5 30.5 90C30.2 82 31 74 33.5 68Z"],
    ["dos", "M46 51.5C51 57 56 65.5 59.5 74L59.5 93C53.5 96.5 47.5 96 44.5 92C42.5 78 42.5 63 46 51.5Z"],
    ["lombaires", "M47.5 97.5C51.5 98 55.5 97 59.5 95.5L59.5 112C55.5 113 51.5 112 48.5 109.5Z"],
    ["fessiers", "M43.5 112.5C48.5 112 54.5 113.5 59.5 115L59.5 134C54 138.5 46.5 138.5 42.5 132.5C41.5 125 41.5 118 43.5 112.5Z"],
    ["ischios", "M43.5 139C48.5 140.5 54 140.5 58.5 140C57.5 154 56.5 166 55.5 176C52.5 179 47.5 179 45 176C43.5 164 42.5 151 43.5 139Z"],
    ["mollets", "M45.5 190.5C50 189 54.5 189.5 56.5 192C57.5 203.5 55.5 214 53 222L48.5 222C45.5 212 44.5 201 45.5 190.5Z"],
  ],
};
const half = (side, zones) =>
  NEUTRAL[side].map((d) => `<path d="${d}" class="bz-n"/>`).join("") +
  MUSCLES[side].map(([z, d]) => `<path d="${d}" class="bz-${zones[z] || 0}"><title>${ZONES[z]}</title></path>`).join("");
const figure = (side, zones, label) =>
  `<figure class="bfig"><svg viewBox="22 2 76 252" role="img" aria-label="${label}"><g>${half(side, zones)}</g><g transform="matrix(-1 0 0 1 120 0)">${half(side, zones)}</g></svg><figcaption>${label}</figcaption></figure>`;

export const bodyMap = (zones) =>
  `<div class="bmap"><div class="bfigs">${figure("front", zones, "Face")}${figure("back", zones, "Dos")}</div>
  <div class="blegend"><span><i class="bz-3"></i>Zone principale</span><span><i class="bz-2"></i>Travaillée</span><span><i class="bz-1"></i>Sollicitée</span></div></div>`;

export const zoneList = (zones, min) => Object.entries(zones).filter(([, v]) => v >= min).sort((a, b) => b[1] - a[1]).map(([k]) => ZONES[k]);

export const CSS = `
.cdlg{width:min(860px,96vw)}
.cd-head{padding:26px 28px 6px}.cd-head h2{font-size:34px;line-height:1.1}.cd-head .when{color:var(--mut);margin-top:6px;font-size:16px}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
.chip{display:inline-flex;align-items:center;gap:8px;border:1px solid var(--line);border-radius:999px;padding:5px 12px;font-size:13px;font-weight:400;background:var(--card)}
.chip b{font-weight:500}
.dots{display:inline-flex;gap:3px}.dots i{width:7px;height:7px;border-radius:50%;background:var(--line)}.dots i.on{background:var(--ink)}
.cd-body{display:grid;grid-template-columns:minmax(0,300px) minmax(0,1fr);gap:28px;padding:18px 28px 8px}
@media(max-width:700px){.bfig svg{max-height:230px}.cd-body{grid-template-columns:minmax(0,1fr);gap:18px;padding-inline:20px}.cd-head{padding-inline:20px}}
.bmap{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:16px 12px 12px}
.bfigs{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.bfig{margin:0;text-align:center}.bfig svg{width:100%;height:auto;max-height:300px;display:block}
.bfig figcaption{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:var(--mut);margin-top:4px}
.bfig path{stroke:var(--card);stroke-width:.9;stroke-linejoin:round;transition:fill .2s}
.bz-n{fill:color-mix(in srgb,var(--line) 70%,var(--card))}
.bz-0{fill:var(--line)}
.bz-1{fill:color-mix(in srgb,var(--ok) 30%,var(--card))}
.bz-2{fill:color-mix(in srgb,var(--ok) 62%,var(--card))}
.bz-3{fill:var(--ok)}
.blegend{display:flex;flex-wrap:wrap;justify-content:center;gap:6px 14px;margin-top:12px;font-size:12px;color:var(--mut)}
.blegend span{display:inline-flex;align-items:center;gap:6px}.blegend i{width:12px;height:12px;border-radius:3px;display:inline-block}.blegend i.bz-3{background:var(--ok)}.blegend i.bz-2{background:color-mix(in srgb,var(--ok) 62%,var(--card))}.blegend i.bz-1{background:color-mix(in srgb,var(--ok) 30%,var(--card))}
.cd-sec h3{font-family:var(--sans);font-size:12px;font-weight:500;letter-spacing:.14em;text-transform:uppercase;color:var(--mut);margin:0 0 8px}
.cd-sec+.cd-sec{margin-top:20px}
.cd-sec p{margin:0}
.flow{list-style:none;margin:0;padding:0;border-left:1px solid var(--line)}
.flow li{position:relative;display:flex;justify-content:space-between;gap:12px;padding:5px 0 5px 16px;font-size:15px}
.flow li::before{content:"";position:absolute;left:-4px;top:13px;width:7px;height:7px;border-radius:50%;background:var(--ok)}
.flow li span:first-child{min-width:0}.flow li span:last-child{flex:none;color:var(--mut);font-variant-numeric:tabular-nums;white-space:nowrap}
.ztags{display:flex;flex-wrap:wrap;gap:6px}.ztags span{font-size:13px;padding:3px 10px;border-radius:999px;background:color-mix(in srgb,var(--ok) 14%,transparent);color:var(--ok);font-weight:500}
.seats{display:flex;align-items:center;gap:12px;font-size:15px}.seats .meter{flex:1;margin:0;height:6px;border-radius:3px}
.bring{margin:0;padding-left:18px;font-size:15px}.bring li{margin:2px 0}
.cd-act{padding:16px 28px 0}
@media(max-width:700px){.cd-act{padding-inline:20px}}
`;
