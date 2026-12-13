import * as THREE from 'three';
import { VehicleSpec, VehicleStats } from '../types/game';
import { BuiltTrack } from './TrackBuilder';

export interface DriverInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (left) .. +1 (right)
  handbrake: boolean;
  boost: boolean;
}

export interface CarPhysicsState {
  id: string;
  name: string;
  isPlayer: boolean;
  spec: VehicleSpec;
  stats: VehicleStats;
  color: string;
  pos: THREE.Vector3;
  heading: number; // yaw radians, 0 faces -Z
  velX: number;
  velZ: number;
  forwardSpeed: number; // m/s signed
  lateralSpeed: number; // m/s signed
  steerVisual: number;
  wheelSpin: number;
  pitch: number;
  roll: number;
  gear: number; // -1 = R, 1..6
  rpm: number;
  maxRpm: number;
  boost: number; // 0..100
  isBoosting: boolean;
  isDrifting: boolean;
  driftScore: number;
  tireWear: number; // 100..25
  damage: number; // 0..100
  inPitZone: boolean;
  pitProgress: number;
  sampleIdx: number;
  lap: number; // 1-indexed
  lapProgress: number; // 0..1
  maxLapProgress: number;
  totalProgress: number; // laps + progress
  lapStartMs: number;
  bestLapMs: number | null;
  lastLapMs: number | null;
  sectorIndex: number; // 1..3
  sectorStartMs: number;
  finished: boolean;
  finishTimeMs: number;
  eliminated: boolean;
  checkpointsPassed: number;
  nextCheckpointIdx: number;
  wrongWay: boolean;
  stuckTimer: number;
  aiSkill: number;
  aiLaneOffset: number;
  aiLaneTimer: number;
}

export interface PhysicsEvents {
  collisionIntensity: number; // 0..1
  gearChanged: boolean;
  lapCompleted: boolean;
  checkpointReached: boolean;
  pitCompleted: boolean;
}

export function createCarPhysicsState(
  id: string,
  name: string,
  isPlayer: boolean,
  spec: VehicleSpec,
  stats: VehicleStats,
  color: string,
  spawn: { pos: THREE.Vector3; heading: number; sampleIdx: number },
  aiSkill = 0.85
): CarPhysicsState {
  return {
    id,
    name,
    isPlayer,
    spec,
    stats,
    color,
    pos: spawn.pos.clone(),
    heading: spawn.heading,
    velX: 0,
    velZ: 0,
    forwardSpeed: 0,
    lateralSpeed: 0,
    steerVisual: 0,
    wheelSpin: 0,
    pitch: 0,
    roll: 0,
    gear: 1,
    rpm: 1400,
    maxRpm: spec.category === 'formula' ? 14500 : spec.category === 'electric-hypercar' ? 18000 : 8400,
    boost: 100,
    isBoosting: false,
    isDrifting: false,
    driftScore: 0,
    tireWear: 100,
    damage: 0,
    inPitZone: false,
    pitProgress: 0,
    sampleIdx: spawn.sampleIdx,
    lap: 1,
    lapProgress: 0,
    maxLapProgress: 0,
    totalProgress: 0,
    lapStartMs: 0,
    bestLapMs: null,
    lastLapMs: null,
    sectorIndex: 1,
    sectorStartMs: 0,
    finished: false,
    finishTimeMs: 0,
    eliminated: false,
    checkpointsPassed: 0,
    nextCheckpointIdx: 0,
    wrongWay: false,
    stuckTimer: 0,
    aiSkill,
    aiLaneOffset: (Math.random() - 0.5) * 6,
    aiLaneTimer: 1.5 + Math.random() * 2,
  };
}

