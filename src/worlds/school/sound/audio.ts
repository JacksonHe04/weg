import { CampusBgmDirector, type BgmStateSnapshot, type BgmTrackId } from './bgm';
import { CEILING_FANS, ROOM } from '../../../classroom/constants';
import { seededRandom } from '../../../classroom/parts';
import { grade, unlocate } from '../../../classroom/site';

export type StepSurface = 'tile' | 'stair' | 'grass' | 'asphalt' | 'water';

export interface SwimStateEventDetail {
  swimming?: boolean;
  moving?: boolean;
  entered?: boolean;
  exited?: boolean;
  speed?: number;
}

let activeAudioInstance: ClassroomAudio | null = null;

export function getActiveClassroomAudio(): ClassroomAudio | null {
  return activeAudioInstance;
}

/**
 * Pure Web Audio procedural campus soundscape + spatial SFX + integrated BGM director.
 * Strictly separates sfxBus and musicBus under a shared unlocked AudioContext,
 * distinguishes surface footsteps, supports swim-state events, school bells,
 * electric retractable gate motors, memory chimes, and ending quietness.
 */
export class ClassroomAudio {
  private ctx?: AudioContext;
  private master?: GainNode;
  private sfxBus?: GainNode;
  private noiseBuf?: AudioBuffer;
  private fanBus?: GainNode;
  private fanWhooshGain?: GainNode;
  private fanFilter?: BiquadFilterNode;
  private breezeBus?: GainNode;
  private rainBus?: GainNode;
  private rainFilter?: BiquadFilterNode;

  private readonly bgm = new CampusBgmDirector();
  private nextBirdAt = 0;
  private nextThunderAt = 0;
  private nextSwimStrokeAt = 0;
  private lastBellAt = -Infinity;
  private fanPower = 1;
  private endingQuiet = 0;
  private muted = false;
  private started = false;

  private lastPlayerX = 0;
  private lastPlayerZ = 0;
  private lastPlayerY = 0;
  private lastOutside = false;

  private isSwimming = false;
  private isSwimMoving = false;
  private swimListener?: (e: Event) => void;

  constructor() {
    activeAudioInstance = this;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  get isPlaying(): boolean {
    return this.ctx?.state === 'running';
  }

  setPlayerAltitude(y: number): void {
    this.lastPlayerY = y;
  }

  start(context?: AudioContext): void {
    activeAudioInstance = this;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!context && !AudioCtx) return;

    const ctx = (this.ctx = context ?? new AudioCtx());
    this.started = true;

    const master = (this.master = ctx.createGain());
    master.gain.value = this.muted ? 0 : 0.30;
    master.connect(ctx.destination);

    const sfxBus = (this.sfxBus = ctx.createGain());
    sfxBus.gain.value = 1;
    sfxBus.connect(master);

    // Attach independent BGM director onto the unlocked context (parallel to sfxBus under master)
    this.bgm.setMuted(this.muted);
    this.bgm.attach(ctx, master);

    // 4-second seamless white noise buffer
    const len = ctx.sampleRate * 4;
    const buf = (this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate));
    const ch = buf.getChannelData(0);
    const rng = seededRandom(60299);
    for (let i = 0; i < len; i++) ch[i] = rng() * 2 - 1;

    // --- 1. Overhead Ceiling Fans (gentle motor hum + rotating blade air whoosh) ---
    const fanBus = (this.fanBus = ctx.createGain());
    fanBus.gain.value = 0.72;
    fanBus.connect(sfxBus);

