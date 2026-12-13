export type GameScreen =
  | 'menu'
  | 'quick-race'
  | 'career'
  | 'car-collection'
  | 'garage'
  | 'settings'
  | 'profile'
  | 'race';

export type RaceMode =
  | 'grand-prix'
  | 'street-circuit'
  | 'street-sprint'
  | 'elimination'
  | 'time-trial'
  | 'checkpoint';

export type Difficulty = 'beginner' | 'amateur' | 'professional' | 'elite';

export type CameraMode = 'chase' | 'bumper' | 'hood' | 'cockpit' | 'cinematic';

export type VehicleCategory =
  | 'supercar'
  | 'street-coupe'
  | 'rwd-sports'
  | 'formula'
  | 'electric-hypercar';

export type EngineProfile =
  | 'v10'
  | 'turbo-i4'
  | 'v8'
  | 'formula-v6'
  | 'electric-whine';

export type RimDesign = 'split-5' | 'turbofan' | 'mesh-gt' | 'aero-disc';
export type SpoilerOption = 'stock' | 'gt-wing' | 'ducktail' | 'aero-swan';
export type DecalOption =
  | 'none'
  | 'racing-stripes'
  | 'apex-chevron'
  | 'circuit-cyber'
  | 'gp-number';

export interface UpgradeLevels {
  engine: number; // 0..3
  turbo: number; // 0..3
  tires: number; // 0..3
  brakes: number; // 0..3
  nitro: number; // 0..3
}

export interface VehicleCustomization {
  bodyColor: string;
  wheelColor: string;
  rimDesign: RimDesign;
  spoiler: SpoilerOption;
  underglowColor: string | null;
  decal: DecalOption;
  upgrades: UpgradeLevels;
}

export interface VehicleStats {
  acceleration: number; // 1..100
  topSpeed: number; // 1..100
  braking: number; // 1..100
  handling: number; // 1..100
  grip: number; // 1..100
  weightKg: number;
}

export interface VehicleSpec {
  id: string;
  name: string;
  manufacturer: string;
  category: VehicleCategory;
  categoryLabel: string;
  description: string;
  price: number;
  starterUnlocked?: boolean;
  engineProfile: EngineProfile;
  defaultColor: string;
  defaultWheelColor: string;
  defaultSpoiler: SpoilerOption;
  defaultDecal: DecalOption;
  paletteOptions: string[];
  baseStats: VehicleStats;
  dimensions: {
    length: number;
    width: number;
    height: number;
    wheelRadius: number;
    wheelWidth: number;
  };
}

export type TrackId =
  | 'neon-metropolis'
  | 'apex-circuit'
  | 'mountain-serpent'
  | 'coastline-velocity'
  | 'industrial-underground';

export type TrackAtmosphere =
  | 'night-neon'
  | 'circuit-daylight'
  | 'mountain-dusk'
  | 'coastal-sunset'
  | 'industrial-night';

export interface TrackControlPoint {
  x: number;
  y: number;
  z: number;
}

export interface TrackSpec {
  id: TrackId;
  name: string;
  location: string;
  tagline: string;
  atmosphere: TrackAtmosphere;
  recommendedModes: RaceMode[];
  roadWidth: number;
  defaultLaps: number;
  wetness: number; // 0..1
  hasTunnels: boolean;
  tunnelRanges: Array<[number, number]>; // normalized 0..1 along spline
  skyColor: string;
  fogColor: string;
  fogDensity: number;
  accentColor: string;
  lengthLabel: string;
  difficultyRating: 'Medium' | 'Technical' | 'High Speed' | 'Expert';
  controlPoints: TrackControlPoint[];
}

export interface CareerEvent {
  id: string;
  tier: number;
  title: string;
  subtitle: string;
  mode: RaceMode;
  trackId: TrackId;
  laps: number;
  difficulty: Difficulty;
  aiCount: number;
  requiredCategory?: VehicleCategory;
  rewardCredits: number;
  rewardXp: number;
}

export interface GameSettings {
  masterVolume: number;
  musicVolume: number;
  engineVolume: number;
  sfxVolume: number;
  ambientVolume: number;
  graphicsQuality: 'high' | 'performance';
  defaultCamera: CameraMode;
  defaultDifficulty: Difficulty;
  defaultAiCount: number;
  showRacingLine: boolean;
}

export interface RaceHistoryEntry {
  id: string;
  dateIso: string;
  mode: RaceMode;
  trackId: TrackId;
  vehicleId: string;
  position: number;
  totalRacers: number;
  bestLapMs: number | null;
  totalTimeMs: number;
  creditsEarned: number;
}

export interface DriverProfile {
  name: string;
  number: number;
  level: number;
  xp: number;
  credits: number;
  racesCompleted: number;
  wins: number;
  podiums: number;
  bestLapsByTrack: Partial<Record<TrackId, number>>;
  unlockedVehicles: string[];
  customizations: Record<string, VehicleCustomization>;
  completedCareerEvents: string[];
  raceHistory: RaceHistoryEntry[];
}

export interface RaceConfig {
  mode: RaceMode;
  trackId: TrackId;
  vehicleId: string;
  difficulty: Difficulty;
  aiCount: number;
  laps: number;
  careerEventId?: string;
}

export interface RacerStanding {
  id: string;
  name: string;
  vehicleId: string;
  isPlayer: boolean;
  position: number;
  lap: number;
  totalProgress: number;
  gapSeconds: number;
  bestLapMs: number | null;
  lastLapMs: number | null;
  totalTimeMs: number;
  finished: boolean;
  eliminated: boolean;
  color: string;
}

export interface HudTelemetry {
  phase: 'countdown' | 'racing' | 'paused' | 'finished';
  countdownValue: number; // 3, 2, 1, 0 (GO)
  speedKmh: number;
  rpm: number;
  maxRpm: number;
  gear: number; // -1 = R, 1..6
  boost: number; // 0..100
  isBoosting: boolean;
  isDrifting: boolean;
  driftScore: number;
  lap: number;
  totalLaps: number;
  position: number;
  totalRacers: number;
  currentLapMs: number;
  bestLapMs: number | null;
  lastLapMs: number | null;
  sectorIndex: number;
  currentSectorMs: number;
  raceTimeMs: number;
  wrongWay: boolean;
  cameraMode: CameraMode;
  tireWear: number; // 0..100 (100 = fresh)
  inPitZone: boolean;
  pitStopProgress: number; // 0..1
  eliminationTimerMs: number | null;
  checkpointTimerMs: number | null;
  checkpointsPassed: number;
  totalCheckpoints: number;
  standings: RacerStanding[];
  minimapPoints: Array<{ x: number; z: number }>;
  racerDots: Array<{ x: number; z: number; isPlayer: boolean; color: string }>;
  damageLevel: number; // 0..100
}

export interface RaceFinishSummary {
  config: RaceConfig;
  playerPosition: number;
  totalRacers: number;
  totalTimeMs: number;
  bestLapMs: number | null;
  creditsEarned: number;
  xpEarned: number;
  standings: RacerStanding[];
  isNewTrackRecord: boolean;
  eliminated: boolean;
}
