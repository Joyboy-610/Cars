import * as THREE from 'three';
import { Difficulty } from '../types/game';
import { CarPhysicsState, DriverInput, recoverCarToTrack } from './PhysicsEngine';
import { BuiltTrack } from './TrackBuilder';

export const AI_DRIVER_NAMES = [
  'R. TAKAHASHI',
  'M. VALENTI',
  'S. LINDQVIST',
  'D. KOWALSKI',
  'A. ROSSI',
  'J. MERCER',
  'K. NAKAMURA',
  'L. VANDERBILT',
  'T. ALVAREZ',
  'E. DUBOIS',
];

export const AI_COLORS = [
  '#ef4444',
  '#06b6d4',
  '#f59e0b',
  '#a855f7',
  '#10b981',
  '#ec4899',
  '#f97316',
  '#6366f1',
  '#84cc16',
];

export function getDifficultySkillMultiplier(difficulty: Difficulty, index: number): number {
  const baseMap: Record<Difficulty, number> = {
    beginner: 0.72,
    amateur: 0.85,
    professional: 0.96,
    elite: 1.05,
  };
  const spread = (index % 4) * 0.025 - 0.035;
  return baseMap[difficulty] + spread;
}

const _targetPos = new THREE.Vector3();

export function computeAiInput(
  ai: CarPhysicsState,
  allCars: CarPhysicsState[],
  track: BuiltTrack,
  dt: number
): DriverInput {
  if (ai.eliminated || ai.finished) {
    return { throttle: 0, brake: 0.6, steer: 0, handbrake: false, boost: false };
  }

  // Stuck recovery
  if (Math.abs(ai.forwardSpeed) < 2.2) {
    ai.stuckTimer += dt;
    if (ai.stuckTimer > 2.8) {
      recoverCarToTrack(ai, track);
    }
  } else {
    ai.stuckTimer = 0;
  }

  ai.aiLaneTimer -= dt;
  if (ai.aiLaneTimer <= 0) {
    ai.aiLaneTimer = 1.8 + Math.random() * 2.5;
    ai.aiLaneOffset = (Math.random() - 0.5) * (track.roadWidth * 0.45);
  }

  // Overtake / avoid cars directly ahead
  let avoidShift = 0;
  const fwdX = -Math.sin(ai.heading);
  const fwdZ = -Math.cos(ai.heading);
  const rightX = Math.cos(ai.heading);
  const rightZ = -Math.sin(ai.heading);

  for (let i = 0; i < allCars.length; i++) {
    const other = allCars[i];
    if (other === ai || other.eliminated) continue;
    const dx = other.pos.x - ai.pos.x;
    const dz = other.pos.z - ai.pos.z;
    const distSq = dx * dx + dz * dz;
    if (distSq < 196) {
      const forwardDot = dx * fwdX + dz * fwdZ;
      if (forwardDot > 0.5 && forwardDot < 13) {
        const latDot = dx * rightX + dz * rightZ;
        if (Math.abs(latDot) < 3.4) {
          avoidShift = latDot >= 0 ? -3.8 : 3.8;
          break;
        }
      }
    }
  }

  const samples = track.samples;
  const n = samples.length;
  const lookAheadSteps = Math.round(10 + Math.min(14, Math.abs(ai.forwardSpeed) * 0.2));
  const targetIdx = (ai.sampleIdx + lookAheadSteps) % n;
  const targetSample = samples[targetIdx];

  const desiredLateral = THREE.MathUtils.clamp(
    ai.aiLaneOffset + avoidShift - targetSample.curvature * 14,
    -track.roadWidth * 0.38,
    track.roadWidth * 0.38
  );

  _targetPos
    .copy(targetSample.pos)
    .addScaledVector(targetSample.right, desiredLateral);

  const toTargetX = _targetPos.x - ai.pos.x;
  const toTargetZ = _targetPos.z - ai.pos.z;
  const desiredHeading = Math.atan2(-toTargetX, -toTargetZ);

  let angleDiff = desiredHeading - ai.heading;
  while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
  while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

  // Note: negative steer turns left (increases heading), positive turns right (decreases heading)
  const steer = THREE.MathUtils.clamp(-angleDiff * 1.9, -1, 1);

  // Corner braking anticipation
  let maxUpcomingCurv = 0;
  for (let k = 4; k <= 22; k += 3) {
    const c = Math.abs(samples[(ai.sampleIdx + k) % n].curvature);
    if (c > maxUpcomingCurv) maxUpcomingCurv = c;
  }

  const cornerTargetSpeed = maxUpcomingCurv > 0.065 ? 28 : maxUpcomingCurv > 0.036 ? 44 : 95;
  const scaledTargetSpeed = cornerTargetSpeed * ai.aiSkill;

  let throttle = ai.aiSkill;
  let brake = 0;

  if (ai.forwardSpeed > scaledTargetSpeed + 4) {
    throttle = 0;
    brake = THREE.MathUtils.clamp((ai.forwardSpeed - scaledTargetSpeed) / 18, 0.25, 0.9);
  } else if (Math.abs(angleDiff) > 0.45 && ai.forwardSpeed > 24) {
    throttle = 0.35;
    brake = 0.25;
  }

  const useBoost =
    maxUpcomingCurv < 0.025 &&
    Math.abs(angleDiff) < 0.14 &&
    ai.boost > 35 &&
    ai.aiSkill > 0.86 &&
    ai.forwardSpeed > 25;

  return {
    throttle: Math.min(1, throttle),
    brake,
    steer,
    handbrake: false,
    boost: useBoost,
  };
}
