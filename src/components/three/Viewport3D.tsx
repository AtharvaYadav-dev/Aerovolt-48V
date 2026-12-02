import { useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Grid, Lightformer, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { CameraPreset, LightingMode, PhysicsState, SimInputs } from '../../engine/physics';
import { TurbineAssembly } from './TurbineAssembly';
import { WindParticles } from './WindParticles';
import { TipVortexRibbons } from './TipVortexRibbons';
import { CalloutPins } from './CalloutPins';
import { MicrogridEnvironment } from './MicrogridEnvironment';

interface Viewport3DProps {
  physicsRef: React.MutableRefObject<PhysicsState>;
  inputsRef: React.MutableRefObject<SimInputs>;
  telemetry: PhysicsState;
  cameraPreset: CameraPreset;
  presetVersion: number;
  lightingMode: LightingMode;
  stressHeatmap: boolean;
  showAnnotations: boolean;
  showEnvironment: boolean;
  onSelectPreset: (preset: CameraPreset) => void;
  onResetCenterView: () => void;
  onToggleHeatmap: () => void;
  onToggleAnnotations: () => void;
  onToggleEnvironment: () => void;
}

// Dead-center alignment: turbine at (0,0,0), default target at exact (0, 2.2, 0)
const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  full: {
    pos: [3.65, 2.85, 4.55],
    target: [0, 2.2, 0],
  },
  cutaway: {
    pos: [0.76, 3.04, 1.56],
    target: [0, 2.85, 0.78],
  },
  exploded: {
    pos: [1.22, 3.22, 1.98],
    target: [0, 2.85, 0.84],
  },
};

