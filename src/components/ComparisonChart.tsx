import React from 'react';
import type { PresetComparisonRow } from '../physics/windPhysics';

interface ComparisonChartProps {
  rows: PresetComparisonRow[];
  activePresetId: string | null;
  onSelectPreset: (id: string) => void;
}

export const ComparisonChart: React.FC<ComparisonChartProps> = ({
  rows,
  activePresetId,
  onSelectPreset,
}) => {
  const maxVal = Math.max(
    10,
    ...rows.flatMap((r) => [
      Number.isFinite(r.vTip0) ? r.vTip0 : 0,
      Number.isFinite(r.vTip45) ? r.vTip45 : 0,
      Number.isFinite(r.vSlide0) ? r.vSlide0 : 0,
      Number.isFinite(r.vSlide45) ? r.vSlide45 : 0,
    ])
  );
  const scaleMax = Math.ceil(maxVal / 2) * 2;

  return (
    <div className="space-y-3">
      <div>
        <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          Critical Speeds: 0° Face-on vs 45° Diagonal
        </h4>
        <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
          Buttresses raise v_tip chiefly by lengthening the lever arm L (and by √2 at 45°).
        </p>
      </div>

      {/* Grouped Horizontal Bar Chart */}
      <div className="space-y-2.5 border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900">
        {rows.map((row) => {
          const isActive = activePresetId === row.presetId;
          const pct = (v: number) =>
            Number.isFinite(v) ? Math.min(100, (v / scaleMax) * 100) : 100;

          return (
            <button
              key={row.presetId}
              type="button"
              onClick={() => onSelectPreset(row.presetId)}
              className={`block w-full rounded px-1.5 py-1 text-left transition-colors ${
                isActive
                  ? 'bg-sky-50 ring-1 ring-sky-300 dark:bg-sky-950/50 dark:ring-sky-700'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
              }`}
            >
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {row.label}
                </span>
                <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                  L: {row.lever0Cm.toFixed(1)} / {row.lever45Cm.toFixed(1)} cm
                </span>
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="w-16 whitespace-nowrap font-mono text-[10px] text-slate-500">v_tip 0°</span>
                  <div className="h-2 flex-1 bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full bg-sky-600"
                      style={{ width: `${pct(row.vTip0)}%` }}
                    />
                  </div>
                  <span className="w-10 text-right font-mono text-[10px] tabular-nums text-slate-700 dark:text-slate-300">
                    {row.vTip0.toFixed(1)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-16 whitespace-nowrap font-mono text-[10px] text-slate-500">v_tip 45°</span>
                  <div className="h-2 flex-1 bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full bg-emerald-600"
                      style={{ width: `${pct(row.vTip45)}%` }}
                    />
                  </div>
                  <span className="w-10 text-right font-mono text-[10px] tabular-nums text-slate-700 dark:text-slate-300">
                    {row.vTip45.toFixed(1)}
                  </span>
                </div>
              </div>
            </button>
          );
        })}
        <div className="flex items-center gap-3 border-t border-slate-100 pt-1.5 text-[10px] text-slate-600 dark:border-slate-800 dark:text-slate-400">
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2 w-2 bg-sky-600" /> 0° face-on (m/s)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2 w-2 bg-emerald-600" /> 45° corner (m/s)
          </span>
        </div>
      </div>

      {/* Comparison Data Table */}
      <div className="overflow-x-auto border border-slate-200 dark:border-slate-700">
        <table className="w-full text-left font-mono text-[10.5px] tabular-nums">
          <thead className="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <tr>
              <th className="px-2 py-1.5 font-medium">Preset</th>
              <th className="px-1.5 py-1.5 font-medium">A (cm²)</th>
              <th className="px-1.5 py-1.5 font-medium">v_tip 0°</th>
              <th className="px-1.5 py-1.5 font-medium">v_tip 45°</th>
              <th className="px-1.5 py-1.5 font-medium">v_sld 0°</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-700/70">
            {rows.map((r) => (
              <tr
                key={r.presetId}
                className={
                  activePresetId === r.presetId
                    ? 'bg-sky-50/70 dark:bg-sky-950/30'
                    : 'text-slate-800 dark:text-slate-200'
                }
              >
                <td className="px-2 py-1 font-sans text-[11px] font-medium">{r.label}</td>
                <td className="px-1.5 py-1">{r.area0Cm2.toFixed(0)}</td>
                <td className="px-1.5 py-1 font-semibold">{r.vTip0.toFixed(1)}</td>
                <td className="px-1.5 py-1 font-semibold text-emerald-700 dark:text-emerald-400">
                  {r.vTip45.toFixed(1)}
                </td>
                <td className="px-1.5 py-1">
                  {Number.isFinite(r.vSlide0) ? r.vSlide0.toFixed(1) : '∞'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
