import type * as T from 'three';
import type { Outline, SitePoint } from '../../../classroom/site';
import type { ClassroomTextures } from '../../../classroom/textures';
import type { CampusWeatheredPalette } from '../../../classroom/weathering';

export interface CampusZoneContext {
  group: T.Group;
  tex: ClassroomTextures;
  pal: CampusWeatheredPalette;
  nightWindowMat: T.MeshStandardMaterial;
  nightLampMat: T.MeshStandardMaterial;
  lampPositions: SitePoint[];
  rng: () => number;
  placeAtPlan: (e: number, v: number, deg?: number, y?: number) => T.Group;
  strip: (mat: T.Material, a: SitePoint, b: SitePoint, width: number, y: number, h: number, extend?: number) => T.Mesh;
  patch: (mat: T.Material, outline: Outline, y: number, scale: number, holes?: Outline | Outline[]) => T.Mesh;
  ribbon: (a: SitePoint, b: SitePoint, width: number) => SitePoint[];
  buildRoundedRectOutline: (cx: number, cy: number, w: number, h: number, radius: number, deg: number) => SitePoint[];
  makePlaqueTexture: (
    title: string,
    opts?: { bg?: string; fg?: string; border?: string; fontSize?: number },
  ) => T.CanvasTexture;
}
