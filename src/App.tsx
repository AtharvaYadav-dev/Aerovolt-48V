import { useCallback, useEffect, useRef, useState } from 'react';
import { MonitorPlay, Moon, ShieldCheck, Sun, Wind } from 'lucide-react';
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
      className={`flex h-screen w-screen flex-col overflow-hidden ${
        isDark ? 'bg-[#070f21] text-slate-100' : 'bg-[#dce6f2] text-slate-900'
      }`}
    >
      {/* Top Glassmorphism Executive Header Bar */}
      <header
        className={`relative z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2 backdrop-blur-md ${
          isDark
            ? 'border-cyan-500/20 bg-slate-950/85 text-slate-100'
            : 'border-slate-300/90 bg-white/85 text-slate-900'
        }`}
      >
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-400/40 bg-cyan-500/15 shadow-[0_0_16px_rgba(34,211,238,0.22)]">
            <Wind className="h-4 w-4 text-cyan-400" />
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight sm:text-base">
              AeroVolt-48V: Self-Regulating Wind Turbine &amp; Hybrid Bus Digital Twin
            </h1>
            <div
              className={`mt-1 inline-flex flex-wrap items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium backdrop-blur-md ${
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

        <div className="flex items-center gap-2">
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
            className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-all ${
              isDark
                ? 'border-slate-700/80 bg-slate-900/80 text-slate-200 hover:border-cyan-400/50'
                : 'border-amber-400/60 bg-amber-50 text-amber-900 hover:bg-amber-100'
            }`}
          >
            {isDark ? <Moon className="h-3.5 w-3.5 text-cyan-400" /> : <Sun className="h-3.5 w-3.5 text-amber-500" />}
            {isDark ? 'Dark Engineering Lab' : 'Daylight CAD Studio'}
          </button>

          <button
            type="button"
            onClick={() => setDemoMode((d) => !d)}
            className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-all ${
              demoMode
                ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200 shadow-[0_0_14px_rgba(16,185,129,0.25)]'
                : isDark
                  ? 'border-slate-700/80 bg-slate-900/80 text-slate-300 hover:border-cyan-400/50'
                  : 'border-slate-300 bg-white text-slate-700 hover:border-sky-500'
            }`}
          >
            <MonitorPlay className="h-3.5 w-3.5" />
            {demoMode ? 'Demo Mode: ON' : 'Presentation Mode'}
          </button>
        </div>
      </header>

      {/* Main Split Workspace: Left 65% Dead-Centered 3D Viewport + Floating Bottom HUD | Right 35% Glass Telemetry */}
      <div className="relative flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left/Center 65%: 3D Canvas Stage so (0, 2.2, 0) is exact visual center */}
        <div className="relative min-h-[380px] flex-1 lg:h-full lg:w-[65%]">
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

          {/* Bottom-Left Floating Attribution Watermark + Interactive 48V Bus Schematic */}
          <div className="pointer-events-none absolute right-3 bottom-3 left-3 z-10 flex flex-col gap-2">
            <div
              className={`pointer-events-none self-start rounded-lg border px-2.5 py-1.5 font-mono text-[9.5px] leading-relaxed tracking-wider backdrop-blur-sm select-none ${
                isDark
                  ? 'border-slate-700/60 bg-slate-950/60 text-slate-200/85'
                  : 'border-slate-400/60 bg-white/70 text-slate-800/90'
              }`}
            >
              <div>CONCEPT ORIGINATOR: METODI METODIEV (AEROTHERM R&amp;D)</div>
              <div>SIMULATION &amp; DIGITAL TWIN DEVELOPER: ATHARVA YADAV</div>
              <div className={isDark ? 'text-cyan-300/90' : 'text-sky-700'}>
                STATUS: R&amp;D KINEMATICS &amp; 48V BUS PREVIEW
              </div>
            </div>

            <div className="pointer-events-auto w-full">
              <BusSchematicStrip telemetry={telemetry} lightingMode={lightingMode} />
            </div>
          </div>
        </div>

        {/* Right 35%: Glassmorphism Executive Telemetry & Control Sidebar */}
        <div
          className={`min-h-0 w-full p-2.5 lg:h-full lg:w-[35%] ${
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
      </div>
    </div>
  );
}

export default App;
