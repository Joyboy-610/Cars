import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SoundEngine } from '../audio/SoundEngine';
import { getTrackById } from '../data/tracks';
import {
  computeEffectiveStats,
  createDefaultCustomization,
  getVehicleById,
  VEHICLES,
} from '../data/vehicles';
import {
  CameraMode,
  DecalOption,
  DriverProfile,
  GameSettings,
  HudTelemetry,
  RaceConfig,
  RacerStanding,
  SpoilerOption,
} from '../types/game';
import { AI_COLORS, AI_DRIVER_NAMES, computeAiInput, getDifficultySkillMultiplier } from './AIDriver';
import { ParticleSystem } from './ParticleSystem';
import {
  CarPhysicsState,
  createCarPhysicsState,
  DriverInput,
  recoverCarToTrack,
  resolveCarCollisions,
  stepVehiclePhysics,
} from './PhysicsEngine';
import { buildTrack, BuiltTrack } from './TrackBuilder';
import { buildVehicleModel, VehicleVisuals } from './VehicleBuilder';
import { createRenderer, detectSoftwareGl, scheduleAfterDraw } from './webglUtils';

export interface TouchInputState {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  boost: boolean;
}

export class RaceEngine {
  private container: HTMLElement;
  private config: RaceConfig;
  private settings: GameSettings;
  private sound: SoundEngine;
  private onTelemetry: (t: HudTelemetry) => void;
  private onFinish: (standings: RacerStanding[], eliminated: boolean, totalTimeMs: number) => void;
  private onPauseToggle: () => void;

  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private track: BuiltTrack;
  private particles: ParticleSystem;

  private cars: CarPhysicsState[] = [];
  private visuals: VehicleVisuals[] = [];
  private playerCar!: CarPhysicsState;
  private playerVisuals!: VehicleVisuals;

  private cameraMode: CameraMode;
  private cameraShake = 0;
  private cinematicAngle = 0;

  private phase: 'countdown' | 'racing' | 'paused' | 'finished' = 'countdown';
  private countdownElapsed = 0;
  private lastBeepStep = 4;
  private raceTimeMs = 0;
  private eliminationTimerMs: number | null = null;
  private checkpointTimerMs: number | null = null;
  private hudEmitAccum = 0;

  private keys = new Set<string>();
  public touchInput: TouchInputState = {
    throttle: false,
    brake: false,
    left: false,
    right: false,
    handbrake: false,
    boost: false,
  };

  private clock = new THREE.Clock();
  private frameId = 0;
  private destroyed = false;

  private _camDesired = new THREE.Vector3();
  private _camLook = new THREE.Vector3();
  private _fwd = new THREE.Vector3();

  constructor(params: {
    container: HTMLElement;
    config: RaceConfig;
    profile: DriverProfile;
    settings: GameSettings;
    sound: SoundEngine;
    onTelemetry: (t: HudTelemetry) => void;
    onFinish: (standings: RacerStanding[], eliminated: boolean, totalTimeMs: number) => void;
    onPauseToggle: () => void;
  }) {
    this.container = params.container;
    this.config = params.config;
    this.settings = params.settings;
    this.sound = params.sound;
    this.onTelemetry = params.onTelemetry;
    this.onFinish = params.onFinish;
    this.onPauseToggle = params.onPauseToggle;
    this.cameraMode = params.settings.defaultCamera;

    this.isSoftwareGl = detectSoftwareGl();
    this.renderer = createRenderer(this.container, this.isSoftwareGl, this.settings.graphicsQuality);

    const trackSpec = getTrackById(this.config.trackId);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(trackSpec.skyColor);
    this.scene.fog = new THREE.FogExp2(trackSpec.fogColor, trackSpec.fogDensity * 0.8);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.2, 920);

    this.setupLighting(trackSpec.atmosphere);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.track = buildTrack(
      trackSpec,
      this.config.mode,
      this.settings.graphicsQuality,
      maxAniso,
      this.settings.showRacingLine
    );
    this.scene.add(this.track.group);

    this.particles = new ParticleSystem(
      this.scene,
      this.settings.graphicsQuality === 'high' ? 260 : 120
    );

    this.spawnRacers(params.profile);

    if (this.config.mode === 'elimination') {
      this.eliminationTimerMs = 22000;
    } else if (this.config.mode === 'checkpoint') {
      this.checkpointTimerMs = 24000;
    }

