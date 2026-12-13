import { UpgradeLevels, VehicleCustomization, VehicleSpec, VehicleStats } from '../types/game';

export const VEHICLES: VehicleSpec[] = [
  {
    id: 'kurogane-gt8',
    name: 'Kurogane GT-8',
    manufacturer: 'Kurogane Works',
    category: 'street-coupe',
    categoryLabel: 'Street Racing Coupe',
    description:
      'Lightweight twin-scroll street coupe built for razor-sharp night cornering, aggressive drifts, and rapid mid-range boost.',
    price: 0,
    starterUnlocked: true,
    engineProfile: 'turbo-i4',
    defaultColor: '#2563eb',
    defaultWheelColor: '#cbd5e1',
    defaultSpoiler: 'gt-wing',
    defaultDecal: 'apex-chevron',
    paletteOptions: ['#2563eb', '#ef4444', '#f8fafc', '#18181b', '#a855f7', '#06b6d4'],
    baseStats: {
      acceleration: 74,
      topSpeed: 76,
      braking: 78,
      handling: 85,
      grip: 80,
      weightKg: 1210,
    },
    dimensions: {
      length: 4.35,
      width: 1.88,
      height: 1.24,
      wheelRadius: 0.34,
      wheelWidth: 0.25,
    },
  },
  {
    id: 'apex-v09',
    name: 'Apex V-09 GP',
    manufacturer: 'Apex Motorsport',
    category: 'formula',
    categoryLabel: 'Open-Wheel Formula',
    description:
      'Pure ground-effect open-wheel Grand Prix contender with carbon front & rear wings, extreme cornering downforce, and 15,000 RPM scream.',
    price: 0,
    starterUnlocked: true,
    engineProfile: 'formula-v6',
    defaultColor: '#dc2626',
    defaultWheelColor: '#1e293b',
    defaultSpoiler: 'aero-swan',
    defaultDecal: 'gp-number',
    paletteOptions: ['#dc2626', '#1d4ed8', '#0f172a', '#e2e8f0', '#059669', '#f59e0b'],
    baseStats: {
      acceleration: 88,
      topSpeed: 89,
      braking: 94,
      handling: 96,
      grip: 95,
      weightKg: 798,
    },
    dimensions: {
      length: 4.85,
      width: 2.0,
      height: 0.98,
      wheelRadius: 0.35,
      wheelWidth: 0.34,
    },
  },
  {
    id: 'monza-drift-rs',
    name: 'Monza Drift RS',
    manufacturer: 'Veloce Torino',
    category: 'rwd-sports',
    categoryLabel: 'RWD Sports Car',
    description:
      'Naturally aspirated V8 rear-wheel-drive machine tuned for long sweeping power slides, high exit torque, and balanced chassis control.',
    price: 18000,
    engineProfile: 'v8',
    defaultColor: '#f59e0b',
    defaultWheelColor: '#18181b',
    defaultSpoiler: 'ducktail',
    defaultDecal: 'racing-stripes',
    paletteOptions: ['#f59e0b', '#dc2626', '#0ea5e9', '#f8fafc', '#18181b', '#10b981'],
    baseStats: {
      acceleration: 80,
      topSpeed: 82,
      braking: 79,
      handling: 83,
      grip: 75,
      weightKg: 1340,
    },
    dimensions: {
      length: 4.48,
      width: 1.92,
      height: 1.26,
      wheelRadius: 0.35,
      wheelWidth: 0.27,
    },
  },
  {
    id: 'valkyrie-rgt',
    name: 'Valkyrie R-GT',
    manufacturer: 'Hyperion Motors',
    category: 'supercar',
    categoryLabel: 'Modern Supercar',
    description:
      'Mid-engine V10 twin-turbo street supercar combining active aero, brutal straight-line velocity, and carbon-ceramic stopping power.',
    price: 0,
    starterUnlocked: true,
    engineProfile: 'v10',
    defaultColor: '#e11d48',
    defaultWheelColor: '#d4af37',
    defaultSpoiler: 'aero-swan',
    defaultDecal: 'racing-stripes',
    paletteOptions: ['#e11d48', '#2563eb', '#18181b', '#f8fafc', '#9333ea', '#14b8a6'],
    baseStats: {
      acceleration: 89,
      topSpeed: 93,
      braking: 88,
      handling: 87,
      grip: 88,
      weightKg: 1365,
    },
    dimensions: {
      length: 4.62,
      width: 2.02,
      height: 1.15,
      wheelRadius: 0.36,
      wheelWidth: 0.29,
    },
  },
  {
    id: 'helios-ezero',
    name: 'Helios E-Zero',
    manufacturer: 'Volt Dynamics',
    category: 'electric-hypercar',
    categoryLabel: 'Electric Hypercar',
    description:
      'Quad-motor torque-vectoring hypercar delivering instantaneous zero-lag launch acceleration, active aero louvers, and unmatched top speed.',
    price: 75000,
    engineProfile: 'electric-whine',
    defaultColor: '#06b6d4',
    defaultWheelColor: '#0f172a',
    defaultSpoiler: 'aero-swan',
    defaultDecal: 'circuit-cyber',
    paletteOptions: ['#06b6d4', '#a855f7', '#f8fafc', '#18181b', '#3b82f6', '#ef4444'],
    baseStats: {
      acceleration: 96,
      topSpeed: 97,
      braking: 92,
      handling: 90,
      grip: 92,
      weightKg: 1490,
    },
    dimensions: {
      length: 4.72,
      width: 2.04,
      height: 1.12,
      wheelRadius: 0.36,
      wheelWidth: 0.3,
    },
  },
];

export function getVehicleById(id: string): VehicleSpec {
  return VEHICLES.find((v) => v.id === id) ?? VEHICLES[0];
}

export function createDefaultCustomization(spec: VehicleSpec): VehicleCustomization {
  return {
    bodyColor: spec.defaultColor,
    wheelColor: spec.defaultWheelColor,
    rimDesign: spec.category === 'formula' ? 'aero-disc' : 'split-5',
    spoiler: spec.defaultSpoiler,
    underglowColor: spec.category === 'street-coupe' ? '#3b82f6' : null,
    decal: spec.defaultDecal,
    upgrades: {
      engine: 0,
      turbo: 0,
      tires: 0,
      brakes: 0,
      nitro: 0,
    },
  };
}

export function computeEffectiveStats(
  spec: VehicleSpec,
  upgrades: UpgradeLevels
): VehicleStats {
  const clamp = (v: number) => Math.min(100, Math.round(v));
  return {
    acceleration: clamp(spec.baseStats.acceleration + upgrades.engine * 2.5 + upgrades.turbo * 2.5),
    topSpeed: clamp(spec.baseStats.topSpeed + upgrades.engine * 2.5 + upgrades.nitro * 1.5),
    braking: clamp(spec.baseStats.braking + upgrades.brakes * 3.5),
    handling: clamp(spec.baseStats.handling + upgrades.tires * 2.2 + upgrades.brakes * 1.0),
    grip: clamp(spec.baseStats.grip + upgrades.tires * 3.5),
    weightKg: Math.max(720, spec.baseStats.weightKg - upgrades.engine * 12 - upgrades.brakes * 8),
  };
}

export function getUpgradeCost(category: keyof UpgradeLevels, currentLevel: number): number {
  const base: Record<keyof UpgradeLevels, number> = {
    engine: 4500,
    turbo: 5200,
    tires: 3800,
    brakes: 3400,
    nitro: 4200,
  };
  return Math.round(base[category] * Math.pow(1.65, currentLevel));
}
