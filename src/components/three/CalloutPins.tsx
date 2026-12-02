import { Html } from '@react-three/drei';
import type { CameraPreset, LightingMode, PhysicsState } from '../../engine/physics';

interface CalloutPinsProps {
  telemetry: PhysicsState;
  visible: boolean;
  cameraPreset: CameraPreset;
  lightingMode: LightingMode;
}

interface PinItem {
  id: string;
  position: [number, number, number];
  title: string;
  metric: string;
  sub: string;
  accent: 'cyan' | 'amber' | 'emerald' | 'sky';
  align: 'left' | 'right';
}

export function CalloutPins({
  telemetry,
  visible,
  cameraPreset,
  lightingMode,
}: CalloutPinsProps) {
  if (!visible) return null;

  const isDark = lightingMode === 'dark';
  const collarZWorld =
    0.56 + 0.238 - (telemetry.collarDisplacementMm / 45) * 0.05 + (cameraPreset === 'exploded' ? 0.06 : 0);
  const springZWorld = collarZWorld + 0.11;

  const pins: PinItem[] = [
    {
      id: 'swashplate',
      position: [0.11, 2.86, collarZWorld],
      title: 'Synchronized Swashplate Collar',
      metric: `${telemetry.collarDisplacementMm.toFixed(1)} mm`,
      sub: 'Axial travel / 45.0 mm max',
      accent: 'cyan',
      align: 'right',
    },
    {
      id: 'spring',
      position: [-0.05, 2.84, springZWorld],
      title: 'Return Compression Spring',
      metric: `${telemetry.springForceN.toFixed(0)} N`,
      sub: `Thrust ${telemetry.thrustForceN.toFixed(0)} N · k = 9.5 N/mm`,
      accent: 'amber',
      align: 'left',
    },
    {
      id: 'blade',
      position: [0.06, 3.85, 0.56],
      title: 'Washout-Tapered 3D Blade',
      metric: `${telemetry.pitchDeg.toFixed(1)}° pitch`,
      sub: `Tip speed ${telemetry.tipSpeedMs.toFixed(1)} m/s`,
      accent: 'emerald',
      align: 'right',
    },
    {
      id: 'stator',
      position: [-0.14, 2.94, -0.22],
      title: '3-Phase Direct-Drive Stator',
      metric: `${telemetry.statorAcVoltageV.toFixed(1)} VAC → 48V DC`,
      sub: `${telemetry.windPowerW.toFixed(0)} W rectified`,
      accent: 'sky',
      align: 'left',
    },
  ];

  const dotColors = {
    cyan: 'bg-cyan-400 shadow-[0_0_10px_#22d3ee]',
    amber: 'bg-amber-400 shadow-[0_0_10px_#f59e0b]',
    emerald: 'bg-emerald-400 shadow-[0_0_10px_#34d399]',
    sky: 'bg-sky-400 shadow-[0_0_10px_#38bdf8]',
  };

  const borderColors = {
    cyan: 'border-cyan-400/50',
    amber: 'border-amber-400/50',
    emerald: 'border-emerald-400/50',
    sky: 'border-sky-400/50',
  };

  const metricColors = {
    cyan: isDark ? 'text-cyan-300' : 'text-cyan-700',
    amber: isDark ? 'text-amber-300' : 'text-amber-700',
    emerald: isDark ? 'text-emerald-300' : 'text-emerald-700',
    sky: isDark ? 'text-sky-300' : 'text-sky-700',
  };

  return (
    <group>
      {pins.map((pin) => (
        <Html key={pin.id} position={pin.position} center={false} zIndexRange={[20, 0]}>
          <div
            className={`pointer-events-none flex items-center gap-1.5 select-none ${
              pin.align === 'left' ? '-translate-x-full flex-row-reverse' : ''
            }`}
          >
            {/* Hotspot anchor dot */}
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-white/80 ${dotColors[pin.accent]}`} />

            {/* Leader line */}
            <span className="h-[1px] w-6 shrink-0 bg-gradient-to-r from-cyan-400/90 to-slate-400/40" />

            {/* Glassmorphism Callout Card */}
            <div
              className={`min-w-[164px] rounded-lg border px-2.5 py-1.5 backdrop-blur-md shadow-lg ${
                borderColors[pin.accent]
              } ${
                isDark
                  ? 'bg-slate-950/75 text-slate-100 shadow-black/40'
                  : 'bg-white/85 text-slate-900 shadow-slate-900/15'
              }`}
            >
              <div className="text-[10px] font-semibold tracking-wide uppercase opacity-80">
                {pin.title}
              </div>
              <div className={`font-mono text-xs font-bold tabular-nums ${metricColors[pin.accent]}`}>
                {pin.metric}
              </div>
              <div className="font-mono text-[9px] tabular-nums opacity-65">{pin.sub}</div>
            </div>
          </div>
        </Html>
      ))}
    </group>
  );
}
