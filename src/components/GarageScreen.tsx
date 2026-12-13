import { ArrowLeft, Check, RotateCw, Zap } from 'lucide-react';
import { useState } from 'react';
import {
  computeEffectiveStats,
  getUpgradeCost,
  getVehicleById,
  VEHICLES,
} from '../data/vehicles';
import {
  DecalOption,
  DriverProfile,
  RimDesign,
  SpoilerOption,
  UpgradeLevels,
  VehicleCustomization,
} from '../types/game';
import { formatCredits } from '../utils/format';

interface GarageScreenProps {
  profile: DriverProfile;
  selectedVehicleId: string;
  onSelectVehicle: (id: string) => void;
  onUpdateCustomization: (vehicleId: string, custom: VehicleCustomization) => void;
  onPurchaseUpgrade: (vehicleId: string, category: keyof UpgradeLevels, cost: number) => void;
  onBack: () => void;
}

const WHEEL_COLORS = ['#cbd5e1', '#18181b', '#d4af37', '#ef4444', '#3b82f6'];
const UNDERGLOW_COLORS: Array<{ label: string; color: string | null }> = [
  { label: 'Off', color: null },
  { label: 'Electric Blue', color: '#3b82f6' },
  { label: 'Neon Purple', color: '#a855f7' },
  { label: 'Racing Red', color: '#ef4444' },
  { label: 'Cyber Cyan', color: '#06b6d4' },
];
const RIMS: Array<{ id: RimDesign; label: string }> = [
  { id: 'split-5', label: 'Split-5' },
  { id: 'mesh-gt', label: 'Mesh GT' },
  { id: 'turbofan', label: 'Turbofan' },
  { id: 'aero-disc', label: 'Aero Disc' },
];
const SPOILERS: Array<{ id: SpoilerOption; label: string }> = [
  { id: 'stock', label: 'Stock' },
  { id: 'ducktail', label: 'Ducktail' },
  { id: 'gt-wing', label: 'GT Wing' },
  { id: 'aero-swan', label: 'Swan Neck' },
];
const DECALS: Array<{ id: DecalOption; label: string }> = [
  { id: 'none', label: 'Clean' },
  { id: 'racing-stripes', label: 'Dual Stripes' },
  { id: 'apex-chevron', label: 'Apex Chevron' },
  { id: 'circuit-cyber', label: 'Circuit Grid' },
  { id: 'gp-number', label: 'GP Number' },
];