function CameraRig({
  preset,
  presetVersion,
}: {
  preset: CameraPreset;
  presetVersion: number;
}) {
  const { camera, size } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const animatingRef = useRef(false);
  const goalPos = useRef(new THREE.Vector3(...CAMERA_PRESETS[preset].pos));
  const goalTarget = useRef(new THREE.Vector3(...CAMERA_PRESETS[preset].target));
  const basePos = useRef(new THREE.Vector3(...CAMERA_PRESETS[preset].pos));

  const aspect = size.width / Math.max(1, size.height);

  // Dynamically widen FOV and pull back slightly on portrait/mobile aspect ratios
  useEffect(() => {
    const persp = camera as THREE.PerspectiveCamera;
    if ('fov' in persp) {
      const targetFov = aspect < 1 ? Math.min(60, 42 + (1 - aspect) * 28) : 42;
      if (Math.abs(persp.fov - targetFov) > 0.1) {
        persp.fov = targetFov;
        persp.updateProjectionMatrix();
      }
    }
  }, [aspect, camera]);

  useEffect(() => {
    const cfg = CAMERA_PRESETS[preset];
    basePos.current.set(...cfg.pos);
    goalTarget.current.set(...cfg.target);

    if (aspect < 1) {
      const distScale = preset === 'full' ? 1 + (1 - aspect) * 0.72 : 1 + (1 - aspect) * 0.35;
      goalPos.current
        .copy(basePos.current)
        .sub(goalTarget.current)
        .multiplyScalar(distScale)
        .add(goalTarget.current);
    } else {
      goalPos.current.copy(basePos.current);
    }
    animatingRef.current = true;
  }, [preset, presetVersion, aspect]);

  useFrame((_, delta) => {
    if (!animatingRef.current || !controlsRef.current) return;
    const t = Math.min(1, delta * 5.5);
    camera.position.lerp(goalPos.current, t);
    controlsRef.current.target.lerp(goalTarget.current, t);
    controlsRef.current.update();

    if (
      camera.position.distanceTo(goalPos.current) < 0.015 &&
      controlsRef.current.target.distanceTo(goalTarget.current) < 0.015
    ) {
      animatingRef.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.07}
      enablePan
      enableZoom
      enableRotate
      zoomToCursor
      touches={{
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_PAN,
      }}
      minDistance={1.2}
      maxDistance={25}
      maxPolarAngle={Math.PI * 0.495}
      onStart={() => {
        animatingRef.current = false;
      }}
    />
  );
}

/**
 * Local GPU-generated studio reflection environment (zero external HDR network fetches).
 */
function StudioReflectionEnvironment({ isDark }: { isDark: boolean }) {
  return (
    <Environment resolution={256} frames={1}>
      <group rotation={[-Math.PI / 4, 0, 0]}>
        <Lightformer
          form="rect"
          intensity={isDark ? 3.2 : 4.2}
          color="#ffffff"
          position={[0, 6, 2]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[10, 6, 1]}
        />
        <Lightformer
          form="rect"
          intensity={isDark ? 2.4 : 3.0}
          color="#e0f2fe"
          position={[6, 3, 5]}
          rotation={[0, -Math.PI / 3, 0]}
          scale={[6, 4, 1]}
        />
        <Lightformer
          form="ring"
          intensity={isDark ? 3.0 : 1.8}
          color="#38bdf8"
          position={[-5, 2, -6]}
          rotation={[0, Math.PI / 4, 0]}
          scale={5}
        />
        <Lightformer
          form="circle"
          intensity={isDark ? 2.2 : 2.0}
          color="#fde68a"
          position={[2, 4, 4]}
          scale={3}
        />
        <Lightformer
          form="rect"
          intensity={isDark ? 0.9 : 1.5}
          color={isDark ? '#334155' : '#cbd5e1'}
          position={[0, -4, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[14, 14, 1]}
        />
      </group>
    </Environment>
  );
}

export function Viewport3D({
  physicsRef,
  inputsRef,
  telemetry,
  cameraPreset,
  presetVersion,
  lightingMode,
  stressHeatmap,
  showAnnotations,
  showEnvironment,
  onSelectPreset,
  onResetCenterView,
  onToggleHeatmap,
  onToggleAnnotations,
  onToggleEnvironment,
}: Viewport3DProps) {
  const isDark = lightingMode === 'dark';

  return (
    <div className="relative h-full w-full touch-none select-none overflow-hidden">
      <Canvas
        shadows
        dpr={[1, 2]}
        style={{ touchAction: 'none' }}
        camera={{ position: CAMERA_PRESETS.full.pos, fov: 42, near: 0.05, far: 90 }}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.15 }}
      >
        <color attach="background" args={[isDark ? '#070f21' : '#dce6f2']} />
        <fog
          attach="fog"
          args={[
            isDark ? '#070f21' : '#dce6f2',
            showEnvironment ? 14 : 11,
            showEnvironment ? 44 : 28,
          ]}
        />

        <StudioReflectionEnvironment isDark={isDark} />

        {/* Multi-Point Studio CAD Lighting Rig */}
        <hemisphereLight args={['#e0f2fe', '#334155', isDark ? 1.5 : 1.9]} />

        <directionalLight
          position={[6, 10, 7]}
          intensity={isDark ? 2.5 : 2.9}
          color="#ffffff"
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
          shadow-bias={-0.0004}
          shadow-camera-near={1}
          shadow-camera-far={28}
          shadow-camera-left={-6}
          shadow-camera-right={6}
          shadow-camera-top={6}
          shadow-camera-bottom={-3}
        />

        <directionalLight position={[-4, 4.5, -6]} intensity={isDark ? 1.8 : 1.1} color="#38bdf8" />

        <spotLight
          position={[0.75, 3.35, 1.9]}
          angle={0.5}
          penumbra={0.65}
          intensity={isDark ? 5.2 : 3.2}
          distance={6}
          color="#fde68a"
        />

        {showEnvironment ? (
          <MicrogridEnvironment
            physicsRef={physicsRef}
            inputsRef={inputsRef}
            lightingMode={lightingMode}
          />
        ) : (
          <Grid
            position={[0, 0.002, 0]}
            args={[28, 28]}
            cellSize={0.5}
            cellThickness={0.65}
            cellColor={isDark ? '#1e293b' : '#cbd5e1'}
            sectionSize={2.5}
            sectionThickness={1.2}
            sectionColor={isDark ? '#334155' : '#94a3b8'}
            fadeDistance={18}
            fadeStrength={1.15}
            infiniteGrid
          />
        )}

        <TurbineAssembly
          physicsRef={physicsRef}
          inputsRef={inputsRef}
          cameraPreset={cameraPreset}
          lightingMode={lightingMode}
          stressHeatmap={stressHeatmap}
        />

        <WindParticles physicsRef={physicsRef} lightingMode={lightingMode} />

        <TipVortexRibbons
          physicsRef={physicsRef}
          cameraPreset={cameraPreset}
          lightingMode={lightingMode}
        />

        <CalloutPins
          telemetry={telemetry}
          visible={showAnnotations}
          cameraPreset={cameraPreset}
          lightingMode={lightingMode}
        />

        <CameraRig preset={cameraPreset} presetVersion={presetVersion} />
      </Canvas>

      {/* Top-Left Horizontally Scrollable Camera & Scene Toolbar */}
      <div className="pointer-events-auto no-scrollbar absolute top-2.5 right-2.5 left-2.5 z-10 flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 sm:top-3 sm:right-3 sm:left-3">
        <div
          className={`flex shrink-0 flex-nowrap items-center gap-1 rounded-xl border p-1 backdrop-blur-md shadow-lg ${
            isDark
              ? 'border-cyan-500/25 bg-slate-950/75'
              : 'border-slate-300/90 bg-white/85'
          }`}
        >
          {(
            [
              { id: 'full', label: 'Full Turbine', fullLabel: 'Full Turbine View' },
              { id: 'cutaway', label: 'Hub Cutaway', fullLabel: 'Hub Mechanism Cutaway' },
              { id: 'exploded', label: 'Exploded View', fullLabel: 'Exploded Linkage View' },
            ] as const
          ).map((btn) => {
            const active = cameraPreset === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => onSelectPreset(btn.id)}
                className={`shrink-0 cursor-pointer whitespace-nowrap rounded-lg px-2 py-1 text-[11px] font-medium transition-all sm:px-2.5 sm:py-1.5 sm:text-xs ${
                  active
                    ? isDark
                      ? 'bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-400/60 shadow-[0_0_12px_rgba(34,211,238,0.25)]'
                      : 'bg-sky-600 text-white shadow-sm'
                    : isDark
                      ? 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                      : 'text-slate-700 hover:bg-slate-200/80'
                }`}
              >
                <span className="sm:hidden">{btn.label}</span>
                <span className="hidden sm:inline">{btn.fullLabel}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={onResetCenterView}
            title="Reset Center View (Shortcut: R)"
            className={`shrink-0 cursor-pointer whitespace-nowrap rounded-lg px-2 py-1 text-[11px] font-medium transition-all sm:px-2.5 sm:py-1.5 sm:text-xs ${
              isDark
                ? 'border border-slate-700/70 bg-slate-900/80 text-cyan-300 hover:bg-slate-800 hover:text-white'
                : 'border border-slate-300 bg-slate-100 text-sky-700 hover:bg-slate-200'
            }`}
          >
            Reset (R)
          </button>
        </div>

        {/* 3D Environment: ON / OFF Toggle */}
        <button
          type="button"
          onClick={onToggleEnvironment}
          className={`shrink-0 cursor-pointer whitespace-nowrap rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold backdrop-blur-md transition-all shadow-lg sm:py-2 sm:text-xs ${
            showEnvironment
              ? isDark
                ? 'border-sky-400/60 bg-sky-500/20 text-sky-200 shadow-[0_0_14px_rgba(56,189,248,0.22)]'
                : 'border-sky-600/50 bg-sky-600 text-white'
              : isDark
                ? 'border-slate-700/80 bg-slate-950/75 text-slate-300 hover:text-white'
                : 'border-slate-300/90 bg-white/85 text-slate-700'
          }`}
        >
          3D Env: {showEnvironment ? 'ON' : 'OFF'}
        </button>

        {/* Stress / Aero Load Heatmap Toggle */}
        <button
          type="button"
          onClick={onToggleHeatmap}
          className={`shrink-0 cursor-pointer whitespace-nowrap rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold backdrop-blur-md transition-all shadow-lg sm:py-2 sm:text-xs ${
            stressHeatmap
              ? 'border-rose-400/70 bg-gradient-to-r from-amber-500/25 to-rose-500/25 text-rose-200 shadow-[0_0_16px_rgba(244,63,94,0.28)]'
              : isDark
                ? 'border-slate-700/70 bg-slate-950/75 text-slate-300 hover:border-amber-400/50 hover:text-white'
                : 'border-slate-300/90 bg-white/85 text-slate-700 hover:border-amber-500/60'
          }`}
        >
          {stressHeatmap ? 'FEA Stress: ON' : 'FEA Heatmap'}
        </button>

        {/* 3D Annotations Toggle */}
        <button
          type="button"
          onClick={onToggleAnnotations}
          className={`shrink-0 cursor-pointer whitespace-nowrap rounded-xl border px-2.5 py-1.5 text-[11px] font-medium backdrop-blur-md transition-all shadow-lg sm:py-2 sm:text-xs ${
            showAnnotations
              ? isDark
                ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                : 'border-emerald-600/40 bg-emerald-600 text-white'
              : isDark
                ? 'border-slate-700/70 bg-slate-950/75 text-slate-300 hover:text-white'
                : 'border-slate-300/90 bg-white/85 text-slate-700'
          }`}
        >
          Callouts: {showAnnotations ? 'ON' : 'OFF'}
        </button>
      </div>

      {/* FEA Stress Heatmap Legend */}
      {stressHeatmap && (
        <div
          className={`pointer-events-none absolute top-16 left-3 z-10 flex items-center gap-3 rounded-xl border px-3 py-1.5 backdrop-blur-md ${
            isDark
              ? 'border-rose-500/35 bg-slate-950/80 text-slate-200'
              : 'border-rose-400/50 bg-white/85 text-slate-800'
          }`}
        >
          <span className="font-mono text-[10px] font-bold tracking-wider uppercase">
            PETG-CF Blade Root Stress:
          </span>
          <span className="font-mono text-xs font-bold tabular-nums text-amber-400">
            {telemetry.bladeRootMpa.toFixed(1)} MPa
          </span>
          <div className="flex items-center gap-1.5 font-mono text-[9px]">
            <span>0</span>
            <div className="h-2 w-24 rounded-full bg-gradient-to-r from-blue-500 via-emerald-500 via-amber-500 to-red-500" />
            <span>44+ MPa</span>
          </div>
        </div>
      )}
    </div>
  );
}
