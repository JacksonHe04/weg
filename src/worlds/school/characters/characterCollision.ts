import {
  resolveCylinderContacts,
  type CylinderCollider,
  type CylinderContactProfile,
  type CylinderContactResult,
} from '../../../engine/simulation/cylinderContacts.ts';

/**
 * Campus character collision registry and camera clearance profiles.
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

export interface CharacterCollider extends CylinderCollider {
  id: string;
  kind: CharacterColliderKind;
}

export interface CharacterCollisionOptions {
  /**
   * True when the player is in free-fly mode.
   * Only checks near the camera's own vertical band (`[eyeY - 0.30, eyeY + 0.24]`),
   * allowing high-altitude aerial fly-overs while still preventing low-altitude head clipping.
   */
  flying?: boolean;
  /** Extra camera near-plane safety margin applied to standing/flying checks (0.025 m walking, 0.045 m flying) */
  nearMargin?: number;
}

export type CharacterCollisionResult = CylinderContactResult;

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

// Walking in the narrow 602 aisles requires the seated collider's exact radius.
const walking: CylinderContactProfile<CharacterCollider> = {
  iterations: 3,
  bodyTopPadding: 0.06,
  bodyBottomPadding: 0.04,
  headTopPadding: 0.38,
  headBottomPadding: 0.12,
  eyeHalfHeight: 0.22,
  maxHeadOffset: 0.35,
  margin: (collider, extra) => collider.kind === 'seated' ? 0 : extra,
};

const flight: CylinderContactProfile<CharacterCollider> = {
  ...walking,
  bodyTopPadding: 0.34,
  bodyBottomPadding: 0.24,
  headTopPadding: 0.34,
  margin: (_, extra) => extra,
};

export function resolveCharacterCollision(
  x: number,
  z: number,
  footY: number,
  eyeY: number,
  playerRadius: number,
  options?: CharacterCollisionOptions,
): CharacterCollisionResult {
  const flying = Boolean(options?.flying);
  return resolveCylinderContacts(
    colliders,
    flying ? flight : walking,
    x,
    z,
    flying ? eyeY - 0.3 : footY,
    flying ? eyeY + 0.24 : eyeY + 0.16,
    eyeY,
    playerRadius,
    options?.nearMargin ?? (flying ? 0.045 : 0.025),
  );
}
