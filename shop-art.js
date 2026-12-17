// OYA Studio : illustrations des produits de départ (remplacées par les photos dès qu'elles sont ajoutées).
const C = { bg: "#ece6dc", bg2: "#e3dccf", sand: "#cdbda6", sand2: "#b9a68b", sage: "#8c9c80", sage2: "#6f7f64", ink: "#2f3a2c", cream: "#f8f5ef", clay: "#c98d6e" };
const shadow = (cx = 200, cy = 330, rx = 110) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="12" fill="#000" opacity=".07"/>`;
const frame = (inner, bg = C.bg) => `<svg viewBox="0 0 400 400" xmlns="http://www.w3.org/2000/svg" role="img"><rect width="400" height="400" fill="${bg}"/><circle cx="300" cy="96" r="120" fill="#fff" opacity=".25"/>${inner}</svg>`;

const ART = {
  socks: () => frame(`${shadow(200, 334, 130)}
    <g transform="rotate(-8 170 200)"><path d="M120 70h70v150c0 22 10 34 34 44l26 11c22 10 26 40 4 52-12 6-26 6-40 1l-70-26c-20-8-24-26-24-46z" fill="${C.sand}"/><path d="M120 70h70v22h-70z" fill="${C.sand2}"/>
      ${Array.from({ length: 18 }, (_, i) => `<circle cx="${150 + (i % 3) * 14 + Math.floor(i / 3) * 12}" cy="${236 + Math.floor(i / 3) * 12}" r="3" fill="${C.sage2}"/>`).join("")}</g>
    <g transform="rotate(10 250 210)"><path d="M205 80h70v150c0 22 10 34 34 44l20 9c22 10 24 40 2 50-12 6-26 6-40 1l-64-24c-20-8-22-26-22-46z" fill="${C.cream}" stroke="${C.sand}" stroke-width="2"/><path d="M205 80h70v22h-70z" fill="${C.sage}"/>
      <text x="240" y="160" font-family="Georgia,serif" font-size="18" letter-spacing="4" fill="${C.ink}" text-anchor="middle">OYA</text></g>`),
  bottle: () => frame(`${shadow(200, 340, 70)}
    <rect x="160" y="70" width="80" height="34" rx="10" fill="${C.ink}"/><path d="M178 70c0-26 44-26 44 0" fill="none" stroke="${C.ink}" stroke-width="8"/>
    <rect x="148" y="100" width="104" height="236" rx="40" fill="${C.sage}"/><rect x="148" y="100" width="104" height="236" rx="40" fill="url(#g)"/>
    <defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".25"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".12"/></linearGradient></defs>
    <text x="200" y="230" font-family="Georgia,serif" font-size="20" letter-spacing="5" fill="${C.cream}" text-anchor="middle">OYA</text>`),
  towel: () => frame(`${shadow(200, 318, 140)}
    <rect x="70" y="232" width="260" height="78" rx="14" fill="${C.sand}"/><rect x="70" y="232" width="260" height="10" fill="${C.sand2}" opacity=".6"/>
    <rect x="82" y="160" width="236" height="78" rx="14" fill="${C.cream}" stroke="${C.sand}" stroke-width="2"/><path d="M82 216h236" stroke="${C.sand}" stroke-width="2"/>
    <rect x="94" y="96" width="212" height="70" rx="14" fill="${C.sage}"/><path d="M94 150h212" stroke="${C.sage2}" stroke-width="3"/>
    <text x="200" y="138" font-family="Georgia,serif" font-size="16" letter-spacing="5" fill="${C.cream}" text-anchor="middle">OYA</text>`),
  candle: () => frame(`${shadow(200, 330, 90)}
    <path d="M200 96c10 14 10 26 0 34-10-8-10-20 0-34z" fill="${C.clay}"/><path d="M200 112c4 6 4 12 0 16-4-4-4-10 0-16z" fill="#f3d9a4"/><path d="M200 130v16" stroke="${C.ink}" stroke-width="3"/>
    <rect x="128" y="146" width="144" height="182" rx="18" fill="${C.ink}" opacity=".9"/><rect x="138" y="156" width="124" height="34" rx="8" fill="${C.cream}" opacity=".9"/>
    <rect x="146" y="214" width="108" height="76" rx="6" fill="${C.cream}"/><text x="200" y="246" font-family="Georgia,serif" font-size="15" letter-spacing="4" fill="${C.ink}" text-anchor="middle">OYA</text>
    <text x="200" y="270" font-family="Helvetica,Arial,sans-serif" font-size="10" letter-spacing="2" fill="${C.sage2}" text-anchor="middle">SANTAL · FIGUE</text>`, C.bg2),
  incense: () => frame(`${shadow(200, 326, 130)}
    <rect x="80" y="246" width="240" height="72" rx="8" fill="${C.sand}"/><rect x="80" y="246" width="240" height="22" fill="${C.sand2}"/>
    <text x="200" y="300" font-family="Georgia,serif" font-size="16" letter-spacing="5" fill="${C.ink}" text-anchor="middle">OYA · SANTAL</text>
    <path d="M150 246L246 110" stroke="${C.ink}" stroke-width="3"/><path d="M196 178L246 110" stroke="${C.clay}" stroke-width="4"/>
    <path d="M248 106c-14-16 14-26 0-44s14-24 2-40" fill="none" stroke="${C.sage2}" stroke-width="2.5" stroke-linecap="round" opacity=".7"/>`),
  tea: () => frame(`${shadow(200, 334, 90)}
    <rect x="130" y="92" width="140" height="38" rx="8" fill="${C.sage2}"/><rect x="138" y="124" width="124" height="206" rx="10" fill="${C.sage}"/>
    <rect x="138" y="180" width="124" height="96" fill="${C.cream}"/><text x="200" y="218" font-family="Georgia,serif" font-size="16" letter-spacing="4" fill="${C.ink}" text-anchor="middle">OYA</text>
    <text x="200" y="244" font-family="Helvetica,Arial,sans-serif" font-size="11" letter-spacing="2" fill="${C.sage2}" text-anchor="middle">SENCHA</text>
    <path d="M190 260c6-8 14-8 20 0" fill="none" stroke="${C.sage2}" stroke-width="2"/>`, C.bg2),
  tote: () => frame(`${shadow(200, 340, 120)}
    <path d="M160 140c0-60 80-60 80 0" fill="none" stroke="${C.sand2}" stroke-width="10"/><path d="M175 140c0-44 50-44 50 0" fill="none" stroke="${C.sand2}" stroke-width="0"/>
    <path d="M102 140h196l14 192H88z" fill="${C.cream}" stroke="${C.sand}" stroke-width="2"/><path d="M102 140h196l2 16H100z" fill="${C.sand}" opacity=".5"/>
    <circle cx="200" cy="236" r="44" fill="none" stroke="${C.ink}" stroke-width="5" stroke-dasharray="230 50" transform="rotate(-60 200 236)"/>
    <text x="200" y="306" font-family="Georgia,serif" font-size="16" letter-spacing="6" fill="${C.ink}" text-anchor="middle">OYA STUDIO</text>`),
  bra: () => frame(`${shadow(200, 320, 110)}
    <path d="M132 92c4 40 16 64 22 82M268 92c-4 40-16 64-22 82" stroke="${C.sage2}" stroke-width="14" stroke-linecap="round" fill="none"/>
    <path d="M114 180c26-14 56-6 86 22 30-28 60-36 86-22l8 76c-60 22-128 22-188 0z" fill="${C.sage}"/>
    <path d="M110 256c60 22 120 22 180 0v24c-60 20-120 20-180 0z" fill="${C.sage2}"/>`),
  legging: () => frame(`${shadow(200, 352, 100)}
    <path d="M128 66h144l6 40-10 236h-48l-20-196-20 196h-48l-10-236z" fill="${C.ink}" opacity=".88"/>
    <path d="M128 66h144l2 22H126z" fill="${C.sage2}"/><path d="M200 112v-24" stroke="${C.sage}" stroke-width="2"/>
    <path d="M150 120c4 60 8 140 10 214M250 120c-4 60-8 140-10 214" stroke="#fff" stroke-opacity=".12" stroke-width="3" fill="none"/>`, C.bg2),
};
export const artFor = (url) => (url && url.startsWith("art:") && ART[url.slice(4)] ? ART[url.slice(4)]() : "");
export const ART_KEYS = Object.keys(ART);
