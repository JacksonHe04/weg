import * as T from 'three';

/**
 * Spatial & atmospheric constants for Qingyang High School 1F Class 602 ("白天的教室").
 * Coordinate convention: right-handed Y-up, 1 unit = 1 meter.
 * -X: South window wall (sunlight enters from student's left, per GB 50099)
 * +X: North corridor wall (front/back doors open outward into corridor)
 * -Z: Front wall (podium, blackboard, display, motto)
 * +Z: Back wall (rear blackboard, clock, cleaning corner)
 */
export const ROOM = {
  width: 7.2,
  length: 9.2,
  height: 3.6,
  halfW: 3.6,
  halfL: 4.6,
  wallThick: 0.24,
  wainscotH: 1.2,
  beamBottom: 3.24,
  corridorWidth: 2.45,
  corridorRailingH: 1.12,
  windowSill: 0.88,
  windowTop: 3.04,
  doorHeight: 2.18,
  doorWidth: 1.0,
} as const;

/**
 * Three wide south window bays along x = -3.60.
 */
export const SOUTH_WINDOWS = [
  { z0: -4.22, z1: -1.6 },
  { z0: -0.97, z1: 1.5 },
  { z0: 1.95, z1: 4.25 },
] as const;

/**
 * Interactive classroom doors on the right (+X) corridor wall.
 * Hinges sit on the corridor side (x = halfW + wallThick) and swing outward.
 */
export const DOOR_SPECS = [
  {
    id: 'front-door',
    label: '前门',
    z0: -3.95,
    z1: -2.95,
    hingeZ: -3.95,
    swingDir: 1 as const, // swings toward -Z along corridor wall (leaves doorway open)
    maxAngle: 1.82, // ~104 deg
  },
  {
    id: 'back-door',
    label: '后门',
    z0: 2.95,
    z1: 3.95,
    hingeZ: 3.95,
    swingDir: -1 as const, // swings toward +Z along corridor wall
    maxAngle: 1.82,
  },
] as const;

/**
 * Corridor high window strip between front and back doors on x = +3.60.
 */
export const CORRIDOR_WINDOW = {
  z0: -2.45,
  z1: 2.45,
  y0: 1.32,
  y1: 2.74,
} as const;

/**
 * 2x2 grid of vintage Chinese 3-blade ceiling fans.
 * Window-side pair sits right inside the afternoon sunbeams so
 * their spinning blades cast real moving shadows across desks and walls.
 */
export const CEILING_FANS = [
  { id: 'fan-fl', x: -1.88, y: 2.91, z: -1.85, speed: 3.9, phase: 0.35 },
  { id: 'fan-fr', x: 1.48, y: 2.91, z: -1.85, speed: 3.65, phase: 1.55 },
  { id: 'fan-bl', x: -1.88, y: 2.91, z: 1.75, speed: 3.8, phase: 2.7 },
  { id: 'fan-br', x: 1.48, y: 2.91, z: 1.75, speed: 3.55, phase: 0.9 },
] as const;

// Seven close rows of pairs. The player sits on the inner edge of the window pair.
export const DESK_LAYOUT = {
  pairCentersX: [-2.49, -0.83, 0.83, 2.49] as readonly number[],
  rowCentersZ: [-2.55, -1.64, -0.73, 0.18, 1.09, 2, 2.91] as readonly number[],
  deskW: 0.56,
  deskD: 0.42,
  deskH: 0.75,
  pairGap: 0.02,
  playerPairIdx: 0, // window-side pair
  playerSideInPair: 1, // 0 = left/window seat, 1 = inner seat
  playerRowIdx: 3,
} as const;

export const REAR_VIEW = { x: 1.84, z: 4.32, yaw: 0.594, pitch: 0.001, fov: 85 };

const deskX = DESK_LAYOUT.pairCentersX[0] + (DESK_LAYOUT.deskW + DESK_LAYOUT.pairGap) / 2;
const deskZ = DESK_LAYOUT.rowCentersZ[DESK_LAYOUT.playerRowIdx];
export const PLAYER_SEAT = {
  deskX,
  deskZ,
  fov: 64,
  seatEyeX: deskX,
  seatEyeY: 1.205,
  seatEyeZ: deskZ + 0.51,
  initialYaw: -0.2,
  initialPitch: -0.195,
  standX: -1.66,
  standZ: deskZ + 0.44,
  standEyeY: 1.54,
  radius: 0.196,
} as const;

/**
 * Daytime afternoon preset (structured so future "wake-up" & "power-outage" moments
 * can swap lighting, sky, fan speed, and grading cleanly without changing scene geometry).
 */
export interface MomentPreset {
  id: 'daytime' | 'dusk';
  label: string;
  sunDir: T.Vector3;
  sunColor: T.Color;
  sunIntensity: number;
  skyTop: T.Color;
  skyHorizon: T.Color;
  fogColor: T.Color;
  fogDensity: number;
  exposure: number;
  shaftStrength: number;
}

export const DAYTIME_PRESET: MomentPreset = {
  id: 'daytime',
  label: '青阳中学 602 · 六月',
  // Warm ~25 deg late-afternoon sun streaming from South-Southwest (-X, +Y, +Z)
  sunDir: new T.Vector3(-0.95, 0.406, 0.297).normalize(),
  sunColor: new T.Color(1.0, 0.92, 0.78),
  sunIntensity: 7.42,
  skyTop: new T.Color(0.28, 0.56, 0.92),
  skyHorizon: new T.Color(0.86, 0.93, 0.99),
  fogColor: new T.Color(0.82, 0.89, 0.95),
  fogDensity: 0.0042,
  exposure: 1.134,
  shaftStrength: 1.67,
};

export const DUSK_PRESET: MomentPreset = {
  id: 'dusk',
  label: '青阳中学 602 · 傍晚',
  sunDir: new T.Vector3(-0.916, 0.201, 0.423).normalize(),
  sunColor: new T.Color(1, 0.516, 0.195),
  sunIntensity: 10.14,
  skyTop: new T.Color(0.161, 0.288, 0.559),
  skyHorizon: new T.Color(0.92, 0.441, 0.235),
  fogColor: new T.Color(0.82, 0.59, 0.427),
  fogDensity: 0.0051,
  exposure: 1.064,
  shaftStrength: 3.46,
};

/**
 * 3D Indirect Irradiance Volume bounds covering classroom + corridor.
 */
export const PROBE_GRID = {
  origin: new T.Vector3(-3.9, 0.12, -5.0),
  cells: new T.Vector3(20, 8, 20),
  spacing: new T.Vector3(0.56, 0.48, 0.53),
} as const;
