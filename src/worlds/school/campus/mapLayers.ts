import {
  ADMIN_OFFICE,
  BINGGONG_BLDG,
  CAMPUS_GATES,
  CAMPUS_MAP,
  CAMPUS_PERIMETER,
  CAMPUS_PLAZAS,
  CAMPUS_SHEDS,
  CANTEEN_BLDG,
  CORRIDOR_SIGHTLINE,
  DORM_CORRIDORS,
  INTERNAL_ROADS,
  MAIN_COMPLEX,
  N1_BLDG,
  OUTER_ROADS,
  PERGOLA_SEGMENTS,
  SPORTS_COMPLEX,
  STUDENT_DORMS,
  SW_CORNER_BLDG,
  TEACHER_DORM,
  TEACHING_BLOCKS,
  TEACHING_CORRIDORS,
  UNDERGROUND_GARAGE,
  WATER_FEATURES,
  type PlanPoly,
} from '../../../classroom/campusPlan.ts';
function ptsStr(poly: PlanPoly): string {
  return poly.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
}

function smoothClosedPath(pts: PlanPoly): string {
  const n = pts.length;
  if (n < 3) return '';
  const mids = pts.map((p, i) => {
    const q = pts[(i + 1) % n];
    return [(p[0] + q[0]) * 0.5, (p[1] + q[1]) * 0.5];
  });
  const d = [`M ${mids[n - 1][0].toFixed(1)},${mids[n - 1][1].toFixed(1)}`];
  for (let i = 0; i < n; i++) {
    d.push(`Q ${pts[i][0].toFixed(1)},${pts[i][1].toFixed(1)} ${mids[i][0].toFixed(1)},${mids[i][1].toFixed(1)}`);
  }
  d.push('Z');
  return d.join(' ');
}

/**
 * Generates pure SVG markup for the entire 435m x 550m Qingyang High School plan
 * in metric coordinates (1 unit = 1 meter, North = -Y, East = +X).
 */
