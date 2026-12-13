import * as T from 'three';
import { buildArchitecture } from './architecture';
import { ClassroomAudio } from './audio';
import { DAYTIME_PRESET, DUSK_PRESET, PLAYER_SEAT, REAR_VIEW } from './constants';
import { createClassroomControls } from './controls';
import { buildDoors } from './doors';
import { lakeSurface } from './campus';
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
      setTime: (time: 'daytime' | 'dusk') => Promise<void>;
      setView: (view: 'desk' | 'rear') => void;
      getStats: () => {
        time: 'daytime' | 'dusk';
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
      testWalkCollision: (
        fromX: number,
        fromZ: number,
        toX: number,
        toZ: number,
      ) => {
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

  const camera = new T.PerspectiveCamera(PLAYER_SEAT.fov, window.innerWidth / window.innerHeight, 0.08, 380);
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
  staticWorld.add(furn.staticGroup);
  const shell = batchStaticGroup(arch.staticGroup);
  const teaching = batchStaticGroup(ext.staticGroup);
  const grounds = batchStaticGroup(ext.site);
  const lake = lakeSurface(
    textures,
    ext.foliageUniforms.time,
    ext.skyMesh.material.uniforms.uSunDir as { value: T.Vector3 },
  );
  lake.visible = false;
  const batchedWorld = batchStaticGroup(staticWorld);

  scene.add(shell, batchedWorld, furn.dynamicGroup, doorsBuild.group, ext.skyMesh, teaching, grounds, lake);
  setProgress(70);

  // 3. Inject offline 3-bounce 6-lobe indirect radiance + world-space wear/patina into every surface
  const radianceUniforms = injectClassroomRadiance(
    scene,
    probeField,
    textures.patinaNoise,
    textures.weathering,
    textures.sky[0],
  );

  // 4. Primary afternoon directional sun light with live high-resolution PCF shadow map
  //    Keep texels stable indoors and re-centre a wider frustum around walkers outside.
  const sun = new T.DirectionalLight(DAYTIME_PRESET.sunColor, DAYTIME_PRESET.sunIntensity);
  sun.position.copy(DAYTIME_PRESET.sunDir).multiplyScalar(28);
  sun.target.position.set(0.0, 1.0, 0.0);
  sun.position.add(sun.target.position);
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
  sun.shadow.normalBias = 0.008;
  sun.shadow.bias = -0.000065;
  sun.shadow.radius = 2.25;
  scene.add(sun, sun.target);
  // Diffuse skylight and fill from the banks of fluorescent tubes.
  const windowLight = new T.DirectionalLight(0xfff6ec, 0.19);
  windowLight.position.set(-5, 3.6, -1.5);
  scene.add(windowLight);
  const ambient = new T.HemisphereLight(0xfff9f3, 0xe4dcd7, 0.28);
  scene.add(ambient);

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
  const environments = new Map<string, T.Texture>();
  let moment = DAYTIME_PRESET;
  let outdoor = false;
  function frameShadow(x: number, z: number) {
    const range = outdoor ? 37 : 9.1;
    Object.assign(sun.shadow.camera, {
      left: -range,
      right: range,
      top: range,
      bottom: -range,
      near: 1,
      far: outdoor ? 182 : 59,
    });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias = outdoor ? 0.042 : 0.008;
    sun.shadow.bias = outdoor ? -0.00024 : -0.000065;
    sun.target.position.set(outdoor ? x : 0, 1, outdoor ? z : 0);
    sun.position
      .copy(moment.sunDir)
      .multiplyScalar(outdoor ? 88 : 28)
      .add(sun.target.position);
    renderer.shadowMap.needsUpdate = true;
  }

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

  const timeButton = document.querySelector<HTMLButtonElement>('#btn-time')!;
  let duskField: T.Data3DTexture | undefined;
  let lightChange = 0;
  const setTime = async (dusk: boolean) => {
    const ticket = ++lightChange;
    if (dusk && !duskField) {
      timeButton.disabled = true;
      try {
        duskField = await loadOfflineProbes('dusk');
      } finally {
        timeButton.disabled = false;
      }
    }
    if (ticket !== lightChange) return;
    moment = dusk ? DUSK_PRESET : DAYTIME_PRESET;
    const sky = ext.skyMesh.material.uniforms;
    sky.panorama.value = textures.sky[Number(dusk)];
    sky.dusk.value = Number(dusk);
    radianceUniforms.uSky.value = sky.panorama.value;
    sky.uSunDir.value.copy(moment.sunDir);
    sky.uSkyTop.value.copy(moment.skyTop);
    sky.uSkyHorizon.value.copy(moment.skyHorizon);
    scene.fog = new T.FogExp2(moment.fogColor, moment.fogDensity);
    radianceUniforms.uProbeField.value = dusk ? duskField! : probeField;
    radianceUniforms.uDusk.value = Number(dusk);
    sun.color.copy(moment.sunColor);
    sun.intensity = moment.sunIntensity;
    ambient.intensity = dusk ? 0.12 : 0.28;
    windowLight.intensity = dusk ? 0.06 : 0.19;
    optics.light(moment);
    if (!environments.has(moment.id)) {
      const old = outdoor;
      const visible = [lake, batchedWorld, furn.dynamicGroup, doorsBuild.group].map((o) => o.visible);
      outdoor = false;
      frameShadow(0, 0);
      lake.visible = false;
      batchedWorld.visible = furn.dynamicGroup.visible = doorsBuild.group.visible = true;
      scene.environment = null;
      cubeCam.update(renderer, scene);
      environments.set(moment.id, pmrem.fromCubemap(cubeRT.texture).texture);
      [lake, batchedWorld, furn.dynamicGroup, doorsBuild.group].forEach((o, i) => (o.visible = visible[i]));
      outdoor = old;
      if (environments.size === 2) {
        cubeRT.dispose();
        pmrem.dispose();
      }
    }
    scene.environment = environments.get(moment.id)!;
    scene.environmentIntensity = dusk ? 1.09 : 0.72;
    frameShadow(camera.position.x, camera.position.z);
    document.title = '无限月读 · ' + (dusk ? '傍晚' : '白天') + '的教室（青阳中学 602）';
    canvas.setAttribute('aria-label', (dusk ? '傍晚' : '白天') + '的教室与校园 3D 场景');
    timeButton.textContent = dusk ? '白天' : '傍晚';
    timeButton.setAttribute('aria-pressed', String(dusk));
    document.querySelector('#place-tag span:last-child')!.textContent = '青阳中学 602 · ' + (dusk ? '傍晚' : '白天');
  };
  timeButton.onclick = () => {
    setTime(moment.id !== 'dusk').catch((error) => {
      console.error('[classroom] Could not change lighting', error);
      timeButton.textContent = '重试傍晚';
    });
  };
  await setTime(new URLSearchParams(location.search).get('time') === 'dusk');

  const view = document.getElementById('btn-view')!;
  const rear = () => {
    controls.setPose(REAR_VIEW.x, REAR_VIEW.z, REAR_VIEW.yaw, REAR_VIEW.pitch);
  };
  const setView = (target: 'rear' | 'desk') => {
    if (target === 'rear') rear();
    else
      controls.setPose(
        PLAYER_SEAT.seatEyeX,
        PLAYER_SEAT.seatEyeZ,
        PLAYER_SEAT.initialYaw,
        PLAYER_SEAT.initialPitch,
        true,
      );
  };
  view.onclick = rear;
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey) return;
    if (e.code === 'KeyV') setView(controls.isSeated() ? 'rear' : 'desk');
    if (e.code === 'KeyT') timeButton.click();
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
    const simSec = clockBaseSeconds + elapsed + (moment.id === 'dusk' ? 9000 : 0);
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
      if (door.id === 'front-door' || door.id === 'back-door')
        maxDoorOpen = Math.max(maxDoorOpen, door.angle / door.maxAngle);
    }

    // Update on every door movement, and sample moving indoor shadows at up to 6 Hz.
    lastFrameHadShadow = swinging || (!lastFrameHadShadow && shadowAge >= (outdoor ? 0.55 : 0.17));
    if (lastFrameHadShadow) {
      renderer.shadowMap.needsUpdate = true;
      shadowAge = 0;
    }

    // Update first-person controls, spatial audio & dust motes
    controls.update(dt, elapsed);
    const p = controls.getPosition();
    const outside = Math.abs(p.x) > 7.2 || Math.abs(p.z) > 8.35;
    if (outdoor !== outside || (outside && Math.hypot(p.x - sun.target.position.x, p.z - sun.target.position.z) > 9)) {
      outdoor = outside;
      frameShadow(p.x, p.z);
    }
    const roomVisible = Math.abs(p.x) < 20 && Math.abs(p.z) < 15;
    batchedWorld.visible = furn.dynamicGroup.visible = roomVisible;
    lake.visible = p.z < -20 || p.x < -9;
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
    setView,
    setTime: (t) => setTime(t === 'dusk'),
    getStats() {
      const p = controls.getPosition();
      const info = optics.getSceneRenderInfo();
      return {
        time: moment.id,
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
      const steps = Math.max(40, Math.ceil(Math.hypot(toX - fromX, toZ - fromZ) / 0.12));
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
