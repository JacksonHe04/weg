import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { staticObstacles, type StaticObstacle } from '../worlds/school/campus/parts';
import { resolveCharacterCollision } from '../worlds/school/characters/characterCollision';
import {
  clampToOuterRoadBoundary,
  grade,
  isInsideOuterRoadBoundary,
  locate,
  planLookYaw,
  sampleGarageFloorY,
  shoreLimit,
  siteLevel,
} from '../worlds/school/campus/site';
import { getBuildingObstacles, sampleBuildingFloorY } from '../worlds/school/buildings/teachingBuildings';
import { UNDERGROUND_GARAGE } from '../worlds/school/campus/campusPlan';
import { resource, worldKey } from '../platform/storage';

const { clamp, damp } = T.MathUtils;

export type VehicleKind = 'bicycle' | 'scooter' | 'sedan';
export type VehicleCameraMode = 'first' | 'third';

export const VEHICLE_ASSET_FILES: Record<VehicleKind, string> = {
  bicycle: 'vehicles/bicycle.glb',
  scooter: 'vehicles/scooter.glb',
  sedan: 'vehicles/sedan.glb',
};

export interface VehicleInput {
  /** +1 accelerate forward (W), -1 brake/reverse (S), 0 coast */
  throttle: number;
  /** -1 steer left (A), +1 steer right (D) */
  steer: number;
  /** Spacebar handbrake */
  brake?: boolean;
  /** Shift sprint / sport throttle */
  boost?: boolean;
}

export interface VehicleCollisionResult {
  x: number;
  z: number;
  hit: boolean;
}

export type VehicleCollisionChecker = (
  x: number,
  z: number,
  footY: number,
  radius: number,
) => VehicleCollisionResult;

export interface VehicleSeatPose {
  /** World-space eye position for first-person driving (inside car cockpit or on saddle) */
  eyePos: T.Vector3;
  /** World-space third-person camera position behind and above vehicle */
  thirdPersonCameraPos: T.Vector3;
  /** World-space look-at target for third-person camera */
  thirdPersonLookAt: T.Vector3;
  /** World-space anchor where player FatGuga rider sits */
  riderAnchorPos: T.Vector3;
  /** Vehicle world yaw (radians, -Z forward at yaw=0) */
  yaw: number;
  /** Pitch along ramp/slope (radians) */
  pitch: number;
  /** Roll lean when turning (radians) */
  roll: number;
  /** Current signed forward speed (m/s) */
  speed: number;
  /** Current steering angle (radians) */
  steerAngle: number;
  /** Rider posture identifier */
  posture: 'ride-bike' | 'ride-scooter' | 'drive-sedan';
  /** False for sedan 1P (player sits inside cabin without belly blocking steering wheel); true for 2-wheelers & 3P */
  showRiderInFirstPerson: boolean;
}

export interface VehicleNearbyInfo {
  vehicle: VehicleInstance;
  distance: number;
  prompt: string;
}

export interface VehicleSpec {
  kind: VehicleKind;
  label: string;
  mountPrompt: string;
  maxSpeed: number;
  reverseSpeed: number;
  accel: number;
  brakeDecel: number;
  coastDrag: number;
  wheelbase: number;
  maxSteer: number;
  wheelRadius: number;
  length: number;
  width: number;
  height: number;
  colliderRadius: number;
  colliderOffsetsZ: readonly number[];
  mountRadius: number;
  eyeLocal: readonly [number, number, number];
  riderLocal: readonly [number, number, number];
  thirdCamDistance: number;
  thirdCamHeight: number;
}

const VEHICLE_SPECS: Record<VehicleKind, VehicleSpec> = {
  bicycle: {
    kind: 'bicycle',
    label: '校园自行车',
    mountPrompt: '[F] 骑上自行车',
    maxSpeed: 7.5,
    reverseSpeed: 2.0,
    accel: 5.4,
    brakeDecel: 10.5,
    coastDrag: 1.4,
    wheelbase: 1.08,
    maxSteer: 0.56,
    wheelRadius: 0.33,
    length: 1.82,
    width: 0.56,
    height: 1.02,
    colliderRadius: 0.34,
    colliderOffsetsZ: [-0.46, 0.46],
    mountRadius: 2.6,
    eyeLocal: [0, 1.38, 0.14],
    riderLocal: [0, 0.54, 0.24],
    thirdCamDistance: 3.1,
    thirdCamHeight: 1.65,
  },
  scooter: {
    kind: 'scooter',
    label: '校园电动车',
    mountPrompt: '[F] 骑上电动车',
    maxSpeed: 12.2,
    reverseSpeed: 2.8,
    accel: 8.2,
    brakeDecel: 14.0,
    coastDrag: 1.9,
    wheelbase: 1.18,
    maxSteer: 0.48,
    wheelRadius: 0.21,
    length: 1.76,
    width: 0.68,
    height: 1.18,
    colliderRadius: 0.38,
    colliderOffsetsZ: [-0.46, 0.46],
    mountRadius: 2.7,
    eyeLocal: [0, 1.36, 0.16],
    riderLocal: [0, 0.48, 0.24],
    thirdCamDistance: 3.3,
    thirdCamHeight: 1.75,
  },
  sedan: {
    kind: 'sedan',
    label: '校园轿车',
    mountPrompt: '[F] 进入车内驾驶',
    maxSpeed: 18.2,
    reverseSpeed: 6.2,
    accel: 8.8,
    brakeDecel: 19.0,
    coastDrag: 2.3,
    wheelbase: 2.7,
    maxSteer: 0.52,
    wheelRadius: 0.32,
    length: 4.46,
    width: 1.92,
    height: 1.5,
    colliderRadius: 0.88,
    colliderOffsetsZ: [-1.32, 0, 1.32],
    mountRadius: 3.0,
    // Left-hand drive cockpit eye position right behind steering wheel (-0.36, 0.87, -0.34)
    eyeLocal: [-0.36, 1.17, 0.08],
    riderLocal: [-0.36, 0.38, 0.1],
    thirdCamDistance: 5.5,
    thirdCamHeight: 2.25,
  },
};

export interface VehicleSpawnDef {
  id: string;
  kind: VehicleKind;
  /** Plan [e, v] position */
  plan: readonly [number, number];
  /** Plan heading in degrees (0 = North -v, 90 = East +e, 180 = South +v, -90 = West -e) */
  planDeg: number;
  /** Optional explicit world Y (e.g. underground garage floor); defaults to siteLevel(x, z) */
  y?: number;
  /** Paint color hex */
  color: number;
}

const BIKE_COLORS = [0x1f242b, 0xf2f4f7, 0x7cb5dc, 0xe8dfd0, 0xc9423a] as const;
const SCOOTER_COLORS = [0xf2f4f7, 0x20242b, 0x7bb4da, 0xe8dfd0, 0xc74038] as const;
const SEDAN_COLORS = [0xb6bcc5, 0x1b1e24, 0xf2f4f7, 0x233857] as const;

const GARAGE_FLOOR_Y = grade + UNDERGROUND_GARAGE.hall.floorYOffset;

function shedLocalToPlan(
  cx: number,
  cy: number,
  deg: number,
  lx: number,
  lz: number,
): [number, number] {
  const rad = (deg * Math.PI) / 180;
  const sinR = Math.sin(rad);
  const cosR = Math.cos(rad);
  // +X_local = [-sinR, cosR] (South at deg=0), +Z_local = [-cosR, -sinR] (West at deg=0)
  return [cx - lx * sinR - lz * cosR, cy + lx * cosR - lz * sinR];
}

