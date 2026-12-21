function makePeriodicValueNoise(periodX: number, periodY: number, rand: () => number) {
  const grid = new Float32Array(periodX * periodY);
  for (let i = 0; i < grid.length; i++) grid[i] = rand();
  const sample = (x: number, y: number) =>
    grid[((y % periodY) + periodY) % periodY * periodX + (((x % periodX) + periodX) % periodX)];
  return (u: number, v: number) => {
    const x = u * periodX;
    const y = v * periodY;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    let fx = x - x0;
    let fy = y - y0;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const a = sample(x0, y0) * (1 - fx) + sample(x0 + 1, y0) * fx;
    const b = sample(x0, y0 + 1) * (1 - fx) + sample(x0 + 1, y0 + 1) * fx;
    return a * (1 - fy) + b * fy;
  };
}

function makePeriodicFBM(baseX: number, baseY: number, octaves: number, rand: () => number) {
  const layers = Array.from({ length: octaves }, (_, i) =>
    makePeriodicValueNoise(baseX << i, baseY << i, rand),
  );
  return (u: number, v: number) => {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    for (let i = 0; i < layers.length; i++) {
      sum += amp * layers[i](u, v);
      norm += amp;
      amp *= 0.5;
    }
    return sum / norm;
  };
}

function makePeriodicWorley(cells: number, rand: () => number) {
  const pts = new Float32Array(cells * cells * 2);
  for (let i = 0; i < pts.length; i++) pts[i] = rand();
  return (u: number, v: number) => {
    const x = u * cells;
    const y = v * cells;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    let minD2 = 8;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const cx = ix + ox;
        const cy = iy + oy;
        const wx = ((cx % cells) + cells) % cells;
        const wy = ((cy % cells) + cells) % cells;
        const idx = (wy * cells + wx) * 2;
        const dx = x - (cx + pts[idx]);
        const dy = y - (cy + pts[idx + 1]);
        const d2 = dx * dx + dy * dy;
        if (d2 < minD2) minD2 = d2;
      }
    }
    return Math.max(0, 1 - Math.sqrt(minD2) / 0.95);
  };
}

// Tileable RGBA channels: broad cloud cover, billows, fine detail and cirrus.
export function cloudNoiseData(size: number, rand: () => number): Uint8Array {
  const fbmBroad = makePeriodicFBM(4, 4, 4, rand);
  const worleyA = makePeriodicWorley(7, rand);
  const worleyB = makePeriodicWorley(13, rand);
  const fbmFine = makePeriodicFBM(16, 16, 4, rand);
  const cirrusA = makePeriodicValueNoise(6, 22, rand);
  const cirrusB = makePeriodicValueNoise(14, 48, rand);
  const cirrusC = makePeriodicValueNoise(28, 96, rand);

  const data = new Uint8Array(size * size * 4);
  const toByte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      const broad = fbmBroad(u, v);
      const billow = worleyA(u, v) * 0.68 + worleyB(u, v) * 0.32;
      const fine = fbmFine(u, v);
      const cirrus = cirrusA(u, v) * 0.52 + cirrusB(u, v) * 0.31 + cirrusC(u, v) * 0.17;
      data[idx] = toByte(broad);
      data[idx + 1] = toByte(billow);
      data[idx + 2] = toByte(fine);
      data[idx + 3] = toByte(cirrus);
    }
  }

  return data;
}
