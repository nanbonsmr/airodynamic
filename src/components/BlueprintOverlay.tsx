import React from 'react';
import type { TowerParams } from '../physics/windPhysics';

export type CameraViewMode = 'orbit' | 'front' | 'side' | 'top' | 'foundation';

interface BlueprintOverlayProps {
  view: CameraViewMode;
  params: TowerParams;
  orthoHalfSpan: number; // world cm visible vertically in orthographic frustum (half-height)
  nightMode: boolean;
}

/**
 * Sheet A-101 orthographic drafting overlay with live dimension lines.
 * Shown only when an orthographic drawing view (Front, Side, Top, Foundation) is active.
 */
export const BlueprintOverlay: React.FC<BlueprintOverlayProps> = ({
  view,
  params,
  orthoHalfSpan,
  nightMode,
}) => {
  if (view === 'orbit') return null;

  const isElevation = view === 'front' || view === 'side';
  const stroke = nightMode ? '#7dd3fc' : '#1d4ed8';
  const labelBg = nightMode ? '#0f172a' : '#eff6ff';
  const titleMap: Record<Exclude<CameraViewMode, 'orbit'>, string> = {
    front: 'FRONT ELEVATION',
    side: 'SIDE ELEVATION',
    top: 'TOP PLAN',
    foundation: 'FOUNDATION PLAN',
  };

  // Convert world cm vertical span to % of viewport height
  const totalH = orthoHalfSpan * 2;
  const pctY = (yCm: number) => 50 - (yCm / totalH) * 100;

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden blueprint-grid"
      data-testid="blueprint-overlay"
    >
      {/* Subtle blueprint frame border */}
      <div
        className="absolute inset-3 border border-blue-600/35 dark:border-sky-300/35"
        aria-hidden="true"
      />

      {/* Drawing view stamp top-left */}
      <div
        className="absolute left-6 top-6 border border-blue-700/50 bg-[#eff6ff]/95 px-3 py-1.5 text-xs font-semibold tracking-wider text-blue-900 dark:border-sky-300/45 dark:bg-slate-900/95 dark:text-sky-200"
      >
        <div>{titleMap[view]}</div>
        <div className="mt-0.5 font-mono text-[10px] font-normal opacity-80">
          SHEET A-101 · ORTHOGRAPHIC · CM
        </div>
      </div>

      {/* Live SVG Dimension Lines */}
      <svg
        className="absolute inset-0 h-full w-full"
        viewBox="0 0 1000 1000"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <marker
            id="bp-arrow"
            viewBox="0 0 10 10"
            refX="5"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill={stroke} />
          </marker>
        </defs>

        {isElevation ? (
          <>
            {/* Center axis line */}
            <line
              x1="500"
              y1="60"
              x2="500"
              y2="940"
              stroke={stroke}
              strokeOpacity="0.35"
              strokeWidth="1"
              strokeDasharray="10 6"
            />
            {/* Overall height dimension line on left */}
            <line
              x1="150"
              y1={pctY(params.height / 2) * 10}
              x2="150"
              y2={pctY(-params.height / 2) * 10}
              stroke={stroke}
              strokeWidth="1.5"
              markerStart="url(#bp-arrow)"
              markerEnd="url(#bp-arrow)"
            />
            {/* Top and bottom witness lines */}
            <line
              x1="130"
              y1={pctY(params.height / 2) * 10}
              x2="340"
              y2={pctY(params.height / 2) * 10}
              stroke={stroke}
              strokeOpacity="0.55"
              strokeWidth="1"
            />
            <line
              x1="130"
              y1={pctY(-params.height / 2) * 10}
              x2="340"
              y2={pctY(-params.height / 2) * 10}
              stroke={stroke}
              strokeOpacity="0.55"
              strokeWidth="1"
            />
            {/* Flare height tick */}
            <line
              x1="215"
              y1={pctY(params.flareHeight - params.height / 2) * 10}
              x2="215"
              y2={pctY(-params.height / 2) * 10}
              stroke={stroke}
              strokeWidth="1.2"
              strokeDasharray="4 3"
              markerStart="url(#bp-arrow)"
              markerEnd="url(#bp-arrow)"
            />
            <line
              x1="200"
              y1={pctY(params.flareHeight - params.height / 2) * 10}
              x2="355"
              y2={pctY(params.flareHeight - params.height / 2) * 10}
              stroke={stroke}
              strokeOpacity="0.45"
              strokeWidth="1"
            />
          </>
        ) : (
          <>
            {/* Crosshair axes for Top / Foundation plan */}
            <line
              x1="120"
              y1="500"
              x2="880"
              y2="500"
              stroke={stroke}
              strokeOpacity="0.35"
              strokeWidth="1"
              strokeDasharray="12 6"
            />
            <line
              x1="500"
              y1="100"
              x2="500"
              y2="900"
              stroke={stroke}
              strokeOpacity="0.35"
              strokeWidth="1"
              strokeDasharray="12 6"
            />
          </>
        )}
      </svg>

      {/* Crisp HTML Labels (never distorted by aspect ratio) */}
      {isElevation ? (
        <>
          <div
            className="absolute font-mono text-xs font-semibold tabular-nums"
            style={{
              left: '16.5%',
              top: '48%',
              background: labelBg,
              color: stroke,
              padding: '2px 6px',
              border: `1px solid ${stroke}55`,
            }}
          >
            H = {params.height.toFixed(0)} cm
          </div>
          <div
            className="absolute font-mono text-[11px] font-medium tabular-nums"
            style={{
              left: '22.5%',
              top: `${Math.min(82, Math.max(54, (pctY(params.flareHeight / 2 - params.height / 2))))}%`,
              background: labelBg,
              color: stroke,
              padding: '1px 5px',
              border: `1px solid ${stroke}44`,
            }}
          >
            Flare {params.flareHeight.toFixed(0)} cm
          </div>
          <div
            className="absolute bottom-7 left-1/2 -translate-x-1/2 font-mono text-xs font-semibold tabular-nums"
            style={{
              background: labelBg,
              color: stroke,
              padding: '2px 10px',
              border: `1px solid ${stroke}55`,
            }}
          >
            Base {params.showButtresses ? params.baseWidth.toFixed(0) : params.coreWidth.toFixed(0)} cm · Core {params.coreWidth.toFixed(0)} cm
          </div>
        </>
      ) : (
        <>
          <div
            className="absolute left-1/2 top-7 -translate-x-1/2 font-mono text-xs font-semibold tabular-nums"
            style={{
              background: labelBg,
              color: stroke,
              padding: '2px 10px',
              border: `1px solid ${stroke}55`,
            }}
          >
            {params.showButtresses ? `${params.baseWidth.toFixed(0)} × ${params.baseWidth.toFixed(0)} cm` : `${params.coreWidth.toFixed(0)} × ${params.coreWidth.toFixed(0)} cm (Core)`}
          </div>
          <div
            className="absolute bottom-7 left-1/2 -translate-x-1/2 font-mono text-[11px] font-medium tabular-nums"
            style={{
              background: labelBg,
              color: stroke,
              padding: '2px 8px',
              border: `1px solid ${stroke}44`,
            }}
          >
            {view === 'foundation'
              ? `4 Pads: ${params.padSize.toFixed(0)} × ${params.padSize.toFixed(0)} cm · Grade Beams & Diagonals`
              : `Core ${params.coreWidth.toFixed(0)} cm · ${params.venturiOpen ? 'Open Venturi Channels' : 'Closed Panels'}`}
          </div>
        </>
      )}

      {/* Title block bottom-right */}
      <div className="absolute bottom-5 right-6 hidden border border-blue-700/40 bg-[#eff6ff]/90 px-3 py-1 font-mono text-[10px] text-blue-900 sm:block dark:border-sky-300/35 dark:bg-slate-900/90 dark:text-sky-200">
        SCALE 1:200 · UNITS: CM · SHEET A-101
      </div>
    </div>
  );
};
