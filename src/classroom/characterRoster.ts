import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export type CharacterRole = 'student-seated' | 'student-walking' | 'teacher';

export interface CharacterRosterEntry {
  id: string;
  file: string;
  role: CharacterRole;
  gender: 'female' | 'male';
}

/**
 * Data-driven character manifest.
 * Currently backed by the 6 CC0 seated East Asian high school student GLBs;
 * dropping characters-v2 (extra seated students, walking students, teachers)
 * only requires appending entries here plus keys.ts & supabase/manifest.mjs.
 */
export const CHARACTER_ROSTER: readonly CharacterRosterEntry[] = [
  { id: 'student_girl_ponytail_uniform', file: 'characters/student_girl_ponytail_uniform.glb', role: 'student-seated', gender: 'female' },
  { id: 'student_girl_bob_glasses', file: 'characters/student_girl_bob_glasses.glb', role: 'student-seated', gender: 'female' },
  { id: 'student_girl_long_dark', file: 'characters/student_girl_long_dark.glb', role: 'student-seated', gender: 'female' },
  { id: 'student_boy_short_polo', file: 'characters/student_boy_short_polo.glb', role: 'student-seated', gender: 'male' },
  { id: 'student_boy_crew_dark', file: 'characters/student_boy_crew_dark.glb', role: 'student-seated', gender: 'male' },
  { id: 'student_boy_medium_sage', file: 'characters/student_boy_medium_sage.glb', role: 'student-seated', gender: 'male' },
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
