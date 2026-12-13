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

export const staticObstacles: StaticObstacle[] = [];

export function resetObstacles(): void {
  staticObstacles.length = 0;
}

export function addObstacle(x: number, z: number, width: number, depth: number, tag?: string): void {
  staticObstacles.push({ x, z, hw: width * 0.5, hd: depth * 0.5, tag });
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

/**
 * Static mesh batcher inspired by norio/tokyo-platform:
 * merges static meshes sharing a material (or untextured paint materials via vertex colors)
 * to keep draw calls low while preserving exact shadows and world-space shaders.
 */
export function batchStaticGroup(root: T.Group): T.Group {
  type Batch = { meshes: T.Mesh[]; material: T.Material; isPaint: boolean };
  const batches = new Map<string, Batch>();
  const world = new T.Group();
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
    const mat = obj.material;
    const isPaint =
      mat instanceof T.MeshStandardMaterial &&
      !mat.map &&
      !mat.normalMap &&
      !mat.roughnessMap &&
      !mat.alphaMap &&
      !mat.transparent &&
      !mat.vertexColors &&
      mat.emissiveIntensity === 0 &&
      !mat.userData.finish;

    const key = isPaint ? `paint/${mat.side}/${obj.castShadow ? 1 : 0}` : `${mat.uuid}/${obj.castShadow ? 1 : 0}`;
    let b = batches.get(key);
    if (!b) {
      const targetMat = isPaint
        ? new T.MeshStandardMaterial({ side: mat.side, vertexColors: true, roughness: 0.65, metalness: 0.1 })
        : mat;
      if (isPaint) targetMat.userData.finish = 'paint';
      b = { meshes: [], material: targetMat, isPaint };
      batches.set(key, b);
    }
    b.meshes.push(obj);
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
    const colors = batch.isPaint ? new Float32Array(vertCount * 3) : null;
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

        v.fromBufferAttribute(norm, i).applyNormalMatrix(nm).normalize();
        normals[o3] = v.x;
        normals[o3 + 1] = v.y;
        normals[o3 + 2] = v.z;

        if (batch.isPaint) {
          uvs[o2] = mat.roughness;
          uvs[o2 + 1] = mat.metalness;
          colors![o3] = mat.color.r * (tint?.getX(i) ?? 1);
          colors![o3 + 1] = mat.color.g * (tint?.getY(i) ?? 1);
          colors![o3 + 2] = mat.color.b * (tint?.getZ(i) ?? 1);
        } else if (uv) {
          uvs[o2] = uv.getX(i);
          uvs[o2 + 1] = uv.getY(i);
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
