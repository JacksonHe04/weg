import { seededRandom } from './parts';

export type BgmTrackId =
  | 'present'
  | 'evening-wake'
  | 'noon-field'
  | 'lights-out'
  | 'national-day'
  | 'gaokao-eve'
  | 'ending';

interface TrackChord {
  bass: number;
  pad: readonly number[];
  arp: readonly number[];
  melody: readonly (number | null)[];
}

interface TrackSpec {
  id: BgmTrackId;
  bpm: number;
  stepsPerChord: number;
  padGain: number;
  pianoGain: number;
  brightnessHz: number;
  sparseRestChance: number;
  chords: readonly TrackChord[];
}

const BGM_STORAGE_ENABLED_KEY = 'weg.bgm.enabled.v1';
const BGM_STORAGE_VOLUME_KEY = 'weg.bgm.volume.v1';

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

const TRACK_SPECS: Record<BgmTrackId, TrackSpec> = {
  // 现实校园：以校园风声与环境留白为主，只在高处、黄昏或雨夜飘落极稀疏的钢琴单音
  present: {
    id: 'present',
    bpm: 56,
    stepsPerChord: 8,
    padGain: 0.055,
    pianoGain: 0.14,
    brightnessHz: 2100,
    sparseRestChance: 0.45,
    chords: [
      { bass: 48, pad: [60, 64, 67, 71], arp: [72, 76, 79, 83], melody: [76, null, null, 79, null, null, 74, null] },
      { bass: 45, pad: [57, 60, 64, 67], arp: [69, 72, 76, 79], melody: [72, null, null, null, 74, null, null, null] },
      { bass: 41, pad: [57, 60, 64, 69], arp: [69, 72, 76, 81], melody: [76, null, null, 72, null, null, null, null] },
      { bass: 43, pad: [55, 59, 62, 67], arp: [67, 71, 74, 79], melody: [74, null, null, null, 71, null, null, null] },
    ],
  },
  // 2022.06.04 17:45 傍晚醒来：温暖朦胧的 Fmaj7 -> Em7 -> Dm9 -> Cmaj7 立式钢琴
  'evening-wake': {
    id: 'evening-wake',
    bpm: 66,
    stepsPerChord: 8,
    padGain: 0.11,
    pianoGain: 0.21,
    brightnessHz: 2500,
    sparseRestChance: 0.12,
    chords: [
      { bass: 41, pad: [57, 60, 64, 69], arp: [69, 72, 76, 79], melody: [81, null, 79, null, 76, null, 74, null] },
      { bass: 40, pad: [55, 59, 62, 67], arp: [67, 71, 74, 79], melody: [79, null, 76, null, 74, null, null, 72] },
      { bass: 38, pad: [53, 57, 60, 64], arp: [65, 69, 72, 76], melody: [74, null, 76, null, 79, null, 72, null] },
      { bass: 48, pad: [55, 60, 64, 67], arp: [67, 72, 76, 79], melody: [76, null, null, 74, 72, null, null, null] },
    ],
  },
  // 2022.06.05 13:40 午后操场：明亮通透的 Dmaj9 -> A/C# -> Bm7 -> Gmaj7
  'noon-field': {
    id: 'noon-field',
    bpm: 76,
    stepsPerChord: 8,
    padGain: 0.085,
    pianoGain: 0.19,
    brightnessHz: 3000,
    sparseRestChance: 0.16,
    chords: [
      { bass: 50, pad: [61, 66, 69, 73], arp: [74, 78, 81, 85], melody: [81, null, 85, null, 83, null, 81, null] },
      { bass: 49, pad: [61, 64, 69, 73], arp: [73, 76, 81, 85], melody: [78, null, 81, null, 76, null, null, null] },
      { bass: 47, pad: [59, 62, 66, 69], arp: [71, 74, 78, 81], melody: [78, null, 81, null, 83, null, 78, null] },
      { bass: 43, pad: [59, 62, 66, 71], arp: [71, 74, 78, 83], melody: [76, null, 74, null, 73, null, null, null] },
    ],
  },
  // 2022.05.28 21:15 晚自习停电：雨夜深处低回温柔的 Am9 -> Fmaj7 -> C/G -> Em7
  'lights-out': {
    id: 'lights-out',
    bpm: 58,
    stepsPerChord: 8,
    padGain: 0.13,
    pianoGain: 0.19,
    brightnessHz: 1950,
    sparseRestChance: 0.22,
    chords: [
      { bass: 45, pad: [57, 60, 64, 71], arp: [69, 72, 76, 83], melody: [83, null, null, 81, null, 79, null, null] },
      { bass: 41, pad: [57, 60, 64, 69], arp: [69, 72, 76, 81], melody: [79, null, 76, null, 74, null, null, null] },
      { bass: 43, pad: [55, 60, 64, 67], arp: [67, 72, 76, 79], melody: [76, null, 74, null, 72, null, 74, null] },
      { bass: 40, pad: [55, 59, 62, 67], arp: [67, 71, 74, 79], melody: [71, null, null, null, 72, null, null, null] },
    ],
  },
  // 2021.10.01 17:35 国庆红旗与晚霞：宏阔暖金的 EbMaj7 -> Bb/D -> Cm9 -> AbMaj7
  'national-day': {
    id: 'national-day',
    bpm: 72,
    stepsPerChord: 8,
    padGain: 0.145,
    pianoGain: 0.20,
    brightnessHz: 2800,
    sparseRestChance: 0.08,
    chords: [
      { bass: 39, pad: [58, 62, 67, 70], arp: [70, 74, 79, 82], melody: [82, null, 84, null, 86, null, 82, null] },
      { bass: 38, pad: [58, 62, 65, 70], arp: [70, 74, 77, 82], melody: [79, null, 82, null, 77, null, null, null] },
      { bass: 36, pad: [55, 60, 63, 67], arp: [67, 72, 75, 79], melody: [79, null, 82, null, 84, null, 79, null] },
      { bass: 44, pad: [56, 60, 63, 67], arp: [68, 72, 75, 79], melody: [77, null, 75, null, 74, null, null, null] },
    ],
  },
  // 2022.06.06 16:40 距离高考只有 1 天：考前最后傍晚克制而深沉的 Dm9 -> BbMaj7 -> F -> Csus4
  'gaokao-eve': {
    id: 'gaokao-eve',
    bpm: 62,
    stepsPerChord: 8,
    padGain: 0.125,
    pianoGain: 0.21,
    brightnessHz: 2350,
    sparseRestChance: 0.15,
    chords: [
      { bass: 38, pad: [57, 60, 64, 69], arp: [69, 72, 76, 81], melody: [77, null, 76, null, 74, null, null, 72] },
      { bass: 46, pad: [58, 62, 65, 69], arp: [70, 74, 77, 81], melody: [81, null, null, 79, 77, null, 74, null] },
      { bass: 41, pad: [57, 60, 65, 69], arp: [69, 72, 77, 81], melody: [76, null, 77, null, 79, null, null, null] },
      { bass: 48, pad: [55, 60, 65, 67], arp: [67, 72, 77, 79], melody: [74, null, null, 72, null, null, null, null] },
    ],
  },
  // 终局门外：世界退远、一片留白，长音余韵缓缓沉入安静
  ending: {
    id: 'ending',
    bpm: 48,
    stepsPerChord: 8,
    padGain: 0.105,
    pianoGain: 0.145,
    brightnessHz: 1750,
    sparseRestChance: 0.42,
    chords: [
      { bass: 48, pad: [60, 67, 71, 76], arp: [76, null as unknown as number, 83, null as unknown as number], melody: [83, null, null, null, null, 79, null, null] },
      { bass: 45, pad: [57, 64, 67, 72], arp: [72, null as unknown as number, 79, null as unknown as number], melody: [76, null, null, null, 74, null, null, null] },
    ],
  },
};

