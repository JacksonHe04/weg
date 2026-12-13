import * as T from 'three';
import { buildArchitecture } from './architecture';
import { ClassroomAudio } from './audio';
import { DAYTIME_PRESET, PLAYER_SEAT, REAR_VIEW } from './constants';
import { createClassroomControls } from './controls';
import { buildDoors } from './doors';
import { buildExterior } from './exterior';
import { buildFurniture } from './furniture';
import { createOpticsPipeline, createSunlitDust } from './optics';
import { batchStaticGroup, resetObstacles } from './parts';
import { injectClassroomRadiance, loadOfflineProbes } from './radiance';
import { loadClassroomTextures } from './textures';

declare global {
  interface Window {
    __classroom?: {
      ready: boolean;
      loadMs: number;
      getStats: () => {
        fps: number;
        drawCalls: number;
        triangles: number;
        position: { x: number; y: number; z: number };
        angles: { yaw: number; pitch: number };
        seated: boolean;
        doors: { id: string; isOpen: boolean; angle: number }[];
      };
      setPose: (x: number, z: number, yaw: number, pitch: number, seated?: boolean) => void;
      toggleDoor: (id: string) => string;
      standUp: () => void;
      sitDown: () => void;
      testWalkCollision: (fromX: number, fromZ: number, toX: number, toZ: number) => {
        finalX: number;
        finalZ: number;
        blocked: boolean;
      };
    };
  }
}

function setProgress(pct: number): void {
  const fill = document.getElementById('curtain-fill');
  if (fill) fill.style.width = `${Math.min(100, Math.max(8, pct))}%`;
}

