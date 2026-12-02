import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { CameraPreset, LightingMode, PhysicsState } from '../../engine/physics';

interface TipVortexRibbonsProps {
  physicsRef: React.MutableRefObject<PhysicsState>;
  cameraPreset: CameraPreset;
  lightingMode: LightingMode;
}

const SEGMENTS = 50;
const BLADE_TIP_RADIUS = 1.63;
const HUB_CENTER_Y = 2.85;
const HUB_Z_OFFSET = 0.56;

function createRibbonGeometry(): THREE.BufferGeometry {
  const vertexCount = (SEGMENTS + 1) * 2;
  const positions = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const indices: number[] = [];

  for (let i = 0; i < SEGMENTS; i++) {
    const a = i * 2;
    const b = i * 2 + 1;
    const c = (i + 1) * 2;
    const d = (i + 1) * 2 + 1;
    indices.push(a, c, b);
    indices.push(b, c, d);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}

export function TipVortexRibbons({
  physicsRef,
  cameraPreset,
  lightingMode,
}: TipVortexRibbonsProps) {
  const geometries = useMemo(
    () => [createRibbonGeometry(), createRibbonGeometry(), createRibbonGeometry(), createRibbonGeometry()],
    []
  );
  const explodeRef = useRef(0);
  const headColor = useMemo(() => new THREE.Color(), []);
  const tailColor = useMemo(() => new THREE.Color(), []);
  const tmpColor = useMemo(() => new THREE.Color(), []);

  useFrame((state, delta) => {
    const phys = physicsRef.current;
    const dt = Math.min(0.05, delta);

    const targetExplode = cameraPreset === 'exploded' ? 1 : 0;
    explodeRef.current += (targetExplode - explodeRef.current) * Math.min(1, dt * 6);
    const tipRadius = BLADE_TIP_RADIUS + explodeRef.current * 0.26;

    const wind = phys.effectiveWindMs;
    const omega = (phys.rotorRpm * Math.PI * 2) / 60;
    const wakeLength = wind < 0.3 ? 0.15 : Math.min(4.2, 0.8 + wind * 0.16);
    const effectiveWakeVel = Math.max(1.2, wind * 0.82);

    // Helical twist rate along -Z wake
    const twistPerMeter = omega / effectiveWakeVel;
    const windNorm = Math.min(1, wind / 23);
    const pitchNorm = (28 - phys.pitchDeg) / 24; // 0 (28 deg) -> 1 (4 deg feathered)
    const energyNorm = Math.min(1, windNorm * 0.65 + pitchNorm * 0.35);

    const isDark = lightingMode === 'dark';
    if (isDark) {
      headColor.setHSL(0.52 - energyNorm * 0.43, 0.92, 0.58);
      tailColor.set('#020617');
    } else {
      headColor.setHSL(0.56 - energyNorm * 0.46, 0.85, 0.45);
      tailColor.set('#cbd5e1');
    }

    const ribbonHalfWidthBase = wind < 0.5 ? 0.002 : 0.024 + windNorm * 0.018;
    const yaw = phys.yawAngleRad;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const tClock = state.clock.elapsedTime;

    for (let b = 0; b < 4; b++) {
      const geo = geometries[b];
      const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
      const colAttr = geo.getAttribute('color') as THREE.BufferAttribute;
      const posArr = posAttr.array as Float32Array;
      const colArr = colAttr.array as Float32Array;

      // Match blade world azimuth: rotor rotates by -rotorAngleRad around Z;
      // Blade b points along +Y rotated by b * PI/2 around Z -> angle from +X is PI/2 + b*PI/2 - rotorAngleRad
      const bladeBaseAngle = Math.PI / 2 + (b * Math.PI) / 2 - phys.rotorAngleRad;

      for (let i = 0; i <= SEGMENTS; i++) {
        const u = i / SEGMENTS; // 0 (blade tip) -> 1 (wake tail)
        const sDist = u * wakeLength;

        // Slight radial wake expansion downstream
        const rLocal = tipRadius * (1 + 0.085 * (1 - Math.exp(-sDist * 0.9)));
        // Lag angle along helix (since rotor spins clockwise, wake trails counter-clockwise behind it)
        const theta = bladeBaseAngle + sDist * twistPerMeter * 0.42 + Math.sin(tClock * 3 + u * 5 + b) * 0.015 * u;

        const lx = Math.cos(theta) * rLocal;
        const ly = Math.sin(theta) * rLocal;
        const lz = HUB_Z_OFFSET - sDist;

        // Ribbon width tapers smoothly from tip to tail
        const halfW = ribbonHalfWidthBase * (1 - u * 0.82);
        const rxIn = lx - Math.cos(theta) * halfW;
        const ryIn = ly - Math.sin(theta) * halfW;
        const rxOut = lx + Math.cos(theta) * halfW;
        const ryOut = ly + Math.sin(theta) * halfW;

        // Transform by nacelle yaw around Y-axis at [0, HUB_CENTER_Y, 0]
        const wxIn = rxIn * cosY + lz * sinY;
        const wzIn = -rxIn * sinY + lz * cosY;
        const wxOut = rxOut * cosY + lz * sinY;
        const wzOut = -rxOut * sinY + lz * cosY;

        const vOffset = i * 6;
        posArr[vOffset] = wxIn;
        posArr[vOffset + 1] = HUB_CENTER_Y + ryIn;
        posArr[vOffset + 2] = wzIn;

        posArr[vOffset + 3] = wxOut;
        posArr[vOffset + 4] = HUB_CENTER_Y + ryOut;
        posArr[vOffset + 5] = wzOut;

        const fade = Math.pow(1 - u, 1.45) * (wind < 0.4 ? 0.15 : 1.0);
        tmpColor.copy(tailColor).lerp(headColor, fade);

        colArr[vOffset] = tmpColor.r;
        colArr[vOffset + 1] = tmpColor.g;
        colArr[vOffset + 2] = tmpColor.b;

        colArr[vOffset + 3] = tmpColor.r;
        colArr[vOffset + 4] = tmpColor.g;
        colArr[vOffset + 5] = tmpColor.b;
      }

      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
    }
  });

  return (
    <group>
      {geometries.map((geo, idx) => (
        <group key={idx}>
          {/* Crisp bright vortex core */}
          <mesh geometry={geo} frustumCulled={false}>
            <meshBasicMaterial
              vertexColors
              transparent
              opacity={lightingMode === 'dark' ? 0.88 : 0.68}
              side={THREE.DoubleSide}
              depthWrite={false}
              blending={lightingMode === 'dark' ? THREE.AdditiveBlending : THREE.NormalBlending}
              toneMapped={false}
            />
          </mesh>
          {/* Soft bloom-like outer glow halo */}
          {lightingMode === 'dark' && (
            <mesh geometry={geo} frustumCulled={false} scale={[1.015, 1.015, 1]}>
              <meshBasicMaterial
                vertexColors
                transparent
                opacity={0.32}
                side={THREE.DoubleSide}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
                toneMapped={false}
              />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
}
