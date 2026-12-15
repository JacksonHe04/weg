/**
 * Unified 3D vertical-cylinder character collision registry & sliding push-out solver.
 *
 * Covers all characters across Qingyang High School:
 * - 54 seated classmates in Class 602 (`kind: 'seated'`, with forward-leaning head sub-cylinder)
 * - 1 standing lecturer at the 602 podium (`kind: 'teacher'`)
 * - Dynamic walking/chatting campus students, teachers & FatGuga mascots (`kind: 'walker'`)
 *
 * Designed so the camera near plane (`near = 0.08`, FOV up to 85 deg -> max near corner ~0.17m)
 * plus subtle walking sway (~0.032m) can NEVER clip into any character's skull/eyeballs,
 * while strictly preserving smooth aisle traversal inside Class 602.
 */

export type CharacterColliderKind = 'seated' | 'teacher' | 'walker';

export interface CharacterCollider {
  id: string;
  x: number;
  z: number;
  minY: number;
  maxY: number;
  radius: number;
  kind: CharacterColliderKind;
  /** Optional head cylinder center & bounds (for seated students leaning slightly over desks) */
  headX?: number;
  headZ?: number;
  headMinY?: number;
  headMaxY?: number;
  headRadius?: number;
  active?: boolean;
}

export interface CharacterCollisionOptions {
  /**
   * True when the player is in free-fly mode.
   * Only checks near the camera's own vertical band (`[eyeY - 0.28, eyeY + 0.22]`),
   * allowing high-altitude aerial fly-overs while still preventing low-altitude head clipping.
   */
  flying?: boolean;
  /** Extra camera near-plane safety margin applied to standing/flying checks (default 0.03m) */
  nearMargin?: number;
}

export interface CharacterCollisionResult {
  x: number;
  z: number;
  hit: boolean;
}

const colliders: CharacterCollider[] = [];
const indexById = new Map<string, number>();

export interface WalkerColliderGeometry {
  topY: number;
  radius: number;
  headMinY: number;
  headMaxY: number;
  headRadius: number;
}

/**
 * Computes body & head cylinder bounds for a campus walker given ground Y,
 * model height, and role (humanoid vs shorter wide-bodied mascot).
 */
export function computeWalkerColliderGeometry(
  groundY: number,
  heightScale: number,
  isMascot: boolean,
): WalkerColliderGeometry {
  if (isMascot) {
    const topY = groundY + heightScale;
    return {
      topY,
      radius: 0.38,
      headMinY: groundY + 0.52 * heightScale,
      headMaxY: topY,
      headRadius: 0.36,
    };
  }
  const topY = groundY + 1.84 * heightScale;
  return {
    topY,
    radius: 0.36,
    headMinY: groundY + 1.28 * heightScale,
    headMaxY: topY,
    headRadius: 0.34,
  };
}

export function clearCharacterColliders(kind?: CharacterColliderKind): void {
  if (!kind) {
    colliders.length = 0;
    indexById.clear();
    return;
  }
  let write = 0;
  indexById.clear();
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (c.kind === kind) continue;
    colliders[write] = c;
    indexById.set(c.id, write);
    write++;
  }
  colliders.length = write;
}

export function registerCharacterCollider(collider: CharacterCollider): void {
  upsertCharacterCollider(collider);
}

/**
 * Zero-allocation in-place update for dynamic walkers or static registration.
 */
export function upsertCharacterCollider(collider: CharacterCollider): void {
  const existingIdx = indexById.get(collider.id);
  if (existingIdx !== undefined) {
    const dst = colliders[existingIdx];
    dst.x = collider.x;
    dst.z = collider.z;
    dst.minY = collider.minY;
    dst.maxY = collider.maxY;
    dst.radius = collider.radius;
    dst.kind = collider.kind;
    dst.headX = collider.headX;
    dst.headZ = collider.headZ;
    dst.headMinY = collider.headMinY;
    dst.headMaxY = collider.headMaxY;
    dst.headRadius = collider.headRadius;
    dst.active = collider.active ?? true;
    return;
  }
  const entry: CharacterCollider = {
    ...collider,
    active: collider.active ?? true,
  };
  indexById.set(entry.id, colliders.length);
  colliders.push(entry);
}

export function setCharacterColliderActive(id: string, active: boolean): void {
  const idx = indexById.get(id);
  if (idx !== undefined) {
    colliders[idx].active = active;
  }
}

export function removeCharacterCollider(id: string): void {
  const idx = indexById.get(id);
  if (idx === undefined) return;
  const last = colliders.pop()!;
  indexById.delete(id);
  if (idx < colliders.length) {
    colliders[idx] = last;
    indexById.set(last.id, idx);
  }
}

export function getCharacterColliders(): readonly CharacterCollider[] {
  return colliders;
}

const SOLVER_ITERATIONS = 3;
const HEAD_CLEARANCE_ABOVE_EYE = 0.16;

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

/**
 * Multi-iteration cylinder push-out solver.
 * Smoothly slides the player around every overlapping character's body and head cylinder
 * without ever allowing the camera near-plane to penetrate inside a head mesh.
 */
export function resolveCharacterCollision(
  x: number,
  z: number,
  footY: number,
  eyeY: number,
  playerRadius: number,
  options?: CharacterCollisionOptions,
): CharacterCollisionResult {
  if (colliders.length === 0) {
    return { x, z, hit: false };
  }

  const flying = Boolean(options?.flying);
  const extraMargin = options?.nearMargin ?? (flying ? 0.045 : 0.025);
  const playerMinY = flying ? eyeY - 0.3 : footY;
  const playerMaxY = flying ? eyeY + 0.24 : eyeY + HEAD_CLEARANCE_ABOVE_EYE;

  let curX = x;
  let curZ = z;
  let hit = false;

  for (let iter = 0; iter < SOLVER_ITERATIONS; iter++) {
    let iterHit = false;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.active === false) continue;

      // Fast vertical band rejection (separates 1F vs 2F-5F and high-altitude aerial flight)
      const verticalPadTop = flying ? 0.34 : 0.06;
      const verticalPadBot = flying ? 0.24 : 0.04;
      if (playerMinY > c.maxY + verticalPadTop || playerMaxY < c.minY - verticalPadBot) {
        continue;
      }

      // Seated students sit tight along 0.494m Class 602 aisles: keep walking margin exact
      // so aisles stay silky-smooth while still leaving >10cm buffer before head near-plane.
      const bodyMargin = c.kind === 'seated' && !flying ? 0 : extraMargin;
      const bodyMinDist = c.radius + playerRadius + bodyMargin;
      const dx0 = curX - c.x;
      const dz0 = curZ - c.z;
      const quickRange = bodyMinDist + 0.35;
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
          eyeY + 0.22 >= hMinY - 0.12 &&
          eyeY - 0.22 <= hMaxY + (flying ? 0.34 : 0.38);
        if (headOverlaps) {
          const headMargin = c.kind === 'seated' && !flying ? 0 : extraMargin;
          const headMinDist = c.headRadius + playerRadius + headMargin;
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
