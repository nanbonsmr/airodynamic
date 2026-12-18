import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCode2,
  FileText,
  Moon,
  OctagonAlert,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  Sun,
  Trash2,
  Wind,
} from 'lucide-react';
import { DEFAULT_TOWER_PARAMS, PRESET_CONFIGS } from '../shared/buildTower.mjs';
import {
  computePresetComparison,
  computeRackingAnalysis,
  computeVenturiAnalysis,
  computeWindAnalysis,
  formatTrialLogCsv,
  type StabilityStatus,
  type TowerParams,
  type TrialLogEntry,
} from './physics/windPhysics';
import {
  generateBinaryStl,
  generateGlbBlob,
  triggerBlobDownload,
  triggerTextDownload,
} from './physics/exporters';
import { BlueprintOverlay, type CameraViewMode } from './components/BlueprintOverlay';
import { ComparisonChart } from './components/ComparisonChart';
import { DragChart } from './components/DragChart';
import { TowerViewport } from './components/TowerViewport';

type InspectorTab = 'wind' | 'model' | 'compare' | 'demos' | 'log' | 'export';

const VIEW_MODES: Array<{ id: CameraViewMode; label: string }> = [
  { id: 'orbit', label: 'Orbit' },
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
  { id: 'top', label: 'Top' },
  { id: 'foundation', label: 'Foundation' },
];

const INSPECTOR_TABS: Array<{ id: InspectorTab; label: string }> = [
  { id: 'wind', label: 'Wind' },
  { id: 'model', label: 'Model' },
  { id: 'compare', label: 'Compare' },
  { id: 'demos', label: 'Demos' },
  { id: 'log', label: 'Log' },
  { id: 'export', label: 'Export' },
];

const STORAGE_KEY_LOG = 'abt-wind-trial-log-v1';

