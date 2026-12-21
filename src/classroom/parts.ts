import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const unitBox = new T.BoxGeometry(1, 1, 1);
const unitSphere = new T.SphereGeometry(1, 10, 7);
const shapeCache = new Map<string, T.BufferGeometry>();
const paintCache = new Map<string, T.MeshStandardMaterial>();
const upAxis = new T.Vector3(0, 1, 0);
const tmpVec = new T.Vector3();

export interface StaticObstacle {
  x: number;
  z: number;
  hw: number;
  hd: number;
  tag?: string;
}

export interface SolidCollider3D {
  x: number;
  z: number;
  hw: number;
  hd: number;
  minY: number;
  maxY: number;
  rotY?: number;
  cosY: number;
  sinY: number;
  isOpen?: () => boolean;
  kind?: 'wall' | 'slab' | 'roof' | 'door' | 'prop' | 'railing';
  tag?: string;
}

export interface DoorwayCutout {
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  minY: number;
  maxY: number;
  cosY: number;
  sinY: number;
}

export interface RoofHatchCutout {
  y: number;
  outlineWorld: readonly (readonly [number, number])[];
  holesWorld: readonly (readonly (readonly [number, number])[])[];
}

export const staticObstacles: StaticObstacle[] = [];
export const solidColliders3D: SolidCollider3D[] = [];
const doorwayCutouts: DoorwayCutout[] = [];
const roofHatchCutouts: RoofHatchCutout[] = [];

export function resetObstacles(): void {
  staticObstacles.length = 0;
  solidColliders3D.length = 0;
}

export function clearMeshCutouts(): void {
  doorwayCutouts.length = 0;
  roofHatchCutouts.length = 0;
}

export function registerDoorwayCutout(cut: {
  x: number;
  z: number;
  width: number;
  depth: number;
  minY: number;
  maxY: number;
  rotY?: number;
}): void {
  const rot = cut.rotY ?? 0;
  doorwayCutouts.push({
    x: cut.x,
    z: cut.z,
    halfW: cut.width * 0.5,
    halfD: cut.depth * 0.5,
    minY: cut.minY,
    maxY: cut.maxY,
    cosY: Math.cos(rot),
    sinY: Math.sin(rot),
  });
}

export function registerRoofHatchCutout(
  y: number,
  outlineWorld: readonly (readonly [number, number])[],
  holeWorld: readonly (readonly [number, number])[],
): void {
  const existing = roofHatchCutouts.find((h) => Math.abs(h.y - y) < 0.03);
  if (existing) {
    (existing.holesWorld as (readonly (readonly [number, number])[])[]).push(holeWorld);
    return;
  }
  roofHatchCutouts.push({ y, outlineWorld, holesWorld: [holeWorld] });
}

export function addCollider3D(col: Omit<SolidCollider3D, 'cosY' | 'sinY'>): SolidCollider3D {
  const r = col.rotY ?? 0;
  const entry: SolidCollider3D = {
    ...col,
    cosY: Math.cos(r),
    sinY: Math.sin(r),
  };
  solidColliders3D.push(entry);
  return entry;
}

export function addObstacle(x: number, z: number, width: number, depth: number, tag?: string): void {
  // Art building A1 entrance is now an openable doorway handled by buildingInteriors
  if (tag === 'art-entrance') return;
  staticObstacles.push({ x, z, hw: width * 0.5, hd: depth * 0.5, tag });
  const maxY =
    tag === 'tree' || tag === 'pergola-lawn-tree' || tag === 'willow-tree' || tag === 'lamp' || tag === 'campus-lamp' || tag === 'courtyard-lamp'
      ? 5.6
      : tag === 'stadium-floodlight'
        ? 21.5
        : tag === 'south-gate-pier'
          ? 9.6
          : tag === 'art-column' || tag === 'zhixiu-pavilion'
            ? 4.4
            : tag === 'flagpole-dais'
              ? 15.0
              : 3.2;
  addCollider3D({
    x,
    z,
    hw: width * 0.5,
    hd: depth * 0.5,
    minY: -0.6,
    maxY,
    kind: 'prop',
    tag,
  });
}