export function buildCampusMapLayersMarkup(prefix: 'mini' | 'full'): string {
  const outerRoads = OUTER_ROADS.map(
    (rd) =>
      `<polyline points="${ptsStr(rd.pts)}" fill="none" stroke="#2c3742" stroke-width="${(rd.width + 2.4).toFixed(1)}" stroke-linejoin="round"/>` +
      `<polyline points="${ptsStr(rd.pts)}" fill="none" stroke="#3c4955" stroke-width="${rd.width.toFixed(1)}" stroke-linejoin="round"/>` +
      (rd.median
        ? `<polyline points="${ptsStr(rd.pts)}" fill="none" stroke="#536857" stroke-width="2.6" stroke-linejoin="round"/>`
        : ''),
  ).join('');

  const internalRoads = INTERNAL_ROADS.map(
    (rd) =>
      `<polyline points="${ptsStr(rd.pts)}" fill="none" stroke="#4f5c66" stroke-width="${rd.width.toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"/>`,
  ).join('');

  const plazas = CAMPUS_PLAZAS.map(
    (pz) =>
      `<polygon points="${ptsStr(pz.pts)}" fill="${pz.grid ? '#56626a' : '#4a555e'}" stroke="#6f7d86" stroke-width="0.65"/>`,
  ).join('');

  const tr = SPORTS_COMPLEX.track;
  const st = SPORTS_COMPLEX.grandstand;
  const na = SPORTS_COMPLEX.grandstandNorthApron;
  const bbn = SPORTS_COMPLEX.basketballNorth;
  const tt = SPORTS_COMPLEX.tableTennis;
  const bbs = SPORTS_COMPLEX.basketballSouth;
  const bd = SPORTS_COMPLEX.badminton;
  const eg = SPORTS_COMPLEX.eastGate;
  const sg = SPORTS_COMPLEX.southGate;
  const [fpx, fpy] = SPORTS_COMPLEX.flagpole;

  const trackMarkup = `
    <g transform="translate(${tr.cx},${tr.cy}) rotate(${tr.deg})">
      <rect x="${(-tr.outerW / 2).toFixed(1)}" y="${(-tr.outerH / 2).toFixed(1)}" width="${tr.outerW}" height="${tr.outerH}" rx="${(tr.outerW / 2).toFixed(1)}" fill="#a34d3b" stroke="#d49381" stroke-width="0.7"/>
      <rect x="${(-(tr.outerW - 10) / 2).toFixed(1)}" y="${(-(tr.outerH - 10) / 2).toFixed(1)}" width="${(tr.outerW - 10).toFixed(1)}" height="${(tr.outerH - 10).toFixed(1)}" rx="${((tr.outerW - 10) / 2).toFixed(1)}" fill="none" stroke="#f0c9bc" stroke-width="0.35" stroke-opacity="0.65"/>
      <rect x="${(-tr.pitchW / 2).toFixed(1)}" y="${(-tr.pitchH / 2).toFixed(1)}" width="${tr.pitchW}" height="${tr.pitchH}" rx="2" fill="#3f7c46" stroke="#dcecd8" stroke-width="0.7"/>
      <line x1="${(-tr.pitchW / 2).toFixed(1)}" y1="0" x2="${(tr.pitchW / 2).toFixed(1)}" y2="0" stroke="#dcecd8" stroke-width="0.55"/>
      <circle cx="0" cy="0" r="9.15" fill="none" stroke="#dcecd8" stroke-width="0.55"/>
    </g>
    <polygon points="${ptsStr(na.poly)}" fill="#9da5ab" stroke="#cfd5da" stroke-width="0.5"/>
    <g transform="translate(${st.cx},${st.cy}) rotate(${st.deg})">
      <rect x="${(-st.w / 2).toFixed(1)}" y="${(-st.h / 2).toFixed(1)}" width="${st.w}" height="${st.h}" rx="1.2" fill="#d9dfe3" stroke="#7d8a94" stroke-width="0.7"/>
    </g>
    <circle cx="${fpx}" cy="${fpy}" r="2.2" fill="#f3c669" stroke="#24303a" stroke-width="0.6"/>
  `;

  const courtsMarkup = `
    <g transform="translate(${bbn.cx},${bbn.cy}) rotate(${bbn.deg})">
      <rect x="${(-bbn.w / 2).toFixed(1)}" y="${(-bbn.h / 2).toFixed(1)}" width="${bbn.w}" height="${bbn.h}" fill="#3b7d65" stroke="#dfece6" stroke-width="0.55"/>
      ${[-20.5, 20.5]
        .map(
          (uy) =>
            `<rect x="-8.5" y="${(uy - 16).toFixed(1)}" width="17" height="32" fill="none" stroke="#dfece6" stroke-width="0.5"/>`,
        )
        .join('')}
    </g>
    <g transform="translate(${tt.cx},${tt.cy}) rotate(${tt.deg})">
      <rect x="${(-tt.w / 2).toFixed(1)}" y="${(-tt.h / 2).toFixed(1)}" width="${tt.w}" height="${tt.h}" fill="#a45946" stroke="#d19888" stroke-width="0.55"/>
      ${[0, 1, 2, 3, 4, 5]
        .flatMap((r) =>
          [0, 1].map((col) => {
            const ux = -(tt.w - 5) / 2 + ((tt.w - 5) / 2) * (col + 0.5);
            const uy = -(tt.h - 10) / 2 + ((tt.h - 10) / 6) * (r + 0.5);
            return `<rect x="${(ux - 2.3).toFixed(1)}" y="${(uy - 1.3).toFixed(1)}" width="4.6" height="2.6" rx="0.35" fill="#2f6c9a" stroke="#dbe9f4" stroke-width="0.32"/>`;
          }),
        )
        .join('')}
    </g>
    <g transform="translate(${bbs.cx},${bbs.cy}) rotate(${bbs.deg})">
      <rect x="${(-bbs.w / 2).toFixed(1)}" y="${(-bbs.h / 2).toFixed(1)}" width="${bbs.w}" height="${bbs.h}" rx="1.0" fill="#3b7d65" stroke="#c88d7b" stroke-width="0.6"/>
      ${[-10.5, 10.5]
        .map(
          (ux) =>
            `<rect x="${(ux - 8).toFixed(1)}" y="-14.5" width="16" height="29" fill="none" stroke="#dfece6" stroke-width="0.5"/>`,
        )
        .join('')}
    </g>
    <g transform="translate(${bd.cx},${bd.cy}) rotate(${bd.deg})">
      <rect x="${(-bd.w / 2).toFixed(1)}" y="${(-bd.h / 2).toFixed(1)}" width="${bd.w}" height="${bd.h}" rx="0.8" fill="#3b7d65" stroke="#dfece6" stroke-width="0.5"/>
      ${[-4.8, 4.8]
        .map(
          (ux) =>
            `<rect x="${(ux - 3.05).toFixed(1)}" y="-6.7" width="6.1" height="13.4" fill="none" stroke="#dfece6" stroke-width="0.4"/>`,
        )
        .join('')}
    </g>
    <rect x="176.5" y="146.8" width="45.5" height="6.4" fill="#637079"/>
    <circle cx="${eg.cx}" cy="${eg.cy}" r="1.8" fill="#d9634e" stroke="#fff4e6" stroke-width="0.5"/>
    <circle cx="${sg.cx}" cy="${sg.cy}" r="1.8" fill="#d9634e" stroke="#fff4e6" stroke-width="0.5"/>
    <polygon points="${ptsStr(UNDERGROUND_GARAGE.shed.poly)}" fill="#7f8c94" fill-opacity="0.65" stroke="#c9d3da" stroke-width="0.55"/>
    <polygon points="${ptsStr(UNDERGROUND_GARAGE.carRamp.poly)}" fill="#3d4954" stroke="#e2a54f" stroke-width="0.55"/>
    <polygon points="${ptsStr(UNDERGROUND_GARAGE.pedStairHouse.poly)}" fill="#69a5bd" fill-opacity="0.72" stroke="#d9f0fa" stroke-width="0.55"/>
  `;

  const teachingMarkup = TEACHING_BLOCKS.map((b) => {
    const isT1 = b.id === 'bldg-t1';
    const stroke = isT1 ? '#f28b66' : '#8da3b8';
    return (
      `<g transform="translate(${b.cx},${b.cy}) rotate(${b.deg})">` +
      `<rect x="${(-b.w / 2).toFixed(1)}" y="${(-b.h / 2).toFixed(1)}" width="15" height="${b.h}" fill="#c6c2b8" stroke="${stroke}" stroke-width="${isT1 ? 1.2 : 0.7}"/>` +
      `<rect x="${(-b.w / 2 + 15).toFixed(1)}" y="${(-b.h / 2).toFixed(1)}" width="${b.w - 15}" height="${b.h}" fill="${isT1 ? '#576f87' : '#4a6278'}" stroke="${stroke}" stroke-width="${isT1 ? 1.2 : 0.7}"/>` +
      (isT1
        ? `<rect x="${(b.w / 2 - 17).toFixed(1)}" y="${(b.h / 2 - 6).toFixed(1)}" width="8.2" height="5.6" fill="#eb6144" stroke="#fff7eb" stroke-width="0.7"/>`
        : '') +
      `</g>`
    );
  }).join('');

  const teachingCorrs =
    TEACHING_CORRIDORS.map(
      (c) => `<polygon points="${ptsStr(c.poly)}" fill="#7f909e" stroke="#a6b5c2" stroke-width="0.6"/>`,
    ).join('') +
    `<line x1="${CORRIDOR_SIGHTLINE[0][0]}" y1="${CORRIDOR_SIGHTLINE[0][1]}" x2="${CORRIDOR_SIGHTLINE[1][0]}" y2="${CORRIDOR_SIGHTLINE[1][1]}" stroke="#f07e5d" stroke-width="0.65" stroke-dasharray="2.4,1.6" stroke-opacity="0.8"/>`;

  const dormMarkup = [
    ...STUDENT_DORMS,
    TEACHER_DORM,
  ]
    .map(
      (d) =>
        `<g transform="translate(${d.cx},${d.cy}) rotate(${d.deg})">` +
        `<rect x="${(-d.w / 2).toFixed(1)}" y="${(-d.h / 2).toFixed(1)}" width="${d.w}" height="${d.h}" fill="#5c7184" stroke="#9ab0c4" stroke-width="0.75"/>` +
        `</g>`,
    )
    .join('');

  const dormCorrs = DORM_CORRIDORS.map(
    (c) => `<polygon points="${ptsStr(c.poly)}" fill="#8292a0" stroke="#a9bac7" stroke-width="0.6"/>`,
  ).join('');

  const canteenAndN1 = `
    <g transform="translate(${CANTEEN_BLDG.cx},${CANTEEN_BLDG.cy}) rotate(${CANTEEN_BLDG.deg})">
      <rect x="${(-CANTEEN_BLDG.w / 2).toFixed(1)}" y="${(-CANTEEN_BLDG.h / 2).toFixed(1)}" width="${CANTEEN_BLDG.w}" height="${CANTEEN_BLDG.h}" rx="1.6" fill="#9fb4c7" stroke="#d5e2ed" stroke-width="0.85"/>
      <line x1="${(-CANTEEN_BLDG.w / 2 + 5).toFixed(1)}" y1="${(CANTEEN_BLDG.h / 2 - 3).toFixed(1)}" x2="${(CANTEEN_BLDG.w / 2 - 5).toFixed(1)}" y2="${(CANTEEN_BLDG.h / 2 - 3).toFixed(1)}" stroke="#3f6e94" stroke-width="1.4"/>
    </g>
    <g transform="translate(${N1_BLDG.cx},${N1_BLDG.cy}) rotate(${N1_BLDG.deg})">
      <rect x="${(-N1_BLDG.w / 2).toFixed(1)}" y="${(-N1_BLDG.h / 2).toFixed(1)}" width="${N1_BLDG.w}" height="${N1_BLDG.h}" fill="#4d6073" stroke="#8aa1b8" stroke-width="0.75"/>
      <rect x="${(-N1_BLDG.w / 2 + 3).toFixed(1)}" y="${(-N1_BLDG.h / 2 + 3).toFixed(1)}" width="${N1_BLDG.w - 6}" height="${N1_BLDG.h - 6}" fill="#244666" stroke="#648db3" stroke-width="0.5"/>
    </g>
  `;

  const adminMarkup = `
    <polygon points="${ptsStr(ADMIN_OFFICE.poly)}" fill="#b6b0a2" stroke="#dcd6c7" stroke-width="0.8"/>
    <polygon points="${ptsStr(BINGGONG_BLDG.poly)}" fill="#a7a090" stroke="#d7d0c0" stroke-width="0.8"/>
  `;

  const m1o = MAIN_COMPLEX.m1Oval;
  const m1r = MAIN_COMPLEX.m1Rotunda;
  const a1o = MAIN_COMPLEX.a1Oval;
  const curvedMarkup = `
    <polygon points="${ptsStr(SW_CORNER_BLDG.poly)}" fill="#d5cfc1" stroke="#f0eadc" stroke-width="0.8"/>
    <ellipse cx="${SW_CORNER_BLDG.domeCenter[0]}" cy="${SW_CORNER_BLDG.domeCenter[1]}" rx="6.5" ry="5.0" fill="#ebe6da" stroke="#ffffff" stroke-width="0.5"/>
    <polygon points="${ptsStr(MAIN_COMPLEX.a1Wing)}" fill="#cfc8ba" stroke="#eee8da" stroke-width="0.8"/>
    <g transform="translate(${a1o.cx},${a1o.cy}) rotate(${a1o.deg})">
      <ellipse cx="0" cy="0" rx="${a1o.rx}" ry="${a1o.ry}" fill="#dcd6c8" stroke="#f2ece0" stroke-width="0.85"/>
    </g>
    <polygon points="${ptsStr(MAIN_COMPLEX.libraryWing)}" fill="#d4cec0" stroke="#f0eadc" stroke-width="0.75"/>
    <polygon points="${ptsStr(MAIN_COMPLEX.m1EastWing)}" fill="#c5bfb0" stroke="#e7e1d4" stroke-width="0.75"/>
    <circle cx="${m1r.cx}" cy="${m1r.cy}" r="${m1r.rx}" fill="#cfc9bb" stroke="#ece6d8" stroke-width="0.8"/>
    <circle cx="${m1r.cx}" cy="${m1r.cy}" r="${m1r.innerR}" fill="#44624c" stroke="#7ea085" stroke-width="0.5"/>
    <polygon points="${ptsStr(MAIN_COMPLEX.m1SeAnnex)}" fill="#cfc9bc" stroke="#ede7da" stroke-width="0.75"/>
    <g transform="translate(${m1o.cx},${m1o.cy}) rotate(${m1o.deg})">
      <ellipse cx="0" cy="0" rx="${m1o.rx}" ry="${m1o.ry}" fill="#e2dcd0" stroke="#f7f2e7" stroke-width="0.95"/>
      <ellipse cx="0" cy="0" rx="${(m1o.rx - 3.6).toFixed(1)}" ry="${(m1o.ry - 3.2).toFixed(1)}" fill="#9ba9b2" stroke="#c7d2d9" stroke-width="0.5"/>
    </g>
  `;

  const pergolaMarkup = PERGOLA_SEGMENTS.map(
    (seg) =>
      `<line x1="${seg.a[0]}" y1="${seg.a[1]}" x2="${seg.b[0]}" y2="${seg.b[1]}" stroke="#8f6c4c" stroke-width="${seg.width.toFixed(1)}" stroke-linecap="round"/>` +
      `<line x1="${seg.a[0]}" y1="${seg.a[1]}" x2="${seg.b[0]}" y2="${seg.b[1]}" stroke="#c2b29b" stroke-width="1.5" stroke-dasharray="1.6,1.2"/>`,
  ).join('');

  const zp = WATER_FEATURES.zhixiuPavilion;
  const yq = WATER_FEATURES.yongquanPond;
  const waterMarkup = `
    <path d="${smoothClosedPath(WATER_FEATURES.pondCreek)}" fill="#3e82a8" stroke="#7cb7d6" stroke-width="0.75"/>
    <path d="${smoothClosedPath(WATER_FEATURES.pondMain)}" fill="#468eb8" stroke="#85c1e0" stroke-width="0.9"/>
    <circle cx="${yq.rockery[0]}" cy="${yq.rockery[1]}" r="2.1" fill="#77746d" stroke="#b0aba0" stroke-width="0.45"/>
    <circle cx="${yq.stoneTablet[0]}" cy="${yq.stoneTablet[1]}" r="1.4" fill="#9c483c" stroke="#eee0c8" stroke-width="0.4"/>
    <polyline points="${ptsStr(WATER_FEATURES.zWalkway)}" fill="none" stroke="#bcb7ac" stroke-width="2.5" stroke-linecap="square" stroke-linejoin="miter"/>
    <polygon points="${ptsStr(WATER_FEATURES.archBridge)}" fill="#dfd6c3" stroke="#6d6556" stroke-width="0.7"/>
    <polygon points="${ptsStr(WATER_FEATURES.stoneScreen)}" fill="#d7d0c2" stroke="#f6f1e4" stroke-width="0.6"/>
    <circle cx="${zp.cx}" cy="${zp.cy}" r="${zp.radius}" fill="#a44233" stroke="#f2dec0" stroke-width="0.65"/>
  `;

  const shedsMarkup = CAMPUS_SHEDS.map(
    (sh) => `<polygon points="${ptsStr(sh.poly)}" fill="#7f8c94" fill-opacity="0.45" stroke="#a6b3bc" stroke-width="0.4"/>`,
  ).join('');

  const gatesMarkup = CAMPUS_GATES.map(
    (gt) =>
      `<g transform="translate(${gt.pos[0]},${gt.pos[1]}) rotate(${gt.deg})">` +
      `<rect x="${(-gt.w / 2).toFixed(1)}" y="${(-gt.h / 2).toFixed(1)}" width="${gt.w}" height="${gt.h}" rx="1.2" fill="#c74b38" stroke="#f7d5cb" stroke-width="0.8"/>` +
      `</g>`,
  ).join('');

  return `
    <defs>
      <radialGradient id="${prefix}-fov" cx="50%" cy="100%" r="100%">
        <stop offset="0%" stop-color="#ffe49e" stop-opacity="0.58"/>
        <stop offset="100%" stop-color="#ffe49e" stop-opacity="0.0"/>
      </radialGradient>
    </defs>
    <rect x="-120" y="-120" width="${CAMPUS_MAP.width + 240}" height="${CAMPUS_MAP.height + 240}" fill="#1b232a"/>
    ${outerRoads}
    <polygon points="${ptsStr(CAMPUS_PERIMETER)}" fill="#2b3d35" stroke="#8da095" stroke-width="1.35" stroke-linejoin="round"/>
    ${internalRoads}
    ${plazas}
    ${trackMarkup}
    ${courtsMarkup}
    ${shedsMarkup}
    ${waterMarkup}
    ${teachingCorrs}
    ${teachingMarkup}
    ${dormCorrs}
    ${dormMarkup}
    ${canteenAndN1}
    ${adminMarkup}
    ${curvedMarkup}
    ${pergolaMarkup}
    ${gatesMarkup}
    ${prefix === 'full' ? FULL_MAP_LABELS : ''}
  `;
}

