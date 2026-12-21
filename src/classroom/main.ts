import * as T from 'three';
import { buildArchitecture } from '../worlds/school/buildings/architecture';
import { ClassroomAudio } from '../worlds/school/sound/audio';
import { getBuildingInteractionStats } from '../worlds/school/interactions/buildingInteractions';
import { loadCharacterPrototypes } from '../worlds/school/characters/characterRoster';
import { buildClassroomPeople } from '../worlds/school/characters/classmates';
import { buildCampusCrowd } from '../worlds/school/characters/crowd';
import { DAYTIME_PRESET, DUSK_PRESET, PLAYER_SEAT, REAR_VIEW } from '../worlds/school/campus/constants';
import { createClassroomControls, type CameraStateSnapshot, type MovementModes } from './controls';
import { buildDoors } from '../worlds/school/buildings/doors';
import { createVehicleSystem, loadVehiclePrototypes } from './vehicles';
import { lakeSurface } from '../worlds/school/campus/campus';
import { createDynamicSkySystem } from '../worlds/school/environment/sky';
import {
  createSnowWeather,
  createStormWeather,
  WeatherEngine,
  type WeatherId,
  type WeatherSetOptions,
  type WeatherSnapshot,
} from '../worlds/school/environment/weather';
import { buildExterior } from '../worlds/school/campus/exterior';
import { buildFurniture } from '../worlds/school/buildings/furniture';
import { createOpticsPipeline, createSunlitDust } from '../worlds/school/environment/optics';
import { batchStaticGroup, resetObstacles } from '../worlds/school/campus/parts';
import { injectClassroomRadiance, loadOfflineProbes } from '../worlds/school/environment/radiance';
import { loadClassroomTextures } from '../worlds/school/environment/textures';
import { createCampusMapUI } from './campusMap';
import {
  createLandmarkArrivalTracker,
  LANDMARK_BY_ID,
  resolveLandmarkSpawn,
  worldToPlan,
  worldYawToPlanHeading,
} from '../worlds/school/campus/landmarks';
import { grade } from '../worlds/school/campus/site';
import { find as findMoment } from '../moments';
import type { StoryHudState } from './storyArc';
import {
  createWorldLightingState,
  evaluateWorldLighting,
  initialDateTimeForMoment,
  nextPresetMinutes,
  WorldClock,
  type WorldTimeSnapshot,
} from '../worlds/school/environment/worldTime';