export function GarageScreen({
  profile,
  selectedVehicleId,
  onSelectVehicle,
  onUpdateCustomization,
  onPurchaseUpgrade,
  onBack,
}: GarageScreenProps) {
  const [tab, setTab] = useState<'visual' | 'upgrades'>('visual');
  const spec = getVehicleById(selectedVehicleId);
  const custom = profile.customizations[spec.id];
  const stats = computeEffectiveStats(spec, custom.upgrades);

  const patchCustom = (partial: Partial<VehicleCustomization>) => {
    onUpdateCustomization(spec.id, { ...custom, ...partial });
  };

  return (
    <div className="relative z-10 w-full h-full flex flex-col justify-between p-4 sm:p-6 pointer-events-none">
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-4 pointer-events-auto">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#0c101b]/92 border border-white/10 hover:border-white/30 text-sm text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Menu
          </button>
          <div className="px-4 py-2 rounded-lg bg-[#0c101b]/92 border border-white/10">
            <div className="font-display text-base sm:text-lg font-bold text-white">
              {spec.name}
            </div>
            <div className="text-[11px] text-slate-400">
              {spec.manufacturer} · {spec.categoryLabel}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={selectedVehicleId}
            onChange={(e) => onSelectVehicle(e.target.value)}
            className="px-3 py-2 rounded-lg bg-[#0c101b]/92 border border-white/15 text-xs font-semibold text-white cursor-pointer"
          >
            {VEHICLES.filter((v) => profile.unlockedVehicles.includes(v.id)).map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>

          <div className="px-3.5 py-2 rounded-lg bg-[#0c101b]/92 border border-white/10 font-telemetry text-xs sm:text-sm font-bold text-amber-400">
            {formatCredits(profile.credits)}
          </div>
        </div>
      </header>

      {/* Center Drag Hint */}
      <div className="flex-1 flex items-end justify-center pb-3 pointer-events-none">
        <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-black/55 text-[11px] text-slate-300">
          <RotateCw className="w-3 h-3 text-blue-400" />
          Drag 3D viewport to inspect car
        </div>
      </div>

      {/* Bottom Dock — Unobstructed center viewport */}
      <section className="w-full max-w-5xl mx-auto rounded-2xl bg-[#0a0e18]/94 border border-white/12 p-4 sm:p-5 pointer-events-auto">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-3 border-b border-white/10">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setTab('visual')}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                tab === 'visual'
                  ? 'bg-blue-600 text-white'
                  : 'bg-[#121829] text-slate-300 hover:text-white'
              }`}
            >
              Visual Styling
            </button>
            <button
              onClick={() => setTab('upgrades')}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                tab === 'upgrades'
                  ? 'bg-blue-600 text-white'
                  : 'bg-[#121829] text-slate-300 hover:text-white'
              }`}
            >
              Performance Tuning
            </button>
          </div>

          {/* Compact Live Stat Strip */}
          <div className="flex flex-wrap items-center gap-4 text-xs font-telemetry">
            <span className="text-slate-400">
              SPD <strong className="text-white">{stats.topSpeed}</strong>
            </span>
            <span className="text-slate-400">
              ACC <strong className="text-white">{stats.acceleration}</strong>
            </span>
            <span className="text-slate-400">
              HND <strong className="text-white">{stats.handling}</strong>
            </span>
            <span className="text-slate-400">
              GRP <strong className="text-white">{stats.grip}</strong>
            </span>
            <span className="text-slate-400">
              BRK <strong className="text-white">{stats.braking}</strong>
            </span>
          </div>
        </div>

        {tab === 'visual' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 text-xs">
            {/* Paint */}
            <div>
              <div className="text-slate-400 font-semibold mb-2">Body Paint</div>
              <div className="flex flex-wrap gap-2">
                {spec.paletteOptions.map((c) => (
                  <button
                    key={c}
                    onClick={() => patchCustom({ bodyColor: c })}
                    className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                      custom.bodyColor === c ? 'border-white scale-110' : 'border-white/20'
                    }`}
                    style={{ backgroundColor: c }}
                    aria-label={`Paint ${c}`}
                  />
                ))}
              </div>
            </div>

            {/* Rims */}
            <div>
              <div className="text-slate-400 font-semibold mb-2">Rims &amp; Finish</div>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {RIMS.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => patchCustom({ rimDesign: r.id })}
                    className={`px-2 py-1 rounded border cursor-pointer ${
                      custom.rimDesign === r.id
                        ? 'bg-blue-600 border-blue-500 text-white'
                        : 'bg-[#121829] border-white/10 text-slate-300'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5">
                {WHEEL_COLORS.map((wc) => (
                  <button
                    key={wc}
                    onClick={() => patchCustom({ wheelColor: wc })}
                    className={`w-5 h-5 rounded-full border cursor-pointer ${
                      custom.wheelColor === wc ? 'border-white' : 'border-white/20'
                    }`}
                    style={{ backgroundColor: wc }}
                  />
                ))}
              </div>
            </div>

            {/* Spoiler */}
            <div>
              <div className="text-slate-400 font-semibold mb-2">Aero Wing</div>
              <div className="grid grid-cols-2 gap-1.5">
                {SPOILERS.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => patchCustom({ spoiler: s.id })}
                    className={`px-2 py-1.5 rounded border cursor-pointer ${
                      custom.spoiler === s.id
                        ? 'bg-blue-600 border-blue-500 text-white'
                        : 'bg-[#121829] border-white/10 text-slate-300'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Decals */}
            <div>
              <div className="text-slate-400 font-semibold mb-2">Livery Decal</div>
              <div className="flex flex-wrap gap-1.5">
                {DECALS.map((d) => (
                  <button
                    key={d.id}
                    onClick={() => patchCustom({ decal: d.id })}
                    className={`px-2 py-1 rounded border cursor-pointer ${
                      custom.decal === d.id
                        ? 'bg-blue-600 border-blue-500 text-white'
                        : 'bg-[#121829] border-white/10 text-slate-300'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Neon Underglow */}
            <div>
              <div className="text-slate-400 font-semibold mb-2">Neon Underglow</div>
              <div className="flex flex-wrap gap-1.5">
                {UNDERGLOW_COLORS.map((u) => (
                  <button
                    key={u.label}
                    onClick={() => patchCustom({ underglowColor: u.color })}
                    className={`px-2 py-1 rounded border cursor-pointer ${
                      custom.underglowColor === u.color
                        ? 'bg-blue-600 border-blue-500 text-white'
                        : 'bg-[#121829] border-white/10 text-slate-300'
                    }`}
                  >
                    {u.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {(
              [
                ['engine', 'Engine Block', '+Top Speed & Accel'],
                ['turbo', 'Twin Turbo / E-Drive', '+Launch Torque'],
                ['tires', 'Racing Slicks', '+Grip & Cornering'],
                ['brakes', 'Carbon Ceramics', '+Stopping Force'],
                ['nitro', 'Nitro / ERS Boost', '+Boost Top Speed'],
              ] as const
            ).map(([key, title, effect]) => {
              const lvl = custom.upgrades[key];
              const isMax = lvl >= 3;
              const cost = getUpgradeCost(key, lvl);
              const canAfford = profile.credits >= cost;
              return (
                <div
                  key={key}
                  className="p-3 rounded-xl bg-[#111726] border border-white/10 flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs font-bold text-white">
                      <span>{title}</span>
                      <span className="font-telemetry text-blue-400">LVL {lvl}/3</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{effect}</div>
                    <div className="flex gap-1 mt-2">
                      {[0, 1, 2].map((step) => (
                        <div
                          key={step}
                          className={`h-1.5 flex-1 rounded ${
                            step < lvl ? 'bg-blue-500' : 'bg-slate-800'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  <button
                    disabled={isMax || !canAfford}
                    onClick={() => onPurchaseUpgrade(spec.id, key, cost)}
                    className={`w-full py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                      isMax
                        ? 'bg-emerald-600/25 text-emerald-400 cursor-default'
                        : canAfford
                        ? 'bg-blue-600 hover:bg-blue-500 text-white'
                        : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    {isMax ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> MAXED
                      </>
                    ) : (
                      <>
                        <Zap className="w-3 h-3" /> {formatCredits(cost)}
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
