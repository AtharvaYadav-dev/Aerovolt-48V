export type CameraPreset = 'full' | 'cutaway' | 'exploded';
export type LightingMode = 'dark' | 'light';

export interface SimInputs {
  windSpeedMs: number; // 0.0 - 25.0 m/s
  springPreloadN: number; // 50 - 300 N
  solarIrradianceWm2: number; // 0 - 1000 W/m^2
  batterySocPct: number; // 20 - 100 %
}

export interface TelemetryPoint {
  timeSec: number;
  label: string;
  windSpeedMs: number;
  pitchDeg: number;
  rpm: number;
  windPowerW: number;
  solarPowerW: number;
  dumpPowerW: number;
}

export interface PolarCurvePoint {
  windMs: number;
  regulatedRpm: number;
  theoreticalRpm: number;
  regulatedPowerW: number;
  pitchDeg: number;
}

export interface PhysicsState {
  // Effective wind (includes active gust spike if triggered)
  effectiveWindMs: number;
  gustActive: boolean;
  gustRemainingSec: number;

  // Mechanical hub & rotor kinematics
  thrustForceN: number;
  springForceN: number;
  collarDisplacementMm: number; // 0 .. 45 mm
  collarVelocityMmS: number;
  pitchDeg: number; // 28.0 deg (startup) -> 4.0 deg (feathered)
  rotorRpm: number;
  rotorAngleRad: number;
  yawAngleRad: number;
  tipSpeedRatio: number;
  tipSpeedMs: number;

  // Structural FEA metrics
  bladeRootMpa: number;
  bladeStressRatio: number; // 0..1 normalized for heatmap
  springStressRatio: number; // 0..1 normalized for heatmap

  // 48V Hybrid DC Bus
  statorAcVoltageV: number;
  windPowerW: number;
  solarPowerW: number;
  baseLoadW: number;
  dumpLoadW: number;
  busVoltageV: number;
  netBusCurrentA: number; // Positive = charging battery, Negative = discharging
  batterySocPct: number;
  dumpLoadActive: boolean;
  overspeedWarning: boolean;
  mechPowerW: number;
}

// Physical constants for AeroVolt-48V 1.7m 3D-printable 4-blade HAWT
export const MAX_COLLAR_TRAVEL_MM = 45.0;
export const PITCH_MAX_DEG = 28.0; // High-torque startup angle
export const PITCH_MIN_DEG = 4.0; // Feathered / flat high-gust angle
export const SPRING_STIFFNESS_N_PER_MM = 9.5; // Return spring k = 9.5 N/mm (9500 N/m)
export const SAFE_RPM_LIMIT = 520;
export const OVERSPEED_RPM_THRESHOLD = 550;
export const BUS_OVERVOLTAGE_V = 54.4;
export const SOC_DUMP_THRESHOLD = 98;

const ROTOR_RADIUS_M = 0.85;
const AIR_DENSITY = 1.225;
const SWEPT_AREA_M2 = Math.PI * ROTOR_RADIUS_M * ROTOR_RADIUS_M; // ~2.27 m^2
const BASE_DC_LOAD_W = 115; // Telemetry & local DC load

export function displacementToPitchDeg(displacementMm: number): number {
  const ratio = Math.max(0, Math.min(1, displacementMm / MAX_COLLAR_TRAVEL_MM));
  return PITCH_MAX_DEG - ratio * (PITCH_MAX_DEG - PITCH_MIN_DEG);
}

export function computeThrustForce(windSpeedMs: number): number {
  // Aerodynamic axial thrust proportional to v^2: F_thrust = 1.20 * v^2
  return 1.2 * windSpeedMs * windSpeedMs;
}

/**
 * Computes equilibrium rotor RPM for a given wind speed & blade pitch.
 */