function buildCampusSpawns(): VehicleSpawnDef[] {
  const spawns: VehicleSpawnDef[] = [];

  // 1. Teaching building West sheds: shed-west-1 (bikes), shed-west-2 (bikes), shed-west-5 (scooters)
  // (shed-west-3 & shed-west-4 already hold static props in gatesAndPerimeter.ts)
  for (let i = 0; i < 6; i++) {
    const v = 268 + i * 3.8;
    spawns.push({
      id: `bike-west1-${i}`,
      kind: 'bicycle',
      plan: [62.2 + (i % 2) * 1.1, v],
      planDeg: 90 + (i % 3 - 1) * 6,
      color: BIKE_COLORS[i % BIKE_COLORS.length],
    });
  }
  for (let i = 0; i < 6; i++) {
    const v = 300 + i * 3.8;
    spawns.push({
      id: `bike-west2-${i}`,
      kind: 'bicycle',
      plan: [62.8 + (i % 2) * 1.1, v],
      planDeg: 88 + (i % 3 - 1) * 5,
      color: BIKE_COLORS[(i + 2) % BIKE_COLORS.length],
    });
  }
  for (let i = 0; i < 6; i++) {
    const v = 396 + i * 3.8;
    spawns.push({
      id: `scooter-west5-${i}`,
      kind: 'scooter',
      plan: [64.6 + (i % 2) * 1.2, v],
      planDeg: 90 + (i % 3 - 1) * 5,
      color: SCOOTER_COLORS[i % SCOOTER_COLORS.length],
    });
  }

  // 2. Convenient bikes & scooters along central avenue near T1 / 602 & SE 2:1 shed apron
  spawns.push(
    { id: 'bike-t1-ave-1', kind: 'bicycle', plan: [188.8, 412.0], planDeg: 175, color: BIKE_COLORS[2] },
    { id: 'bike-t1-ave-2', kind: 'bicycle', plan: [188.8, 414.2], planDeg: 182, color: BIKE_COLORS[4] },
    { id: 'scooter-t1-ave-1', kind: 'scooter', plan: [189.0, 398.5], planDeg: 178, color: SCOOTER_COLORS[0] },
    { id: 'scooter-t1-ave-2', kind: 'scooter', plan: [189.0, 395.8], planDeg: 172, color: SCOOTER_COLORS[2] },
    // SE 2:1 shed outer south apron (clear of interior shed static scooters)
    { id: 'scooter-se-shed-1', kind: 'scooter', plan: [204.2, 233.0], planDeg: 180, color: SCOOTER_COLORS[1] },
    { id: 'scooter-se-shed-2', kind: 'scooter', plan: [206.0, 233.0], planDeg: 176, color: SCOOTER_COLORS[3] },
    { id: 'bike-se-shed-1', kind: 'bicycle', plan: [202.2, 232.6], planDeg: 184, color: BIKE_COLORS[0] },
    // Near South Gate west shed (shed-gate-w1 south edge)
    { id: 'scooter-gate-1', kind: 'scooter', plan: [182.0, 480.8], planDeg: 180, color: SCOOTER_COLORS[4] },
    { id: 'bike-gate-1', kind: 'bicycle', plan: [185.0, 480.8], planDeg: 174, color: BIKE_COLORS[1] },
  );

  // 3. A1 East Stone Plaza (plaza-a1-east: e 163.5..194.5, v 441..473)
  spawns.push(
    { id: 'sedan-a1-1', kind: 'sedan', plan: [188.5, 447.5], planDeg: -90, color: SEDAN_COLORS[0] },
    { id: 'sedan-a1-2', kind: 'sedan', plan: [188.5, 454.5], planDeg: -90, color: SEDAN_COLORS[2] },
    { id: 'sedan-a1-3', kind: 'sedan', plan: [188.5, 461.5], planDeg: -90, color: SEDAN_COLORS[3] },
  );

  // 4. South Gate East Parking Lot (plaza-gate-east-lot: e 239..286, v 444..473)
  spawns.push(
    { id: 'sedan-eastlot-1', kind: 'sedan', plan: [248.0, 463.5], planDeg: 0, color: SEDAN_COLORS[1] },
    { id: 'sedan-eastlot-2', kind: 'sedan', plan: [255.0, 463.5], planDeg: 0, color: SEDAN_COLORS[0] },
    { id: 'sedan-eastlot-3', kind: 'sedan', plan: [262.0, 463.5], planDeg: 0, color: SEDAN_COLORS[2] },
  );

  // 5. South Gate Outside Furong Avenue (road-furong-ave: v ~513..524)
  spawns.push(
    { id: 'sedan-furong-1', kind: 'sedan', plan: [204.0, 510.2], planDeg: 90, color: SEDAN_COLORS[3] },
    { id: 'sedan-furong-2', kind: 'sedan', plan: [248.0, 511.0], planDeg: 90, color: SEDAN_COLORS[0] },
    { id: 'sedan-furong-3', kind: 'sedan', plan: [264.0, 524.5], planDeg: -90, color: SEDAN_COLORS[1] },
  );

  // 6. Underground Garage Hall (underground bay floorY = grade - 3.6, clear of static scooters)
  spawns.push(
    { id: 'sedan-garage-1', kind: 'sedan', plan: [204.5, 226.5], planDeg: 0, y: GARAGE_FLOOR_Y, color: SEDAN_COLORS[2] },
    { id: 'sedan-garage-2', kind: 'sedan', plan: [211.0, 226.5], planDeg: 0, y: GARAGE_FLOOR_Y, color: SEDAN_COLORS[1] },
    { id: 'sedan-garage-3', kind: 'sedan', plan: [210.5, 212.5], planDeg: 180, y: GARAGE_FLOOR_Y, color: SEDAN_COLORS[0] },
  );

  // 7. East Gate E5 South Carport (shed-e5-s: [300.0, 233.51], deg=-2.5) (#054 / #139)
  const e5CarSpecs: readonly [number, number, number][] = [
    [-19.5, SEDAN_COLORS[2], 177.5],
    [-14.2, SEDAN_COLORS[1], -2.5],
    [-9.0, SEDAN_COLORS[1], -2.5],
    [-3.5, SEDAN_COLORS[3], -2.5],
    [3.8, SEDAN_COLORS[0], -2.5],
    [10.8, SEDAN_COLORS[2], -2.5],
    [16.8, SEDAN_COLORS[1], -2.5],
  ];
  e5CarSpecs.forEach(([cz, color, planDeg], idx) => {
    spawns.push({
      id: `sedan-e5-${idx + 1}`,
      kind: 'sedan',
      plan: shedLocalToPlan(300.0, 233.51, -2.5, 0.35, cz),
      planDeg,
      color,
    });
  });

  // 8. South Gate West Carport (shed-gate-w2: [209.04, 457.98], deg=0) (#140)
  const gateW2Specs: readonly [number, number][] = [
    [-8.2, SEDAN_COLORS[0]],
    [-2.5, SEDAN_COLORS[1]],
    [3.2, SEDAN_COLORS[2]],
  ];
  gateW2Specs.forEach(([lx, color], idx) => {
    spawns.push({
      id: `sedan-gatew2-${idx + 1}`,
      kind: 'sedan',
      plan: shedLocalToPlan(209.04, 457.98, 0, lx, 0.2),
      planDeg: 90,
      color,
    });
  });

  // 9. Accessible scooters at canteen south-plaza shed & east road shelter (#019 / #054)
  spawns.push(
    { id: 'scooter-canteen-south-1', kind: 'scooter', plan: shedLocalToPlan(233.3, 189.5, -2.0, 23.2, 0.2), planDeg: 94, color: SCOOTER_COLORS[0] },
    { id: 'scooter-canteen-north-1', kind: 'scooter', plan: shedLocalToPlan(233.3, 189.5, -2.0, -23.0, 0.2), planDeg: 88, color: SCOOTER_COLORS[2] },
    { id: 'scooter-e5-1', kind: 'scooter', plan: shedLocalToPlan(300.0, 233.51, -2.5, 0.2, 20.6), planDeg: 0, color: SCOOTER_COLORS[0] },
    { id: 'scooter-e5-2', kind: 'scooter', plan: shedLocalToPlan(300.0, 233.51, -2.5, 0.2, 21.8), planDeg: 175, color: SCOOTER_COLORS[1] },
  );

  return spawns;
}

export const CAMPUS_VEHICLE_SPAWNS: readonly VehicleSpawnDef[] = buildCampusSpawns();

function planDegToWorldYaw(planPoint: readonly [number, number], planDeg: number): number {
  const rad = (planDeg * Math.PI) / 180;
  return planLookYaw(planPoint, [planPoint[0] + Math.sin(rad), planPoint[1] - Math.cos(rad)]);
}

/**
 * Re-centers an articulated sub-part into a pivot group placed at its bounding-box center,
 * so rotating the returned pivot rotates cleanly around the sub-part's true axle / center.
 */
function wrapPivotAtCenter(node: T.Object3D): T.Group {
  const box = new T.Box3().setFromObject(node);
  const center = box.getCenter(new T.Vector3());
  const pivot = new T.Group();
  pivot.name = `${node.name}_pivot`;
  pivot.position.copy(center);
  const parent = node.parent;
  if (parent) {
    parent.add(pivot);
    parent.remove(node);
  }
  node.position.sub(center);
  pivot.add(node);
  return pivot;
}

