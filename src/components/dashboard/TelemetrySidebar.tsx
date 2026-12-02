import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BatteryCharging,
  Flame,
  Gauge,
  Sliders,
  Sun,
  TrendingUp,
  Wind,
  Zap,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  computePolarCurve,
  MAX_COLLAR_TRAVEL_MM,
  OVERSPEED_RPM_THRESHOLD,
  SAFE_RPM_LIMIT,
  type LightingMode,
  type PhysicsState,
  type SimInputs,
  type TelemetryPoint,
} from '../../engine/physics';

interface TelemetrySidebarProps {
  inputs: SimInputs;
  telemetry: PhysicsState;
  history: TelemetryPoint[];
  lightingMode: LightingMode;
  onUpdateInputs: (patch: Partial<SimInputs>) => void;
  onTriggerGust: () => void;
}

type ChartTab = 'live' | 'polar';

export function TelemetrySidebar({
  inputs,
  telemetry,
  history,
  lightingMode,
  onUpdateInputs,
  onTriggerGust,
}: TelemetrySidebarProps) {
  const [chartTab, setChartTab] = useState<ChartTab>('live');
  const isDark = lightingMode === 'dark';

  const polarCurveData = useMemo(
    () => computePolarCurve(inputs.springPreloadN),
    [inputs.springPreloadN]
  );

  const rpmPct = Math.min(100, (telemetry.rotorRpm / 650) * 100);
  const safeLimitPct = (SAFE_RPM_LIMIT / 650) * 100;
  const isOverSafe = telemetry.rotorRpm > SAFE_RPM_LIMIT;
  const isOverspeed = telemetry.rotorRpm > OVERSPEED_RPM_THRESHOLD;

  const glassCard = isDark
    ? 'border-cyan-500/20 bg-slate-950/72 text-slate-100 backdrop-blur-md shadow-[0_8px_30px_rgba(0,0,0,0.45)]'
    : 'border-slate-300/80 bg-white/80 text-slate-900 backdrop-blur-md shadow-[0_8px_24px_rgba(15,23,42,0.1)]';

  const subCard = isDark
    ? 'border-slate-800/80 bg-slate-900/60'
    : 'border-slate-200/90 bg-slate-100/75';

  return (
    <aside className="flex h-full w-full flex-col gap-2.5 overflow-y-auto pr-0.5">
      {/* Dump Load Mandatory Protection Alert */}
      {telemetry.dumpLoadActive ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/70 bg-amber-500/20 px-3 py-2 text-amber-200 backdrop-blur-md shadow-[0_0_24px_rgba(245,158,11,0.25)]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 animate-pulse text-amber-400" />
            <span className="font-mono text-[11px] font-bold tracking-wider uppercase">
              DUMP LOAD ACTIVE — ELECTRIC BRAKING ENGAGED
            </span>
          </div>
          <span className="font-mono text-xs font-semibold tabular-nums text-amber-300">
            {telemetry.dumpLoadW.toFixed(0)} W
          </span>
        </div>
      ) : (
        <div
          className={`flex items-center justify-between rounded-xl border px-3 py-1.5 backdrop-blur-md ${
            isDark
              ? 'border-emerald-500/30 bg-emerald-950/60 text-emerald-300'
              : 'border-emerald-600/35 bg-emerald-50/90 text-emerald-800'
          }`}
        >
          <span className="flex items-center gap-2 font-mono text-[10px] font-semibold tracking-wider uppercase">
            <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
            48V LiFePO4 BMS NOMINAL — PITCH REGULATION ARMED
          </span>
          <span className="font-mono text-xs font-semibold tabular-nums">
            {telemetry.busVoltageV.toFixed(2)} V
          </span>
        </div>
      )}

      {/* Interactive Controls Panel */}
      <section className={`rounded-2xl border p-3 ${glassCard}`}>
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase opacity-80">
            <Sliders className="h-3.5 w-3.5 text-cyan-400" />
            Testbench Controls
          </div>
          <button
            type="button"
            onClick={onTriggerGust}
            disabled={telemetry.gustActive}
            className={`cursor-pointer rounded-lg px-2.5 py-1 font-mono text-[11px] font-semibold transition-all ${
              telemetry.gustActive
                ? 'border border-amber-400/60 bg-amber-500/20 text-amber-300'
                : 'border border-cyan-400/50 bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30 active:scale-[0.98]'
            }`}
          >
            {telemetry.gustActive
              ? `GUST ACTIVE (${telemetry.gustRemainingSec.toFixed(1)}s)`
              : 'Trigger Gust Spike (22 m/s)'}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className={`rounded-xl border px-2.5 py-2 ${subCard}`}>
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 opacity-75">
                <Wind className="h-3.5 w-3.5 text-cyan-400" />
                Wind Velocity
              </span>
              <span className="font-mono font-bold tabular-nums text-cyan-400">
                {telemetry.effectiveWindMs.toFixed(1)} m/s
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={25}
              step={0.1}
              value={inputs.windSpeedMs}
              onChange={(e) => onUpdateInputs({ windSpeedMs: parseFloat(e.target.value) })}
              className="aerovolt-slider w-full"
              style={
                {
                  '--slider-accent': '#22d3ee',
                  '--slider-glow': 'rgba(34,211,238,0.45)',
                } as React.CSSProperties
              }
            />
          </div>

          <div className={`rounded-xl border px-2.5 py-2 ${subCard}`}>
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 opacity-75">
                <Gauge className="h-3.5 w-3.5 text-amber-400" />
                Spring Preload
              </span>
              <span className="font-mono font-bold tabular-nums text-amber-400">
                {inputs.springPreloadN.toFixed(0)} N
              </span>
            </div>
            <input
              type="range"
              min={50}
              max={300}
              step={5}
              value={inputs.springPreloadN}
              onChange={(e) => onUpdateInputs({ springPreloadN: parseFloat(e.target.value) })}
              className="aerovolt-slider w-full"
              style={
                {
                  '--slider-accent': '#f59e0b',
                  '--slider-glow': 'rgba(245,158,11,0.45)',
                } as React.CSSProperties
              }
            />
          </div>

          <div className={`rounded-xl border px-2.5 py-2 ${subCard}`}>
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 opacity-75">
                <Sun className="h-3.5 w-3.5 text-yellow-400" />
                Solar Input
              </span>
              <span className="font-mono font-bold tabular-nums text-yellow-400">
                {inputs.solarIrradianceWm2.toFixed(0)} W/m²
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1000}
              step={10}
              value={inputs.solarIrradianceWm2}
              onChange={(e) => onUpdateInputs({ solarIrradianceWm2: parseFloat(e.target.value) })}
              className="aerovolt-slider w-full"
              style={
                {
                  '--slider-accent': '#facc15',
                  '--slider-glow': 'rgba(250,204,21,0.45)',
                } as React.CSSProperties
              }
            />
          </div>

          <div className={`rounded-xl border px-2.5 py-2 ${subCard}`}>
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 opacity-75">
                <BatteryCharging className="h-3.5 w-3.5 text-emerald-400" />
                LiFePO4 SoC
              </span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  inputs.batterySocPct >= 98 ? 'text-amber-400' : 'text-emerald-400'
                }`}
              >
                {inputs.batterySocPct.toFixed(0)}%
              </span>
            </div>
            <input
              type="range"
              min={20}
              max={100}
              step={1}
              value={inputs.batterySocPct}
              onChange={(e) => onUpdateInputs({ batterySocPct: parseFloat(e.target.value) })}
              className="aerovolt-slider w-full"
              style={
                {
                  '--slider-accent': inputs.batterySocPct >= 98 ? '#f59e0b' : '#10b981',
                  '--slider-glow': 'rgba(16,185,129,0.45)',
                } as React.CSSProperties
              }
            />
          </div>
        </div>
      </section>

      {/* Live KPI Telemetry Cards */}
      <section className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2">
        <div className={`col-span-2 rounded-2xl border p-2.5 sm:col-span-4 lg:col-span-2 ${glassCard}`}>
          <div className="flex items-baseline justify-between">
            <span className="text-[11px] font-medium tracking-wider uppercase opacity-75">
              Rotor Speed &amp; Overspeed Guard
            </span>
            <div className="flex items-baseline gap-2">
              <span
                className={`font-mono text-lg font-bold tabular-nums ${
                  isOverspeed ? 'text-red-400' : isOverSafe ? 'text-amber-400' : 'text-cyan-400'
                }`}
              >
                {telemetry.rotorRpm.toFixed(0)}{' '}
                <span className="text-xs font-normal opacity-65">RPM</span>
              </span>
              <span className="font-mono text-[10px] opacity-65">
                TSR {telemetry.tipSpeedRatio.toFixed(2)}
              </span>
            </div>
          </div>

          <div className="relative mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-800/80">
            <div
              className={`h-full transition-all duration-100 ${
                isOverspeed
                  ? 'bg-red-500 shadow-[0_0_12px_#ef4444]'
                  : isOverSafe
                    ? 'bg-amber-400 shadow-[0_0_12px_#f59e0b]'
                    : 'bg-gradient-to-r from-cyan-500 to-emerald-400 shadow-[0_0_12px_#22d3ee]'
              }`}
              style={{ width: `${rpmPct}%` }}
            />
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-amber-300"
              style={{ left: `${safeLimitPct}%` }}
              title="Regulated Limit (520 RPM)"
            />
          </div>
          <div className="mt-1 flex justify-between font-mono text-[10px] opacity-60">
            <span>0 RPM</span>
            <span className="text-amber-400">Regulated Limit: {SAFE_RPM_LIMIT} RPM</span>
            <span>650</span>
          </div>
        </div>

        <div className={`rounded-2xl border p-2.5 ${glassCard}`}>
          <div className="text-[10px] uppercase opacity-70">Blade Pitch Angle</div>
          <div className="mt-0.5 flex items-baseline justify-between">
            <span className="font-mono text-lg font-bold tabular-nums text-emerald-400">
              {telemetry.pitchDeg.toFixed(1)}°
            </span>
            <span className="font-mono text-[9px] opacity-70">
              {telemetry.pitchDeg < 10 ? 'FEATHERED' : telemetry.pitchDeg > 23 ? 'HIGH TORQUE' : 'REGULATING'}
            </span>
          </div>
        </div>

        <div className={`rounded-2xl border p-2.5 ${glassCard}`}>
          <div className="text-[10px] uppercase opacity-70">Swashplate Travel</div>
          <div className="mt-0.5 flex items-baseline justify-between">
            <span className="font-mono text-lg font-bold tabular-nums text-cyan-400">
              {telemetry.collarDisplacementMm.toFixed(1)}
              <span className="ml-0.5 text-xs font-normal opacity-70">mm</span>
            </span>
            <span className="font-mono text-[10px] tabular-nums opacity-65">
              / {MAX_COLLAR_TRAVEL_MM.toFixed(0)} mm
            </span>
          </div>
        </div>

        <div className={`rounded-2xl border p-2.5 ${glassCard}`}>
          <div className="flex items-center justify-between text-[10px] uppercase opacity-70">
            <span>Wind / Solar</span>
            <Zap className="h-3 w-3 text-cyan-400" />
          </div>
          <div className="mt-0.5 flex items-baseline gap-1.5 font-mono">
            <span className="text-base font-bold tabular-nums text-cyan-400">
              {telemetry.windPowerW.toFixed(0)}W
            </span>
            <span className="opacity-40">/</span>
            <span className="text-base font-bold tabular-nums text-yellow-400">
              {telemetry.solarPowerW.toFixed(0)}W
            </span>
          </div>
        </div>

        <div className={`rounded-2xl border p-2.5 ${glassCard}`}>
          <div className="flex items-center justify-between text-[10px] uppercase opacity-70">
            <span>48V Bus / Dump</span>
            <Flame className={`h-3 w-3 ${telemetry.dumpLoadActive ? 'text-amber-400' : 'opacity-40'}`} />
          </div>
          <div className="mt-0.5 flex items-baseline gap-1.5 font-mono">
            <span
              className={`text-base font-bold tabular-nums ${
                telemetry.netBusCurrentA >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {telemetry.netBusCurrentA >= 0 ? '+' : ''}
              {telemetry.netBusCurrentA.toFixed(1)}A
            </span>
            <span className="opacity-40">/</span>
            <span
              className={`text-base font-bold tabular-nums ${
                telemetry.dumpLoadActive ? 'text-amber-400' : 'opacity-50'
              }`}
            >
              {telemetry.dumpLoadW.toFixed(0)}W
            </span>
          </div>
        </div>
      </section>

      {/* Multi-Trace Live Telemetry + Pitch Curve & Power Polar Plot */}
      <section className={`flex min-h-[205px] flex-1 flex-col rounded-2xl border p-2.5 ${glassCard}`}>
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-900/50 p-0.5">
            <button
              type="button"
              onClick={() => setChartTab('live')}
              className={`flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold uppercase transition ${
                chartTab === 'live'
                  ? 'bg-cyan-500/25 text-cyan-300 ring-1 ring-cyan-400/50'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Activity className="h-3 w-3" />
              Live Trace
            </button>
            <button
              type="button"
              onClick={() => setChartTab('polar')}
              className={`flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold uppercase transition ${
                chartTab === 'polar'
                  ? 'bg-emerald-500/25 text-emerald-300 ring-1 ring-emerald-400/50'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <TrendingUp className="h-3 w-3" />
              Pitch Curve &amp; Polar
            </button>
          </div>

          {chartTab === 'live' ? (
            <div className="flex items-center gap-2 font-mono text-[9px]">
              <span className="flex items-center gap-1 text-cyan-400">
                <span className="h-1.5 w-2.5 rounded-full bg-cyan-400" />
                Wind
              </span>
              <span className="flex items-center gap-1 text-emerald-400">
                <span className="h-1.5 w-2.5 rounded-full bg-emerald-400" />
                Pitch
              </span>
              <span className="flex items-center gap-1 text-amber-400">
                <span className="h-1.5 w-2.5 rounded-full bg-amber-400" />
                RPM
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 font-mono text-[9px]">
              <span className="flex items-center gap-1 text-rose-400">
                <span className="h-1.5 w-2.5 rounded-full bg-rose-400" />
                Unreg RPM
              </span>
              <span className="flex items-center gap-1 text-cyan-400">
                <span className="h-1.5 w-2.5 rounded-full bg-cyan-400" />
                Reg RPM
              </span>
              <span className="flex items-center gap-1 text-emerald-400">
                <span className="h-1.5 w-2.5 rounded-full bg-emerald-400" />
                Power W
              </span>
            </div>
          )}
        </div>

        <div className="h-[175px] w-full sm:h-[195px] lg:h-auto lg:min-h-[155px] lg:flex-1">
          {chartTab === 'live' ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={history} margin={{ top: 4, right: 2, left: -20, bottom: 0 }}>
                <CartesianGrid stroke={isDark ? '#1e293b' : '#cbd5e1'} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#64748b', fontSize: 10 }}
                  axisLine={{ stroke: '#1e293b' }}
                  tickLine={false}
                  minTickGap={24}
                />
                <YAxis
                  yAxisId="left"
                  domain={[0, 32]}
                  tick={{ fill: '#94a3b8', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  domain={[0, 620]}
                  tick={{ fill: '#f59e0b', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  width={32}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#020617',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    fontSize: '11px',
                    fontFamily: 'ui-monospace, monospace',
                    color: '#f8fafc',
                  }}
                />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="windSpeedMs"
                  name="Wind (m/s)"
                  stroke="#22d3ee"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="pitchDeg"
                  name="Pitch (°)"
                  stroke="#34d399"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="rpm"
                  name="Rotor RPM"
                  stroke="#f59e0b"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={polarCurveData} margin={{ top: 4, right: 2, left: -16, bottom: 0 }}>
                <CartesianGrid stroke={isDark ? '#1e293b' : '#cbd5e1'} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="windMs"
                  type="number"
                  domain={[0, 25]}
                  tick={{ fill: '#64748b', fontSize: 10 }}
                  axisLine={{ stroke: '#1e293b' }}
                  tickLine={false}
                  tickFormatter={(v) => `${v}m/s`}
                />
                <YAxis
                  yAxisId="rpm"
                  domain={[0, 1000]}
                  tick={{ fill: '#94a3b8', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="pwr"
                  orientation="right"
                  domain={[0, 1050]}
                  tick={{ fill: '#34d399', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  width={34}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#020617',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    fontSize: '11px',
                    fontFamily: 'ui-monospace, monospace',
                    color: '#f8fafc',
                  }}
                />
                <ReferenceLine
                  yAxisId="rpm"
                  x={Math.round(telemetry.effectiveWindMs)}
                  stroke="#facc15"
                  strokeDasharray="3 3"
                  strokeWidth={1.5}
                />
                <Line
                  yAxisId="rpm"
                  type="monotone"
                  dataKey="theoreticalRpm"
                  name="Unregulated RPM"
                  stroke="#fb7185"
                  strokeDasharray="4 4"
                  strokeWidth={1.8}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="rpm"
                  type="monotone"
                  dataKey="regulatedRpm"
                  name="Pitch-Regulated RPM"
                  stroke="#22d3ee"
                  strokeWidth={2.2}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="pwr"
                  type="monotone"
                  dataKey="regulatedPowerW"
                  name="Wind Output (W)"
                  stroke="#34d399"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>
    </aside>
  );
}
