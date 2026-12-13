import * as T from 'three';
import { roomOffsets } from './site';
import { DOOR_SPECS, ROOM } from './constants';
import { addBox, addCylinder, addSlab, batchStaticGroup, makePaint } from './parts';
import type { ClassroomTextures } from './textures';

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

export function buildDoors(tex: ClassroomTextures): DoorsBuild {
  const root = new T.Group();
  root.name = 'doors';

  const frameMat = makePaint(0xaa825b, 0.52, 0.04);
  const doorWoodMat = new T.MeshPhysicalMaterial({
    color: 0xc69d72,
    map: tex.deskWood.map,
    normalMap: tex.doorWood.normalMap,
    normalScale: new T.Vector2(0.38, 0.38),
    roughnessMap: tex.doorWood.roughnessMap,
    roughness: 0.48,
    metalness: 0.02,
    clearcoat: 0.25,
    clearcoatRoughness: 0.34,
  });
  doorWoodMat.userData.finish = 'wood';

  const panelTrimMat = makePaint(0x916842, 0.48, 0.05);
  const kickPlateMat = makePaint(0xa9b0b6, 0.3, 0.85);
  const handleSteelMat = makePaint(0xd0d6dc, 0.2, 0.9);
  const thresholdMat = makePaint(0x969ca2, 0.38, 0.72);
  const doorGlassMat = new T.MeshPhysicalMaterial({
    color: 0xe3f1fa,
    roughness: 0.07,
    metalness: 0.06,
    transparent: true,
    opacity: 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    depthWrite: false,
    side: T.DoubleSide,
  });

  const corrInnerX = ROOM.halfW + ROOM.wallThick;
  const doors: DoorController[] = [];
  const casings = new T.Group();

  const specs = roomOffsets.flatMap((offset, i) =>
    DOOR_SPECS.map((d) => ({
      ...d,
      z0: d.z0 + offset,
      z1: d.z1 + offset,
      hingeZ: d.hingeZ + offset,
      id: i === 0 ? d.id : (i === 1 ? '601' : 'west-' + (i - 1)) + '-' + d.id,
      label: (i === 0 ? '' : i === 1 ? '601 ' : '教室') + d.label,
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

    // Left & right vertical stiles
    const stileW = 0.14;
    addBox(pivot, doorWoodMat, 0, leafH * 0.5, leafDirZ * (stileW * 0.5), leafThick, leafH, stileW);
    addBox(pivot, doorWoodMat, 0, leafH * 0.5, leafDirZ * (leafW - stileW * 0.5), leafThick, leafH, stileW);
    // Bottom solid section (y = 0 to 1.24)
    const lowerH = 1.24;
    addBox(pivot, doorWoodMat, 0, lowerH * 0.5, cz, leafThick, lowerH, leafW - stileW * 2);
    // Top rail above viewing glass (y = 1.88 to leafH)
    const winTop = 1.88;
    const topRailH = leafH - winTop;
    addBox(pivot, doorWoodMat, 0, winTop + topRailH * 0.5, cz, leafThick, topRailH, leafW - stileW * 2);

    // Stepped joinery and a dark reveal against the rails.
    const groove = makePaint(0x452712, 0.75);
    for (const side of [-1, 1]) {
      for (const y of [0.478, 0.963]) {
        const h = y > 0.8 ? 0.352 : 0.481;
        const w = leafW - 0.321;
        addBox(pivot, groove, side * 0.024, y, cz, 0.003, h + 0.038, w + 0.038);
        addSlab(pivot, doorWoodMat, side * 0.027, y, cz, 0.009, h, w, 0.004);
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

    // Upper viewing glass + trim bezel + vertical mullion
    const winH = winTop - lowerH;
    const winY = (lowerH + winTop) * 0.5;
    const winW = leafW - stileW * 2;
    addBox(pivot, panelTrimMat, 0, lowerH + 0.015, cz, leafThick + 0.012, 0.03, winW + 0.02);
    addBox(pivot, panelTrimMat, 0, winTop - 0.015, cz, leafThick + 0.012, 0.03, winW + 0.02);
    addBox(pivot, panelTrimMat, 0, winY, cz, 0.026, winH, 0.022);
    for (const side of [-1, 1]) {
      addSlab(pivot, panelTrimMat, 0, winY, cz + side * (winW * 0.5 - 0.009), 0.057, winH, 0.02, 0.004);
      addBox(pivot, groove, 0, winY, cz + side * (winW * 0.5 - 0.023), 0.018, winH - 0.055, 0.008);
    }
    const glass = addBox(pivot, doorGlassMat, 0, winY, cz, 0.008, winH - 0.04, winW - 0.02);
    glass.castShadow = false;
    glass.receiveShadow = false;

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

    const handleGroup = new T.Group();
    handleGroup.position.set(0, handleY + 0.025, handleZ);
    // Spindle + two lever handles pointing toward hinge
    addCylinder(handleGroup, handleSteelMat, 0, 0, 0, 0.01, 0.01, leafThick + 0.11, 10, 0, 0, Math.PI * 0.5);
    addSlab(handleGroup, handleSteelMat, leafThick * 0.5 + 0.052, 0, -leafDirZ * 0.052, 0.018, 0.02, 0.125, 0.006);
    addSlab(handleGroup, handleSteelMat, -leafThick * 0.5 - 0.052, 0, -leafDirZ * 0.052, 0.018, 0.02, 0.125, 0.006);
    // Each door swings independently. Batch the panels in hinge space,
    // keeping only the spring-loaded handle on a separate transform.
    const panels = batchStaticGroup(pivot);
    pivot.clear();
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
  return { group: root, doors };
}
