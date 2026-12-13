import {
  ArrowRight,
  Car,
  Flag,
  Flame,
  Gauge,
  Play,
  Settings,
  Timer,
  Trophy,
  User,
  Wrench,
} from 'lucide-react';
import { DriverProfile, RaceMode, VehicleSpec } from '../types/game';
import { formatCredits } from '../utils/format';

interface MainMenuProps {
  profile: DriverProfile;
  selectedVehicle: VehicleSpec;
  effectiveStats: {
    topSpeed: number;
    acceleration: number;
    handling: number;
  };
  onQuickPlay: () => void;
  onSelectModeFlow: (presetMode?: RaceMode) => void;
  onOpenCareer: () => void;
  onOpenGarage: () => void;
  onOpenCollection: () => void;
  onOpenSettings: () => void;
  onOpenProfile: () => void;
}

export function MainMenu({
  profile,
  selectedVehicle,
  effectiveStats,
  onQuickPlay,
  onSelectModeFlow,
  onOpenCareer,
  onOpenGarage,
  onOpenCollection,
  onOpenSettings,
  onOpenProfile,
}: MainMenuProps) {
  return (
    <div className="relative z-10 w-full h-full flex flex-col justify-between p-5 sm:p-8 lg:px-12 lg:py-9 pointer-events-none select-none">
      {/* Sleek Single-Row Top Navigation Bar */}
      <header className="flex flex-wrap items-center justify-between gap-4 pointer-events-auto">
        <div className="flex items-center gap-3.5">
          <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center shadow-lg shadow-blue-600/30">
            <Flag className="w-4 h-4 text-white" />
          </div>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-wider text-white leading-none">
              APEX VELOCITY
            </h1>
            <p className="text-[11px] text-slate-400 tracking-wide mt-0.5">
              FORMULA &amp; STREET CHAMPIONSHIP
            </p>
          </div>
        </div>

        <nav className="hidden md:flex items-center gap-1 rounded-xl bg-[#090d18]/85 border border-white/10 p-1">
          <button
            onClick={onOpenCareer}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/8 transition-colors cursor-pointer"
          >
            <Trophy className="w-3.5 h-3.5 text-amber-400" />
            Career
          </button>
          <button
            onClick={onOpenGarage}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/8 transition-colors cursor-pointer"
          >
            <Wrench className="w-3.5 h-3.5 text-emerald-400" />
            Garage
          </button>
          <button
            onClick={onOpenCollection}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/8 transition-colors cursor-pointer"
          >
            <Car className="w-3.5 h-3.5 text-blue-400" />
            Vehicles
          </button>
          <button
            onClick={onOpenProfile}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/8 transition-colors cursor-pointer"
          >
            <User className="w-3.5 h-3.5 text-cyan-400" />
            Profile
          </button>
          <button
            onClick={onOpenSettings}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/8 transition-colors cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5 text-slate-300" />
            Settings
          </button>
        </nav>

        <div className="flex items-center gap-2.5">
          <button
            onClick={onOpenProfile}
            className="flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-[#090d18]/88 border border-white/10 hover:border-blue-500/50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <div className="text-right">
              <div className="text-xs font-semibold text-white leading-tight">{profile.name}</div>
              <div className="text-[11px] font-telemetry text-amber-400">
                {formatCredits(profile.credits)}
              </div>
            </div>
          </button>
          <button
            onClick={onOpenSettings}
            aria-label="Settings"
            className="md:hidden p-2.5 rounded-xl bg-[#090d18]/88 border border-white/10 text-slate-200 hover:text-white cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Hero Focal Block — Clean Typography & 2 Primary Actions, keeping 75% of screen open for 3D Car */}
      <div className="my-auto max-w-sm space-y-5 pointer-events-auto">
        <div className="space-y-1.5">
          <div className="text-xs font-semibold tracking-widest uppercase text-blue-400">
            {selectedVehicle.categoryLabel} · #{profile.number}
          </div>
          <h2 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-white leading-none">
            {selectedVehicle.name}
          </h2>
          <p className="text-xs text-slate-300 leading-relaxed max-w-xs">
            {selectedVehicle.description}
          </p>
        </div>

        {/* Clean 3-Stat Telemetry Line */}
        <div className="flex items-center gap-6 py-2 border-y border-white/10 text-xs">
          <div>
            <div className="text-[10px] text-slate-400 uppercase tracking-wider">Top Speed</div>
            <div className="font-telemetry text-base font-bold text-white">
              {effectiveStats.topSpeed}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-400 uppercase tracking-wider">Accel</div>
            <div className="font-telemetry text-base font-bold text-white">
              {effectiveStats.acceleration}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-400 uppercase tracking-wider">Handling</div>
            <div className="font-telemetry text-base font-bold text-white">
              {effectiveStats.handling}
            </div>
          </div>
        </div>

        {/* Primary & Secondary CTAs */}
        <div className="flex items-center gap-3">
          <button
            onClick={onQuickPlay}
            className="group flex-1 flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-display font-bold text-base tracking-wide shadow-xl shadow-blue-600/25 transition-all cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            RACE NOW
            <ArrowRight className="w-4 h-4 opacity-80 group-hover:translate-x-0.5 transition-transform" />
          </button>

          <button
            onClick={onOpenGarage}
            className="px-4 py-3.5 rounded-xl bg-[#0c111f]/90 hover:bg-[#151d33] border border-white/15 hover:border-white/30 text-white font-display font-semibold text-sm tracking-wide transition-colors cursor-pointer"
          >
            GARAGE
          </button>
        </div>

        {/* Compact Mobile Quick Links */}
        <div className="flex md:hidden items-center gap-2">
          <button
            onClick={onOpenCareer}
            className="flex-1 py-2 rounded-lg bg-[#090d18]/85 border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer"
          >
            Career
          </button>
          <button
            onClick={onOpenCollection}
            className="flex-1 py-2 rounded-lg bg-[#090d18]/85 border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer"
          >
            Vehicles
          </button>
          <button
            onClick={onOpenProfile}
            className="flex-1 py-2 rounded-lg bg-[#090d18]/85 border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer"
          >
            Profile
          </button>
        </div>
      </div>

      {/* Bottom Mode Strip */}
      <footer className="flex flex-wrap items-center justify-between gap-4 pointer-events-auto">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => onSelectModeFlow('grand-prix')}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#090d18]/88 border border-white/10 hover:border-red-400/60 text-xs font-semibold text-slate-200 hover:text-white transition-colors cursor-pointer"
          >
            <Flag className="w-3.5 h-3.5 text-red-400" />
            Formula GP
          </button>
          <button
            onClick={() => onSelectModeFlow('street-circuit')}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#090d18]/88 border border-white/10 hover:border-purple-400/60 text-xs font-semibold text-slate-200 hover:text-white transition-colors cursor-pointer"
          >
            <Flame className="w-3.5 h-3.5 text-purple-400" />
            Street Race
          </button>
          <button
            onClick={() => onSelectModeFlow('time-trial')}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#090d18]/88 border border-white/10 hover:border-cyan-400/60 text-xs font-semibold text-slate-200 hover:text-white transition-colors cursor-pointer"
          >
            <Timer className="w-3.5 h-3.5 text-cyan-400" />
            Time Trial
          </button>
          <button
            onClick={() => onSelectModeFlow()}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#090d18]/88 border border-white/10 hover:border-blue-400/60 text-xs font-semibold text-slate-200 hover:text-white transition-colors cursor-pointer"
          >
            <Gauge className="w-3.5 h-3.5 text-blue-400" />
            Custom Setup
          </button>
        </div>

        <div className="text-xs text-slate-400 font-telemetry">
          Drag showroom to orbit · {profile.unlockedVehicles.length}/5 Vehicles · {profile.wins} Wins
        </div>
      </footer>
    </div>
  );
}