interface ArticulatedRig {
  root: T.Group;
  wheelsFront: T.Object3D[];
  wheelsRear: T.Object3D[];
  steerPivots: T.Object3D[];
  steeringWheel?: { pivot: T.Object3D; axis: T.Vector3 };
  steeringHandle?: { pivot: T.Object3D; axis: T.Vector3 };
  crankset?: T.Object3D;
  headlightMats: T.MeshStandardMaterial[];
  taillightMats: T.MeshStandardMaterial[];
  spinAngles: { front: number; rear: number };
}

function buildProceduralFallbackPrototype(kind: VehicleKind): T.Group {
  const g = new T.Group();
  const bodyMat = new T.MeshStandardMaterial({ name: 'body_paint', color: 0xb6bcc5, roughness: 0.35, metalness: 0.45 });
  const darkMat = new T.MeshStandardMaterial({ name: 'tire_rubber', color: 0x1e2024, roughness: 0.85, metalness: 0.05 });
  const lampMat = new T.MeshStandardMaterial({
    name: 'headlamp_l',
    color: 0xfbf7ea,
    emissive: 0xfff3d4,
    emissiveIntensity: 0.4,
    roughness: 0.15,
  });
  const tailMat = new T.MeshStandardMaterial({
    name: 'taillamp_l',
    color: 0xcf1818,
    emissive: 0xef1610,
    emissiveIntensity: 0.3,
    roughness: 0.2,
  });

  if (kind === 'sedan') {
    const body = new T.Mesh(new T.BoxGeometry(1.8, 0.72, 4.32), bodyMat);
    body.name = 'body_paint';
    body.position.set(0, 0.62, 0);
    const roof = new T.Mesh(new T.BoxGeometry(1.48, 0.48, 2.05), bodyMat);
    roof.position.set(0, 1.18, 0.22);
    g.add(body, roof);
    const wGeo = new T.CylinderGeometry(0.32, 0.32, 0.21, 14);
    wGeo.rotateZ(Math.PI / 2);
    for (const [name, x, z] of [
      ['wheel_fl', -0.78, -1.35],
      ['wheel_fr', 0.78, -1.35],
      ['wheel_rl', -0.78, 1.35],
      ['wheel_rr', 0.78, 1.35],
    ] as const) {
      const w = new T.Mesh(wGeo, darkMat);
      w.name = name;
      w.position.set(x, 0.32, z);
      g.add(w);
    }
    const hl = new T.Mesh(new T.BoxGeometry(0.28, 0.09, 0.08), lampMat);
    hl.name = 'headlight_l';
    hl.position.set(-0.62, 0.61, -2.14);
    const hr = hl.clone();
    hr.name = 'headlight_r';
    hr.position.x = 0.62;
    const tl = new T.Mesh(new T.BoxGeometry(0.32, 0.09, 0.08), tailMat);
    tl.name = 'taillight_l';
    tl.position.set(-0.6, 0.76, 2.14);
    const tr = tl.clone();
    tr.name = 'taillight_r';
    tr.position.x = 0.6;
    g.add(hl, hr, tl, tr);
  } else {
    const wr = kind === 'bicycle' ? 0.33 : 0.21;
    const wb = kind === 'bicycle' ? 0.54 : 0.59;
    const wGeo = new T.CylinderGeometry(wr, wr, kind === 'bicycle' ? 0.06 : 0.12, 14);
    wGeo.rotateZ(Math.PI / 2);
    const wf = new T.Mesh(wGeo, darkMat);
    wf.name = 'wheel_front';
    wf.position.set(0, wr, -wb);
    const wRear = new T.Mesh(wGeo, darkMat);
    wRear.name = 'wheel_rear';
    wRear.position.set(0, wr, wb);
    const frame = new T.Mesh(new T.BoxGeometry(0.28, 0.45, 1.1), bodyMat);
    frame.name = 'body_paint';
    frame.position.set(0, 0.54, 0.06);
    const bar = new T.Mesh(new T.BoxGeometry(0.56, 0.04, 0.04), darkMat);
    bar.name = 'steering_front';
    bar.position.set(0, 0.96, -0.34);
    const hl = new T.Mesh(new T.BoxGeometry(0.09, 0.09, 0.04), lampMat);
    hl.name = 'headlight';
    hl.position.set(0, 0.68, -0.66);
    const tl = new T.Mesh(new T.BoxGeometry(0.14, 0.05, 0.04), tailMat);
    tl.name = 'taillight';
    tl.position.set(0, 0.62, 0.78);
    g.add(wf, wRear, frame, bar, hl, tl);
  }
  return g;
}

function setupRigFromPrototype(proto: T.Group, kind: VehicleKind, paintColor: number): ArticulatedRig {
  const root = proto.clone(true);
  root.updateMatrixWorld(true);

  const paintMat =
    kind === 'sedan'
      ? new T.MeshPhysicalMaterial({
          color: paintColor,
          roughness: 0.22,
          metalness: 0.68,
          clearcoat: 0.78,
          clearcoatRoughness: 0.12,
        })
      : new T.MeshStandardMaterial({
          color: paintColor,
          roughness: 0.3,
          metalness: 0.35,
        });

  const headlightMats: T.MeshStandardMaterial[] = [];
  const taillightMats: T.MeshStandardMaterial[] = [];

  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const nextMats = mats.map((m) => {
      if (!(m instanceof T.MeshStandardMaterial)) return m;
      if (m.name === 'body_paint') {
        return paintMat;
      }
      if (m.name.startsWith('headlamp') || m.name === 'lamp_lens') {
        const cloned = m.clone();
        cloned.emissiveIntensity = 0.25;
        headlightMats.push(cloned);
        return cloned;
      }
      if (m.name.startsWith('taillamp') || m.name === 'tail_lens') {
        const cloned = m.clone();
        cloned.emissiveIntensity = 0.2;
        taillightMats.push(cloned);
        return cloned;
      }
      if (m.name === 'auto_glass') {
        m.color.setHex(0x101822);
        m.roughness = 0.08;
        m.metalness = 0.72;
        m.transparent = true;
        m.opacity = 0.56;
        m.depthWrite = false;
        m.side = T.DoubleSide;
      }
      return m;
    });
    obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
  });

  const wheelsFront: T.Object3D[] = [];
  const wheelsRear: T.Object3D[] = [];
  const steerPivots: T.Object3D[] = [];
  let steeringWheel: { pivot: T.Object3D; axis: T.Vector3 } | undefined;
  let steeringHandle: { pivot: T.Object3D; axis: T.Vector3 } | undefined;
  let crankset: T.Object3D | undefined;

  if (kind === 'sedan') {
    for (const wName of ['wheel_fl', 'wheel_fr']) {
      const node = root.getObjectByName(wName);
      if (node) {
        const rollPivot = wrapPivotAtCenter(node);
        const steerPivot = new T.Group();
        steerPivot.name = `${wName}_steer`;
        steerPivot.position.copy(rollPivot.position);
        rollPivot.parent?.add(steerPivot);
        rollPivot.position.set(0, 0, 0);
        steerPivot.add(rollPivot);
        steerPivots.push(steerPivot);
        wheelsFront.push(rollPivot);
      }
    }
    for (const wName of ['wheel_rl', 'wheel_rr']) {
      const node = root.getObjectByName(wName);
      if (node) wheelsRear.push(wrapPivotAtCenter(node));
    }
    const swNode = root.getObjectByName('steering_wheel');
    if (swNode) {
      const swPivot = wrapPivotAtCenter(swNode);
      // Steering column is tilted -24 deg around X in Sculta -> glTF axis (0, sin(24°), cos(24°))
      steeringWheel = {
        pivot: swPivot,
        axis: new T.Vector3(0, Math.sin((24 * Math.PI) / 180), Math.cos((24 * Math.PI) / 180)).normalize(),
      };
    }
  } else {
    const wfNode = root.getObjectByName('wheel_front');
    const wrNode = root.getObjectByName('wheel_rear');
    const stNode = root.getObjectByName('steering_front');
    const crankNode = root.getObjectByName('crankset');

    const wfPivot = wfNode ? wrapPivotAtCenter(wfNode) : undefined;
    if (wfPivot) wheelsFront.push(wfPivot);
    if (wrNode) wheelsRear.push(wrapPivotAtCenter(wrNode));
    if (crankNode) crankset = wrapPivotAtCenter(crankNode);

    if (stNode) {
      const headPivot = new T.Group();
      headPivot.name = 'steering_head_pivot';
      // Head tube origin in glTF coordinates: (0, 0.72, -0.34) for bicycle, (0, 0.72, -0.45) for scooter
      const headZ = kind === 'bicycle' ? -0.34 : -0.45;
      headPivot.position.set(0, 0.72, headZ);
      root.add(headPivot);

      stNode.parent?.remove(stNode);
      stNode.position.sub(headPivot.position);
      headPivot.add(stNode);

      if (wfPivot) {
        wfPivot.parent?.remove(wfPivot);
        wfPivot.position.sub(headPivot.position);
        headPivot.add(wfPivot);
      }
      const headAxis = kind === 'bicycle'
        ? new T.Vector3(0, 0.96, 0.28).normalize()
        : new T.Vector3(0, 0.98, 0.18).normalize();
      steeringHandle = { pivot: headPivot, axis: headAxis };
    }
  }

  return {
    root,
    wheelsFront,
    wheelsRear,
    steerPivots,
    steeringWheel,
    steeringHandle,
    crankset,
    headlightMats,
    taillightMats,
    spinAngles: { front: 0, rear: 0 },
  };
}

