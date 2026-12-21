export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function buildRoomImpulse(ctx: BaseAudioContext, durationSec: number, rng: () => number): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.floor(rate * durationSec));
  const ir = ctx.createBuffer(2, len, rate);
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

export function duckGain(gain: AudioParam, now: number, factor: number, holdSec: number): void {
  gain.cancelScheduledValues(now);
  gain.setTargetAtTime(Math.max(0.12, Math.min(1, factor)), now, 0.08);
  gain.setTargetAtTime(1, now + Math.max(0.4, holdSec), 0.55);
}

export function crossfadeGains(oldGain: AudioParam, newGain: AudioParam, now: number, fadeSec: number): void {
  oldGain.cancelScheduledValues(now);
  newGain.cancelScheduledValues(now);
  oldGain.setValueAtTime(oldGain.value, now);
  oldGain.linearRampToValueAtTime(0.0001, now + fadeSec);
  newGain.setValueAtTime(0.0001, now);
  newGain.linearRampToValueAtTime(1, now + fadeSec);
}