    for (const [freq, amp] of [
      [50.2, 0.018],
      [100.4, 0.012],
      [150.1, 0.004],
    ] as const) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = amp;
      osc.connect(g).connect(fanBus);
      osc.start();
    }

    const fanNoise = ctx.createBufferSource();
    fanNoise.buffer = buf;
    fanNoise.loop = true;
    const fanFilter = (this.fanFilter = ctx.createBiquadFilter());
    fanFilter.type = 'bandpass';
    fanFilter.frequency.value = 185;
    fanFilter.Q.value = 1.4;
    const fanWhoosh = (this.fanWhooshGain = ctx.createGain());
    fanWhoosh.gain.value = 0.09;
    fanNoise.connect(fanFilter).connect(fanWhoosh).connect(fanBus);
    fanNoise.start();

    // --- 2. Outdoor Campus Afternoon Breeze ---
    const breezeBus = (this.breezeBus = ctx.createGain());
    breezeBus.gain.value = 0.45;
    breezeBus.connect(sfxBus);

    const addWindLayer = (freq: number, q: number, vol: number, lfoRate: number, lfoDepth: number) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = freq;
      bp.Q.value = q;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = lfoRate;
      const lfoAmp = ctx.createGain();
      lfoAmp.gain.value = lfoDepth;
      lfo.connect(lfoAmp).connect(bp.frequency);
      lfo.start();
      const g = ctx.createGain();
      g.gain.value = vol;
      src.connect(bp).connect(g).connect(breezeBus);
      src.start(0, lfoRate * 11);
    };

    addWindLayer(240, 1.1, 0.065, 0.11, 55);
    addWindLayer(980, 1.5, 0.022, 0.19, 190);
    addWindLayer(3400, 1.8, 0.008, 0.27, 480);

    // --- 3. Storm Rain & Distant Thunder Layer ---
    const rainBus = (this.rainBus = ctx.createGain());
    rainBus.gain.value = 0;
    rainBus.connect(sfxBus);

    const rainFilter = (this.rainFilter = ctx.createBiquadFilter());
    rainFilter.type = 'lowpass';
    rainFilter.frequency.value = 2600;
    rainFilter.connect(rainBus);

    for (const [freq, q, vol, offset] of [
      [520, 0.55, 0.28, 0.1],
      [1650, 0.7, 0.24, 1.3],
      [4200, 0.9, 0.14, 2.7],
    ] as const) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = freq;
      bp.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = vol;
      src.connect(bp).connect(g).connect(rainFilter);
      src.start(0, offset);
    }

    this.nextBirdAt = ctx.currentTime + 2.4;
    this.nextThunderAt = ctx.currentTime + 4.5;

    // --- 4. Listen for S2 swim-state CustomEvent ---
    if (!this.swimListener) {
      this.swimListener = (ev: Event) => {
        const detail = (ev as CustomEvent<SwimStateEventDetail>).detail ?? {};
        const nextSwim = Boolean(detail.swimming);
        const nextMove = Boolean(detail.moving || (typeof detail.speed === 'number' && detail.speed > 0.15));
        if (detail.entered || (nextSwim && !this.isSwimming)) {
          this.playWaterSplash(1.0);
        } else if (detail.exited || (!nextSwim && this.isSwimming)) {
          this.playWaterSplash(0.55);
        }
        this.isSwimming = nextSwim;
        this.isSwimMoving = nextMove;
      };
      window.addEventListener('weg:swim-state', this.swimListener);
    }
  }

  setFanPower(on: boolean): void {
    this.fanPower = on ? 1 : 0;
    if (this.fanBus && this.ctx && !on) {
      this.fanBus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.25);
    }
  }

  setEndingQuiet(blend: number): void {
    this.endingQuiet = Math.max(0, Math.min(1, blend));
  }

  setBgmCue(trackId: BgmTrackId, fadeMs = 2200): void {
    this.bgm.crossfadeTo(trackId, fadeMs);
  }

  setBgmEnabled(enabled: boolean): void {
    this.bgm.setEnabled(enabled);
  }

  setBgmVolume(volume: number): void {
    this.bgm.setVolume(volume);
  }

  getBgmState(): BgmStateSnapshot {
    return this.bgm.getState();
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (!this.started && !this.muted) {
      this.start();
    }
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.30, this.ctx.currentTime, 0.04);
    }
    this.bgm.setMuted(this.muted);
    return this.muted;
  }

  pause(): void {
    void this.ctx?.suspend().catch(() => {});
  }

  resume(): void {
    if (this.started && this.ctx?.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  dispose(): void {
    if (this.swimListener) {
      window.removeEventListener('weg:swim-state', this.swimListener);
      this.swimListener = undefined;
    }
    this.bgm.dispose();
    if (activeAudioInstance === this) {
      activeAudioInstance = null;
    }
    void this.ctx?.close().catch(() => {});
  }

  updateSpatial(
    playerX: number,
    playerZ: number,
    primaryFanAngle: number,
    doorOpenAmount: number,
    nightFactor = 0,
    rainFactor = 0,
  ): void {
    this.lastPlayerX = playerX;
    this.lastPlayerZ = playerZ;
    this.lastOutside = Math.abs(playerX) > ROOM.halfW + 0.1 || Math.abs(playerZ) > ROOM.halfL;

    if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
    const now = this.ctx.currentTime;
    const quietMul = 1 - this.endingQuiet * 0.92;

    this.bgm.setPresentAtmosphere(nightFactor, rainFactor, 0);

    // Distance to nearest ceiling fan
    let minFanDist2 = 999;
    for (const f of CEILING_FANS) {
      const d2 = (playerX - f.x) ** 2 + (playerZ - f.z) ** 2;
      if (d2 < minFanDist2) minFanDist2 = d2;
    }
    const outside = this.lastOutside;

    const roomGain =
      quietMul *
      this.fanPower *
      ((outside ? 0.19 + 0.39 * doorOpenAmount : 0.82) / (1 + minFanDist2 * 0.06));
    this.fanBus?.gain.setTargetAtTime(roomGain, now, 0.08);

    const bladePulse = 0.5 + 0.5 * Math.sin(primaryFanAngle * 3.0);
    this.fanWhooshGain?.gain.setTargetAtTime(0.065 + 0.055 * bladePulse, now, 0.03);
    this.fanFilter?.frequency.setTargetAtTime(165 + 48 * bladePulse, now, 0.03);

    const nearNorthWin = Math.max(0, 1 - Math.abs(playerX + ROOM.halfW) / 4.0);
    const breezeBase = outside ? 0.92 : 0.34 + 0.36 * nearNorthWin + 0.18 * doorOpenAmount;
    const breezeVol = quietMul * breezeBase * (1 - 0.25 * nightFactor + 0.45 * rainFactor);
    this.breezeBus?.gain.setTargetAtTime(breezeVol, now, 0.12);

    const rainGain = quietMul * rainFactor * (outside ? 0.92 : 0.38 + 0.24 * nearNorthWin + 0.2 * doorOpenAmount);
    this.rainBus?.gain.setTargetAtTime(rainGain, now, 0.18);
    this.rainFilter?.frequency.setTargetAtTime(
      outside ? 5200 : 1250 + 900 * nearNorthWin + 700 * doorOpenAmount,
      now,
      0.15,
    );

    if (this.endingQuiet < 0.5 && rainFactor > 0.45 && now >= this.nextThunderAt) {
      this.playDistantThunder(outside ? 0.26 : 0.16);
      this.nextThunderAt = now + 9.5 + Math.random() * 14;
    }

    if (this.endingQuiet < 0.45 && now >= this.nextBirdAt && rainFactor < 0.35) {
      if (nightFactor > 0.55) {
        this.playCricketChirp(outside ? 0.014 : 0.006);
        this.nextBirdAt = now + 2.8 + Math.random() * 5.2;
      } else {
        this.playBirdChirp(outside ? 0.022 : 0.011 + 0.007 * nearNorthWin);
        this.nextBirdAt = now + 4.8 + Math.random() * 8.5;
      }
    }

    if (this.isSwimming && this.isSwimMoving && now >= this.nextSwimStrokeAt) {
      this.playWaterStroke();
      this.nextSwimStrokeAt = now + 0.58 + Math.random() * 0.22;
    }
  }

  private detectSurface(outside: boolean): StepSurface {
    if (this.isSwimming) return 'water';
    if (!outside) return 'tile';
    const [pe, pv] = unlocate(this.lastPlayerX, this.lastPlayerZ);
    // Stairwells, Zhuangyuan bridge, and Weishi pergola wood/stone steps
    if (
      (Math.abs(pe - 278.2) < 7 && Math.abs(pv - 356.9) < 5) ||
      (Math.abs(pe - 216.0) < 7 && Math.abs(pv - 282.0) < 28) ||
      this.lastPlayerY > grade + 1.8
    ) {
      return 'stair';
    }
    // Athletics track & roads & stone plazas
    const onTrackOrField = pe >= 74 && pe <= 169 && pv >= 60 && pv <= 243;
    const onLawnField = pe >= 90 && pe <= 154 && pv >= 98 && pv <= 205;
    if (onLawnField) return 'grass';
    if (onTrackOrField) return 'asphalt';
    const onNorthAve = Math.abs(pe - 227.7) < 8 && pv >= 20 && pv <= 255;
    const onCentralAve = Math.abs(pe - 195.7) < 9 && pv >= 245 && pv <= 445;
    const onSouthEntry = Math.abs(pe - 228.2) < 16 && pv >= 435 && pv <= 525;
    const onSouthPlaza = pe >= 218 && pe <= 272 && pv >= 400 && pv <= 442;
    const onA1Plaza = pe >= 162 && pe <= 218 && pv >= 440 && pv <= 475;
    if (onNorthAve || onCentralAve || onSouthEntry || onSouthPlaza || onA1Plaza || pv > 498 || pv < 42 || pe > 356) {
      return 'asphalt';
    }
    // Teaching block courtyards (concrete) vs open lawns (grass)
    if (pe >= 82 && pe <= 178 && pv >= 252 && pv <= 432) {
      return 'tile';
    }
    return 'grass';
  }

  private playDistantThunder(vol: number): void {
    if (!this.ctx || !this.sfxBus || !this.noiseBuf || this.muted) return;
    const now = this.ctx.currentTime;
    const dur = 3.2 + Math.random() * 2.2;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(145, now);
    lp.frequency.exponentialRampToValueAtTime(52, now + dur);
    lp.Q.value = 1.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0005, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.22);
    g.gain.exponentialRampToValueAtTime(vol * 0.45, now + dur * 0.45);
    g.gain.exponentialRampToValueAtTime(0.0005, now + dur);
    src.connect(lp).connect(g).connect(this.sfxBus);
    src.start(now, Math.random() * 2.0);
    src.stop(now + dur + 0.05);
  }

  private playCricketChirp(vol: number): void {
    if (!this.ctx || !this.breezeBus) return;
    const now = this.ctx.currentTime;
    const freq = 4100 + Math.random() * 550;
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.4 - 0.7;
    pan.connect(this.breezeBus);
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.072;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.052);
      osc.connect(g).connect(pan);
      osc.start(t);
      osc.stop(t + 0.056);
    }
  }

  private playBirdChirp(vol: number): void {
    if (!this.ctx || !this.breezeBus) return;
    const now = this.ctx.currentTime;
    const base = 2250 + Math.random() * 900;
    const pattern = Math.random() < 0.5 ? [1.0, 1.18, 0.94] : [0.92, 1.12, 1.24, 1.0];
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.4 - 0.7;
    pan.connect(this.breezeBus);

    pattern.forEach((mul, idx) => {
      const t = now + idx * 0.145;
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base * mul * 0.88, t);
      osc.frequency.exponentialRampToValueAtTime(base * mul * 1.09, t + 0.045);
      osc.frequency.exponentialRampToValueAtTime(base * mul * 0.82, t + 0.12);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol * (1 - idx * 0.12), t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.125);
      osc.connect(g).connect(pan);
      osc.start(t);
      osc.stop(t + 0.13);
    });
  }

  private burst(cutoff: number, delay: number, vol: number, dur: number, q: number, type: BiquadFilterType = 'lowpass'): void {
    if (!this.ctx || !this.sfxBus || !this.noiseBuf || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = cutoff * (0.94 + Math.random() * 0.12);
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0008, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(f).connect(g).connect(this.sfxBus);
    src.start(t, Math.random() * 2.5, dur + 0.02);
  }

  playStep(speed: number, outside: boolean, surfaceHint?: StepSurface): void {
    if (!this.ctx || this.muted) return;
    const surface = surfaceHint ?? this.detectSurface(outside);
    const v = Math.min(speed / 1.8, 1.35) * (1 - this.endingQuiet * 0.25);

    if (surface === 'water') {
      this.playWaterStroke();
      return;
    }
    if (surface === 'grass') {
      // Soft muffled earth thud + dry grass swish
      this.burst(135, 0, 0.20 * v, 0.09, 1.5);
      this.burst(2800, 0.008, 0.075 * v, 0.11, 0.9, 'bandpass');
      return;
    }
    if (surface === 'stair') {
      // Hollow wood/stone stair resonance
      this.burst(235, 0, 0.30 * v, 0.12, 3.2);
      this.burst(1150, 0.01, 0.12 * v, 0.08, 2.2, 'bandpass');
      return;
    }
    if (surface === 'asphalt') {
      // Grit-crunch sole on outdoor asphalt/concrete
      this.burst(175, 0, 0.26 * v, 0.09, 1.9);
      this.burst(2950, 0.008, 0.12 * v, 0.065, 1.1);
      return;
    }
    // Terrazzo indoor tile
    this.burst(195, 0, 0.27 * v, 0.10, 2.2);
    this.burst(1580, 0.012, 0.098 * v, 0.075, 1.15);
  }

  playChairScrape(): void {
    if (!this.ctx || !this.sfxBus || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(118, now + 0.19);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 420;
    bp.Q.value = 3.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(bp).connect(g).connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.24);
    this.burst(900, 0.01, 0.07, 0.14, 1.6);
  }

  playDoorToggle(opening: boolean, variant: 'wood' | 'iron' = 'wood'): void {
    if (!this.ctx || !this.sfxBus || this.muted) return;
    const now = this.ctx.currentTime;
    // 1. Metallic lever latch click
    this.burst(variant === 'iron' ? 3600 : 2800, 0, 0.24, 0.045, 3.0);
    this.burst(variant === 'iron' ? 840 : 520, 0.02, 0.18, 0.08, 2.2);

    // 2. Hinge swing creak (wooden vs iron ring)
    const osc = this.ctx.createOscillator();
    osc.type = variant === 'iron' ? 'sawtooth' : 'triangle';
    const fStart = variant === 'iron' ? (opening ? 390 : 440) : opening ? 240 : 280;
    const fEnd = variant === 'iron' ? (opening ? 520 : 310) : opening ? 320 : 195;
    osc.frequency.setValueAtTime(fStart, now + 0.05);
    osc.frequency.exponentialRampToValueAtTime(fEnd, now + 0.34);
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = variant === 'iron' ? 1120 : 620;
    f.Q.value = variant === 'iron' ? 6.5 : 4.5;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0005, now + 0.05);
    g.gain.linearRampToValueAtTime(0.05, now + 0.13);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.36);
    osc.connect(f).connect(g).connect(this.sfxBus);
    osc.start(now + 0.05);
    osc.stop(now + 0.38);

    if (!opening) {
      this.burst(variant === 'iron' ? 240 : 150, 0.42, 0.34, 0.16, 2.4);
      this.burst(1450, 0.43, 0.11, 0.05, 1.8);
    }
  }

  /**
   * Motorized stainless-steel retractable school gate hum + wheel clatter (~2.3s).
   */
  playElectricGate(opening: boolean): void {
    if (!this.ctx || !this.sfxBus || this.muted) return;
    const now = this.ctx.currentTime;
    const dur = 2.25;

    // Relay clack at start
    this.burst(2400, 0, 0.25, 0.04, 3.2, 'bandpass');

    // Electric drive motor hum (78Hz + 156Hz)
    for (const [freq, amp] of [
      [78, 0.11],
      [156, 0.055],
      [234, 0.02],
    ] as const) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(opening ? freq * 0.96 : freq * 1.02, now);
      osc.frequency.linearRampToValueAtTime(opening ? freq * 1.03 : freq * 0.95, now + dur);

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 340;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0005, now);
      g.gain.linearRampToValueAtTime(amp, now + 0.18);
      g.gain.setValueAtTime(amp * 0.9, now + dur - 0.25);
      g.gain.exponentialRampToValueAtTime(0.0005, now + dur);
      osc.connect(lp).connect(g).connect(this.sfxBus);
      osc.start(now);
      osc.stop(now + dur + 0.04);
    }

    // Rhythmic rolling track clicks
    const clicks = 11;
    for (let i = 0; i < clicks; i++) {
      const d = 0.14 + (i / clicks) * (dur - 0.26);
      this.burst(1350 + (i % 2) * 320, d, 0.065, 0.045, 2.4, 'bandpass');
    }
    // End-stop mechanical latch
    this.burst(290, dur - 0.05, 0.22, 0.12, 2.0);
  }

  /**
   * Crystal wind-chime harmonic bloom when discovering one of the 8 hidden corner memories.
   */
  playMemoryChime(index = 0): void {
    if (!this.ctx || !this.sfxBus || this.muted) return;
    this.bgm.duck(0.45, 2.2);
    const now = this.ctx.currentTime;
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
    const root = pentatonic[Math.abs(index) % pentatonic.length];
    const chord = [root, root * 1.5, root * 2.0, root * 2.25];

    chord.forEach((freq, i) => {
      const t = now + i * 0.085;
      const pan = this.ctx!.createStereoPanner();
      pan.pan.value = (i - 1.5) * 0.25;
      pan.connect(this.sfxBus!);

      const osc = this.ctx!.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);

      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.11 - i * 0.015, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.85);
      osc.connect(g).connect(pan);
      osc.start(t);
      osc.stop(t + 1.9);
    });
  }

  /**
   * Authentic Qingyang school class bell chime with subtle spatial distance scaling.
   */
  playSchoolBell(kind: 'class' | 'hourly' = 'class'): void {
    if (!this.ctx || !this.sfxBus || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastBellAt < 4) return;
    this.lastBellAt = now;
    this.bgm.duck(0.38, 3.2);

    const dist = Math.hypot(this.lastPlayerX, this.lastPlayerZ);
    const atten = Math.max(0.28, Math.min(1, 1 / (1 + dist * 0.012)));
    const notes = kind === 'class' ? [659.25, 830.61, 987.77, 1318.51] : [659.25, 987.77];

    notes.forEach((freq, i) => {
      const t = now + i * 0.42;
      const osc = this.ctx!.createOscillator();
      const over = this.ctx!.createOscillator();
      osc.type = 'sine';
      over.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      over.frequency.setValueAtTime(freq * 2.0, t);

      const overGain = this.ctx!.createGain();
      overGain.gain.value = 0.14;

      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.16 * atten, t + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.95);

      osc.connect(g).connect(this.sfxBus!);
      over.connect(overGain).connect(g);
      osc.start(t);
      over.start(t);
      osc.stop(t + 2.0);
      over.stop(t + 2.0);
    });
  }

  playWaterSplash(intensity = 1.0): void {
    if (!this.ctx || !this.sfxBus || !this.noiseBuf || this.muted) return;
    const v = Math.max(0.3, Math.min(1.3, intensity));
    // Low water cavity thump + bright droplet spray
    this.burst(280, 0, 0.34 * v, 0.24, 1.8);
    this.burst(1850, 0.03, 0.26 * v, 0.38, 0.9, 'bandpass');
    this.burst(3800, 0.06, 0.14 * v, 0.28, 1.1, 'highpass');
  }

  playWaterStroke(): void {
    if (!this.ctx || !this.sfxBus || !this.noiseBuf || this.muted) return;
    this.burst(680, 0, 0.14, 0.26, 1.4, 'bandpass');
    this.burst(1900, 0.04, 0.08, 0.22, 1.1, 'bandpass');
  }
}