    this.sound.setEngineProfile(this.playerCar.spec.engineProfile);
    this.updateCamera(1);

    if (!this.isSoftwareGl && this.settings.graphicsQuality === 'high') {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.45, 0.42, 0.86);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    }

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitHud();
    this.tick();
  }

  private setupLighting(atmosphere: string) {
    const isDay = atmosphere === 'circuit-daylight';
    const isSunset = atmosphere === 'coastal-sunset' || atmosphere === 'mountain-dusk';

    const hemi = new THREE.HemisphereLight(
      isDay ? 0xdbeafe : isSunset ? 0xfed7aa : 0x93c5fd,
      isDay ? 0x334155 : 0x1e293b,
      isDay ? 1.45 : isSunset ? 1.22 : 1.08
    );
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(
      isDay ? 0xfffbeb : isSunset ? 0xffb380 : 0xbfdbfe,
      isDay ? 2.45 : isSunset ? 2.15 : 1.65
    );
    keyLight.position.set(140, 190, 90);
    if (!this.isSoftwareGl && this.settings.graphicsQuality === 'high') {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 20;
      keyLight.shadow.camera.far = 420;
      const d = 140;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0006;
    }
    this.scene.add(keyLight);

    const rim = new THREE.DirectionalLight(isSunset ? 0xa855f7 : 0x60a5fa, 1.15);
    rim.position.set(-120, 80, -140);
    this.scene.add(rim);
  }

  private spawnRacers(profile: DriverProfile) {
    const aiCount = this.config.mode === 'time-trial' ? 0 : this.config.aiCount;
    const totalCars = aiCount + 1;

    const playerGridIdx = totalCars - 1;
    const playerSpec = getVehicleById(this.config.vehicleId);
    const playerCustom = profile.customizations[playerSpec.id] ?? createDefaultCustomization(playerSpec);
    const playerStats = computeEffectiveStats(playerSpec, playerCustom.upgrades);

    const decals: DecalOption[] = ['racing-stripes', 'apex-chevron', 'circuit-cyber', 'gp-number'];
    const spoilers: SpoilerOption[] = ['gt-wing', 'aero-swan', 'ducktail'];

    for (let i = 0; i < aiCount; i++) {
      const spawn = this.track.getSpawnTransform(i);
      const aiSpec =
        this.config.mode === 'grand-prix'
          ? getVehicleById('apex-v09')
          : VEHICLES[i % VEHICLES.length];
      const aiCustom = createDefaultCustomization(aiSpec);
      aiCustom.bodyColor = AI_COLORS[i % AI_COLORS.length];
      aiCustom.decal = this.config.mode === 'grand-prix' ? 'gp-number' : decals[i % decals.length];
      aiCustom.spoiler = aiSpec.category === 'formula' ? 'aero-swan' : spoilers[i % spoilers.length];
      if (this.config.mode !== 'grand-prix' && i % 2 === 0) {
        aiCustom.underglowColor = aiCustom.bodyColor;
      }

      const aiStats = computeEffectiveStats(aiSpec, aiCustom.upgrades);
      const skill = getDifficultySkillMultiplier(this.config.difficulty, i);
      const aiState = createCarPhysicsState(
        `ai-${i}`,
        AI_DRIVER_NAMES[i % AI_DRIVER_NAMES.length],
        false,
        aiSpec,
        aiStats,
        aiCustom.bodyColor,
        spawn,
        skill
      );
      const aiVis = buildVehicleModel(aiSpec, aiCustom, {
        enableLights: false,
        driverNumber: 10 + i,
        isSoftwareGl: this.isSoftwareGl,
      });
      aiVis.root.position.copy(aiState.pos);
      aiVis.root.rotation.y = aiState.heading;
      this.scene.add(aiVis.root);
      this.cars.push(aiState);
      this.visuals.push(aiVis);
    }

    const playerSpawn = this.track.getSpawnTransform(playerGridIdx);
    this.playerCar = createCarPhysicsState(
      'player',
      profile.name,
      true,
      playerSpec,
      playerStats,
      playerCustom.bodyColor,
      playerSpawn,
      1.0
    );
    this.playerVisuals = buildVehicleModel(playerSpec, playerCustom, {
      enableLights: this.settings.graphicsQuality === 'high',
      driverNumber: profile.number,
      isSoftwareGl: this.isSoftwareGl,
    });
    this.playerVisuals.root.position.copy(this.playerCar.pos);
    this.playerVisuals.root.rotation.y = this.playerCar.heading;

    // Dedicated player car follow fill light so bodywork, rear wing & tires remain crisp even in tunnels
    if (!this.isSoftwareGl) {
      const carFill = new THREE.PointLight(0xe0f2fe, 5.8, 13, 1.5);
      carFill.position.set(0, 2.35, 2.1);
      this.playerVisuals.root.add(carFill);
    }

    this.scene.add(this.playerVisuals.root);
    this.cars.push(this.playerCar);
    this.visuals.push(this.playerVisuals);
  }

  private onKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight'].includes(code)
    ) {
      e.preventDefault();
    }
    this.keys.add(code);

    if (code === 'KeyC' && !e.repeat) {
      this.cycleCamera();
    } else if (code === 'KeyR' && !e.repeat && this.phase === 'racing') {
      this.resetPlayerCar();
    } else if (code === 'Escape' && !e.repeat && (this.phase === 'racing' || this.phase === 'paused')) {
      this.onPauseToggle();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onWindowBlur = () => {
    this.keys.clear();
  };

  private onResize = () => {
    if (this.destroyed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
    this.bloomPass?.resolution.set(w, h);
  };

  private bindEvents() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('resize', this.onResize);
  }

  public cycleCamera() {
    const order: CameraMode[] = ['chase', 'bumper', 'hood', 'cockpit', 'cinematic'];
    const next = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.cameraMode = next;
  }

  public resetPlayerCar() {
    recoverCarToTrack(this.playerCar, this.track);
  }

  public setPaused(paused: boolean) {
    if (this.phase === 'finished') return;
    if (paused) {
      this.phase = 'paused';
      this.sound.silence();
    } else {
      this.phase = 'racing';
      this.clock.getDelta();
    }
    this.emitHud();
  }

  public updateSettings(settings: GameSettings) {
    this.settings = settings;
    this.sound.applySettings(settings);
  }

  private readPlayerInput(): DriverInput {
    const up = this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.touchInput.throttle;
    const down = this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.touchInput.brake;
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.touchInput.left;
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.touchInput.right;
    const handbrake = this.keys.has('Space') || this.touchInput.handbrake;
    const boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchInput.boost;

    return {
      throttle: up ? 1 : 0,
      brake: down ? 1 : 0,
      steer: (right ? 1 : 0) - (left ? 1 : 0),
      handbrake,
      boost,
    };
  }

  private updateCountdown(dt: number) {
    this.countdownElapsed += dt;
    const remaining = Math.ceil(3.4 - this.countdownElapsed);

    if (remaining < this.lastBeepStep && remaining >= 0) {
      this.lastBeepStep = remaining;
      this.sound.playCountdownBeep(remaining === 0);
    }

    const litCount = Math.min(5, Math.floor(this.countdownElapsed * 1.7));
    const isGo = this.countdownElapsed >= 3.4;
    this.track.countdownLights.forEach((mat, idx) => {
      if (isGo) {
        mat.color.setHex(0x22c55e);
      } else if (idx < litCount) {
        mat.color.setHex(0xef4444);
      } else {
        mat.color.setHex(0x2a0808);
      }
    });

    const pInput = this.readPlayerInput();
    this.sound.updateTelemetry(
      0.18 + pInput.throttle * 0.65,
      pInput.throttle,
      0,
      false,
      false,
      false
    );

    if (this.countdownElapsed >= 3.4) {
      this.phase = 'racing';
      this.raceTimeMs = 0;
      for (const c of this.cars) {
        c.lapStartMs = 0;
        c.sectorStartMs = 0;
      }
    }
  }

  private getSortedStandings(): RacerStanding[] {
    const sorted = [...this.cars].sort((a, b) => {
      if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
      if (a.finished && b.finished) return a.finishTimeMs - b.finishTimeMs;
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      return b.totalProgress - a.totalProgress;
    });

    const leaderProgress = sorted[0]?.totalProgress ?? 0;
    return sorted.map((c, idx) => {
      const progressDiff = Math.max(0, leaderProgress - c.totalProgress);
      const approxGapSec = (progressDiff * this.track.totalLength) / 52;
      return {
        id: c.id,
        name: c.name,
        vehicleId: c.spec.id,
        isPlayer: c.isPlayer,
        position: idx + 1,
        lap: c.lap,
        totalProgress: c.totalProgress,
        gapSeconds: idx === 0 ? 0 : Number(approxGapSec.toFixed(2)),
        bestLapMs: c.bestLapMs,
        lastLapMs: c.lastLapMs,
        totalTimeMs: c.finished ? c.finishTimeMs : this.raceTimeMs,
        finished: c.finished,
        eliminated: c.eliminated,
        color: c.color,
      };
    });
  }

  private syncVisuals(car: CarPhysicsState, vis: VehicleVisuals, input: DriverInput) {
    vis.root.position.copy(car.pos);
    vis.root.rotation.y = car.heading;
    vis.chassisGroup.rotation.x = car.pitch;
    vis.chassisGroup.rotation.z = car.roll;

    vis.wheelPivots[0].rotation.y = car.steerVisual;
    vis.wheelPivots[1].rotation.y = car.steerVisual;
    for (let w = 0; w < 4; w++) {
      vis.wheelSpins[w].rotation.x = -car.wheelSpin;
    }

    vis.brakeLightMaterial.emissiveIntensity = input.brake > 0.1 || input.handbrake ? 6.2 : 2.1;

    for (const flame of vis.boostFlames) {
      flame.visible = car.isBoosting;
      if (car.isBoosting) {
        flame.scale.set(1, 1, 0.8 + Math.random() * 0.7);
      }
    }

    if (car.isDrifting && Math.random() < 0.65) {
      this.particles.emitTireSmoke(car.pos.x, car.pos.y, car.pos.z);
    }
    if (car.isBoosting && Math.random() < 0.75) {
      this.particles.emitBoostTrail(car.pos.x, car.pos.y, car.pos.z);
    }
  }

  private updateCamera(dt: number) {
    const car = this.playerCar;
    const speedKmh = Math.abs(car.forwardSpeed) * 3.6;
    const fwdX = -Math.sin(car.heading);
    const fwdZ = -Math.cos(car.heading);
    this._fwd.set(fwdX, 0, fwdZ);

    let targetFov = 61 + Math.min(21, (speedKmh / 330) * 21) + (car.isBoosting ? 6 : 0);

    if (this.cameraMode === 'chase') {
      const dist = 4.6 + (car.isBoosting ? 0.5 : 0);
      const height = 1.92;
      this._camDesired.set(
        car.pos.x - fwdX * dist,
        car.pos.y + height,
        car.pos.z - fwdZ * dist
      );
      this._camLook.set(
        car.pos.x + fwdX * 9.5,
        car.pos.y + 0.65,
        car.pos.z + fwdZ * 9.5
      );
    } else if (this.cameraMode === 'bumper') {
      this._camDesired.set(
        car.pos.x + fwdX * 2.2,
        car.pos.y + 0.58,
        car.pos.z + fwdZ * 2.2
      );
      this._camLook.set(
        car.pos.x + fwdX * 18,
        car.pos.y + 0.58,
        car.pos.z + fwdZ * 18
      );
      targetFov += 6;
    } else if (this.cameraMode === 'hood') {
      this._camDesired.set(
        car.pos.x + fwdX * 0.48,
        car.pos.y + 1.24,
        car.pos.z + fwdZ * 0.48
      );
      this._camLook.set(
        car.pos.x + fwdX * 18,
        car.pos.y + 0.94,
        car.pos.z + fwdZ * 18
      );
    } else if (this.cameraMode === 'cockpit') {
      this._camDesired.set(
        car.pos.x - fwdX * 0.12,
        car.pos.y + (car.spec.category === 'formula' ? 0.88 : 1.08),
        car.pos.z - fwdZ * 0.12
      );
      this._camLook.set(
        car.pos.x + fwdX * 22,
        car.pos.y + 0.88,
        car.pos.z + fwdZ * 22
      );
    } else {
      this.cinematicAngle += dt * 0.55;
      const r = 6.6;
      this._camDesired.set(
        car.pos.x + Math.cos(this.cinematicAngle) * r,
        car.pos.y + 2.35,
        car.pos.z + Math.sin(this.cinematicAngle) * r
      );
      this._camLook.set(car.pos.x, car.pos.y + 0.65, car.pos.z);
    }

    const camProj = this.track.projectPoint(this._camDesired, car.sampleIdx);
    if (this._camDesired.y < camProj.roadY + 0.42) {
      this._camDesired.y = camProj.roadY + 0.42;
    }

    const posLambda = this.cameraMode === 'chase' || this.cameraMode === 'cinematic' ? 10.5 : 36;
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this._camDesired.x, posLambda, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this._camDesired.y, posLambda, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this._camDesired.z, posLambda, dt);

    // Subtle high-speed rumble + collision camera shake
    const speedRumble = speedKmh > 210 ? ((speedKmh - 210) / 140) * 0.018 : 0;
    const totalShake = this.cameraShake * 0.45 + speedRumble;
    if (totalShake > 0.001) {
      this.camera.position.x += (Math.random() - 0.5) * totalShake;
      this.camera.position.y += (Math.random() - 0.5) * totalShake * 0.8;
      this.cameraShake = THREE.MathUtils.damp(this.cameraShake, 0, 8, dt);
    }

    this.camera.lookAt(this._camLook);

    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
    this.camera.updateProjectionMatrix();
  }

  private emitHud() {
    const standings = this.getSortedStandings();
    const playerStanding = standings.find((s) => s.isPlayer);
    const totalLaps = this.config.mode === 'street-sprint' ? 1 : this.config.laps;

    this.onTelemetry({
      phase: this.phase,
      countdownValue: Math.max(0, Math.ceil(3.4 - this.countdownElapsed)),
      speedKmh: Math.round(Math.abs(this.playerCar.forwardSpeed) * 3.6),
      rpm: Math.round(this.playerCar.rpm),
      maxRpm: this.playerCar.maxRpm,
      gear: this.playerCar.gear,
      boost: Math.round(this.playerCar.boost),
      isBoosting: this.playerCar.isBoosting,
      isDrifting: this.playerCar.isDrifting,
      driftScore: this.playerCar.driftScore,
      lap: Math.min(totalLaps, this.playerCar.lap),
      totalLaps,
      position: playerStanding?.position ?? 1,
      totalRacers: standings.length,
      currentLapMs: this.phase === 'countdown' ? 0 : Math.max(0, this.raceTimeMs - this.playerCar.lapStartMs),
      bestLapMs: this.playerCar.bestLapMs,
      lastLapMs: this.playerCar.lastLapMs,
      sectorIndex: this.playerCar.sectorIndex,
      currentSectorMs: this.phase === 'countdown' ? 0 : Math.max(0, this.raceTimeMs - this.playerCar.sectorStartMs),
      raceTimeMs: this.raceTimeMs,
      wrongWay: this.playerCar.wrongWay,
      cameraMode: this.cameraMode,
      tireWear: Math.round(this.playerCar.tireWear),
      inPitZone: this.playerCar.inPitZone,
      pitStopProgress: this.playerCar.pitProgress,
      eliminationTimerMs: this.eliminationTimerMs,
      checkpointTimerMs: this.checkpointTimerMs,
      checkpointsPassed: this.playerCar.checkpointsPassed,
      totalCheckpoints: Math.max(1, this.track.checkpointSampleIndices.length) * totalLaps,
      standings,
      minimapPoints: this.track.minimapPoints,
      racerDots: this.cars
        .filter((c) => !c.eliminated)
        .map((c) => {
          const p = c.pos;
          const pts = this.track.samples;
          let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
          for (let i = 0; i < pts.length; i += 16) {
            if (pts[i].pos.x < minX) minX = pts[i].pos.x;
            if (pts[i].pos.x > maxX) maxX = pts[i].pos.x;
            if (pts[i].pos.z < minZ) minZ = pts[i].pos.z;
            if (pts[i].pos.z > maxZ) maxZ = pts[i].pos.z;
          }
          const span = Math.max(maxX - minX, maxZ - minZ) || 1;
          return {
            x: (p.x - (minX + maxX) * 0.5) / span,
            z: (p.z - (minZ + maxZ) * 0.5) / span,
            isPlayer: c.isPlayer,
            color: c.color,
          };
        }),
      damageLevel: Math.round(this.playerCar.damage),
    });
  }

  private finishRace(eliminated = false) {
    if (this.phase === 'finished') return;
    this.phase = 'finished';
    this.sound.silence();
    if (!eliminated) {
      this.sound.playFinishFanfare();
    }
    const standings = this.getSortedStandings();
    this.emitHud();
    this.onFinish(standings, eliminated, this.raceTimeMs);
  }

  private tick = () => {
    if (this.destroyed) return;
    const dt = Math.min(this.clock.getDelta(), 0.05);

    if (this.phase === 'countdown') {
      this.updateCountdown(dt);
      this.updateCamera(dt);
    } else if (this.phase === 'racing') {
      this.raceTimeMs += dt * 1000;
      const isGrandPrix = this.config.mode === 'grand-prix';
      const isSprint = this.config.mode === 'street-sprint';
      const totalLaps = isSprint ? 1 : this.config.laps;

      const playerInput = this.readPlayerInput();

      for (let i = 0; i < this.cars.length; i++) {
        const car = this.cars[i];
        const vis = this.visuals[i];
        const input = car.isPlayer
          ? playerInput
          : computeAiInput(car, this.cars, this.track, dt);

        const ev = stepVehiclePhysics(
          car,
          input,
          this.track,
          dt,
          this.raceTimeMs,
          totalLaps,
          isGrandPrix,
          isSprint
        );
        this.syncVisuals(car, vis, input);

        if (car.isPlayer) {
          if (ev.collisionIntensity > 0.12) {
            this.cameraShake = Math.min(1, ev.collisionIntensity);
            this.particles.emitSparks(car.pos.x, car.pos.y, car.pos.z, 8);
            this.sound.playCollision(ev.collisionIntensity);
          }
          if (ev.gearChanged) {
            this.sound.playGearShift();
          }
          if (ev.checkpointReached && this.checkpointTimerMs !== null) {
            this.checkpointTimerMs = Math.min(45000, this.checkpointTimerMs + 9500);
          }
        }
      }

      const carImpact = resolveCarCollisions(this.cars);
      if (carImpact > 0.12) {
        this.cameraShake = Math.min(1, carImpact);
        this.particles.emitSparks(this.playerCar.pos.x, this.playerCar.pos.y, this.playerCar.pos.z, 6);
        this.sound.playCollision(carImpact);
      }

      if (this.config.mode === 'elimination' && this.eliminationTimerMs !== null) {
        this.eliminationTimerMs -= dt * 1000;
        if (this.eliminationTimerMs <= 0) {
          const active = this.cars.filter((c) => !c.eliminated);
          if (active.length > 1) {
            active.sort((a, b) => a.totalProgress - b.totalProgress);
            const last = active[0];
            last.eliminated = true;
            if (last.isPlayer) {
              this.finishRace(true);
            } else if (active.length - 1 === 1 && !this.playerCar.eliminated) {
              this.playerCar.finished = true;
              this.playerCar.finishTimeMs = this.raceTimeMs;
              this.finishRace(false);
            }
          }
          this.eliminationTimerMs = 20000;
        }
      }

      if (this.config.mode === 'checkpoint' && this.checkpointTimerMs !== null) {
        this.checkpointTimerMs -= dt * 1000;
        if (this.checkpointTimerMs <= 0 && !this.playerCar.finished) {
          this.finishRace(true);
        }
      }

      if (this.playerCar.finished) {
        this.finishRace(false);
      }

      this.particles.update(dt);
      this.updateCamera(dt);

      this.sound.updateTelemetry(
        this.playerCar.rpm / this.playerCar.maxRpm,
        playerInput.throttle,
        Math.abs(this.playerCar.forwardSpeed) * 3.6,
        this.playerCar.isDrifting,
        this.playerCar.isBoosting,
        false
      );

      this.hudEmitAccum += dt;
      if (this.hudEmitAccum >= 0.042) {
        this.hudEmitAccum = 0;
        this.emitHud();
      }
    } else if (this.phase === 'finished') {
      this.particles.update(dt);
      this.cameraMode = 'cinematic';
      this.updateCamera(dt);
    }

    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (this.isSoftwareGl) {
      scheduleAfterDraw(this.renderer, this.tick, (id) => {
        this.frameId = id;
      });
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose() {
    this.destroyed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('resize', this.onResize);
    this.sound.silence();

    this.visuals.forEach((v) => v.dispose());
    this.track.dispose();
    this.particles.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    const dom = this.renderer.domElement;
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