function loadInitialLog(): TrialLogEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_LOG);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [params, setParams] = useState<TowerParams>({ ...DEFAULT_TOWER_PARAMS });
  const [viewMode, setViewMode] = useState<CameraViewMode>('orbit');
  const [orthoHalfSpan, setOrthoHalfSpan] = useState(29);
  const [nightMode, setNightMode] = useState(false);
  const [panelOpen, setPanelOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [activeTab, setActiveTab] = useState<InspectorTab>('wind');
  const [resetTrigger, setResetTrigger] = useState(0);

  // Wind & physics inputs
  const [windSpeed, setWindSpeed] = useState(6.0);
  const [windDirection, setWindDirection] = useState(0);
  const [massGrams, setMassGrams] = useState(320);
  const [ballastGrams, setBallastGrams] = useState(200);
  const [cd, setCd] = useState(1.1);
  const [mu, setMu] = useState(0.4);
  const [slidingStop, setSlidingStop] = useState(false);

  // Visuals & interactive demos
  const [showVectors, setShowVectors] = useState(true);
  const [showParticles, setShowParticles] = useState(true);
  const [rackingPushN, setRackingPushN] = useState(0);
  const [rackingBraceOverride, setRackingBraceOverride] = useState<boolean | null>(null);

  // Export state
  const [fitPrinter, setFitPrinter] = useState(true);
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  // Trial log (persisted locally)
  const [trialLog, setTrialLog] = useState<TrialLogEntry[]>(loadInitialLog);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', nightMode);
  }, [nightMode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_LOG, JSON.stringify(trialLog));
    } catch {
      // Ignore quota errors
    }
  }, [trialLog]);

  // Identify matching preset
  const activePresetId = useMemo(() => {
    for (const preset of Object.values(PRESET_CONFIGS)) {
      if (
        params.showButtresses === preset.showButtresses &&
        params.showBracing === preset.showBracing &&
        params.showCoreBracing === preset.showCoreBracing &&
        params.venturiOpen === preset.venturiOpen &&
        params.showCrown === preset.showCrown
      ) {
        return preset.id;
      }
    }
    return null;
  }, [params]);

  const applyPreset = (id: string) => {
    const preset = PRESET_CONFIGS[id as keyof typeof PRESET_CONFIGS];
    if (!preset) return;
    setParams((prev) => ({
      ...prev,
      showButtresses: preset.showButtresses,
      showBracing: preset.showBracing,
      showCoreBracing: preset.showCoreBracing,
      venturiOpen: preset.venturiOpen,
      showCrown: preset.showCrown,
    }));
  };

  // Physics calculations
  const windInput = useMemo(
    () => ({
      params,
      windSpeed,
      windDirection,
      massGrams,
      ballastGrams,
      cd,
      mu,
      slidingStop,
    }),
    [params, windSpeed, windDirection, massGrams, ballastGrams, cd, mu, slidingStop]
  );

  const analysis = useMemo(() => computeWindAnalysis(windInput), [windInput]);
  const comparisonRows = useMemo(() => computePresetComparison(windInput), [windInput]);
  const venturi = useMemo(
    () => computeVenturiAnalysis(params, windSpeed, analysis.silhouette),
    [params, windSpeed, analysis.silhouette]
  );
  const racking = useMemo(
    () => computeRackingAnalysis(params, rackingPushN, rackingBraceOverride ?? undefined),
    [params, rackingPushN, rackingBraceOverride]
  );

  // Sync status attribute on body for accessibility/testing
  useEffect(() => {
    document.body.dataset.status = analysis.status;
    document.body.dataset.view = viewMode;
  }, [analysis.status, viewMode]);

  const handleRecordTrial = () => {
    const presetLabel = activePresetId
      ? PRESET_CONFIGS[activePresetId as keyof typeof PRESET_CONFIGS].label
      : 'Custom';
    const nextIdx = trialLog.length + 1;
    const entry: TrialLogEntry = {
      id: `T-${String(nextIdx).padStart(2, '0')}`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      presetLabel,
      windSpeed,
      windDirection,
      massGrams,
      ballastGrams,
      cd,
      mu,
      slidingStop,
      heightCm: params.height,
      baseWidthCm: params.baseWidth,
      venturiOpen: params.venturiOpen,
      bracingOn: params.showBracing || params.showCoreBracing,
      areaCm2: analysis.frontalAreaCm2,
      leverCm: analysis.leverArmCm,
      dragN: analysis.dragForceN,
      vTipMs: analysis.vTipMs,
      vSlideMs: analysis.vSlideMs,
      status: analysis.status,
    };
    setTrialLog((prev) => [entry, ...prev]);
  };

  const handleExportCsv = () => {
    if (trialLog.length === 0) return;
    triggerTextDownload(formatTrialLogCsv(trialLog), 'wind_simulator_trial_log.csv', 'text/csv;charset=utf-8');
  };

  const handleDownloadStl = () => {
    setIsExporting(true);
    setExportNote(null);
    try {
      const res = generateBinaryStl(params, { fitPrinter, targetHeightMm: 215 });
      const tag = activePresetId || 'custom';
      const suffix = fitPrinter ? 'print_215mm' : `full_${Math.round(res.heightMm)}mm`;
      triggerBlobDownload(
        new Blob([res.buffer], { type: 'application/octet-stream' }),
        `buttressed_tower_${tag}_${suffix}.stl`
      );
      setExportNote(
        `Exported STL: ${res.heightMm.toFixed(1)} mm tall × ${res.widthMm.toFixed(1)} mm wide (${res.triangleCount.toLocaleString()} tris, Z-up).`
      );
    } catch (err) {
      setExportNote(`STL export failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadGlb = async () => {
    setIsExporting(true);
    setExportNote(null);
    try {
      const blob = await generateGlbBlob(params);
      const tag = activePresetId || 'custom';
      triggerBlobDownload(blob, `buttressed_tower_${tag}.glb`);
      setExportNote(`Exported GLB (${(blob.size / 1024).toFixed(0)} KB) ready for Blender.`);
    } catch (err) {
      setExportNote(`GLB export failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setIsExporting(false);
    }
  };

  const statusMeta: Record<
    StabilityStatus,
    { label: string; cls: string; icon: React.ReactNode }
  > = {
    STABLE: {
      label: 'STABLE',
      cls: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/90 dark:text-emerald-200',
      icon: <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />,
    },
    WARNING: {
      label: 'WARNING',
      cls: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/90 dark:text-amber-200',
      icon: <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />,
    },
    TIPPING: {
      label: 'TIPPING',
      cls: 'border-red-300 bg-red-50 text-red-900 dark:border-red-700 dark:bg-red-950/90 dark:text-red-200',
      icon: <OctagonAlert className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />,
    },
    SLIDING: {
      label: 'SLIDING',
      cls: 'border-orange-300 bg-orange-50 text-orange-900 dark:border-orange-700 dark:bg-orange-950/90 dark:text-orange-200',
      icon: <Wind className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400" />,
    },
  };

  const st = statusMeta[analysis.status];

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#edf2f7] text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Top Bar — clean single row, 3 balanced zones */}
      <header className="z-20 flex h-12 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 dark:border-slate-800 dark:bg-slate-900">
        <span className="truncate whitespace-nowrap text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Aerodynamic Buttressed Tower
        </span>

        {/* Camera / Sheet A-101 Ortho View Switcher */}
        <nav
          className="hidden items-center gap-0.5 bg-slate-100 p-0.5 md:flex dark:bg-slate-800"
          aria-label="Camera views"
        >
          {VIEW_MODES.map((vm) => (
            <button
              key={vm.id}
              type="button"
              onClick={() => setViewMode(vm.id)}
              className={`whitespace-nowrap shrink-0 px-3 py-1 text-xs font-medium transition-colors ${
                viewMode === vm.id
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-sky-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {vm.label}
            </button>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setNightMode((n) => !n)}
            aria-label={nightMode ? 'Switch to day lighting' : 'Switch to night lighting'}
            className="inline-flex h-8 items-center gap-1.5 border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {nightMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{nightMode ? 'Day' : 'Night'}</span>
          </button>
          <button
            type="button"
            onClick={() => setPanelOpen((o) => !o)}
            aria-label={panelOpen ? 'Hide controls panel' : 'Show controls panel'}
            className="inline-flex h-8 items-center gap-1.5 bg-sky-700 px-3 text-xs font-medium text-white hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            {panelOpen ? (
              <PanelRightClose className="h-3.5 w-3.5" />
            ) : (
              <PanelRightOpen className="h-3.5 w-3.5" />
            )}
            <span className="whitespace-nowrap">{panelOpen ? 'Hide' : 'Controls'}</span>
          </button>
        </div>
      </header>

      {/* Main Split Workspace: full-bleed 3D canvas + collapsible inspector drawer */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* 3D Viewport Area */}
        <main className="relative min-w-0 flex-1">
          <TowerViewport
            params={params}
            viewMode={viewMode}
            nightMode={nightMode}
            windSpeed={windSpeed}
            windDirection={windDirection}
            analysis={analysis}
            venturi={venturi}
            racking={racking}
            showVectors={showVectors}
            showParticles={showParticles}
            resetTrigger={resetTrigger}
            onOrthoSpanChange={setOrthoHalfSpan}
          />

          {/* Blueprint drafting overlay for orthographic drawing views */}
          <BlueprintOverlay
            view={viewMode}
            params={params}
            orthoHalfSpan={orthoHalfSpan}
            nightMode={nightMode}
          />

          {/* Compact Status & Key Readout HUD (Orbit mode only, solid/rgba fill — zero backdrop-blur) */}
          {viewMode === 'orbit' && (
            <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-2 sm:left-4 sm:top-4">
              <div
                data-testid="stability-badge"
                className={`inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs font-semibold tracking-wide ${st.cls}`}
              >
                {st.icon}
                <span>{st.label}</span>
              </div>
              <div className="border border-slate-200 bg-white/92 px-2.5 py-1 font-mono text-[11px] tabular-nums text-slate-800 dark:border-slate-700 dark:bg-slate-900/92 dark:text-slate-100">
                v={windSpeed.toFixed(1)} m/s · F_D={analysis.dragForceN.toFixed(2)} N · SF=
                {analysis.governingSafetyFactor > 20 ? '>20' : analysis.governingSafetyFactor.toFixed(2)}
              </div>
            </div>
          )}

          {/* Compact Legend bottom-left (Orbit mode) */}
          {viewMode === 'orbit' && showVectors && (
            <div className="pointer-events-none absolute bottom-3 left-3 hidden items-center gap-3 border border-slate-200 bg-white/90 px-2.5 py-1 text-[11px] text-slate-700 sm:flex dark:border-slate-700 dark:bg-slate-900/90 dark:text-slate-200">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 bg-red-600" /> Drag F_D @ h_cp
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 bg-emerald-600" /> Weight mg
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 bg-sky-600" /> Lever L = {analysis.leverArmCm.toFixed(1)} cm
              </span>
            </div>
          )}

          {/* Mobile view mode strip */}
          <div className="absolute bottom-3 left-3 right-3 flex items-center gap-0.5 overflow-x-auto border border-slate-200 bg-white/95 p-0.5 md:hidden dark:border-slate-700 dark:bg-slate-900/95">
            {VIEW_MODES.map((vm) => (
              <button
                key={vm.id}
                type="button"
                onClick={() => setViewMode(vm.id)}
                className={`flex-1 whitespace-nowrap px-2 py-1.5 text-[11px] font-medium ${
                  viewMode === vm.id
                    ? 'bg-sky-700 text-white'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                {vm.label}
              </button>
            ))}
          </div>
        </main>

        {/* Collapsible Inspector Drawer (side panel on desktop, overlay drawer on mobile) */}
        {panelOpen && (
          <aside className="z-30 flex w-full max-w-[388px] shrink-0 flex-col border-l border-slate-200 bg-white max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            {/* Segmented Tab Bar */}
            <div
              role="tablist"
              aria-label="Simulator controls"
              className="grid shrink-0 grid-cols-6 border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950"
            >
              {INSPECTOR_TABS.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={`border-b-2 py-2.5 text-[11px] font-semibold transition-colors ${
                      active
                        ? 'border-sky-600 bg-white text-sky-800 dark:border-sky-400 dark:bg-slate-900 dark:text-sky-300'
                        : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Scrollable Tab Body */}
            <div className="panel-scroll flex-1 overflow-y-auto p-3.5 text-xs">
              {/* TAB 1: WIND & PHYSICS */}
              {activeTab === 'wind' && (
                <div className="space-y-3">
                  {/* Presets */}
                  <section>
                    <h3 className="mb-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Structural Presets
                    </h3>
                    <div className="grid grid-cols-2 gap-1.5">
                      {Object.values(PRESET_CONFIGS).map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => applyPreset(preset.id)}
                          className={`border px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors ${
                            activePresetId === preset.id
                              ? 'border-sky-600 bg-sky-50 text-sky-900 dark:border-sky-400 dark:bg-sky-950/60 dark:text-sky-200'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </section>

                  {/* Wind Controls */}
                  <section className="space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                    <div>
                      <div className="mb-1 flex justify-between">
                        <label htmlFor="wind-speed" className="font-medium text-slate-800 dark:text-slate-200">
                          Wind speed
                        </label>
                        <span className="font-mono font-semibold tabular-nums text-sky-700 dark:text-sky-400">
                          {windSpeed.toFixed(1)} m/s
                        </span>
                      </div>
                      <input
                        id="wind-speed"
                        type="range"
                        min={0}
                        max={15}
                        step={0.1}
                        value={windSpeed}
                        onChange={(e) => setWindSpeed(Number(e.target.value))}
                        className="draft-slider"
                      />
                    </div>

                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <label htmlFor="wind-dir" className="font-medium text-slate-800 dark:text-slate-200">
                          Wind direction
                        </label>
                        <span className="font-mono font-semibold tabular-nums">
                          {Math.round(windDirection)}°
                        </span>
                      </div>
                      <input
                        id="wind-dir"
                        type="range"
                        min={0}
                        max={359}
                        step={1}
                        value={windDirection}
                        onChange={(e) => setWindDirection(Number(e.target.value))}
                        className="draft-slider"
                      />
                      <div className="mt-1.5 flex gap-1.5">
                        {[
                          { deg: 0, label: '0° Face' },
                          { deg: 45, label: '45° Corner' },
                          { deg: 90, label: '90° Side' },
                        ].map((d) => (
                          <button
                            key={d.deg}
                            type="button"
                            onClick={() => setWindDirection(d.deg)}
                            className={`flex-1 border py-1 text-[11px] font-medium ${
                              Math.round(windDirection) === d.deg
                                ? 'border-sky-600 bg-sky-50 text-sky-800 dark:border-sky-400 dark:bg-sky-950/60 dark:text-sky-200'
                                : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {d.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </section>

                  {/* Mass, Ballast, C_D, Friction */}
                  <section className="space-y-2.5 border-t border-slate-200 pt-3 dark:border-slate-800">
                    <h3 className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Mass & Aerodynamics
                    </h3>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <div className="mb-1 flex justify-between">
                          <label htmlFor="mass-g" className="text-slate-600 dark:text-slate-400">Mass</label>
                          <span className="font-mono tabular-nums">{massGrams} g</span>
                        </div>
                        <input
                          id="mass-g"
                          type="range"
                          min={80}
                          max={1200}
                          step={10}
                          value={massGrams}
                          onChange={(e) => setMassGrams(Number(e.target.value))}
                          className="draft-slider"
                        />
                      </div>
                      <div>
                        <div className="mb-1 flex justify-between">
                          <label htmlFor="ballast-g" className="text-slate-600 dark:text-slate-400">Ballast</label>
                          <span className="font-mono tabular-nums">{ballastGrams} g</span>
                        </div>
                        <input
                          id="ballast-g"
                          type="range"
                          min={0}
                          max={800}
                          step={10}
                          value={ballastGrams}
                          onChange={(e) => setBallastGrams(Number(e.target.value))}
                          className="draft-slider"
                        />
                      </div>
                      <div>
                        <div className="mb-1 flex justify-between">
                          <label htmlFor="cd-val" className="text-slate-600 dark:text-slate-400">C_D</label>
                          <span className="font-mono tabular-nums">{cd.toFixed(2)}</span>
                        </div>
                        <input
                          id="cd-val"
                          type="range"
                          min={0.5}
                          max={2.0}
                          step={0.05}
                          value={cd}
                          onChange={(e) => setCd(Number(e.target.value))}
                          className="draft-slider"
                        />
                      </div>
                      <div>
                        <div className="mb-1 flex justify-between">
                          <label htmlFor="mu-val" className="text-slate-600 dark:text-slate-400">Friction μ</label>
                          <span className="font-mono tabular-nums">{mu.toFixed(2)}</span>
                        </div>
                        <input
                          id="mu-val"
                          type="range"
                          min={0.1}
                          max={1.2}
                          step={0.05}
                          value={mu}
                          onChange={(e) => setMu(Number(e.target.value))}
                          className="draft-slider"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                        <input
                          type="checkbox"
                          checked={slidingStop}
                          onChange={(e) => setSlidingStop(e.target.checked)}
                          className="h-3.5 w-3.5 accent-sky-600"
                        />
                        Sliding stop (tipping test)
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                        <input
                          type="checkbox"
                          checked={showVectors}
                          onChange={(e) => setShowVectors(e.target.checked)}
                          className="h-3.5 w-3.5 accent-sky-600"
                        />
                        Force arrows
                      </label>
                    </div>
                  </section>

                  {/* Results Table */}
                  <section className="border-t border-slate-200 pt-3 dark:border-slate-800">
                    <div className="mb-1.5 flex items-center justify-between">
                      <h3 className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        Rigid-Body Equilibrium Results
                      </h3>
                      <button
                        type="button"
                        onClick={handleRecordTrial}
                        className="text-[11px] font-semibold text-sky-700 hover:underline dark:text-sky-400"
                      >
                        + Record trial
                      </button>
                    </div>
                    <table className="w-full border border-slate-200 font-mono text-[11px] tabular-nums dark:border-slate-700">
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        <Row k="Frontal area A" v={`${analysis.frontalAreaCm2.toFixed(1)} cm² (${analysis.frontalAreaM2.toFixed(4)} m²)`} />
                        <Row k="Center of press. h_cp" v={`${analysis.hCpCm.toFixed(2)} cm`} />
                        <Row k="Lever arm L" v={`${analysis.leverArmCm.toFixed(2)} cm`} />
                        <Row k="Total mass m" v={`${(analysis.massKg * 1000).toFixed(0)} g (${analysis.weightN.toFixed(2)} N)`} />
                        <Row k="Drag force F_D" v={`${analysis.dragForceN.toFixed(3)} N`} highlight />
                        <Row k="Tipping torque F_D·h_cp" v={`${analysis.tippingTorqueNm.toFixed(3)} N·m`} />
                        <Row k="Restoring torque m·g·L" v={`${analysis.restoringTorqueNm.toFixed(3)} N·m`} />
                        <Row k="Tipping speed v_tip" v={`${analysis.vTipMs.toFixed(2)} m/s`} />
                        <Row
                          k="Sliding speed v_slide"
                          v={Number.isFinite(analysis.vSlideMs) ? `${analysis.vSlideMs.toFixed(2)} m/s` : 'Blocked'}
                        />
                        <Row
                          k="Safety factor"
                          v={analysis.governingSafetyFactor > 20 ? '> 20' : `${analysis.governingSafetyFactor.toFixed(2)} (${analysis.governingMode})`}
                          highlight
                        />
                      </tbody>
                    </table>
                  </section>

                  {/* Governing Formulas */}
                  <section className="space-y-1 border border-slate-200 bg-slate-50 p-2.5 font-mono text-[10.5px] leading-relaxed text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
                    <div>F_D = ½ ρ C_D A v²  (ρ = 1.225 kg/m³)</div>
                    <div>Tips when F_D·h_cp &gt; m·g·L  →  v_tip = √(2mgL / ρC_DAh_cp)</div>
                    <div>Slides when F_D &gt; μ·m·g  →  v_slide = √(2μmg / ρC_DA)</div>
                  </section>
                </div>
              )}

              {/* TAB 2: GEOMETRY & STRUCTURAL TOGGLES */}
              {activeTab === 'model' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Sheet A-101 Geometry
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setParams({ ...DEFAULT_TOWER_PARAMS });
                        setResetTrigger((t) => t + 1);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 hover:underline dark:text-sky-400"
                    >
                      <RotateCcw className="h-3 w-3" /> Reset 36 cm
                    </button>
                  </div>

                  <div className="space-y-3">
                    <SliderField
                      id="geo-h"
                      label="Overall height"
                      value={params.height}
                      min={20}
                      max={48}
                      step={1}
                      unit="cm"
                      onChange={(v) => setParams((p) => ({ ...p, height: v, flareHeight: Math.round(v * (22 / 36)) }))}
                    />
                    <SliderField
                      id="geo-base"
                      label="Base footprint width"
                      value={params.baseWidth}
                      min={14}
                      max={34}
                      step={0.5}
                      unit="cm"
                      onChange={(v) => setParams((p) => ({ ...p, baseWidth: v }))}
                    />
                    <SliderField
                      id="geo-core"
                      label="Central core width"
                      value={params.coreWidth}
                      min={6}
                      max={14}
                      step={0.5}
                      unit="cm"
                      onChange={(v) => setParams((p) => ({ ...p, coreWidth: v }))}
                    />
                    <SliderField
                      id="geo-flare"
                      label="Buttress flare exponent"
                      value={params.flare}
                      min={1.1}
                      max={3.0}
                      step={0.05}
                      unit=""
                      onChange={(v) => setParams((p) => ({ ...p, flare: v }))}
                    />
                    <SliderField
                      id="geo-braces"
                      label="X-brace levels"
                      value={params.braceLevels}
                      min={2}
                      max={6}
                      step={1}
                      unit="tiers"
                      onChange={(v) => setParams((p) => ({ ...p, braceLevels: v }))}
                    />
                  </div>

                  <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                    <h3 className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Structural Components
                    </h3>
                    <ToggleRow
                      label="Flared buttresses & foundation pads"
                      checked={params.showButtresses}
                      onChange={(v) => setParams((p) => ({ ...p, showButtresses: v }))}
                    />
                    <ToggleRow
                      label="X-bracing (buttress to core)"
                      checked={params.showBracing}
                      onChange={(v) => setParams((p) => ({ ...p, showBracing: v }))}
                    />
                    <ToggleRow
                      label="X-bracing on upper core faces"
                      checked={params.showCoreBracing}
                      onChange={(v) => setParams((p) => ({ ...p, showCoreBracing: v }))}
                    />
                    <ToggleRow
                      label="Venturi channels open (uncheck = glass fill)"
                      checked={params.venturiOpen}
                      onChange={(v) => setParams((p) => ({ ...p, venturiOpen: v }))}
                    />
                    <ToggleRow
                      label="Flared aerodynamic crown horns"
                      checked={params.showCrown}
                      onChange={(v) => setParams((p) => ({ ...p, showCrown: v }))}
                    />
                  </div>

                  <div className="border border-slate-200 bg-slate-50 p-2.5 text-[11px] leading-relaxed text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
                    <strong className="text-slate-900 dark:text-slate-100">Curve equation:</strong>{' '}
                    <span className="font-mono">r(y) = r_core + (r_base − r_core)·(1 − y/{params.flareHeight.toFixed(0)})^{params.flare.toFixed(2)}</span>{' '}
                    up to {params.flareHeight.toFixed(0)} cm, then vertical to the roofline.
                  </div>
                </div>
              )}

              {/* TAB 3: COMPARISON & DRAG CHART */}
              {activeTab === 'compare' && (
                <div className="space-y-5">
                  <ComparisonChart
                    rows={comparisonRows}
                    activePresetId={activePresetId}
                    onSelectPreset={applyPreset}
                  />
                  <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                    <DragChart
                      analysis={analysis}
                      windSpeed={windSpeed}
                      cd={cd}
                      slidingStop={slidingStop}
                    />
                  </div>
                </div>
              )}

              {/* TAB 4: RACKING & VENTURI DEMOS */}
              {activeTab === 'demos' && (
                <div className="space-y-5">
                  {/* Racking / Bracing Demo */}
                  <section className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Racking (X-Bracing) Demo
                      </h3>
                      <span className="font-mono text-[10px] text-slate-500">Deflection exaggerated</span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      An unbraced rectangle leans like a parallelogram. Triangular X-bracing resists shear so the core barely deflects.
                    </p>

                    <SliderField
                      id="rack-push"
                      label="Sideways push at top"
                      value={rackingPushN}
                      min={0}
                      max={25}
                      step={0.5}
                      unit="N"
                      onChange={setRackingPushN}
                    />

                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setRackingBraceOverride(false)}
                        className={`flex-1 border py-1.5 text-[11px] font-medium ${
                          !racking.braced
                            ? 'border-red-500 bg-red-50 text-red-900 dark:border-red-500 dark:bg-red-950/60 dark:text-red-200'
                            : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                        }`}
                      >
                        Unbraced frame
                      </button>
                      <button
                        type="button"
                        onClick={() => setRackingBraceOverride(true)}
                        className={`flex-1 border py-1.5 text-[11px] font-medium ${
                          racking.braced
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-900 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-200'
                            : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                        }`}
                      >
                        Braced (triangles)
                      </button>
                    </div>

                    <div className="border border-slate-200 bg-slate-50 p-2.5 font-mono text-[10.5px] tabular-nums dark:border-slate-700 dark:bg-slate-950">
                      <div>k_eff = k_frame + k_brace · cos²({racking.braceAngleDeg.toFixed(1)}°)</div>
                      <div className="mt-1">
                        k_frame = {racking.kFrameNPerMm.toFixed(2)} N/mm · k_brace = {racking.kBraceNPerMm.toFixed(1)} N/mm
                      </div>
                      <div className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
                        Deflection: {racking.deflectionMm.toFixed(2)} mm ({racking.stiffnessRatio.toFixed(1)}× stiffer braced)
                      </div>
                      <div className="mt-1 font-sans text-[10px] text-slate-500 dark:text-slate-400">
                        Note: Stiffness values are assumed starting parameters to be calibrated by Experiment 3 (ruler / pulley test).
                      </div>
                    </div>
                  </section>

                  {/* Venturi Channel Demo */}
                  <section className="space-y-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Venturi Channel Airflow
                      </h3>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px]">
                        <input
                          type="checkbox"
                          checked={showParticles}
                          onChange={(e) => setShowParticles(e.target.checked)}
                          className="h-3.5 w-3.5 accent-sky-600"
                        />
                        Particles
                      </label>
                    </div>

                    <div className="h-2.5 w-full bg-gradient-to-r from-blue-600 via-cyan-400 via-amber-400 to-red-600" />
                    <div className="flex justify-between font-mono text-[10px] text-slate-500">
                      <span>Slow (ambient)</span>
                      <span>Fast (in channel)</span>
                    </div>

                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setParams((p) => ({ ...p, venturiOpen: true }))}
                        className={`flex-1 border py-1.5 text-[11px] font-medium ${
                          params.venturiOpen
                            ? 'border-sky-600 bg-sky-50 text-sky-900 dark:border-sky-400 dark:bg-sky-950/60 dark:text-sky-200'
                            : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                        }`}
                      >
                        Channels open
                      </button>
                      <button
                        type="button"
                        onClick={() => setParams((p) => ({ ...p, venturiOpen: false }))}
                        className={`flex-1 border py-1.5 text-[11px] font-medium ${
                          !params.venturiOpen
                            ? 'border-sky-600 bg-sky-50 text-sky-900 dark:border-sky-400 dark:bg-sky-950/60 dark:text-sky-200'
                            : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                        }`}
                      >
                        Channels closed
                      </button>
                    </div>

                    <table className="w-full border border-slate-200 font-mono text-[11px] tabular-nums dark:border-slate-700">
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        <Row k="v_channel ≈ v·(A_in/A_gap)" v={`${venturi.vChannelMs.toFixed(2)} m/s (${venturi.speedMultiplier.toFixed(2)}×)`} highlight />
                        <Row k="ΔP = ½ρ(v_ch² − v²)" v={`${venturi.pressureDropPa.toFixed(1)} Pa drop`} />
                        <Row k="Open gap area A_gap" v={`${venturi.gapAreaCm2.toFixed(1)} cm²`} />
                        <Row k="Frontal area A (this view)" v={`${analysis.frontalAreaCm2.toFixed(1)} cm²`} />
                      </tbody>
                    </table>

                    <p className="border border-amber-200 bg-amber-50 p-2 text-[11px] leading-relaxed text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                      Bernoulli trade-off: faster air inside open channels lowers static pressure, which can pull the core sideways. Open gaps cut frontal drag A, so Experiment 4 tests which effect wins overall.
                    </p>
                  </section>
                </div>
              )}

              {/* TAB 5: TRIAL LOG */}
              {activeTab === 'log' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Trial Log ({trialLog.length})
                    </h3>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleRecordTrial}
                        className="bg-sky-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-sky-800"
                      >
                        Record trial
                      </button>
                      <button
                        type="button"
                        onClick={handleExportCsv}
                        disabled={trialLog.length === 0}
                        className="inline-flex items-center gap-1 border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-600 dark:text-slate-200"
                      >
                        <Download className="h-3 w-3" /> CSV
                      </button>
                    </div>
                  </div>

                  {trialLog.length === 0 ? (
                    <div className="border border-dashed border-slate-300 p-6 text-center text-[11px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
                      No trials recorded yet. Adjust wind speed, direction, or preset and click <strong>Record trial</strong>.
                    </div>
                  ) : (
                    <>
                      <div className="max-h-[420px] overflow-auto border border-slate-200 dark:border-slate-700">
                        <table className="w-full text-left font-mono text-[10px] tabular-nums">
                          <thead className="sticky top-0 bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            <tr>
                              <th className="px-1.5 py-1.5 font-medium">ID</th>
                              <th className="px-1.5 py-1.5 font-medium">Preset</th>
                              <th className="px-1.5 py-1.5 font-medium">v / dir</th>
                              <th className="px-1.5 py-1.5 font-medium">m+b</th>
                              <th className="px-1.5 py-1.5 font-medium">Status</th>
                              <th className="px-1 py-1.5" />
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-700/70">
                            {trialLog.map((entry) => (
                              <tr key={entry.id} className="text-slate-800 dark:text-slate-200">
                                <td className="px-1.5 py-1 font-semibold">{entry.id}</td>
                                <td className="px-1.5 py-1 font-sans text-[10.5px]">{entry.presetLabel}</td>
                                <td className="px-1.5 py-1">
                                  {entry.windSpeed.toFixed(1)} / {Math.round(entry.windDirection)}°
                                </td>
                                <td className="px-1.5 py-1">{entry.massGrams + entry.ballastGrams}g</td>
                                <td className="px-1.5 py-1 font-semibold">{entry.status}</td>
                                <td className="px-1 py-1 text-right">
                                  <button
                                    type="button"
                                    aria-label={`Delete trial ${entry.id}`}
                                    onClick={() =>
                                      setTrialLog((prev) => prev.filter((x) => x.id !== entry.id))
                                    }
                                    className="text-slate-400 hover:text-red-600"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTrialLog([])}
                        className="text-[11px] text-slate-500 hover:text-red-600"
                      >
                        Clear all trials
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* TAB 6: EXPORT STL, GLB, TEMPLATES & DOCS */}
              {activeTab === 'export' && (
                <div className="space-y-4">
                  <section className="space-y-2.5">
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Generate Current Model
                    </h3>
                    <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={fitPrinter}
                        onChange={(e) => setFitPrinter(e.target.checked)}
                        className="h-3.5 w-3.5 accent-sky-600"
                      />
                      Fit printer (215 mm tall, Z-up, ≈0.6× scale)
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={handleDownloadStl}
                        disabled={isExporting}
                        className="inline-flex items-center justify-center gap-1.5 bg-sky-700 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-800 disabled:opacity-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download STL
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadGlb}
                        disabled={isExporting}
                        className="inline-flex items-center justify-center gap-1.5 border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download GLB
                      </button>
                    </div>
                    {exportNote && (
                      <div className="border border-emerald-200 bg-emerald-50 p-2 font-mono text-[10.5px] text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
                        {exportNote}
                      </div>
                    )}
                  </section>

                  <section className="space-y-1.5 border-t border-slate-200 pt-3 dark:border-slate-800">
                    <h3 className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Pre-Validated 215 mm Print Files
                    </h3>
                    {[
                      { label: 'Full design (STL, 215 mm)', href: '/export/buttressed_tower_full_print_215mm.stl' },
                      { label: 'No bracing (STL, 215 mm)', href: '/export/buttressed_tower_no_bracing_print_215mm.stl' },
                      { label: 'Core only (STL, 215 mm)', href: '/export/buttressed_tower_core_only_print_215mm.stl' },
                      { label: 'Channels closed (STL, 215 mm)', href: '/export/buttressed_tower_channels_closed_print_215mm.stl' },
                      { label: 'Blender model (GLB)', href: '/export/buttressed_tower.glb' },
                    ].map((f) => (
                      <a
                        key={f.href}
                        href={f.href}
                        download
                        className="flex items-center justify-between border border-slate-200 px-2.5 py-1.5 text-[11px] text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <span>{f.label}</span>
                        <Download className="h-3.5 w-3.5 text-sky-600" />
                      </a>
                    ))}
                  </section>

                  <section className="space-y-1.5 border-t border-slate-200 pt-3 dark:border-slate-800">
                    <h3 className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Hand-Build Templates, Lab Docs & Scripts
                    </h3>
                    {[
                      { label: 'A4 1:1 Buttress Templates (SVG)', href: '/docs/buttress_templates.svg', icon: 'file' },
                      { label: 'Build Guide (36 cm + 215 mm print)', href: '/docs/build_guide.md', icon: 'doc' },
                      { label: '6-Experiment Lab Plan (MD)', href: '/docs/experiment_plan.md', icon: 'doc' },
                      { label: 'Report Template & Scaling Limits', href: '/docs/report_template.md', icon: 'doc' },
                      { label: 'Blender Python Script (.py)', href: '/scripts/blender_build_tower.py', icon: 'code' },
                      { label: 'Standalone Single-File Simulator (.html)', href: '/simulator.html', icon: 'code' },
                    ].map((f) => (
                      <a
                        key={f.href}
                        href={f.href}
                        download
                        className="flex items-center justify-between border border-slate-200 px-2.5 py-1.5 text-[11px] text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          {f.icon === 'code' ? (
                            <FileCode2 className="h-3.5 w-3.5 text-slate-500" />
                          ) : (
                            <FileText className="h-3.5 w-3.5 text-slate-500" />
                          )}
                          {f.label}
                        </span>
                        <Download className="h-3.5 w-3.5 text-sky-600" />
                      </a>
                    ))}
                  </section>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

function Row({ k, v, highlight = false }: { k: string; v: string; highlight?: boolean }) {
  return (
    <tr className={highlight ? 'bg-sky-50/70 dark:bg-sky-950/35' : ''}>
      <td className="px-2 py-1 font-sans text-[11px] text-slate-600 dark:text-slate-400">{k}</td>
      <td className={`px-2 py-1 text-right ${highlight ? 'font-semibold text-slate-950 dark:text-white' : 'text-slate-800 dark:text-slate-200'}`}>
        {v}
      </td>
    </tr>
  );
}

function SliderField({
  id,
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (val: number) => void;
}) {
  return (
    <div>
      <div className="mb-1 flex justify-between">
        <label htmlFor={id} className="font-medium text-slate-800 dark:text-slate-200">
          {label}
        </label>
        <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
          {step < 1 ? value.toFixed(step < 0.1 ? 2 : 1) : value}
          {unit ? ` ${unit}` : ''}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="draft-slider"
      />
    </div>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-2 border border-slate-200 px-2.5 py-2 text-[11px] font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-3.5 w-3.5 accent-sky-600"
      />
    </label>
  );
}