export interface BgmStateSnapshot {
  trackId: BgmTrackId;
  enabled: boolean;
  volume: number;
  playing: boolean;
}

export class CampusBgmDirector {
  private ctx?: AudioContext;
  private musicBus?: GainNode;
  private duckBus?: GainNode;
  private masterFilter?: BiquadFilterNode;
  private slotGains: [GainNode, GainNode] | null = null;
  private activeSlot: 0 | 1 = 0;

  private currentTrack: BgmTrackId = 'present';
  private enabled = true;
  private volume = 0.62;
  private muted = false;
  private presentMoodWeight = 0.25; // boosted gently at dusk/night/rain
  private endingElapsedSec = 0;
  private pauseUntilCtxTime = 0;

  private timerId: number | null = null;
  private stepCounter = 0;
  private nextStepTime = 0;
  private disposed = false;

  constructor() {
    try {
      const savedEn = localStorage.getItem(BGM_STORAGE_ENABLED_KEY);
      if (savedEn === '0') this.enabled = false;
      const savedVol = Number(localStorage.getItem(BGM_STORAGE_VOLUME_KEY));
      if (Number.isFinite(savedVol)) this.volume = Math.max(0, Math.min(1, savedVol));
    } catch {
      /* storage unavailable */
    }
  }

  attach(ctx: AudioContext, destination: AudioNode): void {
    if (this.disposed) return;
    if (this.ctx === ctx && this.musicBus) return;

    this.ctx = ctx;
    const musicBus = (this.musicBus = ctx.createGain());
    musicBus.gain.value = this.effectiveGain();

    const duckBus = (this.duckBus = ctx.createGain());
    duckBus.gain.value = 1;

    const filter = (this.masterFilter = ctx.createBiquadFilter());
    filter.type = 'lowpass';
    filter.frequency.value = TRACK_SPECS[this.currentTrack].brightnessHz;
    filter.Q.value = 0.65;

    const slotA = ctx.createGain();
    const slotB = ctx.createGain();
    slotA.gain.value = 1;
    slotB.gain.value = 0;
    this.slotGains = [slotA, slotB];

    // Warm room convolution reverb shared by piano & pad
    const convolver = ctx.createConvolver();
    convolver.buffer = this.buildRoomImpulse(ctx, 2.35);
    const reverbWet = ctx.createGain();
    reverbWet.gain.value = 0.42;
    const reverbSend = ctx.createGain();
    reverbSend.gain.value = 1;

    slotA.connect(filter);
    slotB.connect(filter);
    filter.connect(duckBus);
    filter.connect(reverbSend);
    reverbSend.connect(convolver);
    convolver.connect(reverbWet);
    reverbWet.connect(duckBus);
    duckBus.connect(musicBus);
    musicBus.connect(destination);

    this.stepCounter = 0;
    this.nextStepTime = ctx.currentTime + 0.12;
    this.startScheduler();
  }

