import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { PhysicsState } from '../../engine/physics';

interface WindParticlesProps {
  physicsRef: React.MutableRefObject<PhysicsState>;
  lightingMode: 'dark' | 'light';
}

interface ParticleSeed {
  x: number;
  y: number;
  z: number;
  phase: number;
  speedMult: number;
  radiusBias: number;
}

const PARTICLE_COUNT = 130;
const Z_MIN = -4.2;
const Z_MAX = 4.6;
const HUB_Y = 2.85;

export function WindParticles({ physicsRef, lightingMode }: WindParticlesProps) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorObj = useMemo(() => new THREE.Color(), []);

  const seeds = useMemo<ParticleSeed[]>(() => {
    const arr: ParticleSeed[] = [];
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      // Deterministic pseudo-random distribution around rotor swept disc
      const h1 = Math.sin(i * 12.9898) * 43758.5453;
      const h2 = Math.sin(i * 78.233) * 19341.123;
      const h3 = Math.sin(i * 45.164) * 91234.321;
      const r1 = h1 - Math.floor(h1);
      const r2 = h2 - Math.floor(h2);
      const r3 = h3 - Math.floor(h3);

      const angle = r1 * Math.PI * 2;
      const rad = 0.35 + Math.sqrt(r2) * 2.25;
      arr.push({
        x: Math.cos(angle) * rad,
        y: HUB_Y + Math.sin(angle) * rad,
        z: Z_MIN + r3 * (Z_MAX - Z_MIN),
        phase: r1 * 10,
        speedMult: 0.85 + r2 * 0.35,
        radiusBias: rad,
      });
    }
    return arr;
  }, []);

  useFrame((state, delta) => {
    const mesh = meshRef.current;
    if (!mesh) return;

    const phys = physicsRef.current;
    const wind = phys.effectiveWindMs;
    const yaw = phys.yawAngleRad;
    const dt = Math.min(0.05, delta);
    const t = state.clock.elapsedTime;

    // Color shifts from calm slate-cyan to intense bright cyan -> amber in extreme gusts
    const windNorm = Math.min(1, wind / 23);
    const baseHue = lightingMode === 'dark' ? 0.52 - windNorm * 0.42 : 0.56 - windNorm * 0.45;
    const sat = 0.75 + windNorm * 0.25;
    const light = lightingMode === 'dark' ? 0.55 + windNorm * 0.15 : 0.42 + windNorm * 0.12;

    const streakLen = wind < 0.25 ? 0.08 : 0.22 + wind * 0.055;
    const opacityScale = wind < 0.2 ? 0.15 : 1;

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const p = seeds[i];
      const flowSpeed = (0.35 + wind * 0.52) * p.speedMult;
      p.z -= flowSpeed * dt;
      if (p.z < Z_MIN) {
        p.z = Z_MAX;
      }

      // Subtle helical swirl wake behind the rotor (z < 0.4)
      let swirlX = 0;
      let swirlY = 0;
      if (p.z < 0.5 && p.radiusBias < 1.85) {
        const wakeFactor = Math.min(1, (0.5 - p.z) * 0.4) * (phys.rotorRpm / 500);
        const swirlAngle = t * 1.8 + p.phase;
        swirlX = Math.cos(swirlAngle) * 0.09 * wakeFactor;
        swirlY = Math.sin(swirlAngle) * 0.09 * wakeFactor;
      }

      // Slight flow alignment with yaw stream
      const xYaw = p.x * Math.cos(yaw) + p.z * Math.sin(yaw) * 0.15 + swirlX;
      const yStream = p.y + Math.sin(t * 2.1 + p.phase) * 0.025 + swirlY;

      dummy.position.set(xYaw, yStream, p.z);
      dummy.rotation.set(Math.PI / 2, 0, -yaw * 0.4);
      dummy.scale.set(
        (0.8 + windNorm * 0.5) * opacityScale,
        streakLen * opacityScale,
        (0.8 + windNorm * 0.5) * opacityScale
      );
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      // Subtle per-particle brightness shimmer
      const shimmer = 0.92 + 0.08 * Math.sin(t * 4 + p.phase);
      colorObj.setHSL(baseHue, sat, Math.min(0.82, light * shimmer));
      mesh.setColorAt(i, colorObj);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, PARTICLE_COUNT]} frustumCulled={false}>
      <cylinderGeometry args={[0.008, 0.008, 1, 6]} />
      <meshBasicMaterial
        transparent
        opacity={lightingMode === 'dark' ? 0.65 : 0.55}
        toneMapped={false}
      />
    </instancedMesh>
  );
}
