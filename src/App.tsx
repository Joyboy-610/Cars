import { useEffect, useRef, useState } from 'react';
import { SoundEngine } from './audio/SoundEngine';
import { GarageScreen } from './components/GarageScreen';
import { MainMenu } from './components/MainMenu';
import { DriverProfileScreen, SettingsScreen } from './components/ProfileAndSettings';
import { RaceScreen } from './components/RaceScreen';
import { RaceSetupScreen } from './components/RaceSetupScreen';
import { computeEffectiveStats, getVehicleById } from './data/vehicles';
import { GaragePreviewController } from './engine/GaragePreview';
import {
  applyRaceResultToProfile,
  createDefaultProfile,
  loadProfile,
  loadSettings,
  saveProfile,
  saveSettings,
} from './storage/saveData';
import {
  DriverProfile,
  GameScreen,
  GameSettings,
  RaceConfig,
  RaceFinishSummary,
  RaceMode,
  UpgradeLevels,
  VehicleCustomization,
} from './types/game';

export default function App() {
  const [screen, setScreen] = useState<GameScreen>('menu');
  const [presetMode, setPresetMode] = useState<RaceMode | undefined>(undefined);
  const [profile, setProfile] = useState<DriverProfile>(() => loadProfile());
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('apex-v09');
  const [activeRaceConfig, setActiveRaceConfig] = useState<RaceConfig | null>(null);

  const showroomMountRef = useRef<HTMLDivElement | null>(null);
  const showroomCtrlRef = useRef<GaragePreviewController | null>(null);
  const soundRef = useRef<SoundEngine | null>(null);

  if (!soundRef.current) {
    soundRef.current = new SoundEngine(settings);
  }

  // Mount 3D Showroom background whenever not in active 3D Race
  useEffect(() => {
    if (screen === 'race') {
      showroomCtrlRef.current?.dispose();
      showroomCtrlRef.current = null;
      return;
    }

    const mount = showroomMountRef.current;
    if (!mount) return;

    if (!showroomCtrlRef.current) {
      showroomCtrlRef.current = new GaragePreviewController(
        mount,
        settings.graphicsQuality,
        screen === 'garage' ? 'garage' : 'menu'
      );
    } else {
      showroomCtrlRef.current.setMode(screen === 'garage' ? 'garage' : 'menu');
    }

    const spec = getVehicleById(selectedVehicleId);
    const custom = profile.customizations[spec.id];
    showroomCtrlRef.current.setVehicle(spec, custom, profile.number);
  }, [screen, selectedVehicleId, profile, settings.graphicsQuality]);

  useEffect(() => {
    const unlockAudio = () => {
      soundRef.current?.init();
    };
    window.addEventListener('pointerdown', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
      showroomCtrlRef.current?.dispose();
      soundRef.current?.dispose();
    };
  }, []);

  const handleUpdateProfile = (next: DriverProfile) => {
    setProfile(next);
    saveProfile(next);
  };

  const handleUpdateSettings = (next: GameSettings) => {
    setSettings(next);
    saveSettings(next);
    soundRef.current?.applySettings(next);
  };

  const handleUnlockVehicle = (vehicleId: string, price: number) => {
    if (profile.credits < price || profile.unlockedVehicles.includes(vehicleId)) return;
    const next: DriverProfile = {
      ...profile,
      credits: profile.credits - price,
      unlockedVehicles: [...profile.unlockedVehicles, vehicleId],
    };
    handleUpdateProfile(next);
    setSelectedVehicleId(vehicleId);
  };

  const handleUpdateCustomization = (vehicleId: string, custom: VehicleCustomization) => {
    const next: DriverProfile = {
      ...profile,
      customizations: {
        ...profile.customizations,
        [vehicleId]: custom,
      },
    };
    handleUpdateProfile(next);
  };

  const handlePurchaseUpgrade = (
    vehicleId: string,
    category: keyof UpgradeLevels,
    cost: number
  ) => {
    const custom = profile.customizations[vehicleId];
    if (!custom || profile.credits < cost || custom.upgrades[category] >= 3) return;
    const next: DriverProfile = {
      ...profile,
      credits: profile.credits - cost,
      customizations: {
        ...profile.customizations,
        [vehicleId]: {
          ...custom,
          upgrades: {
            ...custom.upgrades,
            [category]: custom.upgrades[category] + 1,
          },
        },
      },
    };
    handleUpdateProfile(next);
  };

  const handleStartRace = (config: RaceConfig) => {
    soundRef.current?.init();
    setActiveRaceConfig(config);
    setScreen('race');
  };

  const handleQuickPlay = () => {
    const spec = getVehicleById(selectedVehicleId);
    handleStartRace({
      mode: spec.category === 'formula' ? 'grand-prix' : 'street-circuit',
      trackId: spec.category === 'formula' ? 'apex-circuit' : 'neon-metropolis',
      vehicleId: selectedVehicleId,
      difficulty: settings.defaultDifficulty,
      aiCount: settings.defaultAiCount,
      laps: 3,
    });
  };

  const handleRaceFinished = (summary: RaceFinishSummary) => {
    const { updated } = applyRaceResultToProfile(
      profile,
      {
        id: `race-${Date.now()}`,
        dateIso: new Date().toISOString(),
        mode: summary.config.mode,
        trackId: summary.config.trackId,
        vehicleId: summary.config.vehicleId,
        position: summary.playerPosition,
        totalRacers: summary.totalRacers,
        bestLapMs: summary.bestLapMs,
        totalTimeMs: summary.totalTimeMs,
        creditsEarned: summary.creditsEarned,
      },
      summary.xpEarned,
      summary.config.careerEventId
    );
    setProfile(updated);
  };

  const selectedSpec = getVehicleById(selectedVehicleId);
  const selectedCustom = profile.customizations[selectedSpec.id];
  const selectedStats = computeEffectiveStats(selectedSpec, selectedCustom.upgrades);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#06080f]">
      {/* 3D Showroom Canvas for Menu & Garage */}
      {screen !== 'race' && (
        <div ref={showroomMountRef} className="absolute inset-0 z-0" />
      )}

      {screen === 'menu' && (
        <MainMenu
          profile={profile}
          selectedVehicle={selectedSpec}
          effectiveStats={selectedStats}
          onQuickPlay={handleQuickPlay}
          onSelectModeFlow={(mode) => {
            setPresetMode(mode);
            setScreen('quick-race');
          }}
          onOpenCareer={() => setScreen('career')}
          onOpenGarage={() => setScreen('garage')}
          onOpenCollection={() => setScreen('car-collection')}
          onOpenSettings={() => setScreen('settings')}
          onOpenProfile={() => setScreen('profile')}
        />
      )}

      {(screen === 'quick-race' || screen === 'career' || screen === 'car-collection') && (
        <RaceSetupScreen
          modeTab={screen}
          initialMode={presetMode}
          selectedVehicleId={selectedVehicleId}
          defaultDifficulty={settings.defaultDifficulty}
          defaultAiCount={settings.defaultAiCount}
          profile={profile}
          onSelectVehicle={(id) => setSelectedVehicleId(id)}
          onUnlockVehicle={handleUnlockVehicle}
          onStartRace={handleStartRace}
          onBack={() => setScreen('menu')}
        />
      )}

      {screen === 'garage' && (
        <GarageScreen
          profile={profile}
          selectedVehicleId={selectedVehicleId}
          onSelectVehicle={(id) => setSelectedVehicleId(id)}
          onUpdateCustomization={handleUpdateCustomization}
          onPurchaseUpgrade={handlePurchaseUpgrade}
          onBack={() => setScreen('menu')}
        />
      )}

      {screen === 'profile' && (
        <DriverProfileScreen
          profile={profile}
          onUpdateDriverInfo={(name, number) =>
            handleUpdateProfile({ ...profile, name: name || 'DRIVER', number })
          }
          onResetSave={() => {
            const fresh = createDefaultProfile();
            handleUpdateProfile(fresh);
            setSelectedVehicleId('kurogane-gt8');
          }}
          onBack={() => setScreen('menu')}
        />
      )}

      {screen === 'settings' && (
        <SettingsScreen
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onBack={() => setScreen('menu')}
        />
      )}

      {screen === 'race' && activeRaceConfig && (
        <RaceScreen
          config={activeRaceConfig}
          profile={profile}
          settings={settings}
          sound={soundRef.current}
          onUpdateSettings={handleUpdateSettings}
          onRaceFinished={handleRaceFinished}
          onExitToMenu={() => setScreen('menu')}
          onOpenGarage={() => setScreen('garage')}
        />
      )}
    </main>
  );
}
