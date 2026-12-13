import { CEILING_FANS, ROOM } from './constants';
import { seededRandom } from './parts';

/**
 * Pure Web Audio procedural afternoon classroom soundscape.
 * Follows the browser's audio activation policy, supports instant mute/unmute,
 * and spatially balances indoor fan hum vs outdoor corridor breeze.
 */
export class ClassroomAudio {
  private ctx?: AudioContext;
  private master?: GainNode;
  private noiseBuf?: AudioBuffer;
  private fanBus?: GainNode;
  private fanWhooshGain?: GainNode;
  private fanFilter?: BiquadFilterNode;
  private breezeBus?: GainNode;
  private rainBus?: GainNode;
  private rainFilter?: BiquadFilterNode;
  private nextBirdAt = 0;
  private nextThunderAt = 0;
  private fanPower = 1;
  private muted = false;
  private started = false;

  get isMuted(): boolean {
    return this.muted;
  }

  get isPlaying(): boolean {
    return this.ctx?.state === 'running';
  }

  start(context?: AudioContext): void {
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
    master.gain.value = this.muted ? 0 : 0.28;
    master.connect(ctx.destination);

    // 4-second seamless white noise buffer
    const len = ctx.sampleRate * 4;
    const buf = (this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate));
    const ch = buf.getChannelData(0);
    const rng = seededRandom(60299);
    for (let i = 0; i < len; i++) ch[i] = rng() * 2 - 1;

    // --- 1. Overhead Ceiling Fans (gentle motor hum + rotating blade air whoosh) ---
    const fanBus = (this.fanBus = ctx.createGain());
    fanBus.gain.value = 0.72;
    fanBus.connect(master);

    // Subtle 50Hz / 100Hz vintage AC motor hum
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

    // Filtered air movement modulated in sync with blade rotation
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
    breezeBus.connect(master);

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

    // --- 3. Storm Rain & Distant Thunder Layer (stays active during power outage!) ---
    const rainBus = (this.rainBus = ctx.createGain());
    rainBus.gain.value = 0;
    rainBus.connect(master);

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
  }

  setFanPower(on: boolean): void {
    this.fanPower = on ? 1 : 0;
    if (this.fanBus && this.ctx && !on) {
      this.fanBus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.25);
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (!this.started && !this.muted) {
      this.start();
    }
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.28, this.ctx.currentTime, 0.04);
    }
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
    if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
    const now = this.ctx.currentTime;

    // Distance to nearest ceiling fan
    let minFanDist2 = 999;
    for (const f of CEILING_FANS) {
      const d2 = (playerX - f.x) ** 2 + (playerZ - f.z) ** 2;
      if (d2 < minFanDist2) minFanDist2 = d2;
    }
    const outside = Math.abs(playerX) > ROOM.halfW + 0.1 || Math.abs(playerZ) > ROOM.halfL;

    // Fan audible in room when powered, softly attenuated outside in corridor
    const roomGain = this.fanPower * ((outside ? 0.19 + 0.39 * doorOpenAmount : 0.82) / (1 + minFanDist2 * 0.06));
    this.fanBus?.gain.setTargetAtTime(roomGain, now, 0.08);

    // Phase-locked rhythmic blade whoosh (3 blades per revolution)
    const bladePulse = 0.5 + 0.5 * Math.sin(primaryFanAngle * 3.0);
    this.fanWhooshGain?.gain.setTargetAtTime(0.065 + 0.055 * bladePulse, now, 0.03);
    this.fanFilter?.frequency.setTargetAtTime(165 + 48 * bladePulse, now, 0.03);

    // Breeze gets brighter near north windows or out on the open corridor
    const nearNorthWin = Math.max(0, 1 - Math.abs(playerX + ROOM.halfW) / 4.0);
    const breezeBase = outside ? 0.92 : 0.34 + 0.36 * nearNorthWin + 0.18 * doorOpenAmount;
    const breezeVol = breezeBase * (1 - 0.25 * nightFactor + 0.45 * rainFactor);
    this.breezeBus?.gain.setTargetAtTime(breezeVol, now, 0.12);

    // Storm rain volume & indoor/outdoor lowpass muffling
    const rainGain = rainFactor * (outside ? 0.92 : 0.38 + 0.24 * nearNorthWin + 0.2 * doorOpenAmount);
    this.rainBus?.gain.setTargetAtTime(rainGain, now, 0.18);
    this.rainFilter?.frequency.setTargetAtTime(outside ? 5200 : 1250 + 900 * nearNorthWin + 700 * doorOpenAmount, now, 0.15);

    if (rainFactor > 0.45 && now >= this.nextThunderAt) {
      this.playDistantThunder(outside ? 0.26 : 0.16);
      this.nextThunderAt = now + 9.5 + Math.random() * 14;
    }

    // Occasional gentle campus birdsong by day, soft evening crickets on dry nights
    if (now >= this.nextBirdAt && rainFactor < 0.35) {
      if (nightFactor > 0.55) {
        this.playCricketChirp(outside ? 0.014 : 0.006);
        this.nextBirdAt = now + 2.8 + Math.random() * 5.2;
      } else {
        this.playBirdChirp(outside ? 0.022 : 0.011 + 0.007 * nearNorthWin);
        this.nextBirdAt = now + 4.8 + Math.random() * 8.5;
      }
    }
  }

  private playDistantThunder(vol: number): void {
    if (!this.ctx || !this.master || !this.noiseBuf || this.muted) return;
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
    src.connect(lp).connect(g).connect(this.master);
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

  private burst(cutoff: number, delay: number, vol: number, dur: number, q: number): void {
    if (!this.ctx || !this.master || !this.noiseBuf || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff * (0.94 + Math.random() * 0.12);
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0008, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 2.5, dur + 0.02);
  }

  playStep(speed: number, outside: boolean): void {
    if (!this.ctx || this.muted) return;
    const v = Math.min(speed / 1.8, 1.35);
    // Heel thud + terrazzo sole tap (slightly crispier in open corridor)
    this.burst(190, 0, 0.28 * v, 0.11, 2.2);
    this.burst(outside ? 2400 : 1550, 0.012, (outside ? 0.13 : 0.095) * v, 0.075, 1.1);
  }

  playChairScrape(): void {
    if (!this.ctx || !this.master || this.muted) return;
    const now = this.ctx.currentTime;
    // Brief resonant wood/steel chair glide scrape on terrazzo floor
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
    osc.connect(bp).connect(g).connect(this.master);
    osc.start(now);
    osc.stop(now + 0.24);
    this.burst(900, 0.01, 0.07, 0.14, 1.6);
  }

  playDoorToggle(opening: boolean): void {
    if (!this.ctx || !this.master || this.muted) return;
    const now = this.ctx.currentTime;
    // 1. Metallic lever latch click
    this.burst(2800, 0, 0.24, 0.045, 3.0);
    this.burst(520, 0.02, 0.18, 0.08, 2.0);

    // 2. Gentle warm wooden hinge swing creak
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(opening ? 240 : 280, now + 0.05);
    osc.frequency.exponentialRampToValueAtTime(opening ? 320 : 195, now + 0.34);
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 620;
    f.Q.value = 4.5;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0005, now + 0.05);
    g.gain.linearRampToValueAtTime(0.048, now + 0.13);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.36);
    osc.connect(f).connect(g).connect(this.master);
    osc.start(now + 0.05);
    osc.stop(now + 0.38);

    // 3. Soft solid latch thud when closing
    if (!opening) {
      this.burst(150, 0.42, 0.34, 0.16, 2.4);
      this.burst(1450, 0.43, 0.11, 0.05, 1.8);
    }
  }
}