export class VehicleInstance {
  readonly id: string;
  readonly kind: VehicleKind;
  readonly spec: VehicleSpec;
  readonly color: number;
  readonly group: T.Group;
  private readonly rig: ArticulatedRig;

  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch = 0;
  roll = 0;
  speed = 0;
  steerAngle = 0;
  braking = false;
  mounted = false;

  constructor(def: VehicleSpawnDef, proto: T.Group) {
    this.id = def.id;
    this.kind = def.kind;
    this.spec = VEHICLE_SPECS[def.kind];
    this.color = def.color;

    const [wx, wz] = locate(def.plan);
    this.x = wx;
    this.z = wz;
    this.y = def.y ?? (sampleGarageFloorY(wx, wz, grade) ?? siteLevel(wx, wz));
    this.yaw = planDegToWorldYaw(def.plan, def.planDeg);

    this.group = new T.Group();
    this.group.name = `vehicle_${def.id}`;
    this.rig = setupRigFromPrototype(proto, def.kind, def.color);
    this.group.add(this.rig.root);
    this.syncTransform(0);
  }

  syncTransform(dt: number): void {
    this.group.position.set(this.x, this.y, this.z);
    this.group.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');

    // Spin wheels around local X (glTF -Z forward means forward rolling rotates negative X)
    const wheelOmega = this.speed / Math.max(this.spec.wheelRadius, 0.1);
    this.rig.spinAngles.front = (this.rig.spinAngles.front - wheelOmega * dt) % (Math.PI * 2);
    this.rig.spinAngles.rear = (this.rig.spinAngles.rear - wheelOmega * dt) % (Math.PI * 2);

    for (const wf of this.rig.wheelsFront) {
      wf.rotation.x = this.rig.spinAngles.front;
    }
    for (const wr of this.rig.wheelsRear) {
      wr.rotation.x = this.rig.spinAngles.rear;
    }
    if (this.rig.crankset && Math.abs(this.speed) > 0.05) {
      this.rig.crankset.rotation.x = this.rig.spinAngles.rear * 0.55;
    }

    // Ackermann steering for sedan front wheels & interior steering wheel
    if (this.kind === 'sedan') {
      const steer = this.steerAngle;
      for (let i = 0; i < this.rig.steerPivots.length; i++) {
        const sp = this.rig.steerPivots[i];
        // Slight Ackermann inner/outer bias
        const innerBias = (i === 0 && steer < 0) || (i === 1 && steer > 0) ? 1.08 : 0.94;
        sp.rotation.y = -steer * innerBias;
      }
      if (this.rig.steeringWheel) {
        this.rig.steeringWheel.pivot.quaternion.setFromAxisAngle(
          this.rig.steeringWheel.axis,
          -steer * 2.4,
        );
      }
    } else if (this.rig.steeringHandle) {
      this.rig.steeringHandle.pivot.quaternion.setFromAxisAngle(
        this.rig.steeringHandle.axis,
        -this.steerAngle,
      );
    }
  }

  updateLights(nightWeight: number): void {
    const headlightActive = this.mounted ? (nightWeight > 0.25 ? 2.4 : 0.65) : nightWeight > 0.45 ? 0.5 : 0.12;
    const taillightActive = this.braking
      ? 3.2
      : this.mounted
        ? nightWeight > 0.25
          ? 1.4
          : 0.45
        : nightWeight > 0.45
          ? 0.35
          : 0.1;

    for (const m of this.rig.headlightMats) {
      m.emissiveIntensity = headlightActive;
    }
    for (const m of this.rig.taillightMats) {
      m.emissiveIntensity = taillightActive;
    }
  }

  localToWorld(lx: number, ly: number, lz: number, target = new T.Vector3()): T.Vector3 {
    target.set(lx, ly, lz);
    target.applyEuler(new T.Euler(this.pitch, this.yaw, this.roll, 'YXZ'));
    target.x += this.x;
    target.y += this.y;
    target.z += this.z;
    return target;
  }

  getSeatPose(cameraMode: VehicleCameraMode = 'first', lookYawOffset = 0, lookPitch = 0): VehicleSeatPose {
    const [ex, ey, ez] = this.spec.eyeLocal;
    const [rx, ry, rz] = this.spec.riderLocal;
    const eyePos = this.localToWorld(ex, ey, ez);
    const riderAnchorPos = this.localToWorld(rx, ry, rz);

    const camYaw = this.yaw + lookYawOffset;
    const dist = this.spec.thirdCamDistance;
    const h = this.spec.thirdCamHeight;
    const thirdPersonLookAt = this.localToWorld(0, this.spec.height * 0.68, -0.3);
    const thirdPersonCameraPos = new T.Vector3(
      this.x + Math.sin(camYaw) * Math.cos(clamp(lookPitch * 0.45, -0.45, 0.55)) * dist,
      this.y + h + Math.sin(clamp(-lookPitch * 0.55, -0.3, 0.7)) * dist * 0.55,
      this.z + Math.cos(camYaw) * Math.cos(clamp(lookPitch * 0.45, -0.45, 0.55)) * dist,
    );

    // Clamp 3P camera inside outer road boundary and above ground
    const camXZ = { x: thirdPersonCameraPos.x, y: thirdPersonCameraPos.z };
    clampToOuterRoadBoundary(camXZ, 0.35);
    thirdPersonCameraPos.x = camXZ.x;
    thirdPersonCameraPos.z = camXZ.y;
    const minGroundY = (sampleGarageFloorY(camXZ.x, camXZ.y, this.y) ?? siteLevel(camXZ.x, camXZ.y)) + 0.45;
    if (thirdPersonCameraPos.y < minGroundY) thirdPersonCameraPos.y = minGroundY;

    const posture =
      this.kind === 'bicycle'
        ? 'ride-bike'
        : this.kind === 'scooter'
          ? 'ride-scooter'
          : 'drive-sedan';

    void cameraMode;
    return {
      eyePos,
      thirdPersonCameraPos,
      thirdPersonLookAt,
      riderAnchorPos,
      yaw: this.yaw,
      pitch: this.pitch,
      roll: this.roll,
      speed: this.speed,
      steerAngle: this.steerAngle,
      posture,
      showRiderInFirstPerson: this.kind !== 'sedan',
    };
  }
}

export interface VehicleSystem {
  readonly group: T.Group;
  readonly visualsGroup: T.Group;
  readonly vehicles: readonly VehicleInstance[];
  getMountedVehicle: () => VehicleInstance | null;
  isMounted: () => boolean;
  getNearbyVehicle: (playerPos: { x: number; y: number; z: number }) => VehicleNearbyInfo | null;
  enterVehicle: (vehicle: VehicleInstance) => VehicleSeatPose;
  exitVehicle: (collisionCheck?: VehicleCollisionChecker) => { x: number; y: number; z: number; yaw: number } | null;
  toggleMount: (
    playerPos: { x: number; y: number; z: number },
    collisionCheck?: VehicleCollisionChecker,
  ) =>
    | { action: 'entered'; vehicle: VehicleInstance; pose: VehicleSeatPose }
    | { action: 'exited'; exitPos: { x: number; y: number; z: number; yaw: number } }
    | null;
  getSeatPose: (cameraMode?: VehicleCameraMode, lookYawOffset?: number, lookPitch?: number) => VehicleSeatPose | null;
  update: (
    dt: number,
    input: VehicleInput,
    collisionCheck?: VehicleCollisionChecker,
    nightWeight?: number,
  ) => VehicleSeatPose | null;
  resolveCollision: (
    x: number,
    z: number,
    footY: number,
    eyeY: number,
    playerRadius: number,
    ignoreVehicleId?: string,
  ) => VehicleCollisionResult;
}

