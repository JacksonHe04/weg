import { buildCampusMapLayersMarkup } from '../worlds/school/campus/mapLayers.ts';
import { CAMPUS_MAP } from './campusPlan';
import { CAMPUS_LANDMARKS, nearestLandmark, type CampusLandmark, type LandmarkCategory } from './landmarks';

const SVG_NS = 'http://www.w3.org/2000/svg';
const PUBG_VIEW_SPAN_M = 138; // Fixed 138m x 138m 1:1 local radar window (no zoom UI)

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
  fullSvg.innerHTML = buildCampusMapLayersMarkup('full');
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
