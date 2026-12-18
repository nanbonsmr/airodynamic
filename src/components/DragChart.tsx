import React, { useMemo, useState } from 'react';
import { computeDragCurvePoints, type WindAnalysis } from '../physics/windPhysics';

interface DragChartProps {
  analysis: WindAnalysis;
  windSpeed: number;
  cd: number;
  slidingStop: boolean;
}

export const DragChart: React.FC<DragChartProps> = ({
  analysis,
  windSpeed,
  cd,
  slidingStop,
}) => {
  const [showTable, setShowTable] = useState(false);
  const [hoverV, setHoverV] = useState<number | null>(null);

  const maxV = 16;
  const curve = useMemo(() => computeDragCurvePoints(analysis, cd, maxV, 0.5), [analysis, cd]);

  const fTip = analysis.fTipN;
  const fSlide = slidingStop ? null : analysis.fSlideN;
  const maxCurveFd = curve[curve.length - 1]?.fd ?? 1;
  const maxY = Math.max(
    maxCurveFd * 1.08,
    Math.min(fTip * 1.25, maxCurveFd * 1.8),
    fSlide ? Math.min(fSlide * 1.25, maxCurveFd * 1.8) : 0,
    2
  );

  // SVG plot geometry
  const W = 340;
  const H = 195;
  const padL = 42;
  const padR = 14;
  const padT = 16;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xOf = (v: number) => padL + (v / maxV) * plotW;
  const yOf = (fd: number) => padT + plotH - Math.min(1.02, fd / maxY) * plotH;

  const pathD = curve
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xOf(pt.v).toFixed(1)} ${yOf(pt.fd).toFixed(1)}`)
    .join(' ');

  const activeV = hoverV ?? windSpeed;
  const activeFd = 0.5 * 1.225 * Math.max(0.2, cd) * analysis.frontalAreaM2 * activeV * activeV;

  const handleMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    const v = Math.max(0, Math.min(maxV, ((relX - padL) / plotW) * maxV));
    setHoverV(Math.round(v * 4) / 4);
  };

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * maxY);
  const xTicks = [0, 4, 8, 12, 16];

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          Drag Force vs Wind Speed
        </h4>
        <button
          type="button"
          onClick={() => setShowTable((s) => !s)}
          className="text-[11px] font-medium text-sky-700 hover:underline dark:text-sky-400"
        >
          {showTable ? 'Show chart' : 'Table view'}
        </button>
      </div>

      {showTable ? (
        <div className="max-h-52 overflow-auto border border-slate-200 dark:border-slate-700">
          <table className="w-full text-left font-mono text-[11px] tabular-nums">
            <thead className="sticky top-0 bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <tr>
                <th className="px-2 py-1 font-medium">v (m/s)</th>
                <th className="px-2 py-1 font-medium">F_D (N)</th>
                <th className="px-2 py-1 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-700/70">
              {curve
                .filter((_, idx) => idx % 2 === 0)
                .map((pt) => {
                  const st =
                    pt.fd > fTip
                      ? 'TIP'
                      : fSlide !== null && pt.fd > fSlide
                        ? 'SLIDE'
                        : 'OK';
                  return (
                    <tr key={pt.v} className="text-slate-800 dark:text-slate-200">
                      <td className="px-2 py-1">{pt.v.toFixed(1)}</td>
                      <td className="px-2 py-1">{pt.fd.toFixed(3)}</td>
                      <td
                        className={`px-2 py-1 font-semibold ${
                          st === 'TIP'
                            ? 'text-red-600 dark:text-red-400'
                            : st === 'SLIDE'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {st}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full cursor-crosshair select-none"
            onMouseMove={handleMove}
            onMouseLeave={() => setHoverV(null)}
            role="img"
            aria-label="Drag force versus wind speed chart with tipping and sliding thresholds"
          >
            {/* Horizontal grid lines */}
            {yTicks.map((tv) => (
              <g key={tv}>
                <line
                  x1={padL}
                  y1={yOf(tv)}
                  x2={W - padR}
                  y2={yOf(tv)}
                  stroke="currentColor"
                  className="text-slate-200 dark:text-slate-700"
                  strokeWidth="1"
                />
                <text
                  x={padL - 5}
                  y={yOf(tv) + 3}
                  textAnchor="end"
                  className="fill-slate-500 font-mono text-[9px] tabular-nums dark:fill-slate-400"
                >
                  {tv.toFixed(tv >= 10 ? 0 : 1)}
                </text>
              </g>
            ))}

            {/* X axis labels */}
            {xTicks.map((vx) => (
              <text
                key={vx}
                x={xOf(vx)}
                y={H - 12}
                textAnchor="middle"
                className="fill-slate-500 font-mono text-[9px] tabular-nums dark:fill-slate-400"
              >
                {vx}
              </text>
            ))}
            <text
              x={padL + plotW / 2}
              y={H - 1}
              textAnchor="middle"
              className="fill-slate-600 text-[9px] dark:fill-slate-400"
            >
              Wind speed v (m/s)
            </text>
            <text
              x={9}
              y={padT + plotH / 2}
              transform={`rotate(-90 9 ${padT + plotH / 2})`}
              textAnchor="middle"
              className="fill-slate-600 text-[9px] dark:fill-slate-400"
            >
              Force (N)
            </text>

            {/* Dashed Tipping Threshold */}
            {fTip <= maxY * 1.02 && (
              <g>
                <line
                  x1={padL}
                  y1={yOf(fTip)}
                  x2={W - padR}
                  y2={yOf(fTip)}
                  stroke="#dc2626"
                  strokeWidth="1.3"
                  strokeDasharray="5 3"
                />
                <text
                  x={W - padR - 2}
                  y={Math.max(padT + 8, yOf(fTip) - 3)}
                  textAnchor="end"
                  className="fill-red-600 font-mono text-[8.5px] font-semibold dark:fill-red-400"
                >
                  F_tip {fTip.toFixed(2)} N
                </text>
              </g>
            )}

            {/* Dashed Sliding Threshold */}
            {fSlide !== null && fSlide <= maxY * 1.02 && (
              <g>
                <line
                  x1={padL}
                  y1={yOf(fSlide)}
                  x2={W - padR}
                  y2={yOf(fSlide)}
                  stroke="#d97706"
                  strokeWidth="1.3"
                  strokeDasharray="4 3"
                />
                <text
                  x={padL + 3}
                  y={Math.max(padT + 8, yOf(fSlide) - 3)}
                  className="fill-amber-600 font-mono text-[8.5px] font-semibold dark:fill-amber-400"
                >
                  F_slide {fSlide.toFixed(2)} N
                </text>
              </g>
            )}

            {/* Drag curve */}
            <path d={pathD} fill="none" stroke="#0284c7" strokeWidth="2.2" />

            {/* Crosshair at hover or current speed */}
            <line
              x1={xOf(activeV)}
              y1={padT}
              x2={xOf(activeV)}
              y2={padT + plotH}
              stroke="#475569"
              strokeWidth="1"
              strokeDasharray="2 2"
            />
            <circle
              cx={xOf(activeV)}
              cy={yOf(activeFd)}
              r="3.8"
              fill="#0284c7"
              stroke="#ffffff"
              strokeWidth="1.5"
            />
          </svg>

          {/* Compact tooltip & legend row */}
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-1.5 text-[11px] dark:border-slate-800">
            <div className="flex items-center gap-3 text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-0.5 w-3 bg-sky-600" /> F_D
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-0.5 w-3 border-t border-dashed border-red-600" /> F_tip
              </span>
              {fSlide !== null && (
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block h-0.5 w-3 border-t border-dashed border-amber-600" /> F_slide
                </span>
              )}
            </div>
            <div className="font-mono text-[11px] tabular-nums text-slate-900 dark:text-slate-100">
              {hoverV !== null ? 'Hover: ' : 'Now: '}
              {activeV.toFixed(1)} m/s → <strong>{activeFd.toFixed(2)} N</strong>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