function computeSteadyStateRpm(
  windSpeedMs: number,
  pitchDeg: number,
  electricBraking: boolean
): number {
  if (windSpeedMs < 1.6) return 0;

  const pitchNorm = (pitchDeg - PITCH_MIN_DEG) / (PITCH_MAX_DEG - PITCH_MIN_DEG); // 0..1
  const torqueFactor = 0.27 + 0.73 * Math.pow(pitchNorm, 0.78);

  const vActive = Math.max(0, windSpeedMs - 1.4);
  const rawRpm =
    495 * (1 - Math.exp(-vActive / 5.4)) * (0.48 + 0.52 * (windSpeedMs / (windSpeedMs + 4.5)));

  const gustSurge = Math.max(0, windSpeedMs - 11.5) * 26.5;
  let targetRpm = (rawRpm + gustSurge) * (0.56 + 0.44 * torqueFactor);

  if (pitchDeg <= 7.0 && windSpeedMs > 16) {
    const featherDamping = 472 + (windSpeedMs - 16) * 3.8 + (pitchDeg - 4.0) * 8.5;
    targetRpm = Math.min(targetRpm, featherDamping);
  }

  if (electricBraking) {
    targetRpm *= 0.93;
  }

  return Math.max(0, Math.min(720, targetRpm));
}

/**
 * Computes unregulated theoretical RPM (if pitch stayed locked at 28 deg without swashplate feathering).
 */
function computeUnregulatedTheoreticalRpm(windSpeedMs: number): number {
  if (windSpeedMs < 1.6) return 0;
  const vActive = Math.max(0, windSpeedMs - 1.4);
  const rawRpm =
    495 * (1 - Math.exp(-vActive / 5.4)) * (0.48 + 0.52 * (windSpeedMs / (windSpeedMs + 4.5)));
  const gustSurge = Math.max(0, windSpeedMs - 11.5) * 38.0;
  return Math.max(0, Math.min(980, rawRpm + gustSurge));
}

function computeWindElectricalPower(
  windSpeedMs: number,
  pitchDeg: number,
  rotorRpm: number
): { mechPowerW: number; windPowerW: number; tipSpeedRatio: number; tipSpeedMs: number } {
  const omegaRadS = (rotorRpm * Math.PI * 2) / 60;
  const tipSpeedMs = omegaRadS * ROTOR_RADIUS_M;
  const tipSpeedRatio = windSpeedMs > 0.3 ? tipSpeedMs / windSpeedMs : 0;

  const rawWindPowerW = 0.5 * AIR_DENSITY * SWEPT_AREA_M2 * Math.pow(windSpeedMs, 3);
  const pitchFactor = Math.sin((pitchDeg * Math.PI) / 180) / Math.sin((28 * Math.PI) / 180);
  const tsrMatch = rotorRpm > 5 ? Math.exp(-Math.pow((tipSpeedRatio - 3.6) / 2.8, 2)) : 0;
  const cp = Math.min(0.42, 0.39 * (0.35 + 0.65 * tsrMatch) * (0.28 + 0.72 * pitchFactor));

  const mechPowerW = windSpeedMs >= 1.6 ? Math.min(1050, rawWindPowerW * cp) : 0;
  const windPowerW = mechPowerW * 0.87;
  return { mechPowerW, windPowerW, tipSpeedRatio, tipSpeedMs };
}

/**
 * Computes structural bending stress (MPa) at 3D-printed PETG-CF blade root & return spring load ratio.
 */
function computeStructuralStress(
  thrustForceN: number,
  rotorRpm: number,
  springForceN: number,
  springPreloadN: number
): { bladeRootMpa: number; bladeStressRatio: number; springStressRatio: number } {
  const omega = (rotorRpm * Math.PI * 2) / 60;
  // Bending stress from axial thrust + centrifugal root tension
  const aeroStressMpa = thrustForceN * 0.042;
  const centrifugalStressMpa = 0.0042 * omega * omega;
  const bladeRootMpa = Math.min(52, aeroStressMpa + centrifugalStressMpa);
  const bladeStressRatio = Math.max(0, Math.min(1, bladeRootMpa / 44));

  const maxSpringForce = springPreloadN + MAX_COLLAR_TRAVEL_MM * SPRING_STIFFNESS_N_PER_MM;
  const activeSpringForce = springPreloadN + springForceN;
  const springStressRatio = Math.max(
    0,
    Math.min(1, (activeSpringForce - springPreloadN) / Math.max(120, maxSpringForce - springPreloadN))
  );

  return { bladeRootMpa, bladeStressRatio, springStressRatio };
}

