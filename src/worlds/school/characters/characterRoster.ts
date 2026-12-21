import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export type CharacterRole = 'student-seated' | 'student-walking' | 'teacher' | 'guga-walking' | 'guga-accessory';

export type WorldPersonaMode = 'present' | 'moment';

export interface CharacterRosterEntry {
  id: string;
  file: string;
  role: CharacterRole;
  gender: 'female' | 'male' | 'neutral';
}

/**
 * Data-driven character manifest.
 * Currently backed by the 6 CC0 seated East Asian high school student GLBs;
 * dropping characters-v2 (extra seated students, walking students, teachers)
 * only requires appending entries here plus keys.ts & tools/assets/manifest.mjs.
 */
export const CHARACTER_ROSTER: readonly CharacterRosterEntry[] = [
  // 10 seated East Asian high school students (5 female, 5 male)
  { id: 'student_girl_ponytail_uniform', file: 'characters/student_girl_ponytail_uniform.glb', role: 'student-seated', gender: 'female' },
  { id: 'student_girl_bob_glasses', file: 'characters/student_girl_bob_glasses.glb', role: 'student-seated', gender: 'female' },
  { id: 'student_girl_long_dark', file: 'characters/student_girl_long_dark.glb', role: 'student-seated', gender: 'female' },
  { id: 'student_girl_braid_chinrest', file: 'characters/student_girl_braid_chinrest.glb', role: 'student-seated', gender: 'female' },
  { id: 'student_girl_shoulder_bob_read', file: 'characters/student_girl_shoulder_bob_read.glb', role: 'student-seated', gender: 'female' },
  { id: 'student_boy_short_polo', file: 'characters/student_boy_short_polo.glb', role: 'student-seated', gender: 'male' },
  { id: 'student_boy_crew_dark', file: 'characters/student_boy_crew_dark.glb', role: 'student-seated', gender: 'male' },
  { id: 'student_boy_medium_sage', file: 'characters/student_boy_medium_sage.glb', role: 'student-seated', gender: 'male' },
  { id: 'student_boy_parted_glasses_lean', file: 'characters/student_boy_parted_glasses_lean.glb', role: 'student-seated', gender: 'male' },
  { id: 'student_boy_polo_glancing', file: 'characters/student_boy_polo_glancing.glb', role: 'student-seated', gender: 'male' },
  // 5 walking East Asian high school students (zero-skinning joint-pivoted)
  { id: 'walk_student_girl_ponytail', file: 'characters/walk_student_girl_ponytail.glb', role: 'student-walking', gender: 'female' },
  { id: 'walk_student_girl_bob_glasses', file: 'characters/walk_student_girl_bob_glasses.glb', role: 'student-walking', gender: 'female' },
  { id: 'walk_student_girl_long', file: 'characters/walk_student_girl_long.glb', role: 'student-walking', gender: 'female' },
  { id: 'walk_student_boy_polo_glasses', file: 'characters/walk_student_boy_polo_glasses.glb', role: 'student-walking', gender: 'male' },
  { id: 'walk_student_boy_crew_tee', file: 'characters/walk_student_boy_crew_tee.glb', role: 'student-walking', gender: 'male' },
  // 3 adult high school teachers (zero-skinning joint-pivoted)
  { id: 'teacher_male_senior', file: 'characters/teacher_male_senior.glb', role: 'teacher', gender: 'male' },
  { id: 'teacher_female_mid', file: 'characters/teacher_female_mid.glb', role: 'teacher', gender: 'female' },
  { id: 'teacher_male_young', file: 'characters/teacher_male_young.glb', role: 'teacher', gender: 'male' },
  // Rigged 37-bone mascot character (SkinnedMesh procedural Walk/Idle)
  { id: 'fatguga', file: 'characters/fatguga.glb', role: 'guga-walking', gender: 'neutral' },
  // Sculta bone-mounted FatGuga wardrobe accessories
  { id: 'accessories/glasses', file: 'characters/accessories/glasses.glb', role: 'guga-accessory', gender: 'neutral' },
  { id: 'accessories/headphones', file: 'characters/accessories/headphones.glb', role: 'guga-accessory', gender: 'neutral' },
  { id: 'accessories/tie', file: 'characters/accessories/tie.glb', role: 'guga-accessory', gender: 'neutral' },
  { id: 'accessories/backpack', file: 'characters/accessories/backpack.glb', role: 'guga-accessory', gender: 'neutral' },
];

export function rosterByRole(role: CharacterRole): readonly CharacterRosterEntry[] {
  return CHARACTER_ROSTER.filter((e) => e.role === role);
}

/**
 * Standalone loader for /classroom/ entry (overridden by src/worlds/school/assets.ts via Vite alias in platform/demo builds).
 */
export async function loadCharacterPrototypes(signal?: AbortSignal): Promise<Map<string, T.Group>> {
  const result = new Map<string, T.Group>();
  const gltfLoader = new GLTFLoader();
  await Promise.all(
    CHARACTER_ROSTER.map(async (entry) => {
      const url = `${import.meta.env.BASE_URL}classroom/${entry.file}`;
      try {
        const resp = await fetch(url, { signal });
        if (!resp.ok) return;
        const buf = await resp.arrayBuffer();
        signal?.throwIfAborted();
        const parsed = await gltfLoader.parseAsync(buf, '');
        result.set(entry.id, parsed.scene);
      } catch (err) {
        if (signal?.aborted) throw err;
      }
    }),
  );
  return result;
}
