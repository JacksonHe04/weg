import * as T from 'three';
import { buildArchitecture } from './architecture';
import { ClassroomAudio } from './audio';
import { loadCharacterPrototypes } from './characterRoster';
import { buildClassroomPeople } from './classmates';
import { buildCampusCrowd } from './crowd';
import { DAYTIME_PRESET, DUSK_PRESET, PLAYER_SEAT, REAR_VIEW } from './constants';
import { createClassroomControls, type CameraStateSnapshot, type MovementModes } from './controls';
import { buildDoors } from './doors';
import { lakeSurface } from './campus';
import { createStormWeather } from './weather';
import { buildExterior } from './exterior';
import { buildFurniture } from './furniture';
import { createOpticsPipeline, createSunlitDust } from './optics';
import { batchStaticGroup, resetObstacles } from './parts';
import { injectClassroomRadiance, loadOfflineProbes } from './radiance';
import { loadClassroomTextures } from './textures';
import { createCampusMapUI } from './campusMap';
import { LANDMARK_BY_ID, resolveLandmarkSpawn, worldToPlan, worldYawToPlanHeading } from './landmarks';
import { grade } from './site';
import {
  createWorldLightingState,
  evaluateWorldLighting,
  nextPresetMinutes,
  WorldClock,
  type WorldTimeSnapshot,
} from './worldTime';