const FULL_MAP_LABELS = `
    <g class="weg-road-labels" pointer-events="none">
      <text x="24" y="290" transform="rotate(-90 24 290)" text-anchor="middle" font-size="11" fill="#b4bec7" letter-spacing="3">临 城 南 路</text>
      <text x="150" y="25" text-anchor="middle" font-size="11" fill="#b4bec7" letter-spacing="3">翰 林 路</text>
      <text x="215" y="523" text-anchor="middle" font-size="11" fill="#b4bec7" letter-spacing="3">芙 蓉 大 道 (S219)</text>
      <text x="382" y="325" transform="rotate(79 382 325)" text-anchor="middle" font-size="10" fill="#a2aeb8" letter-spacing="2">校东道路</text>
    </g>
    <g class="weg-map-compass" transform="translate(394, 42)" pointer-events="none">
      <circle r="16" fill="rgba(16,22,28,0.72)" stroke="rgba(255,248,230,0.28)" stroke-width="1"/>
      <path d="M 0,-11 L 4,2 L 0,-1 L -4,2 Z" fill="#f5cf84"/>
      <text x="0" y="12" text-anchor="middle" font-size="9" font-weight="700" fill="#fff5df">N</text>
    </g>
    <g class="weg-map-scale" transform="translate(335, 538)" pointer-events="none">
      <line x1="0" y1="0" x2="80" y2="0" stroke="#e4dfd0" stroke-width="1.6"/>
      <line x1="0" y1="-3" x2="0" y2="3" stroke="#e4dfd0" stroke-width="1.4"/>
      <line x1="80" y1="-3" x2="80" y2="3" stroke="#e4dfd0" stroke-width="1.4"/>
      <text x="40" y="-5" text-anchor="middle" font-size="8.5" fill="#e4dfd0">80 m</text>
    </g>
`;
