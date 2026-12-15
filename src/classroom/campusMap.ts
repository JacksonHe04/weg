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
} from './campusPlan';
import { CAMPUS_LANDMARKS, nearestLandmark, type CampusLandmark, type LandmarkCategory } from './landmarks';

const SVG_NS = 'http://www.w3.org/2000/svg';
const PUBG_VIEW_SPAN_M = 138; // Fixed 138m x 138m 1:1 local radar window (no zoom UI)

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
export function buildCampusMapLayersMarkup(prefix: string): string {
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
  `;
}

function createPlayerMarkerSvg(prefix: string, coneLen: number, dotR: number): SVGGElement {
  const g = document.createElementNS(SVG_NS, 'g');
  g.setAttribute('class', 'campus-player-marker');

  // Vision cone pointing North (-Y) at rotation 0
  const halfW = coneLen * 0.56;
  const cone = document.createElementNS(SVG_NS, 'path');
  cone.setAttribute('d', `M 0,0 L ${-halfW.toFixed(1)},${-coneLen.toFixed(1)} A ${coneLen.toFixed(1)},${coneLen.toFixed(1)} 0 0,1 ${halfW.toFixed(1)},${-coneLen.toFixed(1)} Z`);
  cone.setAttribute('fill', `url(#${prefix}-fov)`);
  g.append(cone);

  const ring = document.createElementNS(SVG_NS, 'circle');
  ring.setAttribute('r', (dotR * 1.55).toFixed(1));
  ring.setAttribute('fill', 'rgba(255, 224, 150, 0.25)');
  g.append(ring);

  const arrow = document.createElementNS(SVG_NS, 'path');
  const tip = dotR * 1.5;
  const wing = dotR * 0.95;
  const back = dotR * 0.55;
  arrow.setAttribute('d', `M 0,${-tip.toFixed(1)} L ${wing.toFixed(1)},${wing.toFixed(1)} L 0,${back.toFixed(1)} L ${-wing.toFixed(1)},${wing.toFixed(1)} Z`);
  arrow.setAttribute('fill', '#ffe29a');
  arrow.setAttribute('stroke', '#171d22');
  arrow.setAttribute('stroke-width', (dotR * 0.28).toFixed(2));
  g.append(arrow);

  return g;
}

const CATEGORY_COLOR: Record<LandmarkCategory, string> = {
  teaching: '#f08a5d',
  axis: '#64c2e8',
  sports: '#72cf82',
  life: '#e5be6d',
  gate: '#eb6c60',
};

const CATEGORY_LABEL: Record<LandmarkCategory, string> = {
  teaching: '教学区',
  axis: '中轴水景',
  sports: '运动区',
  life: '生活办公',
  gate: '校门',
};

export interface CampusMapOptions {
  minimapMount: HTMLElement;
  modalMount: HTMLElement;
  onTeleport: (landmark: CampusLandmark) => void;
  onToggleModal?: (open: boolean) => void;
}

export interface CampusMapController {
  updatePlayer: (e: number, v: number, headingRad: number) => void;
  updateClockText: (formatted: string, phase: string) => void;
  openModal: () => void;
  closeModal: () => void;
  isModalOpen: () => boolean;
  setVisible: (visible: boolean) => void;
  dispose: () => void;
}

export function createCampusMapUI(options: CampusMapOptions): CampusMapController {
  const { minimapMount, modalMount, onTeleport, onToggleModal } = options;

  // --- 1. Top-left 1:1 PUBG Minimap ---
  const miniBtn = document.createElement('button');
  miniBtn.type = 'button';
  miniBtn.className = 'weg-minimap';
  miniBtn.setAttribute('aria-label', '打开青阳中学全校地图与传送');
  miniBtn.title = '青阳中学小地图 · 点击展开全图传送';

  const miniSvg = document.createElementNS(SVG_NS, 'svg');
  miniSvg.setAttribute('class', 'weg-minimap-svg');
  miniSvg.setAttribute('viewBox', `83 340 ${PUBG_VIEW_SPAN_M} ${PUBG_VIEW_SPAN_M}`);
  miniSvg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  miniSvg.innerHTML = buildCampusMapLayersMarkup('mini');
  const miniMarker = createPlayerMarkerSvg('mini', 24, 3.6);
  miniSvg.append(miniMarker);

  const northBadge = document.createElement('span');
  northBadge.className = 'weg-minimap-north';
  northBadge.textContent = 'N';

  const locBadge = document.createElement('span');
  locBadge.className = 'weg-minimap-loc';
  locBadge.textContent = '602 教室';

  const expandHint = document.createElement('span');
  expandHint.className = 'weg-minimap-expand';
  expandHint.textContent = '全图';

  miniBtn.append(miniSvg, northBadge, locBadge, expandHint);
  minimapMount.replaceChildren(miniBtn);

  // --- 2. GTA-Style Centered Full-Campus Map Modal ---
  const backdrop = document.createElement('div');
  backdrop.className = 'weg-map-modal';
  backdrop.hidden = true;
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', '安徽省青阳中学全校地图');

  const panel = document.createElement('div');
  panel.className = 'weg-map-panel';

  const topbar = document.createElement('div');
  topbar.className = 'weg-map-topbar';
  topbar.innerHTML = `
    <div class="weg-map-title-group">
      <strong>安徽省青阳中学 · 校园全景地图</strong>
      <span class="weg-map-sub">点击任意地标即可瞬移前往 · 435m × 550m</span>
    </div>
    <div class="weg-map-meta">
      <span class="weg-map-time">--:--</span>
      <button type="button" class="weg-map-close" aria-label="关闭全校地图">×</button>
    </div>
  `;
  const modalTimeEl = topbar.querySelector<HTMLElement>('.weg-map-time')!;
  const closeBtn = topbar.querySelector<HTMLButtonElement>('.weg-map-close')!;

  const body = document.createElement('div');
  body.className = 'weg-map-body';

  const canvasWrap = document.createElement('div');
  canvasWrap.className = 'weg-map-canvas';

  const fullSvg = document.createElementNS(SVG_NS, 'svg');
  fullSvg.setAttribute('class', 'weg-fullmap-svg');
  fullSvg.setAttribute('viewBox', `0 0 ${CAMPUS_MAP.width} ${CAMPUS_MAP.height}`);
  fullSvg.innerHTML =
    buildCampusMapLayersMarkup('full') +
    `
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

  const fullMarker = createPlayerMarkerSvg('full', 26, 4.8);
  fullSvg.append(fullMarker);

  // Interactive landmark pins directly on the full SVG map
  const pinsLayer = document.createElementNS(SVG_NS, 'g');
  pinsLayer.setAttribute('class', 'weg-map-pins');
  const pinMap = new Map<string, SVGGElement>();
  const listBtnMap = new Map<string, HTMLButtonElement>();

  const tooltip = document.createElement('div');
  tooltip.className = 'weg-map-tooltip';
  tooltip.textContent = '悬停查看地标说明 · 点击任意地标传送';

  const setHovered = (id: string | null) => {
    for (const [k, el] of pinMap) el.classList.toggle('active', k === id);
    for (const [k, btn] of listBtnMap) btn.classList.toggle('active', k === id);
    if (!id) {
      tooltip.textContent = '悬停查看地标说明 · 点击任意地标传送';
      return;
    }
    const lm = CAMPUS_LANDMARKS.find((l) => l.id === id);
    if (lm) tooltip.textContent = `${lm.name} — ${lm.description}`;
  };

  const selectLandmark = (lm: CampusLandmark) => {
    closeModal();
    onTeleport(lm);
  };

  for (const lm of CAMPUS_LANDMARKS) {
    const [mx, my] = lm.mapPos;
    const color = CATEGORY_COLOR[lm.category];
    const pin = document.createElementNS(SVG_NS, 'g');
    pin.setAttribute('class', 'weg-map-pin');
    pin.setAttribute('data-landmark', lm.id);
    pin.setAttribute('transform', `translate(${mx.toFixed(1)},${my.toFixed(1)})`);
    pin.setAttribute('role', 'button');
    pin.setAttribute('tabindex', '0');
    pin.setAttribute('aria-label', `前往 ${lm.name}`);

    const hit = document.createElementNS(SVG_NS, 'circle');
    hit.setAttribute('class', 'pin-hit');
    hit.setAttribute('r', '14');
    hit.setAttribute('fill', 'transparent');
    hit.setAttribute('stroke', 'none');
    pin.append(hit);

    const halo = document.createElementNS(SVG_NS, 'circle');
    halo.setAttribute('class', 'pin-halo');
    halo.setAttribute('r', '8.2');
    halo.setAttribute('fill', color);
    halo.setAttribute('fill-opacity', '0.26');
    pin.append(halo);

    const dot = document.createElementNS(SVG_NS, 'circle');
    dot.setAttribute('class', 'pin-dot');
    dot.setAttribute('r', '4.3');
    dot.setAttribute('fill', color);
    dot.setAttribute('stroke', '#fffdf5');
    dot.setAttribute('stroke-width', '1.3');
    pin.append(dot);

    // Compact readable pill label
    const charW = [...lm.shortName].reduce((sum, ch) => sum + (ch.charCodeAt(0) > 127 ? 9.4 : 5.4), 0);
    const pillW = charW + 10;
    const pillH = 14;
    const rect = document.createElementNS(SVG_NS, 'rect');
    rect.setAttribute('x', (-pillW / 2).toFixed(1));
    rect.setAttribute('y', '-22');
    rect.setAttribute('width', pillW.toFixed(1));
    rect.setAttribute('height', String(pillH));
    rect.setAttribute('rx', '3.5');
    rect.setAttribute('class', 'pin-label-bg');
    pin.append(rect);

    const txt = document.createElementNS(SVG_NS, 'text');
    txt.setAttribute('x', '0');
    txt.setAttribute('y', '-12');
    txt.setAttribute('text-anchor', 'middle');
    txt.setAttribute('class', 'pin-label-text');
    txt.textContent = lm.shortName;
    pin.append(txt);

    pin.addEventListener('pointerenter', () => setHovered(lm.id));
    pin.addEventListener('pointerleave', () => setHovered(null));
    pin.addEventListener('click', (e) => {
      e.stopPropagation();
      selectLandmark(lm);
    });
    pin.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectLandmark(lm);
      }
    });

    pinsLayer.append(pin);
    pinMap.set(lm.id, pin);
  }
  fullSvg.append(pinsLayer);
  canvasWrap.append(fullSvg, tooltip);

  // Quick-jump landmark sidebar (compact & easy to tap on mobile too)
  const sidebar = document.createElement('aside');
  sidebar.className = 'weg-map-sidebar';
  const sideTitle = document.createElement('div');
  sideTitle.className = 'weg-map-sidebar-title';
  sideTitle.textContent = '校园地标传送';
  const list = document.createElement('div');
  list.className = 'weg-map-list';

  for (const lm of CAMPUS_LANDMARKS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'weg-map-item';
    btn.dataset.landmark = lm.id;
    btn.innerHTML =
      `<span class="weg-map-item-dot" style="background:${CATEGORY_COLOR[lm.category]}"></span>` +
      `<span class="weg-map-item-copy"><strong>${lm.shortName}</strong><small>${CATEGORY_LABEL[lm.category]}</small></span>`;
    btn.addEventListener('pointerenter', () => setHovered(lm.id));
    btn.addEventListener('pointerleave', () => setHovered(null));
    btn.addEventListener('click', () => selectLandmark(lm));
    list.append(btn);
    listBtnMap.set(lm.id, btn);
  }
  sidebar.append(sideTitle, list);

  body.append(canvasWrap, sidebar);
  panel.append(topbar, body);
  backdrop.append(panel);
  modalMount.replaceChildren(backdrop);

  let modalOpen = false;
  let lastE = 152;
  let lastV = 410;
  let lastHeading = 0;

  const syncMarkers = () => {
    const deg = (lastHeading * 180) / Math.PI;
    const half = PUBG_VIEW_SPAN_M * 0.5;
    miniSvg.setAttribute(
      'viewBox',
      `${(lastE - half).toFixed(1)} ${(lastV - half).toFixed(1)} ${PUBG_VIEW_SPAN_M} ${PUBG_VIEW_SPAN_M}`,
    );
    miniMarker.setAttribute('transform', `translate(${lastE.toFixed(1)},${lastV.toFixed(1)}) rotate(${deg.toFixed(1)})`);
    fullMarker.setAttribute('transform', `translate(${lastE.toFixed(1)},${lastV.toFixed(1)}) rotate(${deg.toFixed(1)})`);
    const near = nearestLandmark(lastE, lastV);
    if (locBadge.textContent !== near.shortName) locBadge.textContent = near.shortName;
  };

  const openModal = () => {
    if (modalOpen) return;
    modalOpen = true;
    backdrop.hidden = false;
    syncMarkers();
    setHovered(null);
    onToggleModal?.(true);
    closeBtn.focus({ preventScroll: true });
  };

  const closeModal = () => {
    if (!modalOpen) return;
    modalOpen = false;
    backdrop.hidden = true;
    onToggleModal?.(false);
  };

  miniBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openModal();
  });
  closeBtn.addEventListener('click', () => closeModal());
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModal();
  });

  const onKeyDown = (e: KeyboardEvent) => {
    if (modalOpen && e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeModal();
    }
  };
  window.addEventListener('keydown', onKeyDown, true);

  syncMarkers();

  return {
    updatePlayer(e: number, v: number, headingRad: number) {
      if (Math.abs(e - lastE) < 0.08 && Math.abs(v - lastV) < 0.08 && Math.abs(headingRad - lastHeading) < 0.015) {
        return;
      }
      lastE = e;
      lastV = v;
      lastHeading = headingRad;
      syncMarkers();
    },
    updateClockText(formatted: string, phase: string) {
      const text = `${formatted} · ${phase}`;
      if (modalTimeEl.textContent !== text) modalTimeEl.textContent = text;
    },
    openModal,
    closeModal,
    isModalOpen: () => modalOpen,
    setVisible(visible: boolean) {
      miniBtn.hidden = !visible;
      if (!visible) closeModal();
    },
    dispose() {
      window.removeEventListener('keydown', onKeyDown, true);
      minimapMount.replaceChildren();
      modalMount.replaceChildren();
    },
  };
}
