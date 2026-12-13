import { ArrowLeft, RotateCcw, Trophy, User, Volume2 } from 'lucide-react';
import { TRACKS } from '../data/tracks';
import { getVehicleById } from '../data/vehicles';
import { CameraMode, Difficulty, DriverProfile, GameSettings } from '../types/game';
import { formatCredits, formatOrdinal, formatRaceTime } from '../utils/format';

interface DriverProfileModalProps {
  profile: DriverProfile;
  onUpdateDriverInfo: (name: string, number: number) => void;
  onResetSave: () => void;
  onBack: () => void;
}

export function DriverProfileScreen({
  profile,
  onUpdateDriverInfo,
  onResetSave,
  onBack,
}: DriverProfileModalProps) {
  return (
    <div className="relative z-10 w-full h-full flex flex-col bg-[#070910]/94 p-5 sm:p-8 overflow-hidden">
      <header className="flex items-center justify-between gap-4 pb-5 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-4">
          <button
            onClick={onBack}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#0f1422] border border-white/10 hover:border-white/30 text-sm text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Menu
          </button>
          <div>
            <h2 className="font-display text-2xl font-bold text-white">DRIVER PROFILE</h2>
            <p className="text-xs text-slate-400">Career statistics, track records, and race history</p>
          </div>
        </div>
        <button
          onClick={onResetSave}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-950/60 border border-red-500/30 hover:border-red-500 text-xs text-red-300 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Progress
        </button>
      </header>

      <div className="flex-1 overflow-y-auto custom-scroll py-6 max-w-5xl w-full mx-auto space-y-6">
        {/* Identity + KPI Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-5 rounded-xl bg-[#0d1220] border border-white/10 space-y-3">
            <div className="flex items-center gap-2 text-xs text-blue-400 font-semibold">
              <User className="w-4 h-4" />
              DRIVER LICENSE
            </div>
            <div className="space-y-2">
              <label className="block text-[11px] text-slate-400">Callsign</label>
              <input
                type="text"
                maxLength={16}
                value={profile.name}
                onChange={(e) => onUpdateDriverInfo(e.target.value.toUpperCase(), profile.number)}
                className="w-full px-3 py-2 rounded-lg bg-[#141b2e] border border-white/15 text-sm font-display font-bold text-white"
              />
            </div>
            <div className="flex items-center gap-3">
              <label className="text-[11px] text-slate-400">Car Number</label>
              <input
                type="number"
                min={1}
                max={99}
                value={profile.number}
                onChange={(e) =>
                  onUpdateDriverInfo(profile.name, Math.max(1, Math.min(99, Number(e.target.value) || 7)))
                }
                className="w-20 px-3 py-1.5 rounded-lg bg-[#141b2e] border border-white/15 text-sm font-telemetry text-white"
              />
            </div>
          </div>

          <div className="md:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              ['Driver Level', `LVL ${profile.level}`, `${profile.xp} XP`],
              ['Bankroll', formatCredits(profile.credits), `${profile.unlockedVehicles.length}/5 Cars`],
              ['Race Wins', String(profile.wins), `${profile.racesCompleted} Starts`],
              ['Podium Finishes', String(profile.podiums), `${profile.completedCareerEvents.length}/6 Career`],
            ].map(([label, val, sub]) => (
              <div
                key={label}
                className="p-4 rounded-xl bg-[#0d1220] border border-white/10 flex flex-col justify-between"
              >
                <div className="text-xs text-slate-400">{label}</div>
                <div className="font-display text-2xl font-bold text-white my-1">{val}</div>
                <div className="text-[11px] text-slate-500 font-telemetry">{sub}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Track Records */}
        <div className="p-5 rounded-xl bg-[#0d1220] border border-white/10">
          <div className="flex items-center gap-2 text-sm font-bold text-white mb-4">
            <Trophy className="w-4 h-4 text-amber-400" />
            PERSONAL TRACK RECORDS
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {TRACKS.map((t) => (
              <div key={t.id} className="p-3 rounded-lg bg-[#12192b] border border-white/5">
                <div className="text-xs font-semibold text-white truncate">{t.name}</div>
                <div className="font-telemetry text-base font-bold text-blue-400 mt-1">
                  {formatRaceTime(profile.bestLapsByTrack[t.id])}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Recent History */}
        <div className="p-5 rounded-xl bg-[#0d1220] border border-white/10">
          <div className="text-sm font-bold text-white mb-3">RECENT RACE RESULTS</div>
          {profile.raceHistory.length === 0 ? (
            <div className="text-xs text-slate-500 py-4">
              No completed events yet. Hit the track to build your racing record.
            </div>
          ) : (
            <div className="space-y-2">
              {profile.raceHistory.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-[#12192b] text-xs"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-display font-bold text-amber-400 w-10">
                      {formatOrdinal(r.position)}
                    </span>
                    <span className="font-semibold text-white">
                      {TRACKS.find((t) => t.id === r.trackId)?.name}
                    </span>
                    <span className="text-slate-400">
                      {getVehicleById(r.vehicleId).name} · {r.mode}
                    </span>
                  </div>
                  <div className="font-telemetry text-slate-300">
                    Best: {formatRaceTime(r.bestLapMs)} · +{formatCredits(r.creditsEarned)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface SettingsScreenProps {
  settings: GameSettings;
  onUpdateSettings: (s: GameSettings) => void;
  onBack: () => void;
}

export function SettingsScreen({ settings, onUpdateSettings, onBack }: SettingsScreenProps) {
  const patch = (p: Partial<GameSettings>) => onUpdateSettings({ ...settings, ...p });

  return (
    <div className="relative z-10 w-full h-full flex flex-col bg-[#070910]/94 p-5 sm:p-8 overflow-hidden">
      <header className="flex items-center justify-between gap-4 pb-5 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-4">
          <button
            onClick={onBack}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#0f1422] border border-white/10 hover:border-white/30 text-sm text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <div>
            <h2 className="font-display text-2xl font-bold text-white">GAME SETTINGS</h2>
            <p className="text-xs text-slate-400">Audio mix, graphics optimization, and driving assists</p>
          </div>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto custom-scroll py-6 max-w-3xl w-full mx-auto space-y-6">
        {/* Audio Mixer */}
        <div className="p-5 rounded-xl bg-[#0d1220] border border-white/10 space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Volume2 className="w-4 h-4 text-blue-400" />
            AUDIO SYNTHESIS MIXER
          </div>
          {(
            [
              ['masterVolume', 'Master Volume'],
              ['musicVolume', 'Soundtrack Music'],
              ['engineVolume', 'Engine & Exhaust'],
              ['sfxVolume', 'Tires, Boost & Collisions'],
              ['ambientVolume', 'Wind & City Ambience'],
            ] as const
          ).map(([key, label]) => (
            <div key={key} className="flex items-center gap-4 text-xs">
              <span className="w-44 text-slate-300">{label}</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings[key]}
                onChange={(e) => patch({ [key]: Number(e.target.value) })}
                className="flex-1 accent-blue-500"
              />
              <span className="w-12 text-right font-telemetry text-white">
                {Math.round(settings[key] * 100)}%
              </span>
            </div>
          ))}
        </div>

        {/* Graphics & Gameplay */}
        <div className="p-5 rounded-xl bg-[#0d1220] border border-white/10 space-y-4 text-xs">
          <div className="text-sm font-bold text-white">GRAPHICS &amp; DRIVING PREFERENCES</div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-slate-200 font-semibold">Rendering Quality</div>
              <div className="text-slate-400">Use Performance mode on mid-range mobile devices</div>
            </div>
            <div className="flex gap-2">
              {(['high', 'performance'] as const).map((q) => (
                <button
                  key={q}
                  onClick={() => patch({ graphicsQuality: q })}
                  className={`px-3.5 py-2 rounded-lg border font-semibold capitalize cursor-pointer ${
                    settings.graphicsQuality === q
                      ? 'bg-blue-600 border-blue-500 text-white'
                      : 'bg-[#131a2c] border-white/10 text-slate-300'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10">
            <div className="text-slate-200 font-semibold">Default Camera Angle</div>
            <div className="flex flex-wrap gap-1.5">
              {(['chase', 'bumper', 'hood', 'cockpit', 'cinematic'] as CameraMode[]).map((c) => (
                <button
                  key={c}
                  onClick={() => patch({ defaultCamera: c })}
                  className={`px-3 py-1.5 rounded-lg border capitalize cursor-pointer ${
                    settings.defaultCamera === c
                      ? 'bg-blue-600 border-blue-500 text-white'
                      : 'bg-[#131a2c] border-white/10 text-slate-300'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10">
            <div className="text-slate-200 font-semibold">Default AI Difficulty</div>
            <div className="flex flex-wrap gap-1.5">
              {(['beginner', 'amateur', 'professional', 'elite'] as Difficulty[]).map((d) => (
                <button
                  key={d}
                  onClick={() => patch({ defaultDifficulty: d })}
                  className={`px-3 py-1.5 rounded-lg border capitalize cursor-pointer ${
                    settings.defaultDifficulty === d
                      ? 'bg-blue-600 border-blue-500 text-white'
                      : 'bg-[#131a2c] border-white/10 text-slate-300'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/10">
            <div>
              <div className="text-slate-200 font-semibold">Dynamic Racing Line Assist</div>
              <div className="text-slate-400">Displays braking &amp; apex speed cues on the asphalt</div>
            </div>
            <button
              onClick={() => patch({ showRacingLine: !settings.showRacingLine })}
              className={`px-4 py-2 rounded-lg font-bold cursor-pointer ${
                settings.showRacingLine ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300'
              }`}
            >
              {settings.showRacingLine ? 'ENABLED' : 'HIDDEN'}
            </button>
          </div>
        </div>

        {/* Controls Reference */}
        <div className="p-5 rounded-xl bg-[#0d1220] border border-white/10 text-xs">
          <div className="text-sm font-bold text-white mb-3">DESKTOP CONTROLS</div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-slate-300">
            <div><strong className="text-white">W / ↑</strong> Accelerate</div>
            <div><strong className="text-white">S / ↓</strong> Brake / Reverse</div>
            <div><strong className="text-white">A / D or ← / →</strong> Steer</div>
            <div><strong className="text-white">Space</strong> Handbrake Drift</div>
            <div><strong className="text-white">Shift</strong> Boost / Overtake</div>
            <div><strong className="text-white">C / R / Esc</strong> Camera / Reset / Pause</div>
          </div>
        </div>
      </div>
    </div>
  );
}
