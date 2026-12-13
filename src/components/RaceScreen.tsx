import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Flag,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Smartphone,
  Trophy,
  Wrench,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { SoundEngine } from '../audio/SoundEngine';
import { getTrackById } from '../data/tracks';
import { getVehicleById } from '../data/vehicles';
import { RaceEngine } from '../engine/RaceEngine';
import {
  DriverProfile,
  GameSettings,
  HudTelemetry,
  RaceConfig,
  RaceFinishSummary,
  RacerStanding,
} from '../types/game';
import { formatCredits, formatOrdinal, formatRaceTime } from '../utils/format';
import { MinimapCanvas } from './MinimapCanvas';
import { SettingsScreen } from './ProfileAndSettings';
import { TachometerCanvas } from './TachometerCanvas';

interface RaceScreenProps {
  config: RaceConfig;
  profile: DriverProfile;
  settings: GameSettings;
  sound: SoundEngine;
  onUpdateSettings: (s: GameSettings) => void;
  onRaceFinished: (summary: RaceFinishSummary) => void;
  onExitToMenu: () => void;
  onOpenGarage: () => void;
}

export function RaceScreen({
  config,
  profile,
  settings,
  sound,
  onUpdateSettings,
  onRaceFinished,
  onExitToMenu,
  onOpenGarage,
}: RaceScreenProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RaceEngine | null>(null);
  type TouchKey = 'throttle' | 'brake' | 'left' | 'right' | 'handbrake' | 'boost';
  const activePointersRef = useRef<Map<number, TouchKey>>(new Map());
  const [activeTouchKeys, setActiveTouchKeys] = useState<Record<TouchKey, boolean>>({
    throttle: false,
    brake: false,
    left: false,
    right: false,
    handbrake: false,
    boost: false,
  });
  const [raceRunId, setRaceRunId] = useState(0);
  const [telemetry, setTelemetry] = useState<HudTelemetry | null>(null);
  const [paused, setPaused] = useState(false);
  const [showSettingsInPause, setShowSettingsInPause] = useState(false);
  const [finishSummary, setFinishSummary] = useState<RaceFinishSummary | null>(null);
  const [showTouchControls, setShowTouchControls] = useState(() =>
    typeof window !== 'undefined' ? 'ontouchstart' in window || window.innerWidth < 900 : false
  );
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);

  const trackSpec = getTrackById(config.trackId);
  const vehicleSpec = getVehicleById(config.vehicleId);

  useEffect(() => {
    const checkOrientation = () => {
      setIsPortraitMobile(window.innerWidth < 640 && window.innerHeight > window.innerWidth);
    };
    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    return () => window.removeEventListener('resize', checkOrientation);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    sound.init();
    setPaused(false);
    setShowSettingsInPause(false);
    setFinishSummary(null);

    const engine = new RaceEngine({
      container,
      config,
      profile,
      settings,
      sound,
      onTelemetry: (t) => setTelemetry(t),
      onPauseToggle: () => {
        setPaused((prev) => {
          const next = !prev;
          engine.setPaused(next);
          if (!next) setShowSettingsInPause(false);
          return next;
        });
      },
      onFinish: (standings: RacerStanding[], eliminated: boolean, totalTimeMs: number) => {
        const player = standings.find((s) => s.isPlayer);
        const pos = player?.position ?? standings.length;
        const baseReward =
          config.mode === 'time-trial'
            ? 2500
            : Math.max(1500, Math.round((standings.length - pos + 1) * 2400 + (pos === 1 ? 4500 : 0)));
        const diffBonus =
          config.difficulty === 'elite'
            ? 1.5
            : config.difficulty === 'professional'
            ? 1.25
            : config.difficulty === 'amateur'
            ? 1.1
            : 1.0;
        const creditsEarned = eliminated ? 1200 : Math.round(baseReward * diffBonus);
        const xpEarned = eliminated ? 80 : Math.round((standings.length - pos + 2) * 90 * diffBonus);

        const prevBest = profile.bestLapsByTrack[config.trackId];
        const bestLap = player?.bestLapMs ?? null;
        const isNewTrackRecord = bestLap !== null && (!prevBest || bestLap < prevBest);

        const summary: RaceFinishSummary = {
          config,
          playerPosition: pos,
          totalRacers: standings.length,
          totalTimeMs,
          bestLapMs: bestLap,
          creditsEarned,
          xpEarned,
          standings,
          isNewTrackRecord,
          eliminated,
        };
        setFinishSummary(summary);
        onRaceFinished(summary);
      },
    });

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raceRunId, config]);

  useEffect(() => {
    engineRef.current?.updateSettings(settings);
  }, [settings]);

  const syncTouchMapToEngine = () => {
    const next: Record<TouchKey, boolean> = {
      throttle: false,
      brake: false,
      left: false,
      right: false,
      handbrake: false,
      boost: false,
    };
    activePointersRef.current.forEach((k) => {
      next[k] = true;
    });
    if (engineRef.current) {
      engineRef.current.touchInput = { ...next };
    }
    setActiveTouchKeys(next);
  };

  useEffect(() => {
    if (paused || finishSummary) {
      activePointersRef.current.clear();
      syncTouchMapToEngine();
    }
  }, [paused, finishSummary]);

  const handleTogglePause = () => {
    const next = !paused;
    setPaused(next);
    setShowSettingsInPause(false);
    engineRef.current?.setPaused(next);
  };

  const handleRestart = () => {
    activePointersRef.current.clear();
    syncTouchMapToEngine();
    setRaceRunId((n) => n + 1);
  };

  const bindTouchHold = (key: TouchKey) => ({
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unsupported
      }
      sound.init();
      activePointersRef.current.set(e.pointerId, key);
      syncTouchMapToEngine();
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
      e.preventDefault();
      activePointersRef.current.delete(e.pointerId);
      syncTouchMapToEngine();
    },
    onPointerCancel: (e: React.PointerEvent<HTMLElement>) => {
      activePointersRef.current.delete(e.pointerId);
      syncTouchMapToEngine();
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  const speedFactor = telemetry ? Math.max(0, (telemetry.speedKmh - 165) / 180) : 0;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#05070d]">
      {/* Isolated 3D WebGL Canvas Mount */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Subtle High-Speed Vignette / Radial Motion Streaks */}
      {telemetry && (speedFactor > 0.05 || telemetry.isBoosting) && (
        <div
          className="pointer-events-none absolute inset-0 transition-opacity duration-150"
          style={{
            opacity: telemetry.isBoosting ? 0.55 : speedFactor * 0.38,
            background:
              'radial-gradient(circle at center, transparent 52%, rgba(56, 189, 248, 0.25) 85%, rgba(59, 130, 246, 0.42) 100%)',
          }}
        />
      )}

      {/* Cockpit F1 / GT Steering Visor Overlay */}
      {telemetry && telemetry.cameraMode === 'cockpit' && !finishSummary && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center z-0">
          <div className="w-72 h-24 rounded-t-3xl bg-[#090d16]/90 border-t-2 border-x-2 border-white/15 flex flex-col items-center justify-center gap-1 shadow-2xl">
            <div className="flex items-center gap-1.5">
              {Array.from({ length: 10 }).map((_, idx) => {
                const active = telemetry.rpm / telemetry.maxRpm > idx / 10;
                const col =
                  idx >= 8 ? 'bg-red-500' : idx >= 5 ? 'bg-blue-400' : 'bg-emerald-400';
                return (
                  <div
                    key={idx}
                    className={`w-3.5 h-1.5 rounded-sm ${active ? col : 'bg-slate-800'}`}
                  />
                );
              })}
            </div>
            <div className="font-telemetry text-lg font-bold text-white tracking-wider">
              {telemetry.speedKmh} KM/H · G{telemetry.gear === -1 ? 'R' : telemetry.gear}
            </div>
          </div>
        </div>
      )}

      {/* Portrait Mobile Orientation Recommendation */}
      {isPortraitMobile && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0c101b]/95 border border-blue-500/40 text-[11px] text-blue-200 whitespace-nowrap">
          <Smartphone className="w-3.5 h-3.5" />
          Rotate to landscape for widest track view
        </div>
      )}

      {/* Live Racing HUD */}
      {telemetry && !finishSummary && (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-3 sm:p-5">
          {/* Top HUD Row */}
          <div className="flex items-start justify-between gap-3">
            {/* Top-Left: Position, Lap, Timers */}
            <div className="flex flex-wrap items-center gap-2.5">
              {config.mode !== 'time-trial' && (
                <div className="px-3.5 py-2 rounded-xl bg-[#070a12]/88 border border-white/12">
                  <div className="text-[10px] text-slate-400 font-semibold">POS</div>
                  <div className="font-display text-2xl sm:text-3xl font-bold text-white leading-none">
                    {telemetry.position}
                    <span className="text-sm text-slate-400">/{telemetry.totalRacers}</span>
                  </div>
                </div>
              )}

              <div className="px-3.5 py-2 rounded-xl bg-[#070a12]/88 border border-white/12">
                <div className="text-[10px] text-slate-400 font-semibold">
                  {config.mode === 'street-sprint' ? 'STAGE' : 'LAP'}
                </div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-white leading-none">
                  {telemetry.lap}
                  <span className="text-sm text-slate-400">/{telemetry.totalLaps}</span>
                </div>
              </div>

              <div className="px-3.5 py-2 rounded-xl bg-[#070a12]/88 border border-white/12 font-telemetry text-xs space-y-0.5">
                <div className="flex justify-between gap-4">
                  <span className="text-slate-400">LAP</span>
                  <span className="text-white font-bold">{formatRaceTime(telemetry.currentLapMs)}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-400">BEST</span>
                  <span className="text-blue-400 font-bold">{formatRaceTime(telemetry.bestLapMs)}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-400">S{telemetry.sectorIndex}</span>
                  <span className="text-slate-300">{formatRaceTime(telemetry.currentSectorMs)}</span>
                </div>
              </div>

              {telemetry.eliminationTimerMs !== null && (
                <div className="px-3.5 py-2 rounded-xl bg-red-950/90 border border-red-500/40 font-telemetry">
                  <div className="text-[10px] text-red-300">ELIMINATION IN</div>
                  <div className="text-lg font-bold text-white">
                    {(telemetry.eliminationTimerMs / 1000).toFixed(1)}s
                  </div>
                </div>
              )}

              {telemetry.checkpointTimerMs !== null && (
                <div className="px-3.5 py-2 rounded-xl bg-amber-950/90 border border-amber-500/40 font-telemetry">
                  <div className="text-[10px] text-amber-300">
                    GATE {telemetry.checkpointsPassed}/{telemetry.totalCheckpoints}
                  </div>
                  <div className="text-lg font-bold text-white">
                    {(telemetry.checkpointTimerMs / 1000).toFixed(1)}s
                  </div>
                </div>
              )}
            </div>

            {/* Top-Right: Minimap + Action Buttons */}
            <div className="flex items-start gap-2.5">
              <div className="hidden sm:block">
                <MinimapCanvas points={telemetry.minimapPoints} racers={telemetry.racerDots} />
              </div>

              <div className="flex items-center gap-1.5 pointer-events-auto">
                <button
                  tabIndex={-1}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => engineRef.current?.cycleCamera()}
                  title={`Camera: ${telemetry.cameraMode} (C)`}
                  className="p-2 rounded-lg bg-[#070a12]/80 border border-white/15 hover:border-blue-400 text-slate-200 hover:text-white cursor-pointer transition-colors"
                >
                  <Camera className="w-4 h-4" />
                </button>
                <button
                  tabIndex={-1}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => engineRef.current?.resetPlayerCar()}
                  title="Recover Vehicle (R)"
                  className="p-2 rounded-lg bg-[#070a12]/80 border border-white/15 hover:border-amber-400 text-slate-200 hover:text-white cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  tabIndex={-1}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setShowTouchControls((v) => !v)}
                  title="Toggle On-Screen Controls"
                  className={`px-2.5 py-2 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                    showTouchControls
                      ? 'bg-blue-600/90 border-blue-400 text-white'
                      : 'bg-[#070a12]/80 border-white/15 text-slate-300 hover:text-white'
                  }`}
                >
                  PAD
                </button>
                <button
                  tabIndex={-1}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleTogglePause}
                  aria-label="Pause"
                  className="p-2 rounded-lg bg-[#070a12]/80 border border-white/15 hover:border-white/40 text-slate-200 hover:text-white cursor-pointer transition-colors"
                >
                  <Pause className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Center Alerts: Countdown Lights, Wrong Way, Drift, Pit Stop */}
          <div className="flex flex-col items-center justify-center gap-3 my-auto">
            {telemetry.phase === 'countdown' && (
              <div className="px-8 py-5 rounded-2xl bg-[#070a12]/92 border border-white/15 text-center">
                <div className="text-xs text-slate-400 font-semibold mb-1">
                  {trackSpec.name} · {vehicleSpec.name}
                </div>
                <div className="font-display text-6xl font-bold text-red-500">
                  {telemetry.countdownValue > 0 ? telemetry.countdownValue : 'GO!'}
                </div>
              </div>
            )}

            {telemetry.wrongWay && (
              <div className="px-5 py-2 rounded-xl bg-red-600/95 text-white font-display text-lg font-bold tracking-wider">
                WRONG WAY — PRESS R TO RECOVER
              </div>
            )}

            {telemetry.inPitZone && config.mode === 'grand-prix' && (
              <div className="px-5 py-2.5 rounded-xl bg-cyan-950/95 border border-cyan-400 text-center">
                <div className="text-xs font-bold text-cyan-200">
                  PIT LANE SERVICE — TIRES &amp; ERS RECHARGING
                </div>
                <div className="w-48 h-2 bg-slate-800 rounded mt-1.5 overflow-hidden">
                  <div
                    className="h-full bg-cyan-400"
                    style={{ width: `${Math.round(telemetry.pitStopProgress * 100)}%` }}
                  />
                </div>
              </div>
            )}

            {telemetry.isDrifting && (
              <div className="px-4 py-1 rounded-lg bg-purple-950/85 border border-purple-400/50 font-display text-sm font-bold text-purple-200">
                DRIFTING · {telemetry.driftScore} PTS
              </div>
            )}
          </div>

          {/* Bottom HUD Row */}
          <div className="flex items-end justify-between gap-4">
            {/* Bottom-Left: Opponent Gap Standings or Touch Steering */}
            {showTouchControls ? (
              <div className="flex items-center gap-2.5 pointer-events-auto touch-none select-none">
                <button
                  type="button"
                  tabIndex={-1}
                  {...bindTouchHold('left')}
                  aria-label="Steer Left"
                  className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border flex items-center justify-center text-white touch-none select-none transition-colors ${
                    activeTouchKeys.left
                      ? 'bg-blue-600/90 border-blue-300'
                      : 'bg-[#070b14]/75 border-white/20'
                  }`}
                >
                  <ChevronLeft className="w-9 h-9 pointer-events-none" />
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  {...bindTouchHold('right')}
                  aria-label="Steer Right"
                  className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border flex items-center justify-center text-white touch-none select-none transition-colors ${
                    activeTouchKeys.right
                      ? 'bg-blue-600/90 border-blue-300'
                      : 'bg-[#070b14]/75 border-white/20'
                  }`}
                >
                  <ChevronRight className="w-9 h-9 pointer-events-none" />
                </button>
              </div>
            ) : (
              <div className="hidden md:flex flex-col gap-1.5 p-3 rounded-xl bg-[#070a12]/82 border border-white/10 min-w-[210px]">
                <div className="flex items-center justify-between text-[10px] text-slate-400 font-semibold">
                  <span>RACE ORDER</span>
                  <span>{telemetry.cameraMode.toUpperCase()} CAM</span>
                </div>
                {telemetry.standings.slice(0, 5).map((r) => (
                  <div
                    key={r.id}
                    className={`flex items-center justify-between text-xs font-telemetry ${
                      r.isPlayer ? 'text-blue-400 font-bold' : 'text-slate-300'
                    }`}
                  >
                    <span className="truncate max-w-[130px]">
                      {r.position}. {r.name}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {r.eliminated ? 'OUT' : r.position === 1 ? 'LEAD' : `+${r.gapSeconds.toFixed(1)}s`}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Center Bottom: Boost & Grand Prix Tire Wear Bar */}
            <div className="flex flex-col items-center gap-1.5 mb-1">
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#070a12]/84 border border-white/10">
                <Zap className="w-3.5 h-3.5 text-cyan-400" />
                <div className="w-28 sm:w-40 h-2 rounded bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-75 ${
                      telemetry.isBoosting ? 'bg-purple-400' : 'bg-cyan-400'
                    }`}
                    style={{ width: `${telemetry.boost}%` }}
                  />
                </div>
                <span className="font-telemetry text-[11px] text-white w-8 text-right">
                  {telemetry.boost}%
                </span>
              </div>

              {config.mode === 'grand-prix' && (
                <div className="text-[11px] font-telemetry px-2.5 py-0.5 rounded bg-[#070a12]/84 text-slate-300 border border-white/10">
                  TIRE GRIP {telemetry.tireWear}% · PIT RIGHT ON FINAL TURN
                </div>
              )}
            </div>

            {/* Bottom-Right: Custom HTML5 Canvas Tachometer + Touch Pedals */}
            <div className="flex items-end gap-3">
              {!showTouchControls && (
                <TachometerCanvas
                  speedKmh={telemetry.speedKmh}
                  rpm={telemetry.rpm}
                  maxRpm={telemetry.maxRpm}
                  gear={telemetry.gear}
                  boost={telemetry.boost}
                  isBoosting={telemetry.isBoosting}
                />
              )}

              {showTouchControls && (
                <div className="flex items-end gap-2 pointer-events-auto touch-none select-none">
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      tabIndex={-1}
                      {...bindTouchHold('boost')}
                      className={`px-3.5 py-2.5 rounded-xl border text-[11px] font-bold text-white touch-none select-none transition-colors ${
                        activeTouchKeys.boost
                          ? 'bg-purple-500 border-purple-200'
                          : 'bg-purple-900/75 border-purple-400/40'
                      }`}
                    >
                      BOOST
                    </button>
                    <button
                      type="button"
                      tabIndex={-1}
                      {...bindTouchHold('handbrake')}
                      className={`px-3.5 py-2.5 rounded-xl border text-[11px] font-bold text-white touch-none select-none transition-colors ${
                        activeTouchKeys.handbrake
                          ? 'bg-amber-500 border-amber-200'
                          : 'bg-amber-900/75 border-amber-400/40'
                      }`}
                    >
                      DRIFT
                    </button>
                  </div>
                  <button
                    type="button"
                    tabIndex={-1}
                    {...bindTouchHold('brake')}
                    className={`w-16 h-20 rounded-2xl border text-xs font-bold text-white touch-none select-none transition-colors ${
                      activeTouchKeys.brake
                        ? 'bg-red-600 border-red-200'
                        : 'bg-red-950/75 border-red-400/40'
                    }`}
                  >
                    BRAKE
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    {...bindTouchHold('throttle')}
                    className={`w-16 h-24 rounded-2xl border text-xs font-bold text-white touch-none select-none transition-colors ${
                      activeTouchKeys.throttle
                        ? 'bg-emerald-500 border-emerald-200'
                        : 'bg-emerald-900/75 border-emerald-400/40'
                    }`}
                  >
                    GAS
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Pause Menu Overlay */}
      {paused && !finishSummary && (
        <div className="absolute inset-0 z-30 bg-[#050811]/92 flex items-center justify-center p-4">
          {showSettingsInPause ? (
            <div className="w-full h-full max-w-4xl max-h-[90vh] rounded-2xl overflow-hidden border border-white/15">
              <SettingsScreen
                settings={settings}
                onUpdateSettings={onUpdateSettings}
                onBack={() => setShowSettingsInPause(false)}
              />
            </div>
          ) : (
            <div className="w-full max-w-sm rounded-2xl bg-[#0d1220] border border-white/15 p-6 space-y-3">
              <h2 className="font-display text-2xl font-bold text-white text-center mb-4">
                RACE PAUSED
              </h2>
              <button
                onClick={handleTogglePause}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Resume Race
              </button>
              <button
                onClick={handleRestart}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-[#161e33] hover:bg-[#1e2944] text-white font-semibold text-sm cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Restart Race
              </button>
              <button
                onClick={() => setShowSettingsInPause(true)}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-[#161e33] hover:bg-[#1e2944] text-white font-semibold text-sm cursor-pointer"
              >
                <Settings className="w-4 h-4" />
                Settings
              </button>
              <button
                onClick={onExitToMenu}
                className="w-full py-3 rounded-xl bg-red-950/70 hover:bg-red-900 text-red-200 font-semibold text-sm cursor-pointer"
              >
                Quit to Main Menu
              </button>
            </div>
          )}
        </div>
      )}

      {/* Podium & Race Results Overlay */}
      {finishSummary && (
        <div className="absolute inset-0 z-30 bg-[#050811]/94 flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
          <div className="w-full max-w-3xl rounded-2xl bg-[#0d1220] border border-white/15 p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <div className="text-xs font-semibold text-blue-400">
                  {trackSpec.name} · {config.mode.replace('-', ' ').toUpperCase()}
                </div>
                <h2 className="font-display text-3xl sm:text-4xl font-bold text-white mt-1">
                  {finishSummary.eliminated
                    ? 'ELIMINATED'
                    : finishSummary.playerPosition === 1
                    ? 'VICTORY — 1ST PLACE'
                    : `FINISHED ${formatOrdinal(finishSummary.playerPosition)}`}
                </h2>
              </div>

              <div className="text-right">
                <div className="text-xs text-slate-400">REWARDS EARNED</div>
                <div className="font-display text-2xl font-bold text-amber-400">
                  +{formatCredits(finishSummary.creditsEarned)}
                </div>
                <div className="text-xs font-telemetry text-emerald-400">
                  +{finishSummary.xpEarned} XP
                  {finishSummary.isNewTrackRecord ? ' · NEW TRACK RECORD!' : ''}
                </div>
              </div>
            </div>

            {/* Top 3 Podium Strip */}
            {finishSummary.standings.length >= 2 && (
              <div className="grid grid-cols-3 gap-3">
                {[1, 0, 2].map((idx) => {
                  const r = finishSummary.standings[idx];
                  if (!r) return <div key={idx} />;
                  return (
                    <div
                      key={r.id}
                      className={`p-3.5 rounded-xl border text-center ${
                        r.isPlayer
                          ? 'bg-blue-600/20 border-blue-500'
                          : 'bg-[#12192b] border-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-center gap-1.5 font-display text-lg font-bold text-amber-400">
                        <Trophy className="w-4 h-4" />
                        {formatOrdinal(r.position)}
                      </div>
                      <div className="text-sm font-bold text-white truncate mt-1">{r.name}</div>
                      <div className="text-[11px] font-telemetry text-slate-400 mt-0.5">
                        {r.position === 1
                          ? formatRaceTime(r.totalTimeMs)
                          : `+${r.gapSeconds.toFixed(2)}s`}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Full Standings Table */}
            <div className="max-h-52 overflow-y-auto custom-scroll space-y-1.5">
              {finishSummary.standings.map((r) => (
                <div
                  key={r.id}
                  className={`flex items-center justify-between px-4 py-2 rounded-lg text-xs ${
                    r.isPlayer ? 'bg-blue-600/25 border border-blue-500/40 text-white' : 'bg-[#12192b] text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="font-display font-bold w-8">{formatOrdinal(r.position)}</span>
                    <span className="font-semibold">{r.name}</span>
                  </div>
                  <div className="font-telemetry flex items-center gap-4">
                    <span>Best: {formatRaceTime(r.bestLapMs)}</span>
                    <span className="w-20 text-right">
                      {r.eliminated ? 'OUT' : formatRaceTime(r.totalTimeMs)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Action Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <button
                onClick={handleRestart}
                className="flex items-center justify-center gap-2 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm cursor-pointer"
              >
                <Flag className="w-4 h-4" />
                Race Again
              </button>
              <button
                onClick={onOpenGarage}
                className="flex items-center justify-center gap-2 py-3 rounded-xl bg-[#161e33] hover:bg-[#1f2946] text-white font-bold text-sm cursor-pointer"
              >
                <Wrench className="w-4 h-4" />
                Upgrade in Garage
              </button>
              <button
                onClick={onExitToMenu}
                className="py-3 rounded-xl bg-[#161e33] hover:bg-[#1f2946] text-slate-200 font-bold text-sm cursor-pointer"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
