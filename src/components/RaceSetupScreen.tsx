import { ArrowLeft, Check, Flag, Lock, Play, Trophy } from 'lucide-react';
import { useState } from 'react';
import { CAREER_EVENTS, TRACKS } from '../data/tracks';
import { computeEffectiveStats, getVehicleById, VEHICLES } from '../data/vehicles';
import {
  CareerEvent,
  Difficulty,
  DriverProfile,
  RaceConfig,
  RaceMode,
  TrackId,
} from '../types/game';
import { formatCredits, formatRaceTime } from '../utils/format';

interface RaceSetupScreenProps {
  modeTab: 'quick-race' | 'career' | 'car-collection';
  initialMode?: RaceMode;
  selectedVehicleId: string;
  defaultDifficulty: Difficulty;
  defaultAiCount: number;
  profile: DriverProfile;
  onSelectVehicle: (vehicleId: string) => void;
  onUnlockVehicle: (vehicleId: string, price: number) => void;
  onStartRace: (config: RaceConfig) => void;
  onBack: () => void;
}

const MODE_OPTIONS: Array<{ id: RaceMode; label: string; desc: string }> = [
  { id: 'street-circuit', label: 'Street Circuit', desc: 'Multi-lap neon street battle' },
  { id: 'grand-prix', label: 'Formula Grand Prix', desc: 'Open-wheel GP with pit strategy' },
  { id: 'street-sprint', label: 'Street Sprint', desc: 'One-lap high-speed point sprint' },
  { id: 'elimination', label: 'Elimination', desc: 'Last car eliminated every 20s' },
  { id: 'checkpoint', label: 'Checkpoint Rush', desc: 'Beat the timer gate by gate' },
  { id: 'time-trial', label: 'Time Trial', desc: 'Solo lap record attack' },
];

const DIFFICULTIES: Array<{ id: Difficulty; label: string }> = [
  { id: 'beginner', label: 'Beginner' },
  { id: 'amateur', label: 'Amateur' },
  { id: 'professional', label: 'Professional' },
  { id: 'elite', label: 'Elite' },
];