  private buildRoomImpulse(ctx: AudioContext, durationSec: number): AudioBuffer {
    const rate = ctx.sampleRate;
    const len = Math.max(1, Math.floor(rate * durationSec));
    const ir = ctx.createBuffer(2, len, rate);
    const rng = seededRandom(19980702);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const env = Math.pow(1 - t, 2.65) * (0.28 + 0.72 * Math.min(1, i / (rate * 0.02)));
        const white = rng() * 2 - 1;
        lp = lp * 0.72 + white * 0.28;
        data[i] = lp * env * 0.52;
      }
    }
    return ir;
  }

  private effectiveGain(): number {
    if (!this.enabled || this.muted) return 0;
    return 0.52 * this.volume;
  }

  private syncBusGain(tau = 0.18): void {
    if (!this.ctx || !this.musicBus) return;
    this.musicBus.gain.setTargetAtTime(this.effectiveGain(), this.ctx.currentTime, tau);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncBusGain(0.06);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = Boolean(enabled);
    try {
      localStorage.setItem(BGM_STORAGE_ENABLED_KEY, this.enabled ? '1' : '0');
    } catch {
      /* ignore */
    }
    this.syncBusGain(0.24);
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    try {
      localStorage.setItem(BGM_STORAGE_VOLUME_KEY, String(this.volume));
    } catch {
      /* ignore */
    }
    this.syncBusGain(0.12);
  }

  setPresentAtmosphere(nightWeight: number, rainStrength: number, duskWeight = 0): void {
    this.presentMoodWeight = Math.max(
      0.16,
      Math.min(1, 0.18 + nightWeight * 0.56 + rainStrength * 0.42 + duskWeight * 0.48),
    );
  }

  duck(factor = 0.42, holdSec = 1.6): void {
    if (!this.ctx || !this.duckBus) return;
    const now = this.ctx.currentTime;
    this.duckBus.gain.cancelScheduledValues(now);
    this.duckBus.gain.setTargetAtTime(Math.max(0.12, Math.min(1, factor)), now, 0.08);
    this.duckBus.gain.setTargetAtTime(1, now + Math.max(0.4, holdSec), 0.55);
  }

  crossfadeTo(trackId: BgmTrackId, fadeMs = 2200): void {
    if (this.currentTrack === trackId) return;
    this.currentTrack = trackId;
    this.stepCounter = 0;
    this.endingElapsedSec = 0;
    if (trackId === 'lights-out' && this.ctx) {
      // Dramatic 1.35s breath at power outage before tender strings & piano enter
      this.pauseUntilCtxTime = this.ctx.currentTime + 1.35;
    } else {
      this.pauseUntilCtxTime = 0;
    }

    if (!this.ctx || !this.slotGains || !this.masterFilter) return;
    const now = this.ctx.currentTime;
    const fadeSec = Math.max(0.35, fadeMs / 1000);
    const oldSlot = this.activeSlot;
    const newSlot: 0 | 1 = oldSlot === 0 ? 1 : 0;
    this.activeSlot = newSlot;

    const oldGain = this.slotGains[oldSlot].gain;
    const newGain = this.slotGains[newSlot].gain;
    oldGain.cancelScheduledValues(now);
    newGain.cancelScheduledValues(now);
    oldGain.setValueAtTime(oldGain.value, now);
    oldGain.linearRampToValueAtTime(0.0001, now + fadeSec);
    newGain.setValueAtTime(0.0001, now);
    newGain.linearRampToValueAtTime(1, now + fadeSec);

    this.masterFilter.frequency.setTargetAtTime(TRACK_SPECS[trackId].brightnessHz, now, fadeSec * 0.45);
    this.nextStepTime = Math.max(this.nextStepTime, now + 0.05);
  }

  getState(): BgmStateSnapshot {
    return {
      trackId: this.currentTrack,
      enabled: this.enabled,
      volume: this.volume,
      playing: Boolean(this.ctx && this.ctx.state === 'running' && this.enabled && !this.muted),
    };
  }

  private startScheduler(): void {
    if (this.timerId !== null) return;
    this.timerId = window.setInterval(() => this.tickScheduler(), 120);
  }

  private tickScheduler(): void {
    if (this.disposed || !this.ctx || !this.slotGains || this.ctx.state !== 'running') return;
    if (!this.enabled || this.muted) {
      this.nextStepTime = this.ctx.currentTime + 0.12;
      return;
    }

    const spec = TRACK_SPECS[this.currentTrack];
    const stepDur = 60 / spec.bpm / 2; // eighth-note pulse
    const horizon = this.ctx.currentTime + 0.28;

    while (this.nextStepTime < horizon) {
      if (this.nextStepTime >= this.pauseUntilCtxTime) {
        this.scheduleStep(spec, this.stepCounter, this.nextStepTime, stepDur);
      }
      this.nextStepTime += stepDur;
      this.stepCounter++;
      if (this.currentTrack === 'ending') {
        this.endingElapsedSec += stepDur;
      }
    }
  }

  private scheduleStep(spec: TrackSpec, step: number, time: number, stepDur: number): void {
    if (!this.ctx || !this.slotGains) return;
    const dest = this.slotGains[this.activeSlot];
    const totalChordSteps = spec.stepsPerChord;
    const chordIdx = Math.floor(step / totalChordSteps) % spec.chords.length;
    const sub = step % totalChordSteps;
    const chord = spec.chords[chordIdx];

    // Present world breathes gently; Ending dissolves gracefully after ~18s
    let presenceScale = 1;
    if (spec.id === 'present') {
      presenceScale = this.presentMoodWeight;
      if (presenceScale < 0.24 && sub !== 0 && sub !== 4) return;
    } else if (spec.id === 'ending') {
      if (this.endingElapsedSec > 26) return;
      presenceScale = Math.max(0.08, 1 - this.endingElapsedSec / 26);
    }

    // 1. Warm sustaining pad at chord root change
    if (sub === 0) {
      const chordDur = stepDur * totalChordSteps;
      this.playPadChord(dest, chord.bass, chord.pad, time, chordDur, spec.padGain * presenceScale);
    }

    // 2. Gentle upright-piano arpeggio pulse
    const arpNote = chord.arp[sub % chord.arp.length];
    if (Number.isFinite(arpNote) && (sub % 2 === 0 || spec.id === 'noon-field' || spec.id === 'national-day')) {
      const skip = spec.id === 'present' ? Math.random() < 0.52 : Math.random() < spec.sparseRestChance * 0.5;
      if (!skip) {
        this.playFeltPiano(dest, midiToHz(arpNote), time, stepDur * 2.4, spec.pianoGain * 0.42 * presenceScale, -0.18);
      }
    }

    // 3. Lyrical top melody line
    const melMidi = chord.melody[sub % chord.melody.length];
    if (typeof melMidi === 'number' && Number.isFinite(melMidi)) {
      if (Math.random() >= spec.sparseRestChance * 0.65) {
        const vel = (sub === 0 ? 1.0 : 0.84) * spec.pianoGain * presenceScale;
        this.playFeltPiano(dest, midiToHz(melMidi), time, stepDur * 3.8, vel, 0.14);
      }
    }
  }

  private playFeltPiano(
    dest: AudioNode,
    freq: number,
    time: number,
    dur: number,
    amp: number,
    panVal: number,
  ): void {
    if (!this.ctx || amp <= 0.001) return;
    const ctx = this.ctx;
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.max(-0.6, Math.min(0.6, panVal + (Math.random() - 0.5) * 0.14));
    pan.connect(dest);

    const noteGain = ctx.createGain();
    noteGain.gain.setValueAtTime(0.0001, time);
    noteGain.gain.linearRampToValueAtTime(amp, time + 0.018);
    noteGain.gain.exponentialRampToValueAtTime(Math.max(0.0001, amp * 0.28), time + dur * 0.42);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(4200, freq * 5.2), time);
    lp.frequency.exponentialRampToValueAtTime(Math.max(480, freq * 2.1), time + dur);
    lp.connect(noteGain).connect(pan);

    const detune = (Math.random() - 0.5) * 5;
    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, time);
    osc1.detune.value = detune;

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2, time);
    osc2.detune.value = -detune;
    const overGain = ctx.createGain();
    overGain.gain.value = 0.18;

    osc1.connect(lp);
    osc2.connect(overGain).connect(lp);
    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.05);
    osc2.stop(time + dur + 0.05);
  }

  private playPadChord(
    dest: AudioNode,
    bassMidi: number,
    voices: readonly number[],
    time: number,
    dur: number,
    amp: number,
  ): void {
    if (!this.ctx || amp <= 0.001) return;
    const ctx = this.ctx;

    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.setValueAtTime(680, time);
    padFilter.frequency.linearRampToValueAtTime(920, time + dur * 0.45);
    padFilter.frequency.linearRampToValueAtTime(560, time + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(amp, time + Math.min(1.6, dur * 0.36));
    env.gain.setValueAtTime(amp * 0.85, time + dur * 0.72);
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.65);

    padFilter.connect(env).connect(dest);

    const allMidi = [bassMidi, ...voices.slice(0, 3)];
    allMidi.forEach((m, idx) => {
      const f = midiToHz(m);
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, time);
      osc.detune.value = idx === 0 ? 0 : idx % 2 === 0 ? -5.5 : 5.5;
      const g = ctx.createGain();
      g.gain.value = idx === 0 ? 0.46 : 0.24;
      osc.connect(g).connect(padFilter);
      osc.start(time);
      osc.stop(time + dur + 0.72);
    });
  }

  dispose(): void {
    this.disposed = true;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    this.slotGains = null;
    this.musicBus = undefined;
    this.duckBus = undefined;
    this.ctx = undefined;
  }
}