async function boot(): Promise<void> {
  const tStart = performance.now();
  const canvas = document.getElementById('scene') as HTMLCanvasElement;
  if (!canvas) throw new Error('Missing #scene canvas');

  setProgress(14);
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.NoToneMapping; // Handled cleanly by our filmic shoulder pass in optics.ts
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;

  const scene = new T.Scene();
  scene.fog = new T.FogExp2(DAYTIME_PRESET.fogColor, DAYTIME_PRESET.fogDensity);

  const camera = new T.PerspectiveCamera(PLAYER_SEAT.fov, window.innerWidth / window.innerHeight, 0.08, 220);
  camera.position.set(PLAYER_SEAT.seatEyeX, PLAYER_SEAT.seatEyeY, PLAYER_SEAT.seatEyeZ);
  camera.rotation.set(PLAYER_SEAT.initialPitch, PLAYER_SEAT.initialYaw, 0, 'YXZ');

  // 1. Load real Poly Haven CC0 PBR textures & offline 3-bounce path-traced irradiance probes in parallel
  setProgress(28);
  const [textures, probeField] = await Promise.all([loadClassroomTextures(), loadOfflineProbes()]);
  setProgress(54);

  // 2. Build classroom architecture, furniture, doors & Qingyang campus exterior
  resetObstacles();
  const arch = buildArchitecture(textures);
  const furn = buildFurniture(textures);
  const doorsBuild = buildDoors(textures);
  const ext = buildExterior(textures);

  // Batch static meshes by material (massive draw-call reduction while preserving dynamic shadows/materials)
  const staticWorld = new T.Group();
  staticWorld.add(arch.staticGroup, furn.staticGroup, ext.staticGroup);
  const batchedWorld = batchStaticGroup(staticWorld);

  scene.add(batchedWorld, furn.dynamicGroup, doorsBuild.group, ext.skyMesh);
  setProgress(70);

  // 3. Inject offline 3-bounce 6-lobe indirect radiance + world-space wear/patina into every surface
  const radianceUniforms = injectClassroomRadiance(scene, probeField, textures.patinaNoise);

  // 4. Primary afternoon directional sun light with live high-resolution PCF shadow map
  //    A shared fixed light-space frustum lets us reuse the map across camera poses.
  const sun = new T.DirectionalLight(DAYTIME_PRESET.sunColor, DAYTIME_PRESET.sunIntensity);
  sun.position.copy(DAYTIME_PRESET.sunDir).multiplyScalar(28);
  sun.target.position.set(0.5, 1.0, 0.0);
  sun.castShadow = true;
  const maxTex = renderer.capabilities.maxTextureSize;
  const shadowSize = Math.min(2048, maxTex);
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  Object.assign(sun.shadow.camera, {
    left: -8.8,
    right: 8.8,
    top: 7.8,
    bottom: -7.8,
    near: 4,
    far: 52,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.018;
  sun.shadow.bias = -0.00018;
  sun.shadow.radius = 2.25;
  scene.add(sun, sun.target);
  // Diffuse skylight and fill from the banks of fluorescent tubes.
  const windowLight = new T.DirectionalLight(0xfff6ec, 0.64);
  windowLight.position.set(-5, 3.6, -1.5);
  scene.add(windowLight);
  scene.add(new T.HemisphereLight(0xfff9f3, 0xe4dcd7, 0.49));

  // 5. Capture real interior PMREM environment reflection probe via CubeCamera
  //    Gives glazed white tiles, lacquered desks, window glass & blackboard screen authentic reflections!
  setProgress(84);
  const pmrem = new T.PMREMGenerator(renderer);
  pmrem.compileCubemapShader();
  const cubeRT = new T.WebGLCubeRenderTarget(256, {
    type: T.HalfFloatType,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  const cubeCam = new T.CubeCamera(0.15, 120, cubeRT);
  cubeCam.position.set(-0.4, 1.65, 0.2);

  // Render shadow map once before capturing reflections so bounce & sunlit patches appear in reflections
  scene.environmentIntensity = 0;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  cubeCam.update(renderer, scene);
  const envRT = pmrem.fromCubemap(cubeRT.texture);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.85;
  cubeRT.dispose();
  pmrem.dispose();

  // 6. Sunlit floating dust motes & Koenji-grade HDR optical post-processing pipeline
  const updateDust = createSunlitDust(scene, sun);
  const optics = createOpticsPipeline(renderer, scene, camera, sun);
  optics.resize(window.innerWidth, window.innerHeight);

  // 7. Audio & First-Person Controls
  const audio = new ClassroomAudio();
  const controls = createClassroomControls(canvas, camera, doorsBuild.doors, furn.seatInteractMeshes, audio);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    optics.resize(window.innerWidth, window.innerHeight);
  });

  const view = document.getElementById('btn-view')!;
  const rear = () => {
    controls.setPose(REAR_VIEW.x, REAR_VIEW.z, REAR_VIEW.yaw, REAR_VIEW.pitch);
  };
  const switchView = () => {
    if (controls.isSeated()) rear();
    else controls.setPose(PLAYER_SEAT.seatEyeX, PLAYER_SEAT.seatEyeZ,
      PLAYER_SEAT.initialYaw, PLAYER_SEAT.initialPitch, true);
  };
  view.onclick = rear;
  window.addEventListener('keydown', e => {
    if (!e.repeat && !e.metaKey && !e.ctrlKey && e.code === 'KeyV') switchView();
  });
  if (new URLSearchParams(location.search).get('view') !== 'desk') rear();

  // Render initial frame before lifting curtain
  setProgress(100);
  optics.render(0);

  const loadMs = Math.round(performance.now() - tStart);
  document.body.classList.add('ready', 'show-place', 'show-hints');
  window.setTimeout(() => document.body.classList.remove('show-place'), 5500);
  window.setTimeout(() => document.body.classList.remove('show-hints'), 9000);

  // FPS tracking
  let fpsAvg = 0;
  let frameCount = 0;
  let frameWindow = 0;
  let shadowAge = 0;
  let lastFrameHadShadow = false;
  let lastFrameTime: number | null = null;
  let elapsed = 0;

  // Initialize wall clock to a warm golden afternoon ~15:42:18 + real-time ticking
  const clockBaseSeconds = 15 * 3600 + 42 * 60 + 18;

  const animate = (now: number) => {
    requestAnimationFrame(animate);
    if (lastFrameTime === null) {
      lastFrameTime = now;
    }
    const rawDt = Math.max(0, (now - lastFrameTime) * 0.001);
    lastFrameTime = now;
    const dt = Math.max(0.0001, Math.min(rawDt, 0.05));
    // Count delivered frames per wall-clock second, including long GPU stalls.
    frameWindow += rawDt;
    frameCount++;
    if (frameWindow >= 1) {
      fpsAvg = frameCount / frameWindow;
      frameCount = 0;
      frameWindow = 0;
    }
    elapsed += dt;

    // Spin the 4 vintage ceiling fans smoothly & sync ceiling bounce modulation!
    for (let i = 0; i < furn.fans.length; i++) {
      const f = furn.fans[i];
      f.angle = (f.angle + f.speed * dt) % (Math.PI * 2);
      f.rotor.rotation.y = f.angle;
    }
    radianceUniforms.uFanAngles.value.set(
      furn.fans[0].angle,
      furn.fans[1].angle,
      furn.fans[2].angle,
      furn.fans[3].angle,
    );

    for (const move of furn.motions) move(elapsed);

    // Live wall clock hands
    const simSec = clockBaseSeconds + elapsed;
    const sec = simSec % 60;
    const min = (simSec / 60) % 60;
    const hr = (simSec / 3600) % 12;
    furn.clockHands.second.rotation.z = -(sec / 60) * Math.PI * 2;
    furn.clockHands.minute.rotation.z = -(min / 60) * Math.PI * 2;
    furn.clockHands.hour.rotation.z = -(hr / 12) * Math.PI * 2;

    // Subtle breeze flutter on exam paper corner & exterior leaves
    furn.paperUniforms.time.value = elapsed;
    ext.foliageUniforms.time.value = elapsed;

    // Smoothly advance front & back doors
    let maxDoorOpen = 0;
    shadowAge += rawDt;
    let swinging = false;
    for (const door of doorsBuild.doors) {
      if (door.update(dt) > 0.001) swinging = true;
      maxDoorOpen = Math.max(maxDoorOpen, door.angle / door.maxAngle);
    }

    // Update on every door movement, and sample fan/head shadows at up to 12 Hz.
    lastFrameHadShadow = swinging || (!lastFrameHadShadow && shadowAge >= 1 / 12);
    if (lastFrameHadShadow) {
      renderer.shadowMap.needsUpdate = true;
      shadowAge = 0;
    }

    // Update first-person controls, spatial audio & dust motes
    controls.update(dt, elapsed);
    const p = controls.getPosition();
    audio.updateSpatial(p.x, p.z, furn.fans[0].angle, maxDoorOpen);
    updateDust(elapsed);

    // Render full HDR + Shadow + Shafts + Contact AO + Bloom + Filmic pass
    optics.render(elapsed);
  };

  requestAnimationFrame(animate);

  // Expose lightweight QA/telemetry handle for automated self-testing
  window.__classroom = {
    ready: true,
    loadMs,
    getStats() {
      const p = controls.getPosition();
      const info = optics.getSceneRenderInfo();
      return {
        fps: Math.round(fpsAvg * 10) / 10,
        drawCalls: info.calls,
        triangles: info.triangles,
        position: { x: +p.x.toFixed(3), y: +p.y.toFixed(3), z: +p.z.toFixed(3) },
        angles: controls.getAngles(),
        seated: controls.isSeated(),
        doors: doorsBuild.doors.map((d) => ({ id: d.id, isOpen: d.isOpen, angle: +d.angle.toFixed(3) })),
      };
    },
    setPose(x, z, yaw, pitch, seated = false) {
      controls.setPose(x, z, yaw, pitch, seated);
      optics.render(elapsed);
    },
    toggleDoor(id) {
      const door = doorsBuild.doors.find((d) => d.id === id);
      if (!door) return 'not-found';
      const p = controls.getPosition();
      const res = door.toggle(p.x, p.z);
      // Fast-settle for deterministic QA step if needed via update ticks
      return res;
    },
    standUp: () => controls.standUp(),
    sitDown: () => controls.sitDown(),
    testWalkCollision(fromX, fromZ, toX, toZ) {
      controls.setPose(fromX, fromZ, 0, 0, false);
      const steps = 40;
      const dx = (toX - fromX) / steps;
      const dz = (toZ - fromZ) / steps;
      let cx = fromX;
      let cz = fromZ;
      for (let i = 0; i < steps; i++) {
        controls.setPose(cx + dx, cz + dz, 0, 0, false);
        const cur = controls.getPosition();
        cx = cur.x;
        cz = cur.z;
      }
      const distToTarget = Math.hypot(cx - toX, cz - toZ);
      return {
        finalX: +cx.toFixed(3),
        finalZ: +cz.toFixed(3),
        blocked: distToTarget > 0.25,
      };
    },
  };
}

boot().catch((err) => {
  console.error('[classroom] Boot failed:', err);
  const title = document.querySelector('.curtain-title');
  if (title) title.textContent = 'WebGL 场景初始化失败，请检查控制台';
});