export function RaceSetupScreen({
  modeTab,
  initialMode,
  selectedVehicleId,
  defaultDifficulty,
  defaultAiCount,
  profile,
  onSelectVehicle,
  onUnlockVehicle,
  onStartRace,
  onBack,
}: RaceSetupScreenProps) {
  const [raceMode, setRaceMode] = useState<RaceMode>(initialMode ?? 'street-circuit');
  const [trackId, setTrackId] = useState<TrackId>(
    initialMode === 'grand-prix' ? 'apex-circuit' : 'neon-metropolis'
  );
  const [difficulty, setDifficulty] = useState<Difficulty>(defaultDifficulty);
  const [aiCount, setAiCount] = useState<number>(defaultAiCount);
  const [laps, setLaps] = useState<number>(3);

  const activeVehicle = getVehicleById(selectedVehicleId);
  const activeCustom = profile.customizations[activeVehicle.id];
  const activeStats = computeEffectiveStats(activeVehicle, activeCustom.upgrades);

  const handleModeChange = (m: RaceMode) => {
    setRaceMode(m);
    if (m === 'grand-prix') {
      setTrackId('apex-circuit');
      if (profile.unlockedVehicles.includes('apex-v09')) {
        onSelectVehicle('apex-v09');
      }
    } else if (m === 'street-circuit' || m === 'street-sprint') {
      setTrackId('neon-metropolis');
    }
  };

  const handleStartCareerEvent = (ev: CareerEvent) => {
    let vId = selectedVehicleId;
    if (ev.requiredCategory === 'formula') {
      vId = 'apex-v09';
      onSelectVehicle(vId);
    }
    onStartRace({
      mode: ev.mode,
      trackId: ev.trackId,
      vehicleId: vId,
      difficulty: ev.difficulty,
      aiCount: ev.aiCount,
      laps: ev.laps,
      careerEventId: ev.id,
    });
  };

  return (
    <div className="relative z-10 w-full h-full flex flex-col bg-[#070910]/92 p-5 sm:p-8 overflow-hidden">
      {/* Header */}
      <header className="flex items-center justify-between gap-4 pb-5 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-4">
          <button
            onClick={onBack}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#0f1422] border border-white/10 hover:border-white/30 text-sm text-slate-200 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Menu
          </button>
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white tracking-wide">
              {modeTab === 'career'
                ? 'CAREER CHAMPIONSHIP'
                : modeTab === 'car-collection'
                ? 'CAR COLLECTION'
                : 'RACE SETUP'}
            </h2>
            <p className="text-xs text-slate-400">
              {modeTab === 'career'
                ? 'Progress through Street and Formula tiers to earn credits and reputation.'
                : modeTab === 'car-collection'
                ? 'Unlock and select machines from five motorsport classes.'
                : 'Configure mode, circuit, opponents, and difficulty.'}
            </p>
          </div>
        </div>
        <div className="font-telemetry text-sm font-bold text-amber-400">
          {formatCredits(profile.credits)}
        </div>
      </header>

      {/* Body */}
      <div className="flex-1 overflow-y-auto custom-scroll py-5">
        {modeTab === 'career' && (
          <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-4">
            {CAREER_EVENTS.map((ev) => {
              const completed = profile.completedCareerEvents.includes(ev.id);
              const track = TRACKS.find((t) => t.id === ev.trackId)!;
              return (
                <div
                  key={ev.id}
                  className="p-5 rounded-xl bg-[#0d1220] border border-white/10 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-xs font-semibold text-blue-400">
                        Tier {ev.tier} · {ev.mode.replace('-', ' ').toUpperCase()}
                      </span>
                      {completed && (
                        <span className="flex items-center gap-1 text-xs font-semibold text-emerald-400">
                          <Check className="w-3.5 h-3.5" />
                          Cleared
                        </span>
                      )}
                    </div>
                    <h3 className="font-display text-lg font-bold text-white">{ev.title}</h3>
                    <p className="text-xs text-slate-400 mt-1">{ev.subtitle}</p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10">
                    <div className="text-xs text-slate-300 font-telemetry">
                      {track.name} · {ev.laps} Laps · {ev.difficulty}
                    </div>
                    <button
                      onClick={() => handleStartCareerEvent(ev)}
                      className="flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white cursor-pointer whitespace-nowrap"
                    >
                      <Trophy className="w-3.5 h-3.5" />
                      Race (+{formatCredits(ev.rewardCredits)})
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {modeTab === 'car-collection' && (
          <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {VEHICLES.map((v) => {
              const unlocked = profile.unlockedVehicles.includes(v.id);
              const selected = selectedVehicleId === v.id;
              const stats = computeEffectiveStats(v, profile.customizations[v.id].upgrades);
              return (
                <div
                  key={v.id}
                  className={`p-5 rounded-xl border transition-colors flex flex-col justify-between gap-4 ${
                    selected
                      ? 'bg-[#111930] border-blue-500'
                      : 'bg-[#0d1220] border-white/10'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-1">
                      <span>{v.manufacturer}</span>
                      <span>{v.categoryLabel}</span>
                    </div>
                    <h3 className="font-display text-xl font-bold text-white">{v.name}</h3>
                    <p className="text-xs text-slate-400 mt-2 leading-relaxed">{v.description}</p>

                    <div className="mt-4 space-y-2">
                      {(
                        [
                          ['Top Speed', stats.topSpeed],
                          ['Acceleration', stats.acceleration],
                          ['Handling', stats.handling],
                          ['Grip', stats.grip],
                        ] as const
                      ).map(([label, val]) => (
                        <div key={label} className="flex items-center gap-3 text-xs">
                          <span className="w-24 text-slate-400">{label}</span>
                          <div className="flex-1 h-1.5 rounded bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-blue-500"
                              style={{ width: `${val}%` }}
                            />
                          </div>
                          <span className="w-7 text-right font-telemetry text-white">{val}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-white/10 flex items-center justify-between">
                    {unlocked ? (
                      <button
                        onClick={() => onSelectVehicle(v.id)}
                        className={`w-full py-2.5 rounded-lg text-xs font-bold cursor-pointer ${
                          selected
                            ? 'bg-emerald-600 text-white'
                            : 'bg-blue-600 hover:bg-blue-500 text-white'
                        }`}
                      >
                        {selected ? 'SELECTED MACHINE' : 'SELECT VEHICLE'}
                      </button>
                    ) : (
                      <button
                        onClick={() => onUnlockVehicle(v.id, v.price)}
                        disabled={profile.credits < v.price}
                        className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-lg text-xs font-bold cursor-pointer ${
                          profile.credits >= v.price
                            ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                            : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        <Lock className="w-3.5 h-3.5" />
                        UNLOCK ({formatCredits(v.price)})
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {modeTab === 'quick-race' && (
          <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Mode & Rules */}
            <div className="lg:col-span-5 space-y-5">
              <div>
                <h3 className="text-xs font-semibold text-slate-400 mb-2.5">EVENT DISCIPLINE</h3>
                <div className="grid grid-cols-2 gap-2">
                  {MODE_OPTIONS.map((m) => (
                    <button
                      key={m.id}
                      onClick={() => handleModeChange(m.id)}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        raceMode === m.id
                          ? 'bg-blue-600/20 border-blue-500 text-white'
                          : 'bg-[#0d1220] border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <div className="font-display text-sm font-bold">{m.label}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{m.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-400 mb-2.5">ACTIVE VEHICLE</h3>
                <div className="p-4 rounded-xl bg-[#0d1220] border border-white/10 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-display text-base font-bold text-white">
                        {activeVehicle.name}
                      </div>
                      <div className="text-xs text-slate-400">
                        {activeVehicle.categoryLabel} · {activeStats.weightKg} kg
                      </div>
                    </div>
                    <select
                      value={selectedVehicleId}
                      onChange={(e) => onSelectVehicle(e.target.value)}
                      className="px-3 py-1.5 rounded-lg bg-[#161e33] border border-white/15 text-xs text-white"
                    >
                      {VEHICLES.filter((v) => profile.unlockedVehicles.includes(v.id)).map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <h3 className="text-xs font-semibold text-slate-400 mb-2">AI DIFFICULTY</h3>
                  <div className="grid grid-cols-2 gap-1.5">
                    {DIFFICULTIES.map((d) => (
                      <button
                        key={d.id}
                        onClick={() => setDifficulty(d.id)}
                        className={`py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                          difficulty === d.id
                            ? 'bg-blue-600 border-blue-500 text-white'
                            : 'bg-[#0d1220] border-white/10 text-slate-300'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  {raceMode !== 'time-trial' && (
                    <div>
                      <div className="flex justify-between text-xs text-slate-400 mb-1">
                        <span>OPPONENTS</span>
                        <span className="font-telemetry text-white">{aiCount}</span>
                      </div>
                      <input
                        type="range"
                        min={3}
                        max={9}
                        value={aiCount}
                        onChange={(e) => setAiCount(Number(e.target.value))}
                        className="w-full accent-blue-500"
                      />
                    </div>
                  )}

                  {raceMode !== 'street-sprint' && (
                    <div>
                      <div className="flex justify-between text-xs text-slate-400 mb-1">
                        <span>RACE LAPS</span>
                        <span className="font-telemetry text-white">{laps}</span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={6}
                        value={laps}
                        onChange={(e) => setLaps(Number(e.target.value))}
                        className="w-full accent-blue-500"
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Right: Track Selection */}
            <div className="lg:col-span-7 flex flex-col gap-3">
              <h3 className="text-xs font-semibold text-slate-400">CIRCUIT &amp; ENVIRONMENT</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {TRACKS.map((t) => {
                  const selected = trackId === t.id;
                  const best = profile.bestLapsByTrack[t.id];
                  return (
                    <button
                      key={t.id}
                      onClick={() => setTrackId(t.id)}
                      className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                        selected
                          ? 'bg-[#111930] border-blue-500'
                          : 'bg-[#0d1220] border-white/10 hover:border-white/25'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                          <span>{t.location}</span>
                          <span>{t.lengthLabel}</span>
                        </div>
                        <div className="font-display text-base font-bold text-white flex items-center gap-2">
                          <Flag className="w-3.5 h-3.5" style={{ color: t.accentColor }} />
                          {t.name}
                        </div>
                        <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{t.tagline}</p>
                      </div>
                      <div className="flex items-center justify-between text-[11px] pt-2 border-t border-white/10 text-slate-400 font-telemetry">
                        <span>{t.difficultyRating}</span>
                        <span>Best: {formatRaceTime(best)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="pt-2">
                <button
                  onClick={() =>
                    onStartRace({
                      mode: raceMode,
                      trackId,
                      vehicleId: selectedVehicleId,
                      difficulty,
                      aiCount,
                      laps: raceMode === 'street-sprint' ? 1 : laps,
                    })
                  }
                  className="w-full flex items-center justify-center gap-3 py-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-display text-lg font-bold tracking-wider shadow-lg shadow-blue-600/25 cursor-pointer"
                >
                  <Play className="w-5 h-5 fill-current" />
                  START RACE
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
