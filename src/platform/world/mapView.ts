import type { MapLandmark, MapOptions, MapView } from './map.ts'

const SVG_NS = 'http://www.w3.org/2000/svg';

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

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

export interface MapMounts {
  minimapMount: HTMLElement
  modalMount: HTMLElement
}

export function createMapView(mounts: MapMounts, options: MapOptions): MapView {
  const { minimapMount, modalMount } = mounts;
  const { model, onTeleport, onToggleModal } = options;
  const lifetime = new AbortController();
  const { signal } = lifetime;
  // --- 1. Top-left 1:1 PUBG Minimap ---
  const miniBtn = document.createElement('button');
  miniBtn.type = 'button';
  miniBtn.className = 'weg-minimap';
  miniBtn.setAttribute('aria-label', model.openLabel);
  miniBtn.title = model.hint;

  const miniSvg = document.createElementNS(SVG_NS, 'svg');
  miniSvg.setAttribute('class', 'weg-minimap-svg');
  miniSvg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  model.paint(miniSvg, 'mini');
  const miniMarker = createPlayerMarkerSvg('mini', 24, 3.6);
  miniSvg.append(miniMarker);

  const northBadge = document.createElement('span');
  northBadge.className = 'weg-minimap-north';
  northBadge.textContent = 'N';

  const locBadge = document.createElement('span');
  locBadge.className = 'weg-minimap-loc';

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
  backdrop.setAttribute('aria-label', model.dialogLabel);

  const panel = document.createElement('div');
  panel.className = 'weg-map-panel';

  const topbar = element('div', 'weg-map-topbar');
  const title = element('div', 'weg-map-title-group');
  const subtitle = `点击任意地标即可瞬移前往 · ${model.width}m × ${model.height}m`;
  title.append(element('strong', '', model.title), element('span', 'weg-map-sub', subtitle));
  const meta = element('div', 'weg-map-meta');
  const modalTimeEl = element('span', 'weg-map-time', '--:--');
  const closeBtn = element('button', 'weg-map-close', '×');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', model.closeLabel);
  meta.append(modalTimeEl, closeBtn);
  topbar.append(title, meta);

  const body = document.createElement('div');
  body.className = 'weg-map-body';

  const canvasWrap = document.createElement('div');
  canvasWrap.className = 'weg-map-canvas';

  const fullSvg = document.createElementNS(SVG_NS, 'svg');
  fullSvg.setAttribute('class', 'weg-fullmap-svg');
  fullSvg.setAttribute('viewBox', `0 0 ${model.width} ${model.height}`);
  model.paint(fullSvg, 'full');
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
    const lm = model.landmarks.find((l) => l.id === id);
    if (lm) tooltip.textContent = `${lm.name} — ${lm.description}`;
  };

  const selectLandmark = (lm: MapLandmark) => {
    if (!modalOpen || signal.aborted) return;
    closeModal();
    onTeleport(lm);
  };

  for (const lm of model.landmarks) {
    const [mx, my] = lm.mapPos;
    const color = lm.color;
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

    pin.addEventListener('pointerenter', () => setHovered(lm.id), { signal });
    pin.addEventListener('pointerleave', () => setHovered(null), { signal });
    pin.addEventListener('click', (e) => {
      e.stopPropagation();
      selectLandmark(lm);
    }, { signal });
    pin.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (!e.repeat) selectLandmark(lm);
      }
    }, { signal });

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
  sideTitle.textContent = model.listTitle;
  const list = document.createElement('div');
  list.className = 'weg-map-list';

  for (const lm of model.landmarks) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'weg-map-item';
    btn.dataset.landmark = lm.id;
    const dot = element('span', 'weg-map-item-dot');
    dot.style.background = lm.color;
    const copy = element('span', 'weg-map-item-copy');
    copy.append(element('strong', '', lm.shortName), element('small', '', lm.categoryLabel));
    btn.append(dot, copy);
    btn.addEventListener('pointerenter', () => setHovered(lm.id), { signal });
    btn.addEventListener('pointerleave', () => setHovered(null), { signal });
    btn.addEventListener('click', () => selectLandmark(lm), { signal });
    list.append(btn);
    listBtnMap.set(lm.id, btn);
  }
  sidebar.append(sideTitle, list);

  body.append(canvasWrap, sidebar);
  panel.append(topbar, body);
  backdrop.append(panel);
  modalMount.replaceChildren(backdrop);

  let modalOpen = false;
  let [lastE, lastV] = model.landmarks[0]?.mapPos ?? [model.width / 2, model.height / 2];
  let lastHeading = 0;

  const syncMarkers = () => {
    const deg = (lastHeading * 180) / Math.PI;
    const half = model.span * 0.5;
    miniSvg.setAttribute(
      'viewBox',
      `${(lastE - half).toFixed(1)} ${(lastV - half).toFixed(1)} ${model.span} ${model.span}`,
    );
    const transform = `translate(${lastE.toFixed(1)},${lastV.toFixed(1)}) rotate(${deg.toFixed(1)})`;
    miniMarker.setAttribute('transform', transform);
    if (modalOpen) fullMarker.setAttribute('transform', transform);
    const near = model.nearestLabel(lastE, lastV);
    if (locBadge.textContent !== near) locBadge.textContent = near;
  };

  const openModal = () => {
    if (modalOpen || miniBtn.hidden || signal.aborted) return;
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
    if (!signal.aborted && !miniBtn.hidden) miniBtn.focus({ preventScroll: true });
    onToggleModal?.(false);
  };

  miniBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openModal();
  }, { signal });
  closeBtn.addEventListener('click', closeModal, { signal });
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModal();
  }, { signal });

  const onKeyDown = (e: KeyboardEvent) => {
    if (!modalOpen || e.isComposing) return;
    if (e.key === 'Tab') {
      const last = list.lastElementChild as HTMLButtonElement | null;
      const target = e.shiftKey ? last : closeBtn;
      if (target && document.activeElement === (e.shiftKey ? closeBtn : last)) {
        e.preventDefault();
        target.focus();
      }
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeModal();
    }
  };
  window.addEventListener('keydown', onKeyDown, { capture: true, signal });

  syncMarkers();

  return {
    updatePlayer(e: number, v: number, headingRad: number) {
      if (signal.aborted || !Number.isFinite(e + v + headingRad)) return;
      if (Math.abs(e - lastE) < 0.08 && Math.abs(v - lastV) < 0.08 && Math.abs(headingRad - lastHeading) < 0.015) {
        return;
      }
      lastE = e;
      lastV = v;
      lastHeading = headingRad;
      syncMarkers();
    },
    updateClockText(formatted: string, phase: string) {
      if (signal.aborted) return;
      const text = `${formatted} · ${phase}`;
      if (modalTimeEl.textContent !== text) modalTimeEl.textContent = text;
    },
    openModal,
    closeModal,
    isModalOpen: () => modalOpen,
    setVisible(visible: boolean) {
      if (signal.aborted || miniBtn.hidden === !visible) return;
      miniBtn.hidden = !visible;
      if (!visible) closeModal();
    },
    dispose() {
      if (signal.aborted) return;
      lifetime.abort();
      closeModal();
      // A stale owner must not clear the next world's children.
      miniBtn.remove();
      backdrop.remove();
    },
  };
}
