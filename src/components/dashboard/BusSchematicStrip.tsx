import { useState } from 'react';
import { ArrowRight, BatteryCharging, Cpu, Flame, Info, Sun, Wind, X } from 'lucide-react';
import type { LightingMode, PhysicsState } from '../../engine/physics';

interface BusSchematicStripProps {
  telemetry: PhysicsState;
  lightingMode: LightingMode;
}

type BusNodeId = 'rotor' | 'rectifier' | 'bus' | 'solar' | 'battery' | 'dump';

function PulseConnector({
  watts,
  color,
  reverse = false,
}: {
  watts: number;
  color: 'cyan' | 'yellow' | 'emerald' | 'amber';
  reverse?: boolean;
}) {
  const active = watts > 4;
  // Scale pulse speed smoothly with actual wattage (faster pulses for higher power)
  const durationSec = active ? Math.max(0.45, Math.min(2.2, 2.3 - (watts / 950) * 1.85)) : 2.5;

  const trackColor = {
    cyan: active ? 'bg-cyan-500/35' : 'bg-slate-800',
    yellow: active ? 'bg-yellow-500/35' : 'bg-slate-800',
    emerald: active ? 'bg-emerald-500/35' : 'bg-slate-800',
    amber: active ? 'bg-amber-500/40' : 'bg-slate-800',
  }[color];

  const dotColor = {
    cyan: 'bg-cyan-300 shadow-[0_0_8px_#22d3ee]',
    yellow: 'bg-yellow-300 shadow-[0_0_8px_#facc15]',
    emerald: 'bg-emerald-300 shadow-[0_0_8px_#34d399]',
    amber: 'bg-amber-300 shadow-[0_0_10px_#f59e0b]',
  }[color];

  const arrowColor = {
    cyan: active ? 'text-cyan-400' : 'text-slate-600',
    yellow: active ? 'text-yellow-400' : 'text-slate-600',
    emerald: active ? 'text-emerald-400' : 'text-slate-600',
    amber: active ? 'text-amber-400' : 'text-slate-600',
  }[color];

  return (
    <div className={`flex items-center px-0.5 ${reverse ? 'rotate-180' : ''}`}>
      <div className={`relative h-[3px] w-7 overflow-hidden rounded-full ${trackColor}`}>
        {active && (
          <span
            className={`animate-pulse-travel absolute top-[-2px] left-0 h-[7px] w-2.5 rounded-full ${dotColor}`}
            style={{ animationDuration: `${durationSec}s` }}
          />
        )}
      </div>
      <ArrowRight className={`-ml-1 h-3.5 w-3.5 ${arrowColor}`} />
    </div>
  );
}