/**
 * Loads the 3 CC0/Sculta vehicle GLB prototypes (`bicycle`, `scooter`, `sedan`).
 * Uses WEG `/api/weg-assets/worlds/school/...` via `resource()`, with automatic fallback
 * to `public/classroom/vehicles/*.glb` or clean procedural fallback meshes when offline.
 */
export async function loadVehiclePrototypes(signal?: AbortSignal, network = signal): Promise<Map<VehicleKind, T.Group>> {
  const result = new Map<VehicleKind, T.Group>();
  const loader = new GLTFLoader();
  const entries = Object.entries(VEHICLE_ASSET_FILES) as [VehicleKind, string][];

  await Promise.all(
    entries.map(async ([kind, file]) => {
      try {
        let buf: ArrayBuffer | undefined;
        const blob = await resource(worldKey('school', file), network);
        signal?.throwIfAborted();
        if (blob) {
          buf = await blob.arrayBuffer();
        } else if (network === signal) {
          const baseUrl = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
          const resp = await fetch(`${baseUrl}classroom/${file}`, { signal }).catch(() => null);
          if (resp?.ok) {
            const ct = resp.headers.get('content-type') ?? '';
            if (!ct.includes('text/html')) {
              buf = await resp.arrayBuffer();
            }
          }
        }
        signal?.throwIfAborted();
        if (buf && buf.byteLength > 12) {
          const parsed = await loader.parseAsync(buf, '');
          result.set(kind, parsed.scene);
          return;
        }
      } catch (err) {
        if (signal?.aborted) throw err;
      }
      result.set(kind, buildProceduralFallbackPrototype(kind));
    }),
  );

  return result;
}

function pushCircleOutOfSegment2D(
  pos: { x: number; y: number },
  r: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  halfT: number,
): boolean {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) return false;
  const t = clamp(((pos.x - ax) * vx + (pos.y - az) * vz) / lenSq, 0, 1);
  const cx = ax + vx * t;
  const cz = az + vz * t;
  const dx = pos.x - cx;
  const dz = pos.y - cz;
  const minDist = r + halfT;
  const dSq = dx * dx + dz * dz;
  if (dSq >= minDist * minDist || dSq < 1e-9) return false;
  const d = Math.sqrt(dSq);
  const push = (minDist - d) / d;
  pos.x += dx * push;
  pos.y += dz * push;
  return true;
}

function pushCircleOutOfObstacle2D(pos: { x: number; y: number }, r: number, obs: StaticObstacle): boolean {
  const cx = clamp(pos.x, obs.x - obs.hw, obs.x + obs.hw);
  const cz = clamp(pos.y, obs.z - obs.hd, obs.z + obs.hd);
  const dx = pos.x - cx;
  const dz = pos.y - cz;
  const dSq = dx * dx + dz * dz;
  if (dSq >= r * r) return false;
  if (dSq < 1e-8) {
    const penX = obs.hw - Math.abs(pos.x - obs.x);
    const penZ = obs.hd - Math.abs(pos.y - obs.z);
    if (penX < penZ) {
      pos.x = obs.x + (pos.x >= obs.x ? obs.hw + r : -(obs.hw + r));
    } else {
      pos.y = obs.z + (pos.y >= obs.z ? obs.hd + r : -(obs.hd + r));
    }
    return true;
  }
  const d = Math.sqrt(dSq);
  const push = (r - d) / d;
  pos.x += dx * push;
  pos.y += dz * push;
  return true;
}

function defaultCampusObstacleCheck(
  x: number,
  z: number,
  footY: number,
  radius: number,
): VehicleCollisionResult {
  const pos = { x, y: z };
  let hit = clampToOuterRoadBoundary(pos, radius);
  const boundaries = shoreLimit(pos);
  const bldgObs = getBuildingObstacles(pos.x, pos.y, footY);
  const applyGroundObs = footY < 2.4;

  for (let iter = 0; iter < 2; iter++) {
    if (applyGroundObs) {
      for (const obs of staticObstacles) {
        if (pushCircleOutOfObstacle2D(pos, radius, obs)) hit = true;
      }
    }
    for (const obs of bldgObs) {
      if (pushCircleOutOfObstacle2D(pos, radius, obs)) hit = true;
    }
    for (const [[ax, az], [bx, bz]] of boundaries) {
      if (pushCircleOutOfSegment2D(pos, radius, ax, az, bx, bz, 0.1)) hit = true;
    }
    const charRes = resolveCharacterCollision(pos.x, pos.y, footY, footY + 1.4, radius);
    if (charRes.hit) {
      pos.x = charRes.x;
      pos.y = charRes.z;
      hit = true;
    }
    if (clampToOuterRoadBoundary(pos, radius)) hit = true;
  }

  return { x: pos.x, z: pos.y, hit };
}

function sampleVehicleGroundY(x: number, z: number, refY: number): number {
  const garageY = sampleGarageFloorY(x, z, refY);
  if (garageY !== null) return garageY;
  const bldgY = sampleBuildingFloorY(x, z, refY);
  if (bldgY !== null) return bldgY;
  return siteLevel(x, z);
}

interface ParkedScooterSlot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  color: number;
}

function buildParkedScooterSlots(): ParkedScooterSlot[] {
  const slots: ParkedScooterSlot[] = [];
  const pushPlan = (plan: [number, number], planDeg: number, colorIdx: number) => {
    const [wx, wz] = locate(plan);
    slots.push({
      x: wx,
      y: sampleVehicleGroundY(wx, wz, grade),
      z: wz,
      yaw: planDegToWorldYaw(plan, planDeg),
      color: SCOOTER_COLORS[Math.abs(colorIdx) % SCOOTER_COLORS.length],
    });
  };

  // 1. Canteen South-Plaza West Shed (shed-canteen-w: [237.5, 190.0], deg=-2.0, 42 scooters in 2 rows) (#019)
  const canteenLen = 46.0;
  for (let k = 0; k < 42; k++) {
    const px = -canteenLen * 0.47 + (k / 41) * (canteenLen * 0.94);
    const pz = k % 2 === 0 ? 1.55 : -1.25;
    const deg = 88 + ((k % 3) - 1) * 8;
    pushPlan(shedLocalToPlan(237.5, 190.0, -2.0, px, pz), deg, k);
  }

  // 2. Dense double-row roadside scooters along east curb apron in front of shed-canteen-w (#019)
  for (let k = 0; k < 42; k++) {
    const sx = -21.5 + k * 1.04;
    const sz = (k % 2) * 0.52;
    const deg = -96 + ((k % 3) - 1) * 6;
    pushPlan(shedLocalToPlan(233.3, 189.5, -2.0, sx, sz), deg, k + 1);
  }

  // 3. West-side white-post shaded bike/scooter shelter (#019 left)
  for (const [segV0, segV1] of [
    [112.0, 144.0],
    [166.5, 202.0],
  ] as const) {
    const midV = (segV0 + segV1) * 0.5;
    const segLen = segV1 - segV0;
    const nBikes = Math.floor(segLen * 0.85);
    for (let k = 0; k < nBikes; k++) {
      const bx = -segLen * 0.45 + (k / Math.max(1, nBikes - 1)) * (segLen * 0.9);
      pushPlan(shedLocalToPlan(220.6, midV, -1.5, bx, -0.35), 92 + ((k % 3) - 1) * 6, k + 2);
    }
  }

  // 4. Teaching building West sheds (shed-west-3 & shed-west-4)
  for (const [ce, cv, off] of [
    [63.8, 342.0, 3],
    [64.4, 374.0, 4],
  ] as const) {
    for (let k = 0; k < 7; k++) {
      const px = -26.0 * 0.47 + (k / 6) * (26.0 * 0.94);
      const pz = k % 2 === 0 ? 1.55 : -1.25;
      pushPlan(shedLocalToPlan(ce, cv, -2.5, px, pz), 88 + ((k % 3) - 1) * 7, k + off);
    }
  }

  return slots;
}