export function pushCircleOutOfCollider3D(
  pos: { x: number; y: number },
  r: number,
  col: SolidCollider3D,
): boolean {
  const dx = pos.x - col.x;
  const dz = pos.y - col.z;
  const lx = dx * col.cosY - dz * col.sinY;
  const lz = dx * col.sinY + dz * col.cosY;

  const cx = T.MathUtils.clamp(lx, -col.hw, col.hw);
  const cz = T.MathUtils.clamp(lz, -col.hd, col.hd);
  const ox = lx - cx;
  const oz = lz - cz;
  const dSq = ox * ox + oz * oz;
  if (dSq >= r * r) return false;

  let pushLx = 0;
  let pushLz = 0;
  if (dSq < 1e-8) {
    const penX = col.hw - Math.abs(lx);
    const penZ = col.hd - Math.abs(lz);
    if (penX < penZ) {
      pushLx = (lx >= 0 ? col.hw + r : -(col.hw + r)) - lx;
    } else {
      pushLz = (lz >= 0 ? col.hd + r : -(col.hd + r)) - lz;
    }
  } else {
    const d = Math.sqrt(dSq);
    const scale = (r - d) / d;
    pushLx = ox * scale;
    pushLz = oz * scale;
  }

  // Rotate local push vector back to world space (transpose of rotation matrix)
  pos.x += pushLx * col.cosY + pushLz * col.sinY;
  pos.y += -pushLx * col.sinY + pushLz * col.cosY;
  return true;
}