export function stepVehiclePhysics(
  car: CarPhysicsState,
  input: DriverInput,
  track: BuiltTrack,
  dt: number,
  raceTimeMs: number,
  totalLaps: number,
  isGrandPrix: boolean,
  isSprint: boolean
): PhysicsEvents {
  const events: PhysicsEvents = {
    collisionIntensity: 0,
    gearChanged: false,
    lapCompleted: false,
    checkpointReached: false,
    pitCompleted: false,
  };

  if (car.eliminated) {
    car.velX *= Math.pow(0.2, dt);
    car.velZ *= Math.pow(0.2, dt);
    car.forwardSpeed *= Math.pow(0.2, dt);
    return events;
  }

  // Performance multipliers derived from vehicle stats (65..100 range)
  const topSpeedKmh = 215 + (car.stats.topSpeed - 65) * 3.85; // ~250 - 350 km/h
  const maxSpeedMs = topSpeedKmh / 3.6;
  const accelPower = 18 + (car.stats.acceleration - 65) * 0.62; // m/s^2
  const brakePower = 32 + (car.stats.braking - 65) * 0.72;
  const gripFactor = 0.68 + (car.stats.grip - 65) * 0.011; // ~0.78 - 1.07
  const handlingFactor = 0.8 + (car.stats.handling - 65) * 0.012;

  // Tire wear penalty in Grand Prix mode
  const tireMultiplier = isGrandPrix ? 0.72 + (car.tireWear / 100) * 0.28 : 1.0;

  // Boost activation
  const wantsBoost = input.boost && car.boost > 2 && input.throttle > 0.1;
  car.isBoosting = wantsBoost;
  if (wantsBoost) {
    car.boost = Math.max(0, car.boost - 24 * dt);
  } else {
    const regenRate = car.isDrifting ? 14 : 4.2;
    car.boost = Math.min(100, car.boost + regenRate * dt);
  }

  const effectiveMaxSpeed = maxSpeedMs * (wantsBoost ? 1.24 : 1.0) * (car.inPitZone ? 0.48 : 1.0);
  const boostAccelMult = wantsBoost ? 1.52 : 1.0;

  // Heading unit vectors (0 faces -Z)
  const fwdX = -Math.sin(car.heading);
  const fwdZ = -Math.cos(car.heading);
  const rightX = Math.cos(car.heading);
  const rightZ = -Math.sin(car.heading);

  // Decompose current world velocity into car-local forward and lateral
  let vFwd = car.velX * fwdX + car.velZ * fwdZ;
  let vLat = car.velX * rightX + car.velZ * rightZ;

  // Longitudinal forces
  if (input.throttle > 0.02) {
    if (vFwd < -1.5) {
      vFwd += brakePower * input.throttle * dt;
    } else {
      const speedRatio = Math.max(0, Math.min(1, vFwd / effectiveMaxSpeed));
      const torqueCurve = 1.0 - Math.pow(speedRatio, 1.75) * 0.82;
      vFwd += accelPower * boostAccelMult * torqueCurve * input.throttle * tireMultiplier * dt;
    }
  }

  if (input.brake > 0.02) {
    if (vFwd > 1.2) {
      vFwd -= brakePower * input.brake * tireMultiplier * dt;
    } else {
      // Reverse gear
      vFwd -= accelPower * 0.48 * input.brake * dt;
      vFwd = Math.max(-maxSpeedMs * 0.26, vFwd);
    }
  }

  if (input.handbrake) {
    vFwd *= Math.pow(0.45, dt);
  }

  // Rolling resistance & aerodynamic drag
  const drag = 0.18 + (Math.abs(vFwd) / maxSpeedMs) * 0.28;
  vFwd *= Math.exp(-drag * dt);
  vFwd = THREE.MathUtils.clamp(vFwd, -maxSpeedMs * 0.26, effectiveMaxSpeed);

  // Steering & Drift Physics
  const absSpeed = Math.abs(vFwd);
  const speedNorm = Math.min(1, absSpeed / 55);
  const steerDir = vFwd >= -0.3 ? 1 : -1;
  // Note: steer = -1 (left) increases yaw; steer = +1 (right) decreases yaw
  const targetSteerVisual = -input.steer * 0.48;
  car.steerVisual = THREE.MathUtils.damp(car.steerVisual, targetSteerVisual, 12, dt);

  const steerResponse =
    (2.35 * handlingFactor * (1.0 - speedNorm * 0.42) + (input.handbrake ? 0.7 : 0)) *
    Math.min(1, absSpeed / 3.8);

  const yawDelta = -input.steer * steerDir * steerResponse * dt;
  car.heading += yawDelta;

  // Lateral tire friction (lower during handbrake or high-speed sharp turns -> controllable drift!)
  const lateralGrip =
    (input.handbrake ? 2.1 : 6.8 * gripFactor * tireMultiplier) * (car.spec.category === 'rwd-sports' ? 0.88 : 1.0);
  vLat *= Math.exp(-lateralGrip * dt);

  // Check drifting state
  car.isDrifting = absSpeed > 16 && (Math.abs(vLat) > 4.2 || (input.handbrake && Math.abs(input.steer) > 0.25));
  if (car.isDrifting) {
    car.driftScore += Math.round(Math.abs(vLat) * dt * 12);
  }

  // Tire wear accumulation in Grand Prix
  if (isGrandPrix && absSpeed > 25) {
    const wearRate = car.isDrifting ? 1.8 : 0.38;
    car.tireWear = Math.max(28, car.tireWear - wearRate * dt);
  }

  // Reconstruct world velocity after updated heading
  const newFwdX = -Math.sin(car.heading);
  const newFwdZ = -Math.cos(car.heading);
  const newRightX = Math.cos(car.heading);
  const newRightZ = -Math.sin(car.heading);

  car.velX = newFwdX * vFwd + newRightX * vLat;
  car.velZ = newFwdZ * vFwd + newRightZ * vLat;
  car.forwardSpeed = vFwd;
  car.lateralSpeed = vLat;

  // Integrate position
  car.pos.x += car.velX * dt;
  car.pos.z += car.velZ * dt;

  // Project onto Track & enforce barrier boundaries
  const proj = track.projectPoint(car.pos, car.sampleIdx);
  car.sampleIdx = proj.sampleIdx;
  car.pos.y = THREE.MathUtils.damp(car.pos.y, proj.roadY, 18, dt);

  const maxLat = track.roadWidth * 0.5 - car.spec.dimensions.width * 0.45;
  if (Math.abs(proj.lateralOffset) > maxLat) {
    const sign = Math.sign(proj.lateralOffset);
    const excess = Math.abs(proj.lateralOffset) - maxLat;
    // Push car cleanly inside barrier
    car.pos.x -= proj.right.x * sign * excess;
    car.pos.z -= proj.right.z * sign * excess;

    // Reflect outward velocity component
    const outwardSpeed = (car.velX * proj.right.x + car.velZ * proj.right.z) * sign;
    if (outwardSpeed > 0) {
      car.velX -= proj.right.x * sign * outwardSpeed * 1.45;
      car.velZ -= proj.right.z * sign * outwardSpeed * 1.45;
      car.velX *= 0.78;
      car.velZ *= 0.78;
      car.forwardSpeed *= 0.75;
      const impact = Math.min(1, outwardSpeed / 25);
      if (impact > 0.12) {
        events.collisionIntensity = Math.max(events.collisionIntensity, impact);
        car.damage = Math.min(100, car.damage + impact * 6);
      }
    }
  }

  // Pit zone check (Grand Prix)
  const normT = proj.sampleIdx / track.samples.length;
  const [pitStart, pitEnd] = track.pitZoneRange;
  car.inPitZone =
    isGrandPrix &&
    normT >= pitStart &&
    normT <= pitEnd &&
    proj.lateralOffset > track.roadWidth * 0.24;
  if (car.inPitZone && car.tireWear < 98) {
    car.pitProgress = Math.min(1, car.pitProgress + dt * 0.65);
    if (car.pitProgress >= 1) {
      car.tireWear = 100;
      car.boost = 100;
      car.damage = Math.max(0, car.damage - 40);
      car.pitProgress = 0;
      events.pitCompleted = true;
    }
  } else {
    car.pitProgress = 0;
  }

  // Visual suspension pitch, roll, wheel spin, gear & RPM
  const targetPitch =
    input.brake > 0.1 && vFwd > 5
      ? -0.045
      : input.throttle > 0.2
      ? 0.03 * (wantsBoost ? 1.5 : 1)
      : 0;
  const targetRoll = THREE.MathUtils.clamp(-vLat * 0.008 - input.steer * speedNorm * 0.045, -0.09, 0.09);
  car.pitch = THREE.MathUtils.damp(car.pitch, targetPitch, 10, dt);
  car.roll = THREE.MathUtils.damp(car.roll, targetRoll, 10, dt);
  car.wheelSpin += (vFwd / car.spec.dimensions.wheelRadius) * dt;

  // Gear & RPM calculation
  const prevGear = car.gear;
  if (vFwd < -0.8) {
    car.gear = -1;
    car.rpm = 1800 + (Math.abs(vFwd) / (maxSpeedMs * 0.26)) * (car.maxRpm * 0.65);
  } else {
    const speedNormTop = Math.min(1, Math.max(0, vFwd / maxSpeedMs));
    const newGear = Math.min(6, Math.max(1, Math.floor(speedNormTop * 5.85) + 1));
    car.gear = newGear;
    const gearMin = (newGear - 1) / 6;
    const gearMax = newGear / 6;
    const gearFrac = THREE.MathUtils.clamp((speedNormTop - gearMin) / (gearMax - gearMin), 0, 1);
    const targetRpm = 1400 + gearFrac * (car.maxRpm - 2100) + (wantsBoost ? 900 : 0);
    car.rpm = THREE.MathUtils.damp(car.rpm, Math.min(car.maxRpm, targetRpm), 12, dt);
  }
  if (car.gear !== prevGear && car.gear > 0 && prevGear > 0) {
    events.gearChanged = true;
  }

  // Wrong-way check
  const headingDot = newFwdX * proj.tangent.x + newFwdZ * proj.tangent.z;
  car.wrongWay = absSpeed > 5 && headingDot < -0.35;

  // Lap & Sector & Progress tracking
  const newProgress = proj.distAlongTrack / track.totalLength;

  // Crossing finish line forward (from >0.82 to <0.18)
  if (car.lapProgress > 0.82 && newProgress < 0.18 && car.maxLapProgress > 0.65) {
    if (!car.finished) {
      const lapDuration = raceTimeMs - car.lapStartMs;
      if (lapDuration > 4000) {
        car.lastLapMs = lapDuration;
        if (car.bestLapMs === null || lapDuration < car.bestLapMs) {
          car.bestLapMs = lapDuration;
        }
      }
      car.lapStartMs = raceTimeMs;
      car.sectorIndex = 1;
      car.sectorStartMs = raceTimeMs;
      events.lapCompleted = true;

      if (car.lap >= totalLaps) {
        car.finished = true;
        car.finishTimeMs = raceTimeMs;
      } else {
        car.lap += 1;
        car.maxLapProgress = 0;
      }
    }
  } else if (isSprint && !car.finished && newProgress > 0.94 && car.maxLapProgress > 0.75) {
    car.finished = true;
    car.finishTimeMs = raceTimeMs;
    const lapDuration = raceTimeMs - car.lapStartMs;
    car.lastLapMs = lapDuration;
    car.bestLapMs = lapDuration;
    events.lapCompleted = true;
  }

  car.lapProgress = newProgress;
  if (newProgress > car.maxLapProgress && newProgress - car.maxLapProgress < 0.35) {
    car.maxLapProgress = newProgress;
  }
  car.totalProgress = (car.lap - 1) + car.maxLapProgress;

  // Sector 1 / 2 / 3 tracking
  const newSector = newProgress < 0.33 ? 1 : newProgress < 0.66 ? 2 : 3;
  if (newSector !== car.sectorIndex) {
    car.sectorIndex = newSector;
    car.sectorStartMs = raceTimeMs;
  }

  // Checkpoints
  if (track.checkpointSampleIndices.length > 0) {
    const targetSample = track.checkpointSampleIndices[car.nextCheckpointIdx];
    const diff = Math.abs(car.sampleIdx - targetSample);
    if (diff < 8) {
      car.checkpointsPassed += 1;
      car.nextCheckpointIdx = (car.nextCheckpointIdx + 1) % track.checkpointSampleIndices.length;
      events.checkpointReached = true;
    }
  }

  return events;
}