interface BakedStaticVehicle {
  opaqueGeo: T.BufferGeometry | null;
  opaqueMat: T.MeshStandardMaterial;
  paintGeo: T.BufferGeometry | null;
  paintMat: T.MeshStandardMaterial;
  glassGeo: T.BufferGeometry | null;
  glassMat: T.MeshStandardMaterial;
}

function mergePrototypeMeshes(meshes: readonly T.Mesh[], bakeVertexColors: boolean): T.BufferGeometry | null {
  if (meshes.length === 0) return null;
  let vertCount = 0;
  let idxCount = 0;
  for (const m of meshes) {
    const g = m.geometry;
    vertCount += g.attributes.position.count;
    idxCount += g.index ? g.index.count : g.attributes.position.count;
  }
  if (vertCount === 0) return null;

  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const colors = bakeVertexColors ? new Float32Array(vertCount * 3) : null;
  const indices = vertCount > 65535 ? new Uint32Array(idxCount) : new Uint16Array(idxCount);

  const v = new T.Vector3();
  const nm = new T.Matrix3();
  let vBase = 0;
  let iOff = 0;

  for (const m of meshes) {
    const g = m.geometry;
    if (!g.attributes.normal) g.computeVertexNormals();
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const uv = g.attributes.uv;
    const tint = g.attributes.color;
    const rawMat = Array.isArray(m.material) ? m.material[0] : m.material;
    const stdMat = rawMat instanceof T.MeshStandardMaterial ? rawMat : null;
    const r = stdMat ? stdMat.color.r : 0.7;
    const gr = stdMat ? stdMat.color.g : 0.7;
    const b = stdMat ? stdMat.color.b : 0.7;
    const rough = stdMat ? stdMat.roughness : 0.55;
    const metal = stdMat ? stdMat.metalness : 0.25;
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

      if (bakeVertexColors) {
        uvs[o2] = rough;
        uvs[o2 + 1] = metal;
        colors![o3] = r * (tint?.getX(i) ?? 1);
        colors![o3 + 1] = gr * (tint?.getY(i) ?? 1);
        colors![o3 + 2] = b * (tint?.getZ(i) ?? 1);
      } else if (uv) {
        uvs[o2] = uv.getX(i);
        uvs[o2 + 1] = uv.getY(i);
      }
    }

    const len = g.index ? g.index.count : pos.count;
    const flip = m.matrixWorld.determinant() < 0;
    for (let i = 0; i < len; i += 3) {
      const a = vBase + (g.index ? g.index.getX(i) : i);
      const bIdx = vBase + (g.index ? g.index.getX(i + 1) : i + 1);
      const c = vBase + (g.index ? g.index.getX(i + 2) : i + 2);
      indices[iOff++] = a;
      indices[iOff++] = flip ? c : bIdx;
      indices[iOff++] = flip ? bIdx : c;
    }
    vBase += pos.count;
  }

  const merged = new T.BufferGeometry();
  merged.setIndex(new T.BufferAttribute(indices, 1));
  merged.setAttribute('position', new T.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new T.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new T.BufferAttribute(uvs, 2));
  if (colors) merged.setAttribute('color', new T.BufferAttribute(colors, 3));
  merged.computeBoundingSphere();
  return merged;
}

function bakeStaticVehiclePrototype(proto: T.Group, kind: VehicleKind): BakedStaticVehicle {
  proto.updateMatrixWorld(true);
  const opaqueMeshes: T.Mesh[] = [];
  const paintMeshes: T.Mesh[] = [];
  const glassMeshes: T.Mesh[] = [];

  proto.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (!mat) return;
    if (mat.name === 'body_paint') {
      paintMeshes.push(obj);
    } else if (mat.name === 'auto_glass' || mat.transparent) {
      glassMeshes.push(obj);
    } else {
      opaqueMeshes.push(obj);
    }
  });

  const opaqueMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.55,
    metalness: 0.25,
  });
  opaqueMat.userData.finish = 'paint';

  const paintMat =
    kind === 'sedan'
      ? new T.MeshPhysicalMaterial({
          color: 0xffffff,
          roughness: 0.22,
          metalness: 0.68,
          clearcoat: 0.78,
          clearcoatRoughness: 0.12,
        })
      : new T.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.3,
          metalness: 0.35,
        });

  const glassMat = new T.MeshStandardMaterial({
    color: 0x101822,
    roughness: 0.08,
    metalness: 0.72,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
    side: T.DoubleSide,
  });

  return {
    opaqueGeo: mergePrototypeMeshes(opaqueMeshes, true),
    opaqueMat,
    paintGeo: mergePrototypeMeshes(paintMeshes, false),
    paintMat,
    glassGeo: mergePrototypeMeshes(glassMeshes, false),
    glassMat,
  };
}

