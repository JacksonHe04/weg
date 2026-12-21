import * as T from 'three';
import { buildBuildingInteractionsGroup } from './buildingInteractions';
import { ensureCampusInteriorsRegistered } from './buildingInteriors';
import { DOOR_SPECS, ROOM } from './constants';
import { addBox, addCylinder, addSlab, batchStaticGroup, makePaint } from './parts';
import { T1_FIRST_FLOOR_ROOMS } from '../worlds/school/buildings/layout';
import type { ClassroomTextures } from '../worlds/school/environment/textures';

export interface DoorController {
  id: string;
  label: string;
  isOpen: boolean;
  angle: number;
  maxAngle: number;
  hingeX: number;
  hingeZ: number;
  swingDir: 1 | -1;
  width: number;
  pivot: T.Group;
  handleGroup: T.Group;
  interactMeshes: T.Object3D[];
  centerWorld: (out: T.Vector3) => T.Vector3;
  toggle: (playerX: number, playerZ: number) => 'opened' | 'closed' | 'blocked';
  update: (dt: number) => number; // returns angular speed for audio
  /** Returns current world-space segment endpoints [ax, az, bx, bz] of the door leaf for exact collision */
  getLeafSegment: () => [number, number, number, number];
}

export interface DoorsBuild {
  group: T.Group;
  doors: DoorController[];
}

export const schoolBlue = 0x3577ac;
export const jambBlue = 0x1c4e81;
export function blueEnamel(tex: ClassroomTextures) {
  return new T.MeshPhysicalMaterial({
    color: schoolBlue,
    normalMap: tex.doorWood.normalMap,
    normalScale: new T.Vector2(0.154, 0.154),
    roughnessMap: tex.doorWood.roughnessMap,
    roughness: 0.64,
    metalness: 0.067,
    clearcoat: 0.145,
    clearcoatRoughness: 0.485,
  });
}

