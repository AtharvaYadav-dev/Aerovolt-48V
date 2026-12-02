import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronUp,
  MonitorPlay,
  Moon,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Wind,
  X,
} from 'lucide-react';
import {
  createInitialPhysicsState,
  stepPhysics,
  type CameraPreset,
  type LightingMode,
  type PhysicsState,
  type SimInputs,
  type TelemetryPoint,
} from './engine/physics';
import { Viewport3D } from './components/three/Viewport3D';
import { TelemetrySidebar } from './components/dashboard/TelemetrySidebar';
import { BusSchematicStrip } from './components/dashboard/BusSchematicStrip';

const INITIAL_INPUTS: SimInputs = {
  windSpeedMs: 8.5,
  springPreloadN: 120,
  solarIrradianceWm2: 650,
  batterySocPct: 74,
};

const MAX_HISTORY_POINTS = 90;

export function App() {
  const [inputs, setInputs] = useState<SimInputs>(INITIAL_INPUTS);
  const inputsRef = useRef<SimInputs>(INITIAL_INPUTS);

  const physicsRef = useRef<PhysicsState>(createInitialPhysicsState(INITIAL_INPUTS));
  const [telemetry, setTelemetry] = useState<PhysicsState>(() => physicsRef.current);
  const [history, setHistory] = useState<TelemetryPoint[]>(() => {
    const p = physicsRef.current;
    return [
      {
        timeSec: 0,
        label: '0.0s',
        windSpeedMs: Number(p.effectiveWindMs.toFixed(2)),
        pitchDeg: Number(p.pitchDeg.toFixed(2)),
        rpm: Number(p.rotorRpm.toFixed(1)),
        windPowerW: Number(p.windPowerW.toFixed(0)),
        solarPowerW: Number(p.solarPowerW.toFixed(0)),
        dumpPowerW: Number(p.dumpLoadW.toFixed(0)),
      },
    ];
  });

  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('full');
  const [presetVersion, setPresetVersion] = useState(0);
  const [lightingMode, setLightingMode] = useState<LightingMode>('dark');
  const [stressHeatmap, setStressHeatmap] = useState(false);
  const [showAnnotations, setShowAnnotations] = useState(true);
  const [showEnvironment, setShowEnvironment] = useState(true);
  const [demoMode, setDemoMode] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const gustClockRef = useRef({ active: false, elapsed: 0, duration: 5.5 });

  const handleUpdateInputs = useCallback((patch: Partial<SimInputs>) => {
    setInputs((prev) => {
      const next = { ...prev, ...patch };
      inputsRef.current = next;
      return next;
    });
  }, []);

  const handleSelectPreset = useCallback((preset: CameraPreset) => {
    setCameraPreset(preset);
    setPresetVersion((v) => v + 1);
  }, []);

  const handleResetCenterView = useCallback(() => {
    setCameraPreset('full');
    setPresetVersion((v) => v + 1);
  }, []);

  const handleTriggerGust = useCallback(() => {
    gustClockRef.current = { active: true, elapsed: 0, duration: 5.5 };
  }, []);

  // Keyboard shortcut 'R' to reset center camera view
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'r' || e.key === 'R') {
        handleResetCenterView();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleResetCenterView]);

  // Deterministic 60fps physics loop with 10Hz React telemetry & chart sampling
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let elapsedSec = 0;
    let uiAccumSec = 0;

    const tick = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;
      elapsedSec += Math.min(0.05, dt);
      uiAccumSec += Math.min(0.05, dt);

      const nextPhysics = stepPhysics(
        physicsRef.current,
        inputsRef.current,
        dt,
        elapsedSec,
        gustClockRef.current
      );
      physicsRef.current = nextPhysics;

      if (uiAccumSec >= 0.1) {
        uiAccumSec = 0;
        setTelemetry(nextPhysics);
        setHistory((prev) => {
          const point: TelemetryPoint = {
            timeSec: elapsedSec,
            label: `${elapsedSec.toFixed(1)}s`,
            windSpeedMs: Number(nextPhysics.effectiveWindMs.toFixed(2)),
            pitchDeg: Number(nextPhysics.pitchDeg.toFixed(2)),
            rpm: Number(nextPhysics.rotorRpm.toFixed(1)),
            windPowerW: Number(nextPhysics.windPowerW.toFixed(0)),
            solarPowerW: Number(nextPhysics.solarPowerW.toFixed(0)),
            dumpPowerW: Number(nextPhysics.dumpLoadW.toFixed(0)),
          };
          const sliced =
            prev.length >= MAX_HISTORY_POINTS ? prev.slice(prev.length - MAX_HISTORY_POINTS + 1) : prev;
          return [...sliced, point];
        });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Automated Presentation / Demo Mode choreography when toggled ON
  useEffect(() => {
    if (!demoMode) return;

    let stepIdx = 0;
    const runStep = () => {
      const phase = stepIdx % 4;
      if (phase === 0) {
        handleSelectPreset('cutaway');
        handleUpdateInputs({ windSpeedMs: 9.0, springPreloadN: 120, batterySocPct: 76 });
      } else if (phase === 1) {
        handleTriggerGust();
      } else if (phase === 2) {
        handleSelectPreset('exploded');
      } else {
        handleSelectPreset('full');
        handleUpdateInputs({ batterySocPct: 99, windSpeedMs: 12.5 });
      }
      stepIdx++;
    };

    runStep();
    const timer = window.setInterval(runStep, 6000);
    return () => window.clearInterval(timer);
  }, [demoMode, handleSelectPreset, handleTriggerGust, handleUpdateInputs]);

  const isDark = lightingMode === 'dark';

  return (
    <div
      className={`flex h-dvh w-screen flex-col overflow-hidden ${
        isDark ? 'bg-[#070f21] text-slate-100' : 'bg-[#dce6f2] text-slate-900'
      }`}
    >
      {/* Responsive Glassmorphism Executive Header Bar */}
      <header
        className={`relative z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 backdrop-blur-md sm:px-4 sm:py-2 ${
          isDark
            ? 'border-cyan-500/20 bg-slate-950/85 text-slate-100'
            : 'border-slate-300/90 bg-white/85 text-slate-900'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-cyan-400/40 bg-cyan-500/15 shadow-[0_0_16px_rgba(34,211,238,0.22)] sm:h-8 sm:w-8">
            <Wind className="h-3.5 w-3.5 text-cyan-400 sm:h-4 sm:w-4" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-xs font-bold tracking-tight sm:text-sm md:text-base">
              AeroVolt-48V: Self-Regulating Wind Turbine &amp; Hybrid Bus Digital Twin
            </h1>
            <div
              className={`mt-0.5 inline-flex max-w-full flex-wrap items-center gap-1 rounded-full border px-2 py-0.5 text-[9.5px] font-medium backdrop-blur-md sm:mt-1 sm:gap-1.5 sm:px-2.5 sm:text-[11px] ${
                isDark
                  ? 'border-cyan-400/25 bg-slate-900/75 text-slate-300'
                  : 'border-slate-300/90 bg-white/85 text-slate-700'
              }`}
            >
              <span>
                Concept &amp; Mechanical Architecture:{' '}
                <strong className={isDark ? 'text-cyan-300' : 'text-sky-700'}>Metodi Metodiev</strong>
              </span>
              <span className="opacity-40">|</span>
              <span>
                3D Physics &amp; Digital Twin Engineering:{' '}
                <strong className={isDark ? 'text-emerald-300' : 'text-emerald-700'}>Atharva Yadav</strong>
              </span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <div
            className={`hidden xl:flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10px] font-semibold tracking-wider transition-all ${
              demoMode
                ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200 shadow-[0_0_14px_rgba(34,211,238,0.25)]'
                : isDark
                  ? 'border-slate-700/80 bg-slate-900/80 text-slate-300'
                  : 'border-slate-300 bg-slate-100 text-slate-700'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5 text-cyan-400" />
            PROTOTYPE KINEMATICS &amp; 48V BUS VALIDATION — CONFIDENTIAL R&amp;D PREVIEW
          </div>

          <button
            type="button"
            onClick={() => setLightingMode((m) => (m === 'dark' ? 'light' : 'dark'))}
            className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition-all sm:px-2.5 sm:py-1.5 sm:text-xs ${
              isDark
                ? 'border-slate-700/80 bg-slate-900/80 text-slate-200 hover:border-cyan-400/50'
                : 'border-amber-400/60 bg-amber-50 text-amber-900 hover:bg-amber-100'
            }`}
          >
            {isDark ? <Moon className="h-3.5 w-3.5 text-cyan-400" /> : <Sun className="h-3.5 w-3.5 text-amber-500" />}
            <span className="hidden sm:inline">
              {isDark ? 'Dark Engineering Lab' : 'Daylight CAD Studio'}
            </span>
            <span className="sm:hidden">{isDark ? 'Dark Lab' : 'Daylight'}</span>
          </button>

          <button
            type="button"
            onClick={() => setDemoMode((d) => !d)}
            className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition-all sm:px-2.5 sm:py-1.5 sm:text-xs ${
              demoMode
                ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200 shadow-[0_0_14px_rgba(16,185,129,0.25)]'
                : isDark
                  ? 'border-slate-700/80 bg-slate-900/80 text-slate-300 hover:border-cyan-400/50'
                  : 'border-slate-300 bg-white text-slate-700 hover:border-sky-500'
            }`}
          >
            <MonitorPlay className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{demoMode ? 'Demo Mode: ON' : 'Presentation Mode'}</span>
            <span className="sm:hidden">{demoMode ? 'Demo' : 'Present'}</span>
          </button>
        </div>
      </header>

      {/* Main Split Workspace:
          - Desktop (lg+): Left 65% Centered 3D Viewport | Right 35% Glass Telemetry Sidebar
          - Tablet & Mobile (< lg): Full-screen 3D Viewport (80-88%) + Collapsible Slide-Up Drawer */}
      <div className="relative flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* 3D Canvas Stage */}
        <div className="relative h-full w-full flex-1 lg:w-[65%]">
          <Viewport3D
            physicsRef={physicsRef}
            inputsRef={inputsRef}
            telemetry={telemetry}
            cameraPreset={cameraPreset}
            presetVersion={presetVersion}
            lightingMode={lightingMode}
            stressHeatmap={stressHeatmap}
            showAnnotations={showAnnotations}
            showEnvironment={showEnvironment}
            onSelectPreset={handleSelectPreset}
            onResetCenterView={handleResetCenterView}
            onToggleHeatmap={() => setStressHeatmap((h) => !h)}
            onToggleAnnotations={() => setShowAnnotations((a) => !a)}
            onToggleEnvironment={() => setShowEnvironment((e) => !e)}
          />

          {/* Bottom Floating HUD Dock:
              Mobile/Tablet Controls & Telemetry Trigger + Attribution Stamp + Scrollable 48V Bus Strip */}
          <div className="pointer-events-none absolute right-2 bottom-2 left-2 z-10 flex flex-col gap-1.5 sm:right-3 sm:bottom-3 sm:left-3 sm:gap-2">
            <div className="flex flex-wrap items-end justify-between gap-2">
              {/* Compact Attribution Watermark */}
              <div
                className={`pointer-events-none self-start rounded-lg border px-2 py-1 font-mono text-[8px] leading-snug tracking-wider backdrop-blur-sm select-none sm:px-2.5 sm:py-1.5 sm:text-[9.5px] sm:leading-relaxed ${
                  isDark
                    ? 'border-slate-700/60 bg-slate-950/60 text-slate-200/85'
                    : 'border-slate-400/60 bg-white/75 text-slate-800/90'
                }`}
              >
                <div>CONCEPT ORIGINATOR: METODI METODIEV (AEROTHERM R&amp;D)</div>
                <div>SIMULATION &amp; DIGITAL TWIN DEVELOPER: ATHARVA YADAV</div>
                <div className={isDark ? 'text-cyan-300/90' : 'text-sky-700'}>
                  STATUS: R&amp;D KINEMATICS &amp; 48V BUS PREVIEW
                </div>
              </div>

              {/* Tablet & Mobile (< lg) Prominent Collapsible Drawer Trigger */}
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                className={`pointer-events-auto flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold backdrop-blur-md shadow-xl transition-all active:scale-95 lg:hidden ${
                  telemetry.dumpLoadActive
                    ? 'border-amber-400/75 bg-amber-500/25 text-amber-100 shadow-[0_0_18px_rgba(245,158,11,0.35)]'
                    : isDark
                      ? 'border-cyan-400/50 bg-slate-950/85 text-cyan-200 shadow-[0_0_20px_rgba(34,211,238,0.22)]'
                      : 'border-sky-500/60 bg-white/90 text-sky-900 shadow-lg'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-400" />
                <span>Controls &amp; Telemetry</span>
                <span className="rounded-md bg-slate-900/60 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-cyan-300">
                  {telemetry.rotorRpm.toFixed(0)} RPM · {telemetry.effectiveWindMs.toFixed(1)} m/s
                </span>
                <ChevronUp className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="pointer-events-auto w-full">
              <BusSchematicStrip telemetry={telemetry} lightingMode={lightingMode} />
            </div>
          </div>
        </div>

        {/* Desktop (lg+): Right 35% Glassmorphism Executive Telemetry Sidebar */}
        <div
          className={`hidden min-h-0 lg:block lg:h-full lg:w-[35%] lg:p-2.5 ${
            isDark ? 'bg-slate-950/50' : 'bg-slate-200/60'
          }`}
        >
          <TelemetrySidebar
            inputs={inputs}
            telemetry={telemetry}
            history={history}
            lightingMode={lightingMode}
            onUpdateInputs={handleUpdateInputs}
            onTriggerGust={handleTriggerGust}
          />
        </div>

        {/* Tablet & Mobile (< lg): Collapsible Slide-Up Bottom Drawer */}
        {mobileDrawerOpen && (
          <div
            className="fixed inset-0 z-30 bg-slate-950/45 backdrop-blur-[2px] lg:hidden"
            onClick={() => setMobileDrawerOpen(false)}
          />
        )}
        <div
          className={`fixed inset-x-0 bottom-0 z-40 flex max-h-[78dvh] flex-col rounded-t-2xl border-t backdrop-blur-xl shadow-2xl transition-transform duration-300 ease-out lg:hidden ${
            mobileDrawerOpen ? 'translate-y-0' : 'translate-y-full pointer-events-none'
          } ${
            isDark
              ? 'border-cyan-500/30 bg-slate-950/92 text-slate-100'
              : 'border-slate-300 bg-white/95 text-slate-900'
          }`}
        >
          {/* Drawer Handle & Header */}
          <div className="flex shrink-0 items-center justify-between border-b border-slate-800/40 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className="h-1.5 w-8 rounded-full bg-slate-500/50" />
              <span className="text-xs font-bold tracking-wider uppercase">
                Controls &amp; Telemetry
              </span>
              <span className="font-mono text-[11px] text-cyan-400 tabular-nums">
                {telemetry.rotorRpm.toFixed(0)} RPM · {telemetry.pitchDeg.toFixed(1)}°
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(false)}
              className={`flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium ${
                isDark
                  ? 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
                  : 'border-slate-300 bg-slate-100 text-slate-700'
              }`}
              aria-label="Close Controls and Telemetry Drawer"
            >
              <X className="h-3.5 w-3.5" />
              Close
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            <TelemetrySidebar
              inputs={inputs}
              telemetry={telemetry}
              history={history}
              lightingMode={lightingMode}
              onUpdateInputs={handleUpdateInputs}
              onTriggerGust={handleTriggerGust}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
