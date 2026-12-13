import * as T from 'three';

/**
 * Spatial & atmospheric constants for Qingyang High School 1F Class 602 ("白天的教室").
 * Coordinate convention: right-handed Y-up, 1 unit = 1 meter.
 * -X: South window wall (sunlight enters from student's left, per GB 50099)
 * +X: North corridor wall (front/back doors open outward into corridor)
 * -Z: Front wall (podium, blackboard, clock, motto)
 * +Z: Back wall (rear blackboard, cleaning corner)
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
  corridorHalfL: 12.5,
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
  { z0: -3.55, z1: -1.35 },
  { z0: -0.95, z1: 1.25 },
  { z0: 1.65, z1: 3.85 },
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
 * Window-side pair (x = -1.62) sits right inside the afternoon sunbeams so
 * their spinning blades cast real moving shadows across desks and walls.
 */
export const CEILING_FANS = [
  { id: 'fan-fl', x: -1.18, y: 2.66, z: -1.85, speed: 3.9, phase: 0.35 },
  { id: 'fan-fr', x: 1.38, y: 2.66, z: -1.85, speed: 3.65, phase: 1.55 },
  { id: 'fan-bl', x: -1.18, y: 2.66, z: 1.75, speed: 3.8, phase: 2.7 },
  { id: 'fan-br', x: 1.38, y: 2.66, z: 1.75, speed: 3.55, phase: 0.9 },
] as const;

/**
 * Desk grid: 3 paired columns x 5 rows = 30 student desks.
 * Generous aisles (0.72m window, 0.95m mid-left, 0.95m mid-right, 0.92m door)
 * guarantee comfortable walking and zero snagging.
 */
export const DESK_LAYOUT = {
  pairCentersX: [-2.12, 0.0, 2.12] as readonly number[],
  rowCentersZ: [-1.75, -0.55, 0.65, 1.85, 3.05] as readonly number[],
  deskW: 0.6,
  deskD: 0.42,
  deskH: 0.75,
  pairGap: 0.02,
  playerPairIdx: 0, // window-side pair
  playerSideInPair: 0, // 0 = left/window seat, 1 = inner seat
  playerRowIdx: 2, // row 3 (z = 0.65)
} as const;

export const PLAYER_SEAT = {
  // Exact desk center for player seat: pair 0 (-2.12) - half desk (0.31) = -2.43
  deskX: DESK_LAYOUT.pairCentersX[0] - (DESK_LAYOUT.deskW + DESK_LAYOUT.pairGap) * 0.5,
  deskZ: DESK_LAYOUT.rowCentersZ[2],
  // Seated camera eye position: natural seated framing showing foreground exam paper,
  // sunlit window + trees on left, spinning ceiling fan above, full blackboard + motto ahead, and front door on right
  seatEyeX: -2.44,
  seatEyeY: 1.24,
  seatEyeZ: 1.28,
  initialYaw: -0.23,
  initialPitch: -0.20,
  // Standing point in the aisle just beside the player's desk (clear of all chairs)
  standX: -1.06,
  standZ: 1.08,
  standEyeY: 1.62,
  radius: 0.24,
} as const;

/**
 * Daytime afternoon preset (structured so future "wake-up" & "power-outage" moments
 * can swap lighting, sky, fan speed, and grading cleanly without changing scene geometry).
 */
export interface MomentPreset {
  id: 'daytime';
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
  label: '高三（2）班 · 午后',
  // Warm ~25 deg late-afternoon sun streaming from South-Southwest (-X, +Y, +Z)
  sunDir: new T.Vector3(-0.82, 0.43, 0.37).normalize(),
  sunColor: new T.Color(1.0, 0.92, 0.78),
  sunIntensity: 5.1,
  skyTop: new T.Color(0.28, 0.56, 0.92),
  skyHorizon: new T.Color(0.86, 0.93, 0.99),
  fogColor: new T.Color(0.82, 0.89, 0.95),
  fogDensity: 0.0042,
  exposure: 1.22,
  shaftStrength: 1.35,
};

/**
 * 3D Indirect Irradiance Volume bounds covering classroom + corridor.
 */
export const PROBE_GRID = {
  origin: new T.Vector3(-3.9, 0.12, -5.0),
  cells: new T.Vector3(20, 8, 20),
  spacing: new T.Vector3(0.56, 0.48, 0.53),
} as const;