export function buildDoors(tex: ClassroomTextures): DoorsBuild {
  const root = new T.Group();
  root.name = 'doors';

  const frameMat = makePaint(jambBlue, 0.52, 0.04);
  const enamel = blueEnamel(tex);
  const panelTrimMat = makePaint(0x296a9e, 0.47, 0.075);
  const kickPlateMat = makePaint(0xa9b0b6, 0.3, 0.85);
  const handleSteelMat = makePaint(0xd0d6dc, 0.2, 0.9);
  const thresholdMat = makePaint(0x969ca2, 0.38, 0.72);
  const makeExtraPlateMat = (label: string) => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 192;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#104699';
    ctx.fillRect(0, 0, 512, 192);
    ctx.strokeStyle = '#e6edf8';
    ctx.lineWidth = 4;
    ctx.strokeRect(9, 9, 494, 174);
    ctx.fillStyle = '#fafbfa';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 136px Arial,sans-serif';
    ctx.fillText(label, 256, 102, 440);
    for (const x of [25, 487]) {
      ctx.fillStyle = '#c9d0d9';
      ctx.beginPath();
      ctx.arc(x, 96, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    const map = new T.CanvasTexture(c);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 8;
    map.needsUpdate = true;
    return new T.MeshStandardMaterial({ map, roughness: 0.39, metalness: 0.08 });
  };
  const numbers = [
    ...tex.roomPlates.map((map) => new T.MeshStandardMaterial({ map, roughness: 0.39, metalness: 0.08 })),
    makeExtraPlateMat('606'),
  ];
  const corrInnerX = ROOM.halfW + ROOM.wallThick;
  const doors: DoorController[] = [];
  const casings = new T.Group();

  const specs = T1_FIRST_FLOOR_ROOMS.flatMap((slot, i) =>
    DOOR_SPECS.map((d) => ({
      ...d,
      room: i,
      z0: d.z0 + slot.z,
      z1: d.z1 + slot.z,
      hingeZ: d.hingeZ + slot.z,
      id: i === 0 ? d.id : (i === 1 ? '601' : slot.plate) + '-' + d.id,
      label: (i === 0 ? '' : `${slot.plate} `) + d.label,
    })),
  );
  for (const spec of specs) {
    const dw = spec.z1 - spec.z0;
    const dzMid = (spec.z0 + spec.z1) * 0.5;
    const dh = ROOM.doorHeight;

    // Static door casing & jambs inside the wall opening
    const frameGroup = new T.Group();
    const jambW = 0.042;
    const jambDepth = ROOM.wallThick + 0.035;
    addBox(
      frameGroup,
      frameMat,
      ROOM.halfW + ROOM.wallThick * 0.5,
      dh * 0.5,
      spec.z0 + jambW * 0.5,
      jambDepth,
      dh,
      jambW,
    );
    addBox(
      frameGroup,
      frameMat,
      ROOM.halfW + ROOM.wallThick * 0.5,
      dh * 0.5,
      spec.z1 - jambW * 0.5,
      jambDepth,
      dh,
      jambW,
    );
    addBox(frameGroup, frameMat, ROOM.halfW + ROOM.wallThick * 0.5, dh - jambW * 0.5, dzMid, jambDepth, jambW, dw);
    // Low aluminum threshold strip
    const thresh = addBox(
      frameGroup,
      thresholdMat,
      ROOM.halfW + ROOM.wallThick * 0.5,
      0.006,
      dzMid,
      ROOM.wallThick,
      0.012,
      dw - jambW * 2,
    );
    thresh.castShadow = false;
    casings.add(frameGroup);

    // Door leaf pivot at exact corridor-side hinge corner
    const leafW = dw - jambW * 2 - 0.008;
    const leafH = dh - jambW - 0.012;
    const leafThick = 0.046;
    const hingeX = corrInnerX - 0.018;
    const hingeZ = spec.hingeZ === spec.z0 ? spec.z0 + jambW + 0.004 : spec.z1 - jambW - 0.004;
    const leafDirZ = spec.hingeZ === spec.z0 ? 1 : -1;

    const pivot = new T.Group();

    pivot.name = spec.id;

    // Build leaf geometry extending from local z = 0 to z = leafDirZ * leafW
    const cz = leafDirZ * (leafW * 0.5);
    const interactMeshes: T.Object3D[] = [];

    // The plate is fixed to the corridor face in the moving leaf's local frame.
    addBox(pivot, enamel, 0, leafH / 2, cz, leafThick, leafH, leafW);
    addBox(pivot, numbers[spec.room], 0.047, 1.534, cz, 0.015, 0.137, 0.367);

    // Stepped joinery and a dark reveal against the rails.
    const groove = makePaint(0x133f69, 0.75);
    for (const side of [-1, 1]) {
      for (const [y, h] of [
        [0.478, 0.463],
        [0.963, 0.345],
        [1.604, 0.788],
      ]) {
        const w = leafW - 0.321;
        addBox(pivot, groove, side * 0.024, y, cz, 0.003, h + 0.038, w + 0.038);
        addSlab(pivot, enamel, side * 0.027, y, cz, 0.009, h, w, 0.004);
        for (const sign of [-1, 1]) {
          addSlab(pivot, panelTrimMat, side * 0.028, y + sign * (h * 0.5 + 0.012), cz, 0.016, 0.016, w + 0.039, 0.004);
          addSlab(pivot, panelTrimMat, side * 0.028, y, cz + sign * (w * 0.5 + 0.012), 0.016, h + 0.013, 0.016, 0.004);
        }
      }
      for (const z of [cz - 0.391, cz + 0.391])
        for (const y of [0.044, 0.172]) {
          addCylinder(pivot, handleSteelMat, side * 0.031, y, z, 0.005, 0.005, 0.004, 8, 0, 0, Math.PI / 2);
        }
      addCylinder(
        pivot,
        groove,
        side * 0.036,
        0.935,
        leafDirZ * (leafW - 0.095),
        0.011,
        0.011,
        0.005,
        12,
        0,
        0,
        Math.PI / 2,
      );
    }
    // Brushed stainless kick plate at bottom
    addBox(pivot, kickPlateMat, leafThick * 0.5 + 0.004, 0.11, cz, 0.006, 0.2, leafW - 0.06);
    addBox(pivot, kickPlateMat, -leafThick * 0.5 - 0.004, 0.11, cz, 0.006, 0.2, leafW - 0.06);

    // Stainless hinges (3 along pivot edge)
    for (const hy of [0.28, 1.08, 1.86]) {
      addCylinder(pivot, handleSteelMat, 0.022, hy, leafDirZ * 0.006, 0.01, 0.01, 0.11, 10);
    }

    // Lever handle assembly on both classroom & corridor sides
    const handleZ = leafDirZ * (leafW - 0.095);
    const handleY = 0.98;
    // Escutcheon backplates
    addSlab(pivot, handleSteelMat, leafThick * 0.5 + 0.006, handleY, handleZ, 0.01, 0.18, 0.046, 0.004);
    addSlab(pivot, handleSteelMat, -leafThick * 0.5 - 0.006, handleY, handleZ, 0.01, 0.18, 0.046, 0.004);

    const rawHandle = new T.Group();
    // Spindle + two lever handles pointing toward hinge (batched into 1 draw call per door instead of 3)
    addCylinder(rawHandle, handleSteelMat, 0, 0, 0, 0.01, 0.01, leafThick + 0.11, 10, 0, 0, Math.PI * 0.5);
    addSlab(rawHandle, handleSteelMat, leafThick * 0.5 + 0.052, 0, -leafDirZ * 0.052, 0.018, 0.02, 0.125, 0.006);
    addSlab(rawHandle, handleSteelMat, -leafThick * 0.5 - 0.052, 0, -leafDirZ * 0.052, 0.018, 0.02, 0.125, 0.006);
    const handleGroup = batchStaticGroup(rawHandle);
    handleGroup.position.set(0, handleY + 0.025, handleZ);
    // Each door swings independently. Batch the panels in hinge space,
    // keeping only the spring-loaded handle on a separate transform.
    const panels = batchStaticGroup(pivot);
    pivot.children.length = 0;
    pivot.add(panels, handleGroup);
    pivot.position.set(hingeX, 0.012, hingeZ);
    interactMeshes.push(...panels.children, ...handleGroup.children);
    for (const im of interactMeshes) {
      im.userData.doorId = spec.id;
    }

    root.add(pivot);

    // Closure state
    let isOpen = false;
    let angle = 0;
    let handleTilt = 0;

    // Rotation convention:
    // Front door: leaf extends +Z from hinge (leafDirZ = +1).
    // Rotating around Y by +theta maps (0, 0, +L) -> (+L*sin(theta), 0, +L*cos(theta)) -> swings OUTWARD into +X corridor!
    // Back door: leaf extends -Z from hinge (leafDirZ = -1).
    // Rotating around Y by -theta maps (0, 0, -L) -> (+L*sin(theta), 0, -L*cos(theta)) -> swings OUTWARD into +X corridor!
    const rotSign = leafDirZ;

    const getLeafSegment = (): [number, number, number, number] => {
      const a = angle * rotSign;
      const dx = Math.sin(a) * leafDirZ * leafW;
      const dz = Math.cos(a) * leafDirZ * leafW;
      return [hingeX, hingeZ, hingeX + dx, hingeZ + dz];
    };

    const controller: DoorController = {
      id: spec.id,
      label: spec.label,
      get isOpen() {
        return isOpen;
      },
      set isOpen(v: boolean) {
        isOpen = v;
      },
      get angle() {
        return angle;
      },
      maxAngle: spec.maxAngle,
      hingeX,
      hingeZ,
      swingDir: spec.swingDir,
      width: leafW,
      pivot,
      handleGroup,
      interactMeshes,
      centerWorld(out: T.Vector3) {
        const [ax, az, bx, bz] = getLeafSegment();
        return out.set((ax + bx) * 0.5, 1.15, (az + bz) * 0.5);
      },
      toggle(playerX: number, playerZ: number) {
        if (isOpen) {
          // Anti-pinch: prevent slamming the door directly through the player standing in the threshold
          const inDoorX = playerX > ROOM.halfW - 0.24 && playerX < corrInnerX + 0.36;
          const inDoorZ = playerZ > spec.z0 - 0.08 && playerZ < spec.z1 + 0.08;
          if (inDoorX && inDoorZ) {
            return 'blocked';
          }
          isOpen = false;
          handleTilt = 0.42;
          return 'closed';
        } else {
          isOpen = true;
          handleTilt = 0.42;
          return 'opened';
        }
      },
      update(dt: number) {
        const target = isOpen ? spec.maxAngle : 0;
        const prev = angle;
        angle = T.MathUtils.damp(angle, target, 5.4, dt);
        if (Math.abs(angle - target) < 0.001) angle = target;
        pivot.rotation.y = angle * rotSign;

        handleTilt = T.MathUtils.damp(handleTilt, 0, 12, dt);
        handleGroup.rotation.x = handleTilt * leafDirZ;
        return Math.abs(angle - prev) / Math.max(dt, 0.001);
      },
      getLeafSegment,
    };

    doors.push(controller);
  }

  root.add(batchStaticGroup(casings));
  ensureCampusInteriorsRegistered();
  // Mount unbatched animated restroom curtains, 4F->5F iron stairwell gates/padlocks, flush water & all building doors
  root.add(buildBuildingInteractionsGroup(tex));
  return { group: root, doors };
}