/**
 * Generates a full 0..25 m/s polar curve comparing unregulated vs. pitch-regulated performance
 * for the active spring preload setting.
 */
export function computePolarCurve(springPreloadN: number): PolarCurvePoint[] {
  const points: PolarCurvePoint[] = [];
  for (let w = 0; w <= 25; w += 1) {
    const thrust = computeThrustForce(w);
    const excess = Math.max(0, thrust - springPreloadN);
    const disp = Math.min(MAX_COLLAR_TRAVEL_MM, excess / SPRING_STIFFNESS_N_PER_MM);
    const pitchDeg = displacementToPitchDeg(disp);
    const regulatedRpm = computeSteadyStateRpm(w, pitchDeg, false);
    const theoreticalRpm = computeUnregulatedTheoreticalRpm(w);
    const { windPowerW } = computeWindElectricalPower(w, pitchDeg, regulatedRpm);

    points.push({
      windMs: w,
      regulatedRpm: Number(regulatedRpm.toFixed(1)),
      theoreticalRpm: Number(theoreticalRpm.toFixed(1)),
      regulatedPowerW: Number(windPowerW.toFixed(0)),
      pitchDeg: Number(pitchDeg.toFixed(1)),
    });
  }
  return points;
}

/**
 * 16S LiFePO4 (48V nominal) open-circuit voltage curve.
 */
export function socToOpenCircuitVoltage(socPct: number): number {
  const s = Math.max(20, Math.min(100, socPct));
  if (s <= 30) {
    return 51.0 + ((s - 20) / 10) * 0.8;
  }
  if (s <= 85) {
    return 51.8 + ((s - 30) / 55) * 1.8;
  }
  if (s <= 97) {
    return 53.6 + ((s - 85) / 12) * 0.7;
  }
  return 54.3 + ((s - 97) / 3) * 0.55;
}

export function createInitialPhysicsState(inputs: SimInputs): PhysicsState {
  const thrust = computeThrustForce(inputs.windSpeedMs);
  const netForce = Math.max(0, thrust - inputs.springPreloadN);
  const disp = Math.min(MAX_COLLAR_TRAVEL_MM, netForce / SPRING_STIFFNESS_N_PER_MM);
  const pitch = displacementToPitchDeg(disp);
  const rpm = computeSteadyStateRpm(inputs.windSpeedMs, pitch, false);
  const springForceN = disp * SPRING_STIFFNESS_N_PER_MM;
  const { mechPowerW, windPowerW, tipSpeedRatio, tipSpeedMs } = computeWindElectricalPower(
    inputs.windSpeedMs,
    pitch,
    rpm
  );
  const stress = computeStructuralStress(thrust, rpm, springForceN, inputs.springPreloadN);

  return {
    effectiveWindMs: inputs.windSpeedMs,
    gustActive: false,
    gustRemainingSec: 0,
    thrustForceN: thrust,
    springForceN: inputs.springPreloadN + springForceN,
    collarDisplacementMm: disp,
    collarVelocityMmS: 0,
    pitchDeg: pitch,
    rotorRpm: rpm,
    rotorAngleRad: 0,
    yawAngleRad: 0,
    tipSpeedRatio,
    tipSpeedMs,
    bladeRootMpa: stress.bladeRootMpa,
    bladeStressRatio: stress.bladeStressRatio,
    springStressRatio: stress.springStressRatio,
    statorAcVoltageV: rpm * 0.112,
    windPowerW,
    solarPowerW: inputs.solarIrradianceWm2 * 0.6 * 0.95,
    baseLoadW: BASE_DC_LOAD_W,
    dumpLoadW: 0,
    busVoltageV: socToOpenCircuitVoltage(inputs.batterySocPct),
    netBusCurrentA: 0,
    batterySocPct: inputs.batterySocPct,
    dumpLoadActive: inputs.batterySocPct >= SOC_DUMP_THRESHOLD,
    overspeedWarning: rpm > OVERSPEED_RPM_THRESHOLD,
    mechPowerW,
  };
}

