export interface CylinderCollider {
  x: number;
  z: number;
  minY: number;
  maxY: number;
  radius: number;
  /** Optional head cylinder center & bounds */
  headX?: number;
  headZ?: number;
  headMinY?: number;
  headMaxY?: number;
  headRadius?: number;
  active?: boolean;
}

export interface CylinderContactProfile<T extends CylinderCollider> {
  iterations: number;
  bodyTopPadding: number;
  bodyBottomPadding: number;
  headTopPadding: number;
  headBottomPadding: number;
  eyeHalfHeight: number;
  /** Additional horizontal range used by the broad phase for offset heads. */
  maxHeadOffset: number;
  margin: (collider: T, extraMargin: number) => number;
}

export interface CylinderContactResult {
  x: number;
  z: number;
  hit: boolean;
}

function pushOutCircle(
  px: number,
  pz: number,
  cx: number,
  cz: number,
  minDist: number,
  fallbackDx: number,
  fallbackDz: number,
): { x: number; z: number; pushed: boolean } {
  const dx = px - cx;
  const dz = pz - cz;
  const dSq = dx * dx + dz * dz;
  if (dSq >= minDist * minDist) {
    return { x: px, z: pz, pushed: false };
  }
  if (dSq < 1e-8) {
    const fl = Math.hypot(fallbackDx, fallbackDz);
    const nx = fl > 1e-5 ? fallbackDx / fl : 1;
    const nz = fl > 1e-5 ? fallbackDz / fl : 0;
    return { x: cx + nx * minDist, z: cz + nz * minDist, pushed: true };
  }
  const d = Math.sqrt(dSq);
  const scale = minDist / d;
  return { x: cx + dx * scale, z: cz + dz * scale, pushed: true };
}

// The shape array belongs to the caller. Only the candidate position is adjusted.
export function resolveCylinderContacts<T extends CylinderCollider>(
  colliders: readonly T[],
  profile: CylinderContactProfile<T>,
  x: number,
  z: number,
  playerMinY: number,
  playerMaxY: number,
  eyeY: number,
  playerRadius: number,
  extraMargin: number,
): CylinderContactResult {
  if (colliders.length === 0) {
    return { x, z, hit: false };
  }

  let curX = x;
  let curZ = z;
  let hit = false;

  for (let iter = 0; iter < profile.iterations; iter++) {
    let iterHit = false;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.active === false) continue;

      if (playerMinY > c.maxY + profile.bodyTopPadding || playerMaxY < c.minY - profile.bodyBottomPadding) {
        continue;
      }

      const margin = profile.margin(c, extraMargin);
      const bodyMinDist = c.radius + playerRadius + margin;
      const dx0 = curX - c.x;
      const dz0 = curZ - c.z;
      const quickRange = bodyMinDist + profile.maxHeadOffset;
      if (dx0 * dx0 + dz0 * dz0 > quickRange * quickRange) {
        continue;
      }

      const bodyRes = pushOutCircle(curX, curZ, c.x, c.z, bodyMinDist, curX - x, curZ - z);
      if (bodyRes.pushed) {
        curX = bodyRes.x;
        curZ = bodyRes.z;
        hit = true;
        iterHit = true;
      }

      // Secondary head cylinder check (protects forward-leaning seated heads & eye-level proximity)
      if (c.headX !== undefined && c.headZ !== undefined && c.headRadius !== undefined) {
        const hMinY = c.headMinY ?? c.minY;
        const hMaxY = c.headMaxY ?? c.maxY;
        const headOverlaps =
          eyeY + profile.eyeHalfHeight >= hMinY - profile.headBottomPadding &&
          eyeY - profile.eyeHalfHeight <= hMaxY + profile.headTopPadding;
        if (headOverlaps) {
          const headMinDist = c.headRadius + playerRadius + margin;
          const headRes = pushOutCircle(curX, curZ, c.headX, c.headZ, headMinDist, curX - x, curZ - z);
          if (headRes.pushed) {
            curX = headRes.x;
            curZ = headRes.z;
            hit = true;
            iterHit = true;
          }
        }
      }
    }
    if (!iterHit) break;
  }

  return { x: curX, z: curZ, hit };
}