export function resolveCarCollisions(cars: CarPhysicsState[]): number {
  let playerImpact = 0;
  for (let i = 0; i < cars.length; i++) {
    const a = cars[i];
    if (a.eliminated) continue;
    for (let j = i + 1; j < cars.length; j++) {
      const b = cars[j];
      if (b.eliminated) continue;

      const dx = b.pos.x - a.pos.x;
      const dz = b.pos.z - a.pos.z;
      const minDist = (a.spec.dimensions.width + b.spec.dimensions.width) * 0.56;
      const distSq = dx * dx + dz * dz;

      if (distSq > 0.0001 && distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = (minDist - dist) * 0.52;

        a.pos.x -= nx * overlap;
        a.pos.z -= nz * overlap;
        b.pos.x += nx * overlap;
        b.pos.z += nz * overlap;

        const rvx = b.velX - a.velX;
        const rvz = b.velZ - a.velZ;
        const relNormal = rvx * nx + rvz * nz;

        if (relNormal < 0) {
          const impulse = -relNormal * 0.72;
          a.velX -= nx * impulse;
          a.velZ -= nz * impulse;
          b.velX += nx * impulse;
          b.velZ += nz * impulse;

          const impact = Math.min(1, Math.abs(relNormal) / 22);
          if (a.isPlayer || b.isPlayer) {
            playerImpact = Math.max(playerImpact, impact);
          }
          if (impact > 0.15) {
            a.damage = Math.min(100, a.damage + impact * 4);
            b.damage = Math.min(100, b.damage + impact * 4);
          }
        }
      }
    }
  }
  return playerImpact;
}

export function recoverCarToTrack(car: CarPhysicsState, track: BuiltTrack): void {
  const s = track.samples[car.sampleIdx % track.samples.length];
  car.pos.copy(s.pos);
  car.heading = Math.atan2(-s.tangent.x, -s.tangent.z);
  car.velX = 0;
  car.velZ = 0;
  car.forwardSpeed = 0;
  car.lateralSpeed = 0;
  car.stuckTimer = 0;
}