export function stepPhysics(
  prev: PhysicsState,
  inputs: SimInputs,
  dtRaw: number,
  elapsedSec: number,
  gustTriggerClock: { active: boolean; elapsed: number; duration: number }
): PhysicsState {
  const dt = Math.min(0.05, Math.max(0.001, dtRaw));

  // 1. Gust profile computation (smooth realistic 22 m/s gust envelope)
  let effectiveWind = inputs.windSpeedMs;
  let gustActive = false;
  let gustRemainingSec = 0;

  if (gustTriggerClock.active) {
    gustTriggerClock.elapsed += dt;
    const t = gustTriggerClock.elapsed;
    const dur = gustTriggerClock.duration;
    if (t >= dur) {
      gustTriggerClock.active = false;
    } else {
      gustActive = true;
      gustRemainingSec = Math.max(0, dur - t);
      const peakWind = Math.max(22.0, inputs.windSpeedMs);
      let envelope = 0;
      if (t < 0.7) {
        const u = t / 0.7;
        envelope = u * u * (3 - 2 * u);
      } else if (t < 4.0) {
        envelope = 1.0 + 0.025 * Math.sin(t * 7.5);
      } else {
        const u = (t - 4.0) / (dur - 4.0);
        envelope = 1 - u * u * (3 - 2 * u);
      }
      effectiveWind =
        inputs.windSpeedMs + (peakWind - inputs.windSpeedMs) * Math.min(1.04, Math.max(0, envelope));
    }
  }

  const windTurbulence =
    effectiveWind > 0.5 ? 0.14 * Math.sin(elapsedSec * 1.9) + 0.08 * Math.cos(elapsedSec * 3.7) : 0;
  const windSample = Math.max(0, Math.min(25, effectiveWind + windTurbulence));

  // 2. Aerodynamic axial thrust & second-order spring-collar dynamics
  const thrustForceN = computeThrustForce(windSample);
  const excessForceN = Math.max(0, thrustForceN - inputs.springPreloadN);

  const collarMassKg = 0.85;
  const dampingCoeff = 22.0;
  const springCompressionForceN = prev.collarDisplacementMm * SPRING_STIFFNESS_N_PER_MM;
  const netSpringForce = excessForceN - springCompressionForceN - dampingCoeff * (prev.collarVelocityMmS / 100);
  const accelMmS2 = (netSpringForce / collarMassKg) * 45;

  let nextVelMmS = prev.collarVelocityMmS + accelMmS2 * dt;
  let nextDispMm = prev.collarDisplacementMm + nextVelMmS * dt;

  if (nextDispMm <= 0) {
    nextDispMm = 0;
    if (nextVelMmS < 0) nextVelMmS = 0;
  } else if (nextDispMm >= MAX_COLLAR_TRAVEL_MM) {
    nextDispMm = MAX_COLLAR_TRAVEL_MM;
    if (nextVelMmS > 0) nextVelMmS = 0;
  }

  const pitchDeg = displacementToPitchDeg(nextDispMm);

  // 3. Rotor rotational inertia & speed regulation
  const wasBraking = prev.dumpLoadActive;
  const targetRpm = computeSteadyStateRpm(windSample, pitchDeg, wasBraking);
  const rpmTau = targetRpm > prev.rotorRpm ? 0.55 : 1.15;
  const rotorRpm = prev.rotorRpm + (targetRpm - prev.rotorRpm) * Math.min(1, dt / rpmTau);
  const omegaRadS = (rotorRpm * Math.PI * 2) / 60;
  const rotorAngleRad = (prev.rotorAngleRad + omegaRadS * dt) % (Math.PI * 2);

  const targetYaw = windSample > 0.4 ? 0.06 * Math.sin(elapsedSec * 0.55) : 0;
  const yawAngleRad = prev.yawAngleRad + (targetYaw - prev.yawAngleRad) * Math.min(1, dt * 2.5);

  // 4. Aerodynamic -> Mechanical -> Electrical 3-Phase Conversion
  const { mechPowerW, windPowerW, tipSpeedRatio, tipSpeedMs } = computeWindElectricalPower(
    windSample,
    pitchDeg,
    rotorRpm
  );
  const statorAcVoltageV = rotorRpm * 0.112;

  // 5. Structural FEA Stress Metrics
  const finalSpringForceN = nextDispMm * SPRING_STIFFNESS_N_PER_MM;
  const stress = computeStructuralStress(thrustForceN, rotorRpm, finalSpringForceN, inputs.springPreloadN);

  // 6. Solar MPPT Controller (600Wp array @ 1000 W/m^2, 95% MPPT efficiency)
  const solarPowerW = inputs.solarIrradianceWm2 * 0.6 * 0.95;

  // 7. 48V LiFePO4 Bus Voltage & Mandatory Dump Load Diversion
  const voc = socToOpenCircuitVoltage(inputs.batterySocPct);
  const totalGenW = windPowerW + solarPowerW;
  const excessGenW = totalGenW - BASE_DC_LOAD_W;

  const chargeImpedanceOhm = inputs.batterySocPct > 92 ? 0.085 : 0.045;
  const estChargeCurrentA = excessGenW / Math.max(48, voc);
  const unclampedBusV = voc + estChargeCurrentA * chargeImpedanceOhm;

  const dumpLoadActive =
    inputs.batterySocPct >= SOC_DUMP_THRESHOLD || unclampedBusV >= BUS_OVERVOLTAGE_V;

  let dumpLoadW = 0;
  let busVoltageV = unclampedBusV;
  let netBusCurrentA = estChargeCurrentA;

  if (dumpLoadActive) {
    if (inputs.batterySocPct >= SOC_DUMP_THRESHOLD) {
      dumpLoadW = Math.max(0, totalGenW - BASE_DC_LOAD_W * 0.5);
      netBusCurrentA = Math.min(0.8, Math.max(-BASE_DC_LOAD_W / voc, 0.2));
      busVoltageV = Math.min(54.35, Math.max(voc - 0.1, 54.15));
    } else {
      const maxAllowableChargeA = Math.max(0, (54.25 - voc) / chargeImpedanceOhm);
      const maxAllowableGenW = BASE_DC_LOAD_W + maxAllowableChargeA * 54.25;
      dumpLoadW = Math.max(0, totalGenW - maxAllowableGenW);
      netBusCurrentA = (totalGenW - BASE_DC_LOAD_W - dumpLoadW) / 54.25;
      busVoltageV = 54.25;
    }
  } else {
    busVoltageV = Math.max(48.0, Math.min(54.39, unclampedBusV));
    netBusCurrentA = excessGenW / busVoltageV;
  }

  return {
    effectiveWindMs: windSample,
    gustActive,
    gustRemainingSec,
    thrustForceN,
    springForceN: inputs.springPreloadN + finalSpringForceN,
    collarDisplacementMm: nextDispMm,
    collarVelocityMmS: nextVelMmS,
    pitchDeg,
    rotorRpm,
    rotorAngleRad,
    yawAngleRad,
    tipSpeedRatio,
    tipSpeedMs,
    bladeRootMpa: stress.bladeRootMpa,
    bladeStressRatio: stress.bladeStressRatio,
    springStressRatio: stress.springStressRatio,
    statorAcVoltageV,
    windPowerW,
    solarPowerW,
    baseLoadW: BASE_DC_LOAD_W,
    dumpLoadW,
    busVoltageV,
    netBusCurrentA,
    batterySocPct: inputs.batterySocPct,
    dumpLoadActive,
    overspeedWarning: rotorRpm > OVERSPEED_RPM_THRESHOLD,
    mechPowerW,
  };
}