declare global {
  interface Window {
    __classroom?: {
      ready: boolean;
      loadMs: number;
      setTime: (time: 'daytime' | 'dusk') => Promise<void>;
      getWorldTime: () => WorldTimeSnapshot;
      setWorldTime: (minutes: number) => void;
      getWeather: () => WeatherSnapshot;
      setWeather: (id: WeatherId, options?: WeatherSetOptions) => WeatherSnapshot;
      setMoment: (id: string | null) => void;
      getMoment: () => string | null;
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
        explicitFov?: number | null,
      ) => void;
      setFovOverride: (fov: number | null) => void;
      getFovOverride: () => number | null;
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
      triggerLookedTarget: () => string | null;
      getBuildingInteractionStats: () => ReturnType<typeof getBuildingInteractionStats>;
      getStoryState: () => StoryHudState;
      discoverMemory: (id: string) => boolean;
      toggleCampusGate: (id: 'gate-south' | 'gate-north' | 'gate-east') => boolean;
      playSchoolBell: () => void;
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
  renderer.debug.checkShaderErrors = Boolean(import.meta.env.DEV);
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
  const [textures, characterPrototypes, vehiclePrototypes, probeField] = await Promise.all([
    loadClassroomTextures(),
    loadCharacterPrototypes(),
    loadVehiclePrototypes(),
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
  const skySystem = createDynamicSkySystem(renderer, scene, ext.skyMesh, textures.sky[0]);
  const campusCrowd = buildCampusCrowd(characterPrototypes);
  const vehicleSystem = createVehicleSystem({ prototypes: vehiclePrototypes });

  // Batch static meshes by material (massive draw-call reduction while preserving dynamic shadows/materials)
  const staticWorld = new T.Group();
  staticWorld.add(furn.staticGroup);
  const shell = batchStaticGroup(arch.staticGroup);
  arch.staticGroup.children.length = 0;
  const teaching = batchStaticGroup(ext.staticGroup);
  ext.staticGroup.children.length = 0;
  const grounds = batchStaticGroup(ext.site);
  ext.site.children.length = 0;
  const rainUniform = { value: 0 };
  const lake = lakeSurface(
    textures,
    ext.foliageUniforms.time,
    skySystem.uniforms.uSunDir,
    rainUniform,
    skySystem.uniforms,
  );
  lake.visible = false;
  const batchedWorld = batchStaticGroup(staticWorld);

  scene.add(
    shell,
    batchedWorld,
    furn.dynamicGroup,
    campusCrowd.group,
    vehicleSystem.group,
    ext.grass.group,
    ext.atmosphereMoments.group,
    doorsBuild.group,
    ext.skyMesh,
    teaching,
    grounds,
    lake,
  );
  const stormWeather = createStormWeather(scene);
  const snowWeather = createSnowWeather(scene);
  setProgress(70);

  // 3. Inject offline 3-bounce 6-lobe indirect radiance + live dynamic sky atmosphere into every surface
  const radianceUniforms = injectClassroomRadiance(
    scene,
    probeField,
    textures.patinaNoise,
    textures.weathering,
    textures.sky[0],
    skySystem.uniforms,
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

  // 5. Dynamic Sky-PMREM reflection probe synced automatically in applyContinuousTime
  setProgress(84);
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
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
  const optics = createOpticsPipeline(renderer, scene, camera, sun, ext.grass.update);
  optics.resize(window.innerWidth, window.innerHeight);

  // 7. Audio & First-Person Controls
  const audio = new ClassroomAudio();
  const controls = createClassroomControls(canvas, camera, doorsBuild.doors, furn.seatInteractMeshes, audio);
  controls.setVehicleSystem(vehicleSystem);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    optics.resize(window.innerWidth, window.innerHeight);
  });

  const urlParams = new URLSearchParams(location.search);
  const hudHidden = urlParams.get('hud') === '0';
  if (hudHidden) document.body.classList.add('hud-hidden');

  const landmarkArrivalEl = document.getElementById('landmark-arrival');
  const landmarkArrivalEyebrow = landmarkArrivalEl?.querySelector<HTMLElement>('.landmark-arrival-eyebrow');
  const landmarkArrivalTitle = landmarkArrivalEl?.querySelector<HTMLElement>('.landmark-arrival-title');
  let arrivalTimer = 0;
  let arrivalHideTimer = 0;
  const showLandmarkArrival = (name: string, subtitle?: string) => {
    if (hudHidden || !landmarkArrivalEl || !landmarkArrivalTitle || !landmarkArrivalEyebrow) return;
    clearTimeout(arrivalTimer);
    clearTimeout(arrivalHideTimer);
    landmarkArrivalEyebrow.textContent = subtitle ?? '青阳中学';
    landmarkArrivalTitle.textContent = name;
    landmarkArrivalEl.hidden = false;
    void landmarkArrivalEl.offsetWidth;
    landmarkArrivalEl.classList.add('visible');
    arrivalTimer = window.setTimeout(() => {
      landmarkArrivalEl.classList.remove('visible');
      arrivalHideTimer = window.setTimeout(() => {
        if (!landmarkArrivalEl.classList.contains('visible')) landmarkArrivalEl.hidden = true;
      }, 520);
    }, 2800);
  };
  const arrivalTracker = createLandmarkArrivalTracker({ dwellMs: 450, exitMargin: 4.5, cooldownMs: 90_000 });

  const timeButton = document.querySelector<HTMLButtonElement>('#btn-time')!;
  const clockBtn = document.querySelector<HTMLButtonElement>('#world-clock');
  const clockDigits = clockBtn?.querySelector<HTMLElement>('.weg-clock-digits');
  const clockPhase = clockBtn?.querySelector<HTMLElement>('.weg-clock-phase');
  const initialMomentParam = urlParams.get('moment');
  let activeMomentId: string | null = initialMomentParam || null;
  const initialPersonaMode = activeMomentId ? 'moment' : 'present';
  people.setWorldPersonaMode(initialPersonaMode);
  campusCrowd.setWorldPersonaMode(initialPersonaMode);
  const initialWeatherParam = urlParams.get('weather') as WeatherId | null;
  const initialClockMinutes = Number(urlParams.get('clockMinutes'));
  const initialIsDusk = urlParams.get('time') === 'dusk';
  const defaultMin = Number.isFinite(initialClockMinutes)
    ? initialClockMinutes
    : initialMomentParam === 'national-day'
      ? 17 * 60 + 42
      : initialMomentParam === 'gaokao-eve'
        ? 17 * 60 + 20
        : initialIsDusk
          ? 17 * 60 + 45
          : 14 * 60;
  const worldClock = new WorldClock(defaultMin);
  const lightState = createWorldLightingState();
  const weatherEngine = new WeatherEngine();
  const bootWeather: WeatherId =
    initialWeatherParam && ['sunny', 'partly-cloudy', 'overcast', 'rain', 'storm', 'snow'].includes(initialWeatherParam)
      ? initialWeatherParam
      : initialMomentParam === 'national-day'
        ? 'partly-cloudy'
        : initialIsDusk
          ? 'partly-cloudy'
          : 'sunny';
  const bootRare = initialMomentParam === 'national-day' ? 'dramatic-sunset' : 'none';
  weatherEngine.setWeather(bootWeather, { rare: bootRare, immediate: true });
  ext.atmosphereMoments.setActiveMoment(activeMomentId);
  let weatherState = weatherEngine.snapshot();
  const tmpTintColor = new T.Color();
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
    const stormNow = weatherState.stormWeight;
    const rainNow = weatherState.rainStrength;
    const snowNow = weatherState.snowStrength;
    const overcastNow = weatherState.overcast;
    const wetnessNow = weatherState.wetness;
    const sunAtten = weatherState.sunAttenuation;
    const fogDensityNow = Math.max(0.0014, lightState.fogDensity + weatherState.fogBoost);
    skySystem.update({
      sunDir: lightState.sunDir,
      sunColor: lightState.sunColor,
      skyTop: lightState.skyTop,
      skyHorizon: lightState.skyHorizon,
      fillGround: lightState.fillGround,
      duskWeight: lightState.duskWeight,
      nightWeight: lightState.nightWeight,
      overcastWeight: overcastNow,
      stormWeight: stormNow,
      snowWeight: snowNow,
      cloudCover: weatherState.cloudCover,
      sunVisible: lightState.sunVisible * sunAtten,
      fogDensity: fogDensityNow,
      rareSunset: weatherState.rareSunset,
      rareMilkyWay: weatherState.rareMilkyWay,
      creamyWeight: weatherState.creamyWeight,
      lightningEnabled: weatherState.lightningEnabled,
      minutes: worldClock.minutes,
      elapsed,
      forceProbe: forceShadow,
      insideRoom: !outdoor,
    });
    const useDusk = lightState.duskWeight > 0.42;
    radianceUniforms.uSky.value = textures.sky[Number(useDusk)];
    radianceUniforms.uIndoorLight.value = lightState.indoorLight;
    radianceUniforms.uWetness.value = wetnessNow;
    radianceUniforms.uRain.value = rainNow;
    radianceUniforms.uSnow.value = snowNow;
    radianceUniforms.uTime.value = elapsed;
    rainUniform.value = rainNow;
    ext.atmosphereMoments.setSnowStrength(snowNow);
    ext.foliageUniforms.wind.value = weatherState.windScale;
    radianceUniforms.uProbeField.value = lightState.probeChoice === 'dusk' && duskField ? duskField : probeField;
    for (const [mat, base] of indoorEmissive) {
      const isDisplay = mat.map === textures.broadcast;
      const outageNow = lightState.nightWeight > 0.7 && stormNow > 0.7;
      if (isDisplay) mat.color.setHex(outageNow ? 0x101318 : 0xffffff);
      const scale = outageNow ? 0 : isDisplay ? 1 : Math.max(0.06, lightState.indoorLight);
      mat.emissiveIntensity = base * scale;
    }
    for (const em of emergencyLights) {
      em.emissiveIntensity = lightState.nightWeight > 0.65 ? 2.1 : 0.25;
    }
    fog.color.copy(lightState.fogColor);
    if (overcastNow > 0.01) {
      tmpTintColor.setHex(lightState.nightWeight > 0.5 ? 0x0b1120 : 0xa5b1bd);
      fog.color.lerp(tmpTintColor, overcastNow * 0.72);
    }
    if (stormNow > 0.01) {
      tmpTintColor.setHex(lightState.nightWeight > 0.5 ? 0x091122 : 0x5c6876);
      fog.color.lerp(tmpTintColor, stormNow * 0.65);
    }
    if (snowNow > 0.01) {
      tmpTintColor.setHex(lightState.nightWeight > 0.5 ? 0x101828 : 0xd0d8e2);
      fog.color.lerp(tmpTintColor, snowNow * 0.78);
    }
    fog.density = fogDensityNow;
    const lightningLift = skySystem.uniforms.uLightning.value * stormNow;
    sun.color.copy(lightState.sunColor);
    if (overcastNow > 0.01) {
      tmpTintColor.setHex(lightState.nightWeight > 0.5 ? 0x708cb8 : 0xdbe3ec);
      sun.color.lerp(tmpTintColor, overcastNow * 0.45);
    }
    sun.intensity = lightState.sunIntensity * sunAtten + lightningLift * 1.15;
    sun.position
      .copy(lightState.sunDir)
      .multiplyScalar(outdoor ? 88 : 28)
      .add(sun.target.position);
    ambient.color.copy(lightState.fillColor);
    ambient.groundColor.copy(lightState.fillGround);
    if (overcastNow > 0.01) {
      tmpTintColor.setHex(lightState.nightWeight > 0.5 ? 0x263550 : 0xb4c0cd);
      ambient.color.lerp(tmpTintColor, overcastNow * 0.65);
    }
    if (snowNow > 0.01) {
      tmpTintColor.setHex(lightState.nightWeight > 0.5 ? 0x263650 : 0xd6dfe8);
      ambient.color.lerp(tmpTintColor, snowNow * 0.75);
      tmpTintColor.setHex(lightState.nightWeight > 0.5 ? 0x162234 : 0xbac4d2);
      ambient.groundColor.lerp(tmpTintColor, snowNow * 0.85);
    }
    const overcastFillLift = overcastNow * (1 - lightState.nightWeight) * (1 - stormNow * 0.7) * 0.24;
    const snowFillLift = snowNow * (1 - lightState.nightWeight) * 0.26;
    ambient.intensity = lightState.fillIntensity + overcastFillLift + snowFillLift + lightningLift * 0.22;
    windowLight.intensity = 0.14 * (1 - 0.9 * lightState.nightWeight) * (1 - 0.5 * lightState.duskWeight);
    ext.nightLights.setNightWeight(lightState.campusLights);
    updateStreetLights(camera.position.x, camera.position.z, lightState.campusLights);
    const weatherExposureScale = T.MathUtils.lerp(
      T.MathUtils.lerp(1.0, 1.1, overcastNow * (1 - lightState.nightWeight) * (1 - stormNow * 0.65)),
      0.98,
      snowNow * (1 - lightState.nightWeight),
    );
    optics.light({
      sunDir: lightState.sunDir,
      exposure: lightState.exposure * weatherExposureScale,
      shaftStrength: overcastNow > 0.35 || stormNow > 0.25 || snowNow > 0.2 ? 0 : lightState.shaftStrength * sunAtten,
      duskWeight: lightState.duskWeight,
      nightWeight: lightState.nightWeight,
      overcastWeight: overcastNow,
      stormWeight: stormNow,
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
    arrivalTracker.seedInside(p.x, p.y, p.z, performance.now());
    outdoor = Math.abs(p.x) > 7.2 || Math.abs(p.z) > 8.35;
    frameShadow(p.x, p.z);
    applyContinuousTime(true);
    stormWeather.update(elapsed, weatherState.rainStrength, camera.position, nearestLampPositions);
    snowWeather.update(elapsed, weatherState.snowStrength, camera.position, nearestLampPositions);
    ext.atmosphereMoments.update(elapsed);
    campusCrowd.update(0.016, elapsed, lightState.nightWeight, weatherState.rainStrength, camera.position);
    people.update(elapsed, lightState.nightWeight, lightState.nightWeight > 0.72 && weatherState.stormWeight > 0.7);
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
  if (Number.isFinite(initialClockMinutes)) {
    worldClock.setMinutes(initialClockMinutes);
    applyContinuousTime(true);
  }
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
    const p = controls.getPosition();
    arrivalTracker.seedInside(p.x, p.y, p.z, performance.now());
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

  let lastBellMinuteKey = -1;
  const SCHEDULE_BELL_MINUTES = [7 * 60 + 30, 11 * 60 + 45, 14 * 60, 17 * 60 + 45, 21 * 60 + 15];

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
    const prevMin = worldClock.minutes;
    worldClock.advance(dt);
    const curMin = worldClock.minutes;
    for (const bm of SCHEDULE_BELL_MINUTES) {
      if (prevMin < bm && curMin >= bm && lastBellMinuteKey !== bm) {
        lastBellMinuteKey = bm;
        audio.playSchoolBell('class');
      }
    }
    weatherState = weatherEngine.update(dt, elapsed);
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
    people.update(elapsed, lightState.nightWeight, lightState.nightWeight > 0.72 && weatherState.stormWeight > 0.7);
    campusCrowd.update(dt, elapsed, lightState.nightWeight, weatherState.rainStrength, camera.position);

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
    controls.setNightWeight(lightState.nightWeight);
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
    const arrival = arrivalTracker.update(p.x, p.y, p.z, now);
    if (arrival) {
      showLandmarkArrival(arrival.zone.name, arrival.zone.subtitle);
    }
    stormWeather.update(elapsed, weatherState.rainStrength, camera.position, nearestLampPositions);
    snowWeather.update(elapsed, weatherState.snowStrength, camera.position, nearestLampPositions);
    ext.atmosphereMoments.update(elapsed);
    audio.setFanPower(!(lightState.nightWeight > 0.72 && weatherState.stormWeight > 0.7));
    audio.setPlayerAltitude(p.y);
    audio.updateSpatial(p.x, p.z, furn.fans[0].angle, maxDoorOpen, lightState.nightWeight, weatherState.rainStrength);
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
      stormWeather.update(elapsed, weatherState.rainStrength, camera.position, nearestLampPositions);
      people.update(elapsed, lightState.nightWeight, lightState.nightWeight > 0.72 && weatherState.stormWeight > 0.7);
      campusCrowd.update(0.016, elapsed, lightState.nightWeight, weatherState.rainStrength, camera.position);
      optics.render(elapsed);
    },
    getWeather: () => weatherEngine.snapshot(),
    setWeather: (id, options) => {
      weatherState = weatherEngine.setWeather(id, options);
      applyContinuousTime(true);
      stormWeather.update(elapsed, weatherState.rainStrength, camera.position, nearestLampPositions);
      snowWeather.update(elapsed, weatherState.snowStrength, camera.position, nearestLampPositions);
      ext.atmosphereMoments.update(elapsed);
      campusCrowd.update(0.016, elapsed, lightState.nightWeight, weatherState.rainStrength, camera.position);
      optics.render(elapsed);
      return weatherEngine.snapshot();
    },
    setMoment: (id) => {
      activeMomentId = id;
      const persona = id ? 'moment' : 'present';
      people.setWorldPersonaMode(persona);
      campusCrowd.setWorldPersonaMode(persona);
      const spec = id ? findMoment(id) : undefined;
      if (spec) {
        const dtPreset = initialDateTimeForMoment(spec.id, spec.behavior, spec.date);
        worldClock.setEpochMs(dtPreset.epochMs);
        weatherState = weatherEngine.setWeather(spec.weather ?? 'partly-cloudy', {
          rare: spec.rarePhenomenon ?? 'none',
          immediate: true,
        });
        applyContinuousTime(true);
        stormWeather.update(elapsed, weatherState.rainStrength, camera.position, nearestLampPositions);
        snowWeather.update(elapsed, weatherState.snowStrength, camera.position, nearestLampPositions);
      }
      ext.atmosphereMoments.setActiveMoment(id);
      ext.atmosphereMoments.update(elapsed);
      optics.render(elapsed);
    },
    getMoment: () => activeMomentId,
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
    setFovOverride(fov) {
      controls.setFovOverride(fov);
      optics.render(elapsed);
    },
    getFovOverride: () => controls.getFovOverride(),
    setPose(x, z, yaw, pitch, seated = false, explicitEyeY, explicitFly, explicitFov) {
      controls.setPose(x, z, yaw, pitch, seated, explicitEyeY, explicitFly, explicitFov);
      const p = controls.getPosition();
      arrivalTracker.seedInside(p.x, p.y, p.z, performance.now());
      outdoor = Math.abs(p.x) > 7.2 || Math.abs(p.z) > 8.35 || p.y > 4.2;
      frameShadow(p.x, p.z, p.y);
      applyContinuousTime(true);
      ext.atmosphereMoments.update(elapsed);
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
    triggerLookedTarget: () => controls.triggerLookedTarget(),
    getBuildingInteractionStats: () => getBuildingInteractionStats(),
    getStoryState: () => ext.atmosphereMoments.storyArc.getState(),
    discoverMemory: (id) => ext.atmosphereMoments.storyArc.discoverMemory(id),
    toggleCampusGate: (id) => {
      const g = ext.atmosphereMoments.gateSystem?.gates.find((item) => item.id === id);
      if (!g) return false;
      const opening = g.toggle();
      audio.playElectricGate(opening);
      return opening;
    },
    playSchoolBell: () => audio.playSchoolBell('class'),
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