function addInstancedScooterPark(
  parent: T.Group,
  bakedScooter: BakedStaticVehicle,
  slots: readonly ParkedScooterSlot[],
): void {
  if (slots.length === 0) return;
  const yAxis = new T.Vector3(0, 1, 0);
  const oneScale = new T.Vector3(1, 1, 1);
  const posVec = new T.Vector3();
  const quat = new T.Quaternion();
  const instMat = new T.Matrix4();
  const colorObj = new T.Color();

  const attachLayer = (geo: T.BufferGeometry | null, mat: T.Material, tinted: boolean) => {
    if (!geo) return;
    const inst = new T.InstancedMesh(geo, mat, slots.length);
    // Decorative shed scooters sit under opaque shed roofs; skipping shadow map cuts ~140k shadow tris.
    inst.castShadow = false;
    inst.receiveShadow = true;
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      posVec.set(s.x, s.y, s.z);
      quat.setFromAxisAngle(yAxis, s.yaw);
      instMat.compose(posVec, quat, oneScale);
      inst.setMatrixAt(i, instMat);
      if (tinted) {
        colorObj.setHex(s.color);
        inst.setColorAt(i, colorObj);
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    inst.userData.parkingSlots = slots;
    parent.add(inst);
  };

  attachLayer(bakedScooter.opaqueGeo, bakedScooter.opaqueMat, false);
  attachLayer(bakedScooter.paintGeo, bakedScooter.paintMat, true);
}

// Collapse all parked drivable vehicles into 2–3 InstancedMeshes per vehicle kind
// (opaque merged + body paint + sedan glass), hiding each individual articulated rig
// until the player mounts it with [F]. Cuts ~125 draw calls down to ~7.
function batchParkedParts(
  parent: T.Group,
  vehicles: VehicleInstance[],
  bakedByKind: Record<VehicleKind, BakedStaticVehicle>,
) {
  const byKind: Record<VehicleKind, VehicleInstance[]> = { bicycle: [], scooter: [], sedan: [] };
  for (const v of vehicles) byKind[v.kind].push(v);

  type KindBatch = {
    list: VehicleInstance[];
    opaque: T.InstancedMesh | null;
    paint: T.InstancedMesh | null;
    glass: T.InstancedMesh | null;
  };
  const kindBatches: KindBatch[] = [];

  for (const kind of ['bicycle', 'scooter', 'sedan'] as const) {
    const list = byKind[kind];
    if (list.length === 0) continue;
    const baked = bakedByKind[kind];
    const makeLayer = (geo: T.BufferGeometry | null, mat: T.Material, castShadow: boolean) => {
      if (!geo) return null;
      const im = new T.InstancedMesh(geo, mat, list.length);
      im.castShadow = castShadow;
      im.receiveShadow = true;
      parent.add(im);
      return im;
    };
    kindBatches.push({
      list,
      opaque: makeLayer(baked.opaqueGeo, baked.opaqueMat, kind === 'sedan'),
      paint: makeLayer(baked.paintGeo, baked.paintMat, true),
      glass: makeLayer(baked.glassGeo, baked.glassMat, false),
    });
  }

  const euler = new T.Euler(0, 0, 0, 'YXZ');
  const quat = new T.Quaternion();
  const pos = new T.Vector3();
  const oneScale = new T.Vector3(1, 1, 1);
  const mat4 = new T.Matrix4();
  const col = new T.Color();

  function refresh() {
    for (const { list, opaque, paint, glass } of kindBatches) {
      let count = 0;
      for (const v of list) {
        v.group.visible = v.mounted;
        if (v.mounted) continue;
        pos.set(v.x, v.y, v.z);
        euler.set(v.pitch, v.yaw, v.roll, 'YXZ');
        quat.setFromEuler(euler);
        mat4.compose(pos, quat, oneScale);
        if (opaque) opaque.setMatrixAt(count, mat4);
        if (paint) {
          paint.setMatrixAt(count, mat4);
          paint.setColorAt(count, col.setHex(v.color));
        }
        if (glass) glass.setMatrixAt(count, mat4);
        count++;
      }
      for (const im of [opaque, paint, glass]) {
        if (!im) continue;
        im.count = count;
        im.visible = count > 0;
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        if (count > 0) im.computeBoundingSphere();
      }
    }
  }
  refresh();
  return refresh;
}

export interface CreateVehicleSystemOptions {
  prototypes?: Map<VehicleKind, T.Group>;
  spawns?: readonly VehicleSpawnDef[];
  onMountChange?: (vehicle: VehicleInstance | null, pose: VehicleSeatPose | null) => void;
}

/**
 * Creates the campus multi-vehicle system (bicycles, electric scooters, sedans)
 * with authentic articulated GLB rigs, static parked collisions, `[F]` mount/dismount,
 * Ackermann driving physics, night headlights, and brake taillights.
 */
export function createVehicleSystem(opts: CreateVehicleSystemOptions = {}): VehicleSystem {
  const group = new T.Group();
  group.name = 'campus_vehicles';
  // Keep mesh visuals separate from the active headlight SpotLight so hiding vehicles
  // indoors or during water reflections never changes Three.js NUM_SPOT_LIGHTS (0 shader recompiles!).
  const visualsGroup = new T.Group();
  visualsGroup.name = 'campus_vehicles_visuals';
  group.add(visualsGroup);

  const protos = opts.prototypes ?? new Map<VehicleKind, T.Group>();
  const resolvedProtos: Record<VehicleKind, T.Group> = {
    bicycle: protos.get('bicycle') ?? buildProceduralFallbackPrototype('bicycle'),
    scooter: protos.get('scooter') ?? buildProceduralFallbackPrototype('scooter'),
    sedan: protos.get('sedan') ?? buildProceduralFallbackPrototype('sedan'),
  };

  const spawns = opts.spawns ?? CAMPUS_VEHICLE_SPAWNS;
  const vehicles = spawns.map((def) => {
    const inst = new VehicleInstance(def, resolvedProtos[def.kind]);
    visualsGroup.add(inst.group);
    return inst;
  });

  const bakedByKind: Record<VehicleKind, BakedStaticVehicle> = {
    bicycle: bakeStaticVehiclePrototype(resolvedProtos.bicycle, 'bicycle'),
    scooter: bakeStaticVehiclePrototype(resolvedProtos.scooter, 'scooter'),
    sedan: bakeStaticVehiclePrototype(resolvedProtos.sedan, 'sedan'),
  };

  const refreshParkedParts = batchParkedParts(visualsGroup, vehicles, bakedByKind);
  const parkedScooters = opts.spawns ? [] : buildParkedScooterSlots();
  addInstancedScooterPark(visualsGroup, bakedByKind.scooter, parkedScooters);

  // Single active dynamic headlight beam attached only while riding/driving at dusk/night
  const activeBeam = new T.SpotLight(0xfff1d2, 0, 34, Math.PI * 0.24, 0.55, 1.35);
  activeBeam.castShadow = false;
  const activeBeamTarget = new T.Object3D();
  group.add(activeBeam, activeBeamTarget);
  activeBeam.target = activeBeamTarget;

  let mountedVehicle: VehicleInstance | null = null;

  const resolveCollision = (
    x: number,
    z: number,
    footY: number,
    eyeY: number,
    playerRadius: number,
    ignoreVehicleId?: string,
  ): VehicleCollisionResult => {
    let curX = x;
    let curZ = z;
    let hit = false;

    for (let iter = 0; iter < 2; iter++) {
      for (const v of vehicles) {
        if (v.id === ignoreVehicleId) continue;
        if (footY > v.y + v.spec.height + 0.1 || eyeY < v.y - 0.2) continue;

        const sinY = Math.sin(v.yaw);
        const cosY = Math.cos(v.yaw);
        const minDist = v.spec.colliderRadius + playerRadius;

        for (const zOff of v.spec.colliderOffsetsZ) {
          // Local (0, 0, zOff) rotated by yaw around Y -> (zOff * sinY, zOff * cosY)
          const cx = v.x + zOff * sinY;
          const cz = v.z + zOff * cosY;
          const dx = curX - cx;
          const dz = curZ - cz;
          const dSq = dx * dx + dz * dz;
          if (dSq >= minDist * minDist) continue;
          if (dSq < 1e-8) {
            curX += cosY * minDist;
            curZ -= sinY * minDist;
          } else {
            const d = Math.sqrt(dSq);
            const scale = minDist / d;
            curX = cx + dx * scale;
            curZ = cz + dz * scale;
          }
          hit = true;
        }
      }

      for (const s of parkedScooters) {
        if (footY > s.y + 1.25 || eyeY < s.y - 0.2) continue;
        const dx = curX - s.x;
        const dz = curZ - s.z;
        const minDist = 0.44 + playerRadius;
        const dSq = dx * dx + dz * dz;
        if (dSq >= minDist * minDist) continue;
        if (dSq < 1e-8) {
          curX += minDist;
        } else {
          const d = Math.sqrt(dSq);
          const scale = minDist / d;
          curX = s.x + dx * scale;
          curZ = s.z + dz * scale;
        }
        hit = true;
      }
    }

    return { x: curX, z: curZ, hit };
  };

  const getNearbyVehicle = (playerPos: { x: number; y: number; z: number }): VehicleNearbyInfo | null => {
    if (mountedVehicle) return null;
    let best: VehicleNearbyInfo | null = null;
    for (const v of vehicles) {
      if (Math.abs(playerPos.y - (v.y + 1.0)) > 2.6) continue;
      const dx = playerPos.x - v.x;
      const dz = playerPos.z - v.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= v.spec.mountRadius && (!best || dist < best.distance)) {
        best = { vehicle: v, distance: dist, prompt: v.spec.mountPrompt };
      }
    }
    return best;
  };

  const enterVehicle = (vehicle: VehicleInstance): VehicleSeatPose => {
    if (mountedVehicle && mountedVehicle !== vehicle) {
      mountedVehicle.mounted = false;
      mountedVehicle.braking = false;
    }
    mountedVehicle = vehicle;
    vehicle.mounted = true;
    refreshParkedParts();
    const pose = vehicle.getSeatPose();
    opts.onMountChange?.(vehicle, pose);
    return pose;
  };

  const findSafeExitPoint = (
    v: VehicleInstance,
    collisionCheck?: VehicleCollisionChecker,
  ): { x: number; y: number; z: number; yaw: number } => {
    const rightX = Math.cos(v.yaw);
    const rightZ = -Math.sin(v.yaw);
    const fwdX = -Math.sin(v.yaw);
    const fwdZ = -Math.cos(v.yaw);
    const sideDist = v.kind === 'sedan' ? 1.55 : 0.95;
    const endDist = v.kind === 'sedan' ? 2.85 : 1.45;
    const candidates: [number, number][] = [
      [v.x - rightX * sideDist, v.z - rightZ * sideDist], // Driver's left side first
      [v.x + rightX * sideDist, v.z + rightZ * sideDist], // Passenger right side
      [v.x - fwdX * endDist, v.z - fwdZ * endDist], // Rear
      [v.x + fwdX * endDist, v.z + fwdZ * endDist], // Front
    ];

    for (const [cx, cz] of candidates) {
      if (!isInsideOuterRoadBoundary(cx, cz)) continue;
      const groundY = sampleVehicleGroundY(cx, cz, v.y);
      if (Math.abs(groundY - v.y) > 0.9) continue;
      const defaultRes = defaultCampusObstacleCheck(cx, cz, groundY, 0.24);
      if (defaultRes.hit && Math.hypot(defaultRes.x - cx, defaultRes.z - cz) > 0.15) continue;
      const vehRes = resolveCollision(cx, cz, groundY, groundY + 1.5, 0.24, v.id);
      if (vehRes.hit) continue;
      if (collisionCheck) {
        const customRes = collisionCheck(cx, cz, groundY, 0.24);
        if (customRes.hit && Math.hypot(customRes.x - cx, customRes.z - cz) > 0.15) continue;
      }
      return { x: cx, y: groundY, z: cz, yaw: v.yaw };
    }
    return { x: v.x - rightX * sideDist, y: v.y, z: v.z - rightZ * sideDist, yaw: v.yaw };
  };

  const exitVehicle = (
    collisionCheck?: VehicleCollisionChecker,
  ): { x: number; y: number; z: number; yaw: number } | null => {
    const v = mountedVehicle;
    if (!v) return null;
    v.mounted = false;
    v.speed = 0;
    v.braking = false;
    v.roll = 0;
    v.syncTransform(0);
    refreshParkedParts();
    mountedVehicle = null;
    activeBeam.intensity = 0;
    const exitPos = findSafeExitPoint(v, collisionCheck);
    opts.onMountChange?.(null, null);
    return exitPos;
  };

  const toggleMount = (
    playerPos: { x: number; y: number; z: number },
    collisionCheck?: VehicleCollisionChecker,
  ) => {
    if (mountedVehicle) {
      const exitPos = exitVehicle(collisionCheck);
      return exitPos ? ({ action: 'exited', exitPos } as const) : null;
    }
    const nearby = getNearbyVehicle(playerPos);
    if (!nearby) return null;
    const pose = enterVehicle(nearby.vehicle);
    return { action: 'entered', vehicle: nearby.vehicle, pose } as const;
  };

  const resolveDrivingHull = (
    v: VehicleInstance,
    candX: number,
    candZ: number,
    collisionCheck?: VehicleCollisionChecker,
  ): { x: number; z: number; blocked: boolean } => {
    let px = candX;
    let pz = candZ;
    let blocked = false;
    const sinY = Math.sin(v.yaw);
    const cosY = Math.cos(v.yaw);
    const r = v.spec.colliderRadius;

    for (const zOff of v.spec.colliderOffsetsZ) {
      const wx = px + zOff * sinY;
      const wz = pz + zOff * cosY;

      const base = defaultCampusObstacleCheck(wx, wz, v.y, r);
      if (base.hit) {
        px += base.x - wx;
        pz += base.z - wz;
        blocked = true;
      }

      const otherVeh = resolveCollision(px + zOff * sinY, pz + zOff * cosY, v.y, v.y + v.spec.height, r, v.id);
      if (otherVeh.hit) {
        px += otherVeh.x - (px + zOff * sinY);
        pz += otherVeh.z - (pz + zOff * cosY);
        blocked = true;
      }

      if (collisionCheck) {
        const custom = collisionCheck(px + zOff * sinY, pz + zOff * cosY, v.y, r);
        if (custom.hit) {
          px += custom.x - (px + zOff * sinY);
          pz += custom.z - (pz + zOff * cosY);
          blocked = true;
        }
      }
    }
    return { x: px, z: pz, blocked };
  };

  const update = (
    dt: number,
    input: VehicleInput,
    collisionCheck?: VehicleCollisionChecker,
    nightWeight = 0,
  ): VehicleSeatPose | null => {
    const safeDt = clamp(dt, 0.0001, 0.05);

    for (const v of vehicles) {
      v.updateLights(nightWeight);
    }

    const v = mountedVehicle;
    if (!v) {
      activeBeam.intensity = 0;
      return null;
    }

    const spec = v.spec;
    const throttle = clamp(input.throttle, -1, 1);
    const steerInput = clamp(input.steer, -1, 1);
    const handbrake = Boolean(input.brake);
    const boostScale = input.boost ? 1.24 : 1.0;

    // 1. Speed & Braking integration
    const braking =
      handbrake ||
      (throttle < -0.05 && v.speed > 0.6) ||
      (throttle > 0.05 && v.speed < -0.6);
    v.braking = braking || throttle < -0.1;

    if (handbrake) {
      const decel = spec.brakeDecel * 1.35 * safeDt;
      if (Math.abs(v.speed) <= decel) v.speed = 0;
      else v.speed -= Math.sign(v.speed) * decel;
    } else if (throttle > 0.05) {
      if (v.speed < 0) {
        v.speed = Math.min(0, v.speed + spec.brakeDecel * safeDt);
      } else {
        const targetMax = spec.maxSpeed * boostScale;
        v.speed = Math.min(targetMax, v.speed + spec.accel * boostScale * throttle * safeDt);
      }
    } else if (throttle < -0.05) {
      if (v.speed > 0) {
        v.speed = Math.max(0, v.speed - spec.brakeDecel * safeDt);
      } else {
        v.speed = Math.max(-spec.reverseSpeed, v.speed + spec.accel * 0.65 * throttle * safeDt);
      }
    } else {
      const drag = spec.coastDrag * safeDt;
      if (Math.abs(v.speed) <= drag) v.speed = 0;
      else v.speed -= Math.sign(v.speed) * drag;
    }

    // 2. Speed-attenuated Ackermann steering (steer: -1 = left, +1 = right -> yaw positive = left)
    const speedFrac = clamp(Math.abs(v.speed) / spec.maxSpeed, 0, 1);
    const maxSteerAtSpeed = spec.maxSteer * (1 - 0.52 * speedFrac);
    const targetSteer = steerInput * maxSteerAtSpeed;
    v.steerAngle = damp(v.steerAngle, targetSteer, 11, safeDt);

    if (Math.abs(v.speed) > 0.08) {
      const angularVel = -(v.speed / spec.wheelbase) * Math.tan(v.steerAngle);
      v.yaw += angularVel * safeDt;
    }

    // 3. Sub-stepped planar motion + building/wall/vehicle collision
    const fwdX = -Math.sin(v.yaw);
    const fwdZ = -Math.cos(v.yaw);
    const stepDist = Math.abs(v.speed) * safeDt;
    const subSteps = Math.max(1, Math.ceil(stepDist / 0.25));

    for (let s = 0; s < subSteps; s++) {
      const candX = v.x + (fwdX * v.speed * safeDt) / subSteps;
      const candZ = v.z + (fwdZ * v.speed * safeDt) / subSteps;

      const candGround = sampleVehicleGroundY(candX, candZ, v.y);
      if (Math.abs(candGround - v.y) > 0.72) {
        // Prevent driving off elevated ledges or into abrupt walls
        v.speed *= 0.25;
        break;
      }

      const hull = resolveDrivingHull(v, candX, candZ, collisionCheck);
      v.x = hull.x;
      v.z = hull.z;

      const settledGround = sampleVehicleGroundY(v.x, v.z, v.y);
      if (Math.abs(settledGround - v.y) <= 0.72) {
        v.y = settledGround;
      }

      if (hull.blocked) {
        v.speed *= 0.48;
      }
    }

    // 4. Ramp pitch + cornering lean roll
    const aheadY = sampleVehicleGroundY(v.x + fwdX * 0.9, v.z + fwdZ * 0.9, v.y);
    const behindY = sampleVehicleGroundY(v.x - fwdX * 0.9, v.z - fwdZ * 0.9, v.y);
    const targetPitch =
      Math.abs(aheadY - v.y) < 0.65 && Math.abs(behindY - v.y) < 0.65
        ? Math.atan2(aheadY - behindY, 1.8)
        : 0;
    v.pitch = damp(v.pitch, targetPitch, 10, safeDt);

    const targetRoll =
      v.kind === 'sedan'
        ? clamp(v.steerAngle * v.speed * 0.012, -0.05, 0.05)
        : clamp(-v.steerAngle * v.speed * 0.036, -0.22, 0.22);
    v.roll = damp(v.roll, targetRoll, 10, safeDt);

    v.syncTransform(safeDt);

    // 5. Active night headlight spotlight
    if (nightWeight > 0.22) {
      const beamOrigin = v.localToWorld(0, v.kind === 'sedan' ? 0.64 : 0.72, v.kind === 'sedan' ? -2.18 : -0.68);
      const beamTargetPos = v.localToWorld(0, 0.12, -18.0);
      activeBeam.position.copy(beamOrigin);
      activeBeamTarget.position.copy(beamTargetPos);
      activeBeam.intensity = (v.kind === 'sedan' ? 18 : 11) * clamp((nightWeight - 0.2) * 1.4, 0, 1);
    } else {
      activeBeam.intensity = 0;
    }

    return v.getSeatPose();
  };

  return {
    group,
    visualsGroup,
    vehicles,
    getMountedVehicle: () => mountedVehicle,
    isMounted: () => mountedVehicle !== null,
    getNearbyVehicle,
    enterVehicle,
    exitVehicle,
    toggleMount,
    getSeatPose: (cameraMode = 'first', lookYawOffset = 0, lookPitch = 0) =>
      mountedVehicle ? mountedVehicle.getSeatPose(cameraMode, lookYawOffset, lookPitch) : null,
    update,
    resolveCollision,
  };
}
