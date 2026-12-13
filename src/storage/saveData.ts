import { createDefaultCustomization, VEHICLES } from '../data/vehicles';
import {
  DriverProfile,
  GameSettings,
  RaceHistoryEntry,
  TrackId,
  VehicleCustomization,
} from '../types/game';

const PROFILE_STORAGE_KEY = 'apex_velocity_profile_v1';
const SETTINGS_STORAGE_KEY = 'apex_velocity_settings_v1';

export const DEFAULT_SETTINGS: GameSettings = {
  masterVolume: 0.75,
  musicVolume: 0.55,
  engineVolume: 0.65,
  sfxVolume: 0.75,
  ambientVolume: 0.4,
  graphicsQuality: 'high',
  defaultCamera: 'chase',
  defaultDifficulty: 'amateur',
  defaultAiCount: 5,
  showRacingLine: true,
};

export function createDefaultProfile(): DriverProfile {
  const customizations: Record<string, VehicleCustomization> = {};
  for (const v of VEHICLES) {
    customizations[v.id] = createDefaultCustomization(v);
  }
  return {
    name: 'KAI VANCE',
    number: 7,
    level: 1,
    xp: 0,
    credits: 15000,
    racesCompleted: 0,
    wins: 0,
    podiums: 0,
    bestLapsByTrack: {},
    unlockedVehicles: VEHICLES.filter((v) => v.starterUnlocked).map((v) => v.id),
    customizations,
    completedCareerEvents: [],
    raceHistory: [],
  };
}

export function loadProfile(): DriverProfile {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return createDefaultProfile();
    const parsed = JSON.parse(raw) as Partial<DriverProfile>;
    const defaults = createDefaultProfile();
    const mergedCustomizations: Record<string, VehicleCustomization> = {
      ...defaults.customizations,
      ...(parsed.customizations ?? {}),
    };
    for (const v of VEHICLES) {
      if (!mergedCustomizations[v.id]) {
        mergedCustomizations[v.id] = createDefaultCustomization(v);
      }
    }
    return {
      ...defaults,
      ...parsed,
      unlockedVehicles: Array.from(
        new Set([...defaults.unlockedVehicles, ...(parsed.unlockedVehicles ?? [])])
      ),
      customizations: mergedCustomizations,
      completedCareerEvents: parsed.completedCareerEvents ?? [],
      raceHistory: parsed.raceHistory ?? [],
      bestLapsByTrack: parsed.bestLapsByTrack ?? {},
    };
  } catch {
    return createDefaultProfile();
  }
}

export function saveProfile(profile: DriverProfile): void {
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function applyRaceResultToProfile(
  profile: DriverProfile,
  entry: RaceHistoryEntry,
  xpEarned: number,
  careerEventId?: string
): { updated: DriverProfile; isNewTrackRecord: boolean } {
  const prevBest = profile.bestLapsByTrack[entry.trackId];
  let isNewTrackRecord = false;
  const bestLapsByTrack: Partial<Record<TrackId, number>> = { ...profile.bestLapsByTrack };
  if (entry.bestLapMs !== null && (!prevBest || entry.bestLapMs < prevBest)) {
    bestLapsByTrack[entry.trackId] = entry.bestLapMs;
    isNewTrackRecord = true;
  }

  let totalXp = profile.xp + xpEarned;
  let level = profile.level;
  while (totalXp >= level * 500) {
    totalXp -= level * 500;
    level += 1;
  }

  const completedCareerEvents =
    careerEventId && entry.position <= 3 && !profile.completedCareerEvents.includes(careerEventId)
      ? [...profile.completedCareerEvents, careerEventId]
      : profile.completedCareerEvents;

  const updated: DriverProfile = {
    ...profile,
    level,
    xp: totalXp,
    credits: profile.credits + entry.creditsEarned,
    racesCompleted: profile.racesCompleted + 1,
    wins: profile.wins + (entry.position === 1 ? 1 : 0),
    podiums: profile.podiums + (entry.position <= 3 ? 1 : 0),
    bestLapsByTrack,
    completedCareerEvents,
    raceHistory: [entry, ...profile.raceHistory].slice(0, 20),
  };

  saveProfile(updated);
  return { updated, isNewTrackRecord };
}