export function BusSchematicStrip({ telemetry, lightingMode }: BusSchematicStripProps) {
  const [selectedNode, setSelectedNode] = useState<BusNodeId | null>(null);
  const isDark = lightingMode === 'dark';

  const windActive = telemetry.windPowerW > 5;
  const solarActive = telemetry.solarPowerW > 5;
  const batteryCharging = telemetry.netBusCurrentA > 0.3;
  const dumpActive = telemetry.dumpLoadActive;
  const totalGenW = telemetry.windPowerW + telemetry.solarPowerW;
  const windDcCurrentA = telemetry.windPowerW / Math.max(48, telemetry.busVoltageV);
  const solarDcCurrentA = telemetry.solarPowerW / Math.max(48, telemetry.busVoltageV);
  const dumpCurrentA = telemetry.dumpLoadW / Math.max(48, telemetry.busVoltageV);

  const nodeDetails: Record<
    BusNodeId,
    { title: string; voltage: string; current: string; power: string; status: string; statusTone: string }
  > = {
    rotor: {
      title: '3-Phase Direct-Drive Wind Rotor',
      voltage: `${telemetry.statorAcVoltageV.toFixed(1)} VAC (3φ)`,
      current: `${(telemetry.mechPowerW / Math.max(12, telemetry.statorAcVoltageV * 1.732)).toFixed(1)} A rms`,
      power: `${telemetry.mechPowerW.toFixed(0)} W mech`,
      status: telemetry.overspeedWarning ? 'OVERSPEED WARNING' : telemetry.pitchDeg < 15 ? 'PITCH FEATHERING' : 'HIGH TORQUE',
      statusTone: telemetry.overspeedWarning ? 'text-rose-400' : 'text-cyan-300',
    },
    rectifier: {
      title: '3-Phase Bridge Rectifier & Wind Controller',
      voltage: `${telemetry.busVoltageV.toFixed(2)} V DC`,
      current: `${windDcCurrentA.toFixed(1)} A DC`,
      power: `${telemetry.windPowerW.toFixed(0)} W (87% η)`,
      status: dumpActive ? 'DIVERSION BRAKING' : windActive ? 'MPPT TRACKING' : 'IDLE STANDBY',
      statusTone: dumpActive ? 'text-amber-300' : 'text-cyan-300',
    },
    bus: {
      title: '48V Hybrid DC Main Bus',
      voltage: `${telemetry.busVoltageV.toFixed(2)} V DC`,
      current: `${(windDcCurrentA + solarDcCurrentA).toFixed(1)} A total`,
      power: `${totalGenW.toFixed(0)} W supply`,
      status: telemetry.busVoltageV >= 54.4 ? 'OVERVOLTAGE CLAMP' : 'BUS REGULATED (<54.4V)',
      statusTone: telemetry.busVoltageV >= 54.4 ? 'text-amber-300' : 'text-emerald-300',
    },
    solar: {
      title: 'Solar PV Array & MPPT Controller',
      voltage: `${(telemetry.busVoltageV + 18.4).toFixed(1)} V PV → ${telemetry.busVoltageV.toFixed(1)} V`,
      current: `${solarDcCurrentA.toFixed(1)} A DC`,
      power: `${telemetry.solarPowerW.toFixed(0)} W (95% η)`,
      status: solarActive ? 'MPPT ACTIVE' : 'NO IRRADIANCE',
      statusTone: solarActive ? 'text-yellow-300' : 'text-slate-400',
    },
    battery: {
      title: '48V 16S LiFePO4 Battery Bank',
      voltage: `${telemetry.busVoltageV.toFixed(2)} V`,
      current: `${telemetry.netBusCurrentA >= 0 ? '+' : ''}${telemetry.netBusCurrentA.toFixed(1)} A`,
      power: `${(telemetry.netBusCurrentA * telemetry.busVoltageV).toFixed(0)} W net`,
      status: telemetry.batterySocPct >= 98 ? 'BMS FULL — PROTECTED' : batteryCharging ? 'CHARGING' : 'DISCHARGING',
      statusTone: telemetry.batterySocPct >= 98 ? 'text-amber-300' : 'text-emerald-300',
    },
    dump: {
      title: 'Diversion Dump Load Resistor Bank',
      voltage: `${telemetry.busVoltageV.toFixed(2)} V`,
      current: `${dumpCurrentA.toFixed(1)} A`,
      power: `${telemetry.dumpLoadW.toFixed(0)} W dissipated`,
      status: dumpActive ? 'ACTIVE — ELECTRIC BRAKING' : 'SSR STANDBY (SAFE)',
      statusTone: dumpActive ? 'text-amber-300' : 'text-slate-400',
    },
  };

  const toggleNode = (id: BusNodeId) => {
    setSelectedNode((prev) => (prev === id ? null : id));
  };

  const activeInfo = selectedNode ? nodeDetails[selectedNode] : null;

  return (
    <div className="relative flex flex-col gap-2">
      {/* Interactive Node Inspector Popover */}
      {activeInfo && selectedNode && (
        <div
          className={`flex flex-wrap items-center justify-between gap-4 self-end rounded-xl border px-3.5 py-2 backdrop-blur-md shadow-xl ${
            isDark
              ? 'border-cyan-400/40 bg-slate-950/85 text-slate-100'
              : 'border-sky-500/40 bg-white/90 text-slate-900'
          }`}
        >
          <div className="flex items-center gap-2">
            <Info className="h-3.5 w-3.5 text-cyan-400" />
            <span className="text-xs font-bold">{activeInfo.title}</span>
            <span className={`font-mono text-[10px] font-bold uppercase ${activeInfo.statusTone}`}>
              [{activeInfo.status}]
            </span>
          </div>
          <div className="flex items-center gap-4 font-mono text-[11px] tabular-nums">
            <span>
              <span className="opacity-60">V:</span> <strong>{activeInfo.voltage}</strong>
            </span>
            <span>
              <span className="opacity-60">I:</span> <strong>{activeInfo.current}</strong>
            </span>
            <span>
              <span className="opacity-60">P:</span> <strong>{activeInfo.power}</strong>
            </span>
            <button
              type="button"
              onClick={() => setSelectedNode(null)}
              className="cursor-pointer rounded p-0.5 opacity-60 hover:opacity-100"
              aria-label="Close inspector"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Glassmorphism Schematic Strip */}
      <div
        className={`no-scrollbar flex w-full items-center justify-between gap-2 overflow-x-auto rounded-xl sm:rounded-2xl border px-2.5 py-2 sm:px-3.5 sm:py-2.5 backdrop-blur-md shadow-2xl ${
          isDark
            ? 'border-cyan-500/20 bg-slate-950/75 text-slate-100'
            : 'border-slate-300/80 bg-white/80 text-slate-900'
        }`}
      >
        <div className="flex shrink-0 items-center gap-1">
          {/* Wind Rotor */}
          <button
            type="button"
            onClick={() => toggleNode('rotor')}
            className={`flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left transition-all ${
              selectedNode === 'rotor'
                ? 'ring-2 ring-cyan-400'
                : ''
            } ${
              windActive
                ? isDark
                  ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-100'
                  : 'border-cyan-600/40 bg-cyan-50 text-cyan-950'
                : 'border-slate-700/60 bg-slate-900/50 text-slate-400'
            }`}
          >
            <Wind className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
            <div>
              <div className="text-[10px] font-semibold tracking-wide uppercase">3-Phase Rotor</div>
              <div className="font-mono text-[11px] tabular-nums text-cyan-400">
                {telemetry.rotorRpm.toFixed(0)} RPM
              </div>
            </div>
          </button>

          <PulseConnector watts={telemetry.mechPowerW} color="cyan" />

          {/* Rectifier */}
          <button
            type="button"
            onClick={() => toggleNode('rectifier')}
            className={`flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left transition-all ${
              selectedNode === 'rectifier' ? 'ring-2 ring-cyan-400' : ''
            } ${
              windActive
                ? isDark
                  ? 'border-cyan-500/35 bg-slate-900/75 text-slate-200'
                  : 'border-slate-300 bg-white/90 text-slate-800'
                : 'border-slate-700/60 bg-slate-900/50 text-slate-400'
            }`}
          >
            <Cpu className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
            <div>
              <div className="text-[10px] font-semibold tracking-wide uppercase">Rectifier</div>
              <div className="font-mono text-[11px] tabular-nums text-cyan-400">
                {telemetry.windPowerW.toFixed(0)} W
              </div>
            </div>
          </button>

          <PulseConnector watts={telemetry.windPowerW} color="cyan" />

          {/* 48V DC Bus */}
          <button
            type="button"
            onClick={() => toggleNode('bus')}
            className={`flex cursor-pointer flex-col items-center rounded-xl border px-3 py-1.5 transition-all ${
              selectedNode === 'bus' ? 'ring-2 ring-sky-300' : ''
            } ${
              isDark
                ? 'border-sky-400/55 bg-sky-500/20 text-white shadow-[0_0_16px_rgba(56,189,248,0.2)]'
                : 'border-sky-500/60 bg-sky-100 text-sky-950'
            }`}
          >
            <div className="text-[10px] font-bold tracking-widest text-sky-400 uppercase">48V DC BUS</div>
            <div className="font-mono text-xs font-bold tabular-nums">
              {telemetry.busVoltageV.toFixed(2)} V · {totalGenW.toFixed(0)} W
            </div>
          </button>

          <PulseConnector watts={telemetry.solarPowerW} color="yellow" reverse />

          {/* Solar MPPT */}
          <button
            type="button"
            onClick={() => toggleNode('solar')}
            className={`flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left transition-all ${
              selectedNode === 'solar' ? 'ring-2 ring-yellow-400' : ''
            } ${
              solarActive
                ? isDark
                  ? 'border-yellow-500/40 bg-yellow-500/15 text-yellow-100'
                  : 'border-amber-500/50 bg-amber-50 text-amber-950'
                : 'border-slate-700/60 bg-slate-900/50 text-slate-400'
            }`}
          >
            <Sun className="h-3.5 w-3.5 shrink-0 text-yellow-400" />
            <div>
              <div className="text-[10px] font-semibold tracking-wide uppercase">Solar MPPT</div>
              <div className="font-mono text-[11px] tabular-nums text-yellow-400">
                {telemetry.solarPowerW.toFixed(0)} W
              </div>
            </div>
          </button>
        </div>

        {/* Right Branch: Battery & Dump Load */}
        <div className="flex shrink-0 items-center gap-1">
          <PulseConnector
            watts={batteryCharging ? Math.abs(telemetry.netBusCurrentA * telemetry.busVoltageV) : 0}
            color="emerald"
          />

          <button
            type="button"
            onClick={() => toggleNode('battery')}
            className={`flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left transition-all ${
              selectedNode === 'battery' ? 'ring-2 ring-emerald-400' : ''
            } ${
              batteryCharging
                ? isDark
                  ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-100'
                  : 'border-emerald-600/45 bg-emerald-50 text-emerald-950'
                : 'border-slate-700/60 bg-slate-900/60 text-slate-300'
            }`}
          >
            <BatteryCharging className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <div>
              <div className="text-[10px] font-semibold tracking-wide uppercase">LiFePO4 Bank</div>
              <div className="font-mono text-[11px] tabular-nums text-emerald-400">
                {telemetry.batterySocPct.toFixed(0)}% · {telemetry.netBusCurrentA >= 0 ? '+' : ''}
                {telemetry.netBusCurrentA.toFixed(1)} A
              </div>
            </div>
          </button>

          <PulseConnector watts={dumpActive ? telemetry.dumpLoadW : 0} color="amber" />

          <button
            type="button"
            onClick={() => toggleNode('dump')}
            className={`flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left transition-all ${
              selectedNode === 'dump' ? 'ring-2 ring-amber-400' : ''
            } ${
              dumpActive
                ? 'border-amber-500/80 bg-amber-500/25 text-amber-100 shadow-[0_0_18px_rgba(245,158,11,0.35)]'
                : isDark
                  ? 'border-slate-600/80 bg-slate-900/90 text-slate-100 hover:border-slate-500'
                  : 'border-slate-300 bg-slate-100/95 text-slate-900 hover:border-slate-400'
            }`}
          >
            <Flame
              className={`h-3.5 w-3.5 shrink-0 ${
                dumpActive ? 'animate-pulse text-amber-400' : isDark ? 'text-slate-300' : 'text-slate-600'
              }`}
            />
            <div>
              <div className="text-[10px] font-semibold tracking-wide uppercase">Dump Load</div>
              <div
                className={`font-mono text-[11px] font-semibold tabular-nums ${
                  dumpActive
                    ? 'font-bold text-amber-300'
                    : isDark
                      ? 'text-slate-200'
                      : 'text-slate-700'
                }`}
              >
                {dumpActive ? `${telemetry.dumpLoadW.toFixed(0)} W` : 'STANDBY · READY'}
              </div>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}