export function addBox(
  parent: T.Object3D,
  mat: T.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  rx = 0,
  ry = 0,
  rz = 0,
): T.Mesh {
  const m = new T.Mesh(unitBox, mat);
  m.position.set(x, y, z);
  m.scale.set(w, h, d);
  m.rotation.set(rx, ry, rz);
  m.castShadow = !(mat instanceof T.MeshStandardMaterial && mat.transparent);
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function addSlab(
  parent: T.Object3D,
  mat: T.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  radius: number,
  rx = 0,
  ry = 0,
  rz = 0,
): T.Mesh {
  const key = `${w.toFixed(4)}/${h.toFixed(4)}/${d.toFixed(4)}/${radius.toFixed(4)}`;
  let geo = shapeCache.get(key);
  if (!geo) {
    geo = new RoundedBoxGeometry(w, h, d, 1, radius);
    shapeCache.set(key, geo);
  }
  const m = new T.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = !(mat instanceof T.MeshStandardMaterial && mat.transparent);
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function addRod(
  parent: T.Object3D,
  mat: T.Material,
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  radius: number,
  sides = 10,
): T.Mesh {
  const key = `cyl/${sides}`;
  let geo = shapeCache.get(key);
  if (!geo) {
    geo = new T.CylinderGeometry(1, 1, 1, sides);
    shapeCache.set(key, geo);
  }
  const m = new T.Mesh(geo, mat);
  tmpVec.set(x2 - x1, y2 - y1, z2 - z1);
  const len = tmpVec.length();
  m.position.set((x1 + x2) * 0.5, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
  m.scale.set(radius, Math.max(0.0001, len), radius);
  m.quaternion.setFromUnitVectors(upAxis, tmpVec.normalize());
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function addCylinder(
  parent: T.Object3D,
  mat: T.Material,
  x: number,
  y: number,
  z: number,
  rTop: number,
  rBot: number,
  h: number,
  sides = 16,
  rx = 0,
  ry = 0,
  rz = 0,
): T.Mesh {
  const key = `c/${rTop.toFixed(4)}/${rBot.toFixed(4)}/${h.toFixed(4)}/${sides}`;
  let geo = shapeCache.get(key);
  if (!geo) {
    geo = new T.CylinderGeometry(rTop, rBot, h, sides);
    shapeCache.set(key, geo);
  }
  const m = new T.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = !(mat instanceof T.MeshStandardMaterial && mat.transparent);
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function addBall(
  parent: T.Object3D,
  mat: T.Material,
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number,
): T.Mesh {
  const m = new T.Mesh(unitSphere, mat);
  m.position.set(x, y, z);
  m.scale.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function makePaint(
  color: T.ColorRepresentation,
  roughness = 0.65,
  metalness = 0.08,
  opts?: {
    emissive?: T.ColorRepresentation;
    emissiveIntensity?: number;
    finish?: string;
    side?: T.Side;
    transparent?: boolean;
    opacity?: number;
  },
): T.MeshStandardMaterial {
  const hex = new T.Color(color).getHex();
  const key = [
    hex,
    roughness.toFixed(2),
    metalness.toFixed(2),
    opts?.emissiveIntensity ?? 0,
    opts?.finish ?? '',
    opts?.side ?? T.FrontSide,
    opts?.transparent ? opts?.opacity ?? 1 : 1,
  ].join('|');
  let mat = paintCache.get(key);
  if (!mat) {
    mat = new T.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      emissive: opts?.emissive ?? color,
      emissiveIntensity: opts?.emissiveIntensity ?? 0,
      side: opts?.side ?? T.FrontSide,
      transparent: opts?.transparent ?? false,
      opacity: opts?.opacity ?? 1,
    });
    if (opts?.finish) mat.userData.finish = opts.finish;
    paintCache.set(key, mat);
  }
  return mat;
}

export function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function scaleAndShiftUnitBoxPiece(
  src: T.Mesh,
  axisCol: 0 | 8,
  t0: number,
  t1: number,
  newMinY: number,
  newMaxY: number,
  origMinY: number,
  origMaxY: number,
): T.Mesh {
  const clone = src.clone(false);
  clone.matrixWorld.copy(src.matrixWorld);
  const me = clone.matrixWorld.elements;
  const spanT = t1 - t0;
  const midT = (t0 + t1) * 0.5;
  me[12] += me[axisCol] * midT;
  me[13] += me[axisCol + 1] * midT;
  me[14] += me[axisCol + 2] * midT;
  me[axisCol] *= spanT;
  me[axisCol + 1] *= spanT;
  me[axisCol + 2] *= spanT;
  const fullH = Math.max(origMaxY - origMinY, 0.001);
  if (newMinY > origMinY + 0.01 || newMaxY < origMaxY - 0.01) {
    const newH = Math.max(newMaxY - newMinY, 0.01);
    const ratio = newH / fullH;
    me[4] *= ratio;
    me[5] *= ratio;
    me[6] *= ratio;
    me[13] = (newMinY + newMaxY) * 0.5;
  }
  return clone;
}

function applyMeshCutouts(obj: T.Mesh): T.Mesh[] {
  if (obj.userData.interiorGenerated || obj.userData.noCutout) return [obj];
  if (doorwayCutouts.length > 0 && obj.geometry === unitBox) {
    // Most boxes are nowhere near a doorway. Reject using a rotation-independent
    // bound before allocating piece lists or projecting onto individual door axes.
    const m = obj.matrixWorld.elements;
    const radius = (Math.hypot(m[0], m[2]) + Math.hypot(m[8], m[10])) * 0.5;
    const halfHeight = Math.hypot(m[4], m[5], m[6]) * 0.5;
    let pieces: T.Mesh[] = [obj];
    for (const cut of doorwayCutouts) {
      const reach = radius + cut.halfW + cut.halfD;
      if (Math.abs(m[12] - cut.x) > reach || Math.abs(m[14] - cut.z) > reach ||
          m[13] - halfHeight >= cut.maxY - 0.02 || m[13] + halfHeight <= cut.minY + 0.02) continue;
      const nextPieces: T.Mesh[] = [];
      for (const piece of pieces) {
        const e = piece.matrixWorld.elements;
        const wx = e[12];
        const wy = e[13];
        const wz = e[14];
        const fullH = Math.hypot(e[4], e[5], e[6]);
        const halfY = fullH * 0.5;
        const meshMinY = wy - halfY;
        const meshMaxY = wy + halfY;
        if (meshMinY >= cut.maxY - 0.02 || meshMaxY <= cut.minY + 0.02) {
          nextPieces.push(piece);
          continue;
        }
        const dx = wx - cut.x;
        const dz = wz - cut.z;
        const lx = dx * cut.cosY - dz * cut.sinY;
        const lz = dx * cut.sinY + dz * cut.cosY;
        const ux = e[0];
        const uz = e[2];
        const vx = e[8];
        const vz = e[10];
        const uLx = 0.5 * (ux * cut.cosY - uz * cut.sinY);
        const uLz = 0.5 * (ux * cut.sinY + uz * cut.cosY);
        const vLx = 0.5 * (vx * cut.cosY - vz * cut.sinY);
        const vLz = 0.5 * (vx * cut.sinY + vz * cut.cosY);
        const halfSpanLx = Math.abs(uLx) + Math.abs(vLx);
        const halfSpanLz = Math.abs(uLz) + Math.abs(vLz);
        if (Math.abs(lx) > halfSpanLx + cut.halfW || Math.abs(lz) > halfSpanLz + cut.halfD) {
          nextPieces.push(piece);
          continue;
        }

        // Split horizontally along whichever local axis aligns predominantly with cut's Z span
        const alongIsV = Math.abs(vLz) >= Math.abs(uLz);
        const axisCol: 0 | 8 = alongIsV ? 8 : 0;
        const alongProj = alongIsV ? vLz : uLz;
        const alongLen = alongIsV ? Math.hypot(vx, vz) : Math.hypot(ux, uz);
        if (Math.abs(alongProj) > 0.2 && alongLen > cut.halfD * 2 + 0.15) {
          const dLz = alongProj * 2;
          const ta = (-cut.halfD - lz) / dLz;
          const tb = (cut.halfD - lz) / dLz;
          const cMin = Math.max(-0.5, Math.min(ta, tb));
          const cMax = Math.min(0.5, Math.max(ta, tb));
          if (cMax - cMin <= 0.015) {
            nextPieces.push(piece);
            continue;
          }
          if (cMin > -0.49) {
            nextPieces.push(scaleAndShiftUnitBoxPiece(piece, axisCol, -0.5, cMin, meshMinY, meshMaxY, meshMinY, meshMaxY));
          }
          if (0.5 - cMax > 0.01) {
            nextPieces.push(scaleAndShiftUnitBoxPiece(piece, axisCol, cMax, 0.5, meshMinY, meshMaxY, meshMinY, meshMaxY));
          }
          if (meshMaxY > cut.maxY + 0.04) {
            nextPieces.push(scaleAndShiftUnitBoxPiece(piece, axisCol, cMin, cMax, cut.maxY, meshMaxY, meshMinY, meshMaxY));
          }
        } else if (meshMaxY > cut.maxY + 0.04) {
          nextPieces.push(scaleAndShiftUnitBoxPiece(piece, axisCol, -0.5, 0.5, cut.maxY, meshMaxY, meshMinY, meshMaxY));
        }
      }
      pieces = nextPieces;
      if (pieces.length === 0) break;
    }
    return pieces;
  }
  if (roofHatchCutouts.length > 0 && obj.geometry instanceof T.ShapeGeometry) {
    const wy = obj.matrixWorld.elements[13];
    for (const hatch of roofHatchCutouts) {
      if (Math.abs(wy - hatch.y) > 0.05) continue;
      if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
      const bb = obj.geometry.boundingBox;
      if (!bb) continue;
      let oMinX = Infinity, oMaxX = -Infinity, oMinZ = Infinity, oMaxZ = -Infinity;
      for (const [ox, oz] of hatch.outlineWorld) {
        if (ox < oMinX) oMinX = ox;
        if (ox > oMaxX) oMaxX = ox;
        if (oz < oMinZ) oMinZ = oz;
        if (oz > oMaxZ) oMaxZ = oz;
      }
      if (
        Math.abs(bb.min.x - oMinX) < 0.6 &&
        Math.abs(bb.max.x - oMaxX) < 0.6 &&
        Math.abs(-bb.max.y - oMinZ) < 0.6 &&
        Math.abs(-bb.min.y - oMaxZ) < 0.6
      ) {
        const shape = new T.Shape(hatch.outlineWorld.map(([x, z]) => new T.Vector2(x, -z)));
        for (const hole of hatch.holesWorld) {
          shape.holes.push(new T.Shape(hole.map(([x, z]) => new T.Vector2(x, -z))));
        }
        const geo = new T.ShapeGeometry(shape);
        const uv = geo.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 3, uv.getY(i) / 3);
        const clone = obj.clone(false);
        clone.geometry = geo;
        clone.matrixWorld.copy(obj.matrixWorld);
        return [clone];
      }
    }
  }
  return [obj];
}

/**
 * Static mesh batcher inspired by norio/tokyo-platform:
 * merges static meshes sharing a material (or untextured paint materials via vertex colors)
 * to keep draw calls low while preserving exact shadows and world-space shaders.
 */
export function batchStaticGroup(root: T.Group): T.Group {
  type Batch = { meshes: T.Mesh[]; material: T.Material; isPaint: boolean; bakeColor: boolean };
  const batches = new Map<string, Batch>();
  const world = new T.Group();
  const defaultCompile = T.Material.prototype.onBeforeCompile;
  root.updateMatrixWorld(true);

  root.traverseVisible((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    if (obj.userData.noBatch || obj instanceof T.InstancedMesh || Array.isArray(obj.material)) {
      const clone = obj.clone(false);
      clone.matrix.copy(obj.matrixWorld);
      clone.matrixAutoUpdate = false;
      world.add(clone);
      return;
    }
    const pieces = applyMeshCutouts(obj);
    for (const effective of pieces) {
      if (Array.isArray(effective.material)) {
        const clone = effective.clone();
        clone.applyMatrix4(effective.matrixWorld);
        clone.matrixAutoUpdate = false;
        world.add(clone);
        continue;
      }
      const mat: T.Material = effective.material;
      const sh = effective.castShadow ? 1 : 0;
      const hasCustomShader = mat.onBeforeCompile !== defaultCompile;
      const isPaint =
        mat instanceof T.MeshStandardMaterial &&
        !(mat instanceof T.MeshPhysicalMaterial) &&
        !hasCustomShader &&
        !mat.map &&
        !mat.normalMap &&
        !mat.roughnessMap &&
        !mat.alphaMap &&
        !mat.transparent &&
        !mat.vertexColors &&
        mat.emissiveIntensity === 0 &&
        !mat.userData.finish;

      const isBasicMergeable =
        !isPaint &&
        mat instanceof T.MeshBasicMaterial &&
        !hasCustomShader &&
        !mat.map &&
        !mat.alphaMap &&
        !mat.vertexColors;

      const isTexturedStdMergeable =
        !isPaint &&
        !isBasicMergeable &&
        mat instanceof T.MeshStandardMaterial &&
        !(mat instanceof T.MeshPhysicalMaterial) &&
        !hasCustomShader &&
        !mat.vertexColors &&
        !mat.emissiveMap &&
        !mat.envMap &&
        mat.emissiveIntensity === 0 &&
        !mat.userData.finish;

      let key: string;
      let bakeColor = isPaint;
      if (isPaint) {
        key = `paint/${mat.side}/${sh}`;
      } else if (isBasicMergeable) {
        bakeColor = true;
        key = `basic/${mat.side}/${mat.transparent ? mat.opacity.toFixed(2) : 'op'}/${mat.depthWrite ? 1 : 0}/${sh}`;
      } else if (isTexturedStdMergeable) {
        bakeColor = true;
        const m = mat as T.MeshStandardMaterial;
        key = [
          'std',
          m.map?.uuid ?? '',
          m.normalMap?.uuid ?? '',
          m.roughnessMap?.uuid ?? '',
          m.alphaMap?.uuid ?? '',
          m.side,
          m.transparent ? m.opacity.toFixed(2) : 'op',
          m.alphaTest.toFixed(2),
          (Math.round(m.roughness * 20) / 20).toFixed(2),
          (Math.round(m.metalness * 20) / 20).toFixed(2),
          sh,
        ].join('/');
      } else {
        key = `${mat.uuid}/${sh}`;
      }

      let b = batches.get(key);
      if (!b) {
        let targetMat: T.Material = mat;
        if (isPaint) {
          const pm = new T.MeshStandardMaterial({ side: mat.side, vertexColors: true, roughness: 0.65, metalness: 0.1 });
          pm.userData.finish = 'paint';
          targetMat = pm;
        } else if (isBasicMergeable) {
          const bm = mat as T.MeshBasicMaterial;
          targetMat = new T.MeshBasicMaterial({
            color: 0xffffff,
            vertexColors: true,
            side: bm.side,
            transparent: bm.transparent,
            opacity: bm.opacity,
            depthWrite: bm.depthWrite,
          });
        } else if (isTexturedStdMergeable) {
          const sm = (mat as T.MeshStandardMaterial).clone();
          sm.color.setHex(0xffffff);
          sm.vertexColors = true;
          targetMat = sm;
        }
        b = { meshes: [], material: targetMat, isPaint, bakeColor };
        batches.set(key, b);
      }
      b.meshes.push(effective);
    }
  });

  const v = new T.Vector3();
  const nm = new T.Matrix3();

  for (const batch of batches.values()) {
    let vertCount = 0;
    let idxCount = 0;
    for (const m of batch.meshes) {
      const g = m.geometry;
      vertCount += g.attributes.position.count;
      idxCount += g.index ? g.index.count : g.attributes.position.count;
    }
    if (vertCount === 0) continue;

    const positions = new Float32Array(vertCount * 3);
    const normals = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const colors = batch.bakeColor ? new Float32Array(vertCount * 3) : null;
    const indices = vertCount > 65535 ? new Uint32Array(idxCount) : new Uint16Array(idxCount);

    let vBase = 0;
    let iOff = 0;
    let castShadow = false;

    for (const m of batch.meshes) {
      if (m.castShadow) castShadow = true;
      const g = m.geometry;
      if (!g.attributes.normal) g.computeVertexNormals();
      const pos = g.attributes.position;
      const norm = g.attributes.normal;
      const uv = g.attributes.uv;
      const tint = g.attributes.color;
      const mat = m.material as T.MeshStandardMaterial;
      nm.getNormalMatrix(m.matrixWorld);

      for (let i = 0; i < pos.count; i++) {
        const o3 = (vBase + i) * 3;
        const o2 = (vBase + i) * 2;
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        positions[o3] = v.x;
        positions[o3 + 1] = v.y;
        positions[o3 + 2] = v.z;

        v.fromBufferAttribute(norm, i).applyNormalMatrix(nm);
        normals[o3] = v.x;
        normals[o3 + 1] = v.y;
        normals[o3 + 2] = v.z;

        if (batch.isPaint) {
          uvs[o2] = mat.roughness;
          uvs[o2 + 1] = mat.metalness;
        } else if (uv) {
          uvs[o2] = uv.getX(i);
          uvs[o2 + 1] = uv.getY(i);
        }
        if (colors) {
          colors[o3] = mat.color.r * (tint?.getX(i) ?? 1);
          colors[o3 + 1] = mat.color.g * (tint?.getY(i) ?? 1);
          colors[o3 + 2] = mat.color.b * (tint?.getZ(i) ?? 1);
        }
      }

      const len = g.index ? g.index.count : pos.count;
      const flip = m.matrixWorld.determinant() < 0;
      for (let i = 0; i < len; i += 3) {
        const a = vBase + (g.index ? g.index.getX(i) : i);
        const b = vBase + (g.index ? g.index.getX(i + 1) : i + 1);
        const c = vBase + (g.index ? g.index.getX(i + 2) : i + 2);
        indices[iOff++] = a;
        indices[iOff++] = flip ? c : b;
        indices[iOff++] = flip ? b : c;
      }
      vBase += pos.count;
    }

    const merged = new T.BufferGeometry();
    merged.setIndex(new T.BufferAttribute(indices, 1));
    merged.setAttribute('position', new T.BufferAttribute(positions, 3));
    merged.setAttribute('normal', new T.BufferAttribute(normals, 3));
    merged.setAttribute('uv', new T.BufferAttribute(uvs, 2));
    if (colors) merged.setAttribute('color', new T.BufferAttribute(colors, 3));

    const mesh = new T.Mesh(merged, batch.material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    world.add(mesh);
  }

  return world;
}