declare global {
  interface Window {
    __classroom?: {
      ready: boolean;
      loadMs: number;
      setTime: (time: 'daytime' | 'dusk') => Promise<void>;
      getWorldTime: () => WorldTimeSnapshot;
      setWorldTime: (minutes: number) => void;
      teleportTo: (landmarkId: string) => boolean;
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
      setPose: (
        x: number,
        z: number,
        yaw: number,
        pitch: number,
        seated?: boolean,
        explicitEyeY?: number,
        explicitFly?: boolean,
      ) => void;
      toggleDoor: (id: string) => string;
      standUp: () => void;
      sitDown: () => void;
      setFlyMode: (on: boolean) => void;
      getFlyMode: () => boolean;
      setBoostMode: (on: boolean) => void;
      getBoostMode: () => boolean;
      landToGround: () => void;
      enterOverview: () => void;
      getMovementModes: () => MovementModes;
      onMovementModeChange: (cb: (state: MovementModes) => void) => () => void;
      getCameraState: () => CameraStateSnapshot;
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

  const camera = new T.PerspectiveCamera(PLAYER_SEAT.fov, window.innerWidth / window.innerHeight, 0.08, 760);
  camera.position.set(PLAYER_SEAT.seatEyeX, PLAYER_SEAT.seatEyeY, PLAYER_SEAT.seatEyeZ);
  camera.rotation.set(PLAYER_SEAT.initialPitch, PLAYER_SEAT.initialYaw, 0, 'YXZ');

  // 1. Load real Poly Haven CC0 PBR textures, CC0 student GLBs & offline irradiance probes in parallel
  setProgress(28);
  const [textures, characterPrototypes, probeField] = await Promise.all([
    loadClassroomTextures(),
    loadCharacterPrototypes(),
    loadOfflineProbes(),
  ]);
  setProgress(54);

  // 2. Build classroom architecture, furniture, doors & Qingyang campus exterior
  resetObstacles();
  const arch = buildArchitecture(textures);
  const furn = buildFurniture(textures);
  const people = buildClassroomPeople(furn.seatAnchors, characterPrototypes);
  furn.dynamicGroup.add(people.group);
  const doorsBuild = buildDoors(textures);
  const ext = buildExterior(textures);
  const campusCrowd = buildCampusCrowd(characterPrototypes);

  // Batch static meshes by material (massive draw-call reduction while preserving dynamic shadows/materials)
  const staticWorld = new T.Group();
  staticWorld.add(furn.staticGroup);
  const shell = batchStaticGroup(arch.staticGroup);
  const teaching = batchStaticGroup(ext.staticGroup);
  const grounds = batchStaticGroup(ext.site);
  const rainUniform = { value: 0 };
  const lake = lakeSurface(
    textures,
    ext.foliageUniforms.time,
    ext.skyMesh.material.uniforms.uSunDir as { value: T.Vector3 },
    rainUniform,
  );
  lake.visible = false;
  const batchedWorld = batchStaticGroup(staticWorld);

  scene.add(shell, batchedWorld, furn.dynamicGroup, campusCrowd.group, doorsBuild.group, ext.skyMesh, teaching, grounds, lake);
  const stormWeather = createStormWeather(scene);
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
  const ambient = new T.HemisphereLight(0xe6effa, 0x6f7784, 0.22);
  const streetLights = [
    new T.PointLight(0xffb454, 0, 38, 1.45),
    new T.PointLight(0xffb454, 0, 38, 1.45),
    new T.PointLight(0xffb454, 0, 38, 1.45),
    new T.PointLight(0xffb454, 0, 38, 1.45),
  ];
  const nearestLampPositions = [
    new T.Vector3(0, -100, 0),
    new T.Vector3(0, -100, 0),
    new T.Vector3(0, -100, 0),
    new T.Vector3(0, -100, 0),
  ];
  scene.add(ambient, ...streetLights);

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
  function frameShadow(x: number, z: number, y = 1.5) {
    const highAerial = y > 16;
    const range = highAerial ? 92 : outdoor ? 37 : 9.1;
    Object.assign(sun.shadow.camera, {
      left: -range,
      right: range,
      top: range,
      bottom: -range,
      near: 1,
      far: highAerial ? 260 : outdoor ? 182 : 59,
    });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias = highAerial ? 0.075 : outdoor ? 0.042 : 0.008;
    sun.shadow.bias = highAerial ? -0.00035 : outdoor ? -0.00024 : -0.000065;
    sun.target.position.set(outdoor ? x : 0, 1, outdoor ? z : 0);
    sun.position
      .copy(moment.sunDir)
      .multiplyScalar(highAerial ? 128 : outdoor ? 88 : 28)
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
  const clockBtn = document.querySelector<HTMLButtonElement>('#world-clock');
  const clockDigits = clockBtn?.querySelector<HTMLElement>('.weg-clock-digits');
  const clockPhase = clockBtn?.querySelector<HTMLElement>('.weg-clock-phase');
  const initialIsDusk = new URLSearchParams(location.search).get('time') === 'dusk';
  const worldClock = new WorldClock(initialIsDusk ? 17 * 60 + 45 : 14 * 60);
  const lightState = createWorldLightingState();
  const fog = scene.fog as T.FogExp2;

  let duskField: T.Data3DTexture | undefined;
  let lightChange = 0;

  const indoorEmissive = new Map<T.MeshStandardMaterial, number>();
  const emergencyLights: T.MeshStandardMaterial[] = [];
  scene.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    for (const mat of [obj.material].flat()) {
      if (mat instanceof T.MeshStandardMaterial && mat.emissiveIntensity && mat.emissive.getHex()) {
        if (mat === ext.nightLights.windows || mat === ext.nightLights.lamps) continue;
        if (mat.userData.finish === 'emergency') {
          emergencyLights.push(mat);
          continue;
        }
        indoorEmissive.set(mat, mat.emissiveIntensity);
      }
    }
  });

  const updateStreetLights = (px: number, pz: number, strength: number) => {
    const pts = ext.nightLights.lampPositions;
    const bestIdx = [-1, -1, -1, -1];
    const bestD = [Infinity, Infinity, Infinity, Infinity];
    for (let i = 0; i < pts.length; i++) {
      const [lx, lz] = pts[i];
      const d = (lx - px) * (lx - px) + (lz - pz) * (lz - pz);
      for (let slot = 0; slot < 4; slot++) {
        if (d < bestD[slot]) {
          for (let j = 3; j > slot; j--) {
            bestD[j] = bestD[j - 1];
            bestIdx[j] = bestIdx[j - 1];
          }
          bestD[slot] = d;
          bestIdx[slot] = i;
          break;
        }
      }
    }
    const inside602 = Math.abs(px) < 4.1 && Math.abs(pz) < 5.0;
    const pointScale = inside602 ? 0.08 : 1.0;
    for (let k = 0; k < 4; k++) {
      const idx = bestIdx[k];
      if (idx < 0 || strength <= 0.02) {
        streetLights[k].intensity = 0;
        nearestLampPositions[k].set(0, -100, 0);
        radianceUniforms.uLampPos.value[k].set(0, -100, 0);
        continue;
      }
      const [lx, lz] = pts[idx];
      const ly = grade + 5.35;
      streetLights[k].position.set(lx, ly, lz);
      streetLights[k].intensity = strength * pointScale * (k < 2 ? 26.0 : 18.0);
      nearestLampPositions[k].set(lx, ly, lz);
      radianceUniforms.uLampPos.value[k].set(lx, ly, lz);
    }
    radianceUniforms.uLampStrength.value = strength;
  };

  const applyContinuousTime = (forceShadow = false) => {
    evaluateWorldLighting(worldClock.minutes, lightState);
    const stormNow = lightState.stormWeight;
    const sky = ext.skyMesh.material.uniforms;
    const useDusk = lightState.duskWeight > 0.42;
    sky.panorama.value = textures.sky[Number(useDusk)];
    sky.dusk.value = lightState.duskWeight;
    sky.uNight.value = lightState.nightWeight;
    sky.uStorm.value = stormNow;
    sky.uSunVisible.value = lightState.sunVisible * (1 - 0.85 * stormNow);
    sky.uStarPhase.value = elapsed;
    sky.uSunDir.value.copy(lightState.sunDir);
    sky.uSkyTop.value.copy(lightState.skyTop);
    sky.uSkyHorizon.value.copy(lightState.skyHorizon);
    radianceUniforms.uSky.value = sky.panorama.value;
    radianceUniforms.uDusk.value = lightState.duskWeight;
    radianceUniforms.uNight.value = lightState.nightWeight;
    radianceUniforms.uIndoorLight.value = lightState.indoorLight;
    radianceUniforms.uWetness.value = Math.max(stormNow * 0.92, lightState.nightWeight > 0.65 ? 0.52 : 0);
    radianceUniforms.uRain.value = stormNow;
    radianceUniforms.uTime.value = elapsed;
    rainUniform.value = stormNow;
    ext.foliageUniforms.wind.value = 1 + stormNow * 2.4;
    radianceUniforms.uProbeField.value = lightState.probeChoice === 'dusk' && duskField ? duskField : probeField;
    for (const [mat, base] of indoorEmissive) {
      const isDisplay = mat.map === textures.broadcast;
      const outageNow = lightState.nightWeight > 0.7;
      if (isDisplay) mat.color.setHex(outageNow ? 0x101318 : 0xffffff);
      const scale = outageNow ? 0 : isDisplay ? 1 : Math.max(0.06, lightState.indoorLight);
      mat.emissiveIntensity = base * scale;
    }
    for (const em of emergencyLights) {
      em.emissiveIntensity = lightState.nightWeight > 0.65 ? 2.1 : 0.25;
    }
    fog.color.copy(lightState.fogColor);
    fog.density = Math.max(lightState.fogDensity, stormNow * 0.0115);
    sun.color.copy(lightState.sunColor);
    sun.intensity = lightState.sunIntensity * (1 - 0.55 * stormNow * lightState.nightWeight);
    sun.position
      .copy(lightState.sunDir)
      .multiplyScalar(outdoor ? 88 : 28)
      .add(sun.target.position);
    ambient.color.copy(lightState.fillColor);
    ambient.groundColor.copy(lightState.fillGround);
    ambient.intensity = lightState.fillIntensity;
    windowLight.intensity = 0.14 * (1 - 0.9 * lightState.nightWeight) * (1 - 0.5 * lightState.duskWeight);
    ext.nightLights.setNightWeight(lightState.campusLights);
    updateStreetLights(camera.position.x, camera.position.z, lightState.campusLights);
    optics.light({
      sunDir: lightState.sunDir,
      exposure: lightState.exposure,
      shaftStrength: stormNow > 0.4 ? 0 : lightState.shaftStrength,
      duskWeight: lightState.duskWeight,
      nightWeight: lightState.nightWeight,
    });
    const snap = worldClock.snapshot();
    if (clockDigits && clockDigits.textContent !== snap.formatted) clockDigits.textContent = snap.formatted;
    if (clockPhase && clockPhase.textContent !== snap.phase) clockPhase.textContent = snap.phase;
    if (clockBtn && clockBtn.dataset.phase !== snap.phase) clockBtn.dataset.phase = snap.phase;
    mapUI?.updateClockText(snap.formatted, snap.phase);
    if (forceShadow) renderer.shadowMap.needsUpdate = true;
  };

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
    worldClock.setMinutes(dusk ? 17 * 60 + 45 : 14 * 60);
    applyContinuousTime(true);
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
  let elapsed = 0;
  const minimapMount = document.getElementById('hud-minimap');
  const modalMount = document.getElementById('hud-modal');
  const teleportTo = (landmarkId: string) => {
    const lm = LANDMARK_BY_ID.get(landmarkId);
    if (!lm) return false;
    const spawn = resolveLandmarkSpawn(lm);
    controls.setPose(spawn.x, spawn.z, spawn.yaw, spawn.pitch, spawn.seated);
    const p = controls.getPosition();
    outdoor = Math.abs(p.x) > 7.2 || Math.abs(p.z) > 8.35;
    frameShadow(p.x, p.z);
    applyContinuousTime(true);
    stormWeather.update(elapsed, lightState.stormWeight, camera.position, nearestLampPositions);
    campusCrowd.update(0.016, elapsed, lightState.nightWeight, lightState.stormWeight, camera.position);
    people.update(elapsed, lightState.nightWeight, lightState.nightWeight > 0.72);
    optics.render(elapsed);
    return true;
  };
  const mapUI =
    minimapMount && modalMount
      ? createCampusMapUI({
          minimapMount,
          modalMount,
          onTeleport: (lm) => teleportTo(lm.id),
          onToggleModal: (open) => controls.setPaused(open),
        })
      : undefined;
  const cycleClock = () => {
    worldClock.setMinutes(nextPresetMinutes(worldClock.minutes));
    applyContinuousTime(true);
  };
  if (clockBtn) clockBtn.onclick = cycleClock;
  timeButton.onclick = cycleClock;
  await setTime(initialIsDusk);
  void loadOfflineProbes('dusk').then((f) => { duskField = f; }).catch(() => {});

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
    optics.render(elapsed);
  };
  view.onclick = rear;
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey) return;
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
    worldClock.advance(dt);
    applyContinuousTime(false);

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
    people.update(elapsed, lightState.nightWeight, lightState.nightWeight > 0.72);
    campusCrowd.update(dt, elapsed, lightState.nightWeight, lightState.stormWeight, camera.position);

    // Live wall clock hands synced with 60x world time
    const simSec = worldClock.minutes * 60;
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

    // Update on every door movement, and sample moving indoor shadows at ~3.5 Hz.
    lastFrameHadShadow = swinging || (!lastFrameHadShadow && shadowAge >= (outdoor ? 0.65 : 0.28));
    if (lastFrameHadShadow) {
      renderer.shadowMap.needsUpdate = true;
      shadowAge = 0;
    }

    // Update first-person controls, spatial audio & dust motes
    controls.update(dt, elapsed);
    const p = controls.getPosition();
    const outside = Math.abs(p.x) > 7.2 || Math.abs(p.z) > 8.35 || p.y > 4.2;
    if (outdoor !== outside || (outside && Math.hypot(p.x - sun.target.position.x, p.z - sun.target.position.z) > 9)) {
      outdoor = outside;
      frameShadow(p.x, p.z, p.y);
    }
    const roomVisible = Math.abs(p.x) < 26 && Math.abs(p.z) < 20 && p.y < 18;
    batchedWorld.visible = furn.dynamicGroup.visible = roomVisible;
    lake.visible = Math.hypot(p.x + 34, p.z + 100) < 260 && (p.z < -20 || p.x < -9 || p.y > 10);
    const [pe, pv] = worldToPlan(p.x, p.z);
    mapUI?.updatePlayer(pe, pv, worldYawToPlanHeading(controls.getAngles().yaw));
    stormWeather.update(elapsed, lightState.stormWeight, camera.position, nearestLampPositions);
    audio.setFanPower(lightState.nightWeight < 0.72);
    audio.updateSpatial(p.x, p.z, furn.fans[0].angle, maxDoorOpen, lightState.nightWeight, lightState.stormWeight);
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
    getWorldTime: () => worldClock.snapshot(),
    setWorldTime: (minutes) => {
      worldClock.setMinutes(minutes);
      applyContinuousTime(true);
      stormWeather.update(elapsed, lightState.stormWeight, camera.position, nearestLampPositions);
      people.update(elapsed, lightState.nightWeight, lightState.nightWeight > 0.72);
      campusCrowd.update(0.016, elapsed, lightState.nightWeight, lightState.stormWeight, camera.position);
      optics.render(elapsed);
    },
    teleportTo,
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
    setPose(x, z, yaw, pitch, seated = false, explicitEyeY, explicitFly) {
      controls.setPose(x, z, yaw, pitch, seated, explicitEyeY, explicitFly);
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
    setFlyMode: (on) => controls.setFlyMode(on),
    getFlyMode: () => controls.getFlyMode(),
    setBoostMode: (on) => controls.setBoostMode(on),
    getBoostMode: () => controls.getBoostMode(),
    landToGround: () => controls.landToGround(),
    enterOverview: () => controls.enterOverview(),
    getMovementModes: () => controls.getMovementModes(),
    onMovementModeChange: (cb) => controls.onMovementModeChange(cb),
    getCameraState: () => controls.getCameraState(),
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
