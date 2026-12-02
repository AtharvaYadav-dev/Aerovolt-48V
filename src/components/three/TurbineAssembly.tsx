import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { CameraPreset, LightingMode, PhysicsState, SimInputs } from '../../engine/physics';
import {
  createBladeLeadingEdgeGeometry,
  createDynamicSpringSpec,
  createSpinnerNoseGeometry,
  createWindBladeGeometry,
  sampleFeaColor,
  updateBladeHeatmapColors,
  updateDynamicSpringGeometry,
} from './bladeGeometry';

interface TurbineAssemblyProps {
  physicsRef: React.MutableRefObject<PhysicsState>;
  inputsRef: React.MutableRefObject<SimInputs>;
  cameraPreset: CameraPreset;
  lightingMode: LightingMode;
  stressHeatmap: boolean;
}

const HUB_CENTER_Y = 2.85;
const HUB_Z_OFFSET = 0.56;

// Exact linkage constants (blade local frame: +Y radial, +X leading edge, +Z forward wind)
const CRANK_Y = 0.172;
const CRANK_X0 = 0.115;
const CRANK_Z0 = 0.015;
const COLLAR_LUG_X = 0.055;
const COLLAR_LUG_Y = 0.088;
const TIE_ROD_LENGTH = 0.195;

const UP_Y = new THREE.Vector3(0, 1, 0);
const AMBER_DEFAULT = new THREE.Color('#f59e0b');
const BLACK_COLOR = new THREE.Color('#000000');

export function TurbineAssembly({
  physicsRef,
  inputsRef,
  cameraPreset,
  lightingMode,
  stressHeatmap,
}: TurbineAssemblyProps) {
  const yawGroupRef = useRef<THREE.Group>(null);
  const rotorGroupRef = useRef<THREE.Group>(null);
  const collarGroupRef = useRef<THREE.Group>(null);
  const tensionNutRef = useRef<THREE.Group>(null);
  const hubShellRef = useRef<THREE.Group>(null);
  const beaconMatRef = useRef<THREE.MeshStandardMaterial>(null);

  const bladePitchRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const bladeExplodeRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const tieRodRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);

  const explodeFactorRef = useRef(0);

  const tmpPCollar = useMemo(() => new THREE.Vector3(), []);
  const tmpPPin = useMemo(() => new THREE.Vector3(), []);
  const tmpDir = useMemo(() => new THREE.Vector3(), []);
  const tmpMid = useMemo(() => new THREE.Vector3(), []);
  const tmpQuat = useMemo(() => new THREE.Quaternion(), []);
  const tmpSpringColor = useMemo(() => new THREE.Color(), []);

  const bladeGeometry = useMemo(() => createWindBladeGeometry(), []);
  const leadingEdgeGeometry = useMemo(() => createBladeLeadingEdgeGeometry(), []);
  const spinnerGeometry = useMemo(() => createSpinnerNoseGeometry(), []);
  const springSpec = useMemo(() => createDynamicSpringSpec(8.5, 0.044, 0.0085, 180, 10), []);

  useEffect(() => {
    if (!stressHeatmap) {
      updateBladeHeatmapColors(bladeGeometry, 0, false);
    }
  }, [stressHeatmap, bladeGeometry]);

  const materials = useMemo(() => {
    const isDark = lightingMode === 'dark';
    return {
      tower: new THREE.MeshStandardMaterial({
        color: isDark ? '#64748b' : '#475569',
        metalness: 0.78,
        roughness: 0.28,
      }),
      nacelleBody: new THREE.MeshStandardMaterial({
        color: isDark ? '#334155' : '#cbd5e1',
        metalness: 0.65,
        roughness: 0.28,
      }),
      machinedSteel: new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        metalness: 0.92,
        roughness: 0.16,
      }),
      darkSteel: new THREE.MeshStandardMaterial({
        color: '#475569',
        metalness: 0.85,
        roughness: 0.26,
      }),
      swashplateSilver: new THREE.MeshStandardMaterial({
        color: '#cbd5e1',
        metalness: 0.94,
        roughness: 0.15,
      }),
      swashplateCyanAccent: new THREE.MeshStandardMaterial({
        color: '#22d3ee',
        emissive: '#0891b2',
        emissiveIntensity: 0.55,
        metalness: 0.7,
        roughness: 0.2,
      }),
      brassPin: new THREE.MeshStandardMaterial({
        color: '#fbbf24',
        metalness: 0.85,
        roughness: 0.2,
      }),
      springGold: new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        emissive: '#000000',
        emissiveIntensity: 0.0,
        metalness: 0.84,
        roughness: 0.22,
      }),
      bladeComposite: new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        vertexColors: true,
        metalness: 0.18,
        roughness: 0.34,
      }),
      leadingEdgeGlow: new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#22d3ee',
        emissiveIntensity: isDark ? 1.35 : 0.75,
        metalness: 0.4,
        roughness: 0.2,
      }),
      bladeCuff: new THREE.MeshStandardMaterial({
        color: '#1e293b',
        metalness: 0.72,
        roughness: 0.28,
      }),
      copperWinding: new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        emissive: '#92400e',
        emissiveIntensity: 0.25,
        metalness: 0.88,
        roughness: 0.22,
      }),
      // Translucent frosted polycarbonate outer spinner shell (clean coaxial enclosure)
      frostedPolycarbonate: new THREE.MeshPhysicalMaterial({
        color: isDark ? '#cbd5e1' : '#e2e8f0',
        transparent: true,
        opacity: 0.22,
        roughness: 0.15,
        metalness: 0.08,
        clearcoat: 0.85,
        clearcoatRoughness: 0.12,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      tailAccent: new THREE.MeshStandardMaterial({
        color: '#0284c7',
        metalness: 0.52,
        roughness: 0.28,
      }),
    };
  }, [lightingMode]);

  useFrame((state, delta) => {
    const phys = physicsRef.current;
    const inputs = inputsRef.current;
    const dt = Math.min(0.05, delta);

    const targetExplode = cameraPreset === 'exploded' ? 1 : 0;
    explodeFactorRef.current += (targetExplode - explodeFactorRef.current) * Math.min(1, dt * 6);
    const exp = explodeFactorRef.current;

    if (yawGroupRef.current) {
      yawGroupRef.current.rotation.y = phys.yawAngleRad;
    }

    if (rotorGroupRef.current) {
      rotorGroupRef.current.rotation.z = -phys.rotorAngleRad;
    }

    const pitchRad = THREE.MathUtils.degToRad(phys.pitchDeg);
    const beta = -pitchRad;

    const pinX = CRANK_X0 * Math.cos(beta) + CRANK_Z0 * Math.sin(beta);
    const pinY = CRANK_Y;
    const pinZ = -CRANK_X0 * Math.sin(beta) + CRANK_Z0 * Math.cos(beta);

    const dx = pinX - COLLAR_LUG_X;
    const dy = pinY - COLLAR_LUG_Y;
    const dz = Math.sqrt(Math.max(0.001, TIE_ROD_LENGTH * TIE_ROD_LENGTH - dx * dx - dy * dy));
    const baseCollarZ = pinZ + dz;
    const collarZ = baseCollarZ + exp * 0.06;

    if (collarGroupRef.current) {
      collarGroupRef.current.position.z = collarZ;
    }

    // Front tension nut & washer positioned near the nose tip
    const preloadNorm = (inputs.springPreloadN - 50) / 250;
    const nutZ = 0.438 - preloadNorm * 0.022 + exp * 0.14;
    if (tensionNutRef.current) {
      tensionNutRef.current.position.z = nutZ;
      tensionNutRef.current.rotation.z = -preloadNorm * Math.PI * 3;
    }

    if (hubShellRef.current) {
      hubShellRef.current.position.z = exp * 0.42;
    }

    // Helical return spring coaxially seated flush between Swashplate Collar (rear) and Front Tension Nut & Washer (front)
    const springStartZ = collarZ + 0.02;
    const springEndZ = nutZ - 0.022;
    updateDynamicSpringGeometry(springSpec, springStartZ, springEndZ);

    if (stressHeatmap) {
      updateBladeHeatmapColors(bladeGeometry, phys.bladeStressRatio, true);
      sampleFeaColor(phys.springStressRatio, tmpSpringColor);
      materials.springGold.color.copy(tmpSpringColor);
      materials.springGold.emissive.copy(tmpSpringColor);
      materials.springGold.emissiveIntensity = 0.25 + phys.springStressRatio * 0.65;
    } else {
      materials.springGold.color.copy(AMBER_DEFAULT);
      materials.springGold.emissive.copy(BLACK_COLOR);
      materials.springGold.emissiveIntensity = 0.0;
    }

    for (let i = 0; i < 4; i++) {
      const pitchGroup = bladePitchRefs.current[i];
      if (pitchGroup) {
        pitchGroup.rotation.y = beta;
      }

      const explodeGroup = bladeExplodeRefs.current[i];
      if (explodeGroup) {
        explodeGroup.position.y = exp * 0.26;
      }

      const rodGroup = tieRodRefs.current[i];
      if (rodGroup) {
        tmpPCollar.set(COLLAR_LUG_X, COLLAR_LUG_Y, collarZ);
        tmpPPin.set(pinX, pinY + exp * 0.26, pinZ);

        tmpDir.subVectors(tmpPPin, tmpPCollar);
        const dist = tmpDir.length();
        if (dist > 0.0001) {
          tmpDir.divideScalar(dist);
          tmpMid.addVectors(tmpPCollar, tmpPPin).multiplyScalar(0.5);
          tmpQuat.setFromUnitVectors(UP_Y, tmpDir);

          rodGroup.position.copy(tmpMid);
          rodGroup.quaternion.copy(tmpQuat);
          rodGroup.scale.set(1, dist, 1);
        }
      }
    }

    if (beaconMatRef.current) {
      if (phys.dumpLoadActive) {
        const pulse = 0.6 + 0.4 * Math.sin(state.clock.elapsedTime * 10);
        beaconMatRef.current.color.set('#f59e0b');
        beaconMatRef.current.emissive.set('#ef4444');
        beaconMatRef.current.emissiveIntensity = 1.8 * pulse;
      } else if (phys.rotorRpm > 10) {
        beaconMatRef.current.color.set('#10b981');
        beaconMatRef.current.emissive.set('#10b981');
        beaconMatRef.current.emissiveIntensity = 1.25;
      } else {
        beaconMatRef.current.color.set('#38bdf8');
        beaconMatRef.current.emissive.set('#0284c7');
        beaconMatRef.current.emissiveIntensity = 0.6;
      }
    }
  });

  return (
    <group>
      {/* ===================== TOWER & GROUND BASE ===================== */}
      <group position={[0, 0, 0]}>
        <mesh position={[0, 0.04, 0]} receiveShadow castShadow material={materials.darkSteel}>
          <cylinderGeometry args={[0.42, 0.46, 0.08, 32]} />
        </mesh>
        {Array.from({ length: 8 }).map((_, idx) => {
          const a = (idx / 8) * Math.PI * 2;
          return (
            <mesh
              key={idx}
              position={[Math.cos(a) * 0.34, 0.095, Math.sin(a) * 0.34]}
              material={materials.machinedSteel}
            >
              <cylinderGeometry args={[0.022, 0.022, 0.03, 6]} />
            </mesh>
          );
        })}

        <mesh position={[0, 1.38, 0]} castShadow receiveShadow material={materials.tower}>
          <cylinderGeometry args={[0.095, 0.16, 2.6, 28]} />
        </mesh>

        <mesh position={[0, 2.67, 0]} castShadow material={materials.darkSteel}>
          <cylinderGeometry args={[0.145, 0.135, 0.14, 28]} />
        </mesh>
        <mesh position={[0, 2.745, 0]} material={materials.brassPin}>
          <cylinderGeometry args={[0.132, 0.132, 0.025, 28]} />
        </mesh>
      </group>

      {/* ===================== YAWING NACELLE ASSEMBLY ===================== */}
      <group ref={yawGroupRef} position={[0, HUB_CENTER_Y, 0]}>
        <mesh
          position={[0, 0, -0.14]}
          rotation={[Math.PI / 2, 0, 0]}
          castShadow
          receiveShadow
          material={materials.nacelleBody}
        >
          <cylinderGeometry args={[0.19, 0.175, 0.72, 24]} />
        </mesh>

        {/* Nacelle Front Bearing Nose Collar flush to Rotor Rear Backplate */}
        <mesh
          position={[0, 0, 0.31]}
          rotation={[Math.PI / 2, 0, 0]}
          castShadow
          material={materials.darkSteel}
        >
          <cylinderGeometry args={[0.155, 0.19, 0.18, 28]} />
        </mesh>
        <mesh
          position={[0, 0, 0.4]}
          rotation={[Math.PI / 2, 0, 0]}
          material={materials.machinedSteel}
        >
          <cylinderGeometry args={[0.14, 0.155, 0.02, 28]} />
        </mesh>

        {/* Exposed 3-Phase Direct-Drive Stator */}
        <group position={[0, 0, -0.22]}>
          {Array.from({ length: 12 }).map((_, idx) => {
            const a = (idx / 12) * Math.PI * 2;
            return (
              <mesh
                key={idx}
                position={[Math.cos(a) * 0.14, Math.sin(a) * 0.14, 0]}
                rotation={[0, 0, a]}
                material={materials.copperWinding}
              >
                <boxGeometry args={[0.048, 0.036, 0.2]} />
              </mesh>
            );
          })}
          {[-0.1, -0.04, 0.02, 0.08].map((zOff, idx) => (
            <mesh
              key={idx}
              position={[0, 0, zOff]}
              rotation={[Math.PI / 2, 0, 0]}
              material={materials.machinedSteel}
            >
              <torusGeometry args={[0.194, 0.008, 8, 28]} />
            </mesh>
          ))}
        </group>

        <mesh position={[0, -0.12, -0.02]} castShadow material={materials.darkSteel}>
          <boxGeometry args={[0.22, 0.14, 0.34]} />
        </mesh>

        {/* Rear Tail Boom & Swept Yaw Fin */}
        <group position={[0, 0.02, -0.5]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -0.35]} castShadow material={materials.machinedSteel}>
            <cylinderGeometry args={[0.026, 0.034, 0.72, 16]} />
          </mesh>
          <mesh position={[0, 0.18, -0.66]} castShadow material={materials.tailAccent}>
            <boxGeometry args={[0.018, 0.44, 0.34]} />
          </mesh>
          <mesh position={[0, 0.41, -0.7]} rotation={[-0.25, 0, 0]} castShadow material={materials.machinedSteel}>
            <boxGeometry args={[0.022, 0.06, 0.28]} />
          </mesh>
          <mesh position={[0, 0.44, -0.78]}>
            <sphereGeometry args={[0.026, 14, 14]} />
            <meshStandardMaterial ref={beaconMatRef} color="#10b981" emissive="#10b981" emissiveIntensity={1.2} />
          </mesh>
        </group>

        {/* ===================== COAXIAL ROTOR & SELF-REGULATING HUB ===================== */}
        <group ref={rotorGroupRef} position={[0, 0, HUB_Z_OFFSET]}>
          {/* Central Rotor Main Shaft (strictly coaxial at x=0, y=0) */}
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.08]} castShadow material={materials.machinedSteel}>
            <cylinderGeometry args={[0.028, 0.028, 0.82, 24]} />
          </mesh>

          {/* Front Threaded Shaft Section for Tension Nut */}
          {Array.from({ length: 6 }).map((_, idx) => (
            <mesh
              key={idx}
              position={[0, 0, 0.39 + idx * 0.016]}
              rotation={[Math.PI / 2, 0, 0]}
              material={materials.darkSteel}
            >
              <torusGeometry args={[0.0295, 0.0035, 6, 18]} />
            </mesh>
          ))}

          {/* 1. Rear Hub Bulkhead / Backplate (flush against nacelle front bearing at z = -0.145) */}
          <mesh position={[0, 0, -0.142]} rotation={[Math.PI / 2, 0, 0]} castShadow material={materials.machinedSteel}>
            <cylinderGeometry args={[0.228, 0.228, 0.022, 48]} />
          </mesh>

          {/* 2. Cross-Axle Blade Root Block & Orthogonal Axles at z = 0 */}
          <mesh position={[0, 0, 0]} material={materials.machinedSteel}>
            <cylinderGeometry args={[0.021, 0.021, 0.56, 16]} />
          </mesh>
          <mesh position={[0, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={materials.machinedSteel}>
            <cylinderGeometry args={[0.021, 0.021, 0.56, 16]} />
          </mesh>
          <mesh position={[0, 0, 0]} castShadow material={materials.darkSteel}>
            <boxGeometry args={[0.105, 0.105, 0.085]} />
          </mesh>

          {/* 3. Sliding Swashplate Collar (in front of blade axles) */}
          <group ref={collarGroupRef} position={[0, 0, 0.21]}>
            {/* Linear bronze sleeve bushing */}
            <mesh rotation={[Math.PI / 2, 0, 0]} material={materials.brassPin}>
              <cylinderGeometry args={[0.04, 0.04, 0.056, 24]} />
            </mesh>
            {/* Brushed silver swashplate flange disc */}
            <mesh rotation={[Math.PI / 2, 0, 0]} castShadow material={materials.swashplateSilver}>
              <cylinderGeometry args={[0.105, 0.105, 0.026, 36]} />
            </mesh>
            {/* Cyan circumferential telemetry ring */}
            <mesh rotation={[Math.PI / 2, 0, 0]} material={materials.swashplateCyanAccent}>
              <torusGeometry args={[0.106, 0.0045, 8, 36]} />
            </mesh>
            {/* Front spring seat shoulder flush with spring rear */}
            <mesh position={[0, 0, 0.017]} rotation={[Math.PI / 2, 0, 0]} material={materials.darkSteel}>
              <cylinderGeometry args={[0.058, 0.058, 0.012, 24]} />
            </mesh>
            {[0, 1, 2, 3].map((idx) => (
              <group key={idx} rotation={[0, 0, (idx * Math.PI) / 2]}>
                <mesh position={[COLLAR_LUG_X, COLLAR_LUG_Y, 0]} material={materials.brassPin}>
                  <sphereGeometry args={[0.014, 10, 10]} />
                </mesh>
              </group>
            ))}
          </group>

          {/* 4. Helical Return Spring (coaxial around central shaft, seated between Swashplate & Tension Nut) */}
          <mesh geometry={springSpec.geometry} material={materials.springGold} castShadow />

          {/* 5. Front Tension Nut & Washer (at nose tip) */}
          <group ref={tensionNutRef} position={[0, 0, 0.438]}>
            {/* Hex Tension Nut */}
            <mesh rotation={[Math.PI / 2, 0, 0]} castShadow material={materials.brassPin}>
              <cylinderGeometry args={[0.048, 0.048, 0.028, 6]} />
            </mesh>
            {/* Spring-retaining washer flush against spring front */}
            <mesh position={[0, 0, -0.018]} rotation={[Math.PI / 2, 0, 0]} material={materials.machinedSteel}>
              <cylinderGeometry args={[0.058, 0.058, 0.01, 28]} />
            </mesh>
          </group>

          {/* Single-Piece Coaxial Parabolic/Bullet Spinner Nose Cone (Frosted Polycarbonate) */}
          <group ref={hubShellRef}>
            <mesh geometry={spinnerGeometry} material={materials.frostedPolycarbonate} />
            {/* Single subtle, coaxial circumferential edge ring at spinner shoulder */}
            <mesh position={[0, 0, 0.03]} material={materials.swashplateCyanAccent}>
              <torusGeometry args={[0.228, 0.004, 10, 48]} />
            </mesh>
            <mesh position={[0, 0, -0.14]} material={materials.darkSteel}>
              <torusGeometry args={[0.228, 0.006, 10, 48]} />
            </mesh>
          </group>

          {/* 4 Symmetric Blades, Pitch-Bearing Collars, Crank Horns & Ball-Joint Tie-Rods */}
          {[0, 1, 2, 3].map((i) => (
            <group key={i} rotation={[0, 0, (i * Math.PI) / 2]}>
              {/* Symmetrical Ball-Joint Tie-Rod */}
              <group
                ref={(el) => {
                  tieRodRefs.current[i] = el;
                }}
              >
                <mesh material={materials.machinedSteel} castShadow>
                  <cylinderGeometry args={[0.008, 0.008, 1, 10]} />
                </mesh>
                <mesh position={[0, -0.44, 0]} material={materials.brassPin}>
                  <cylinderGeometry args={[0.013, 0.013, 0.1, 10]} />
                </mesh>
                <mesh position={[0, 0.44, 0]} material={materials.brassPin}>
                  <cylinderGeometry args={[0.013, 0.013, 0.1, 10]} />
                </mesh>
              </group>

              {/* Fixed Spinner-Exit Pitch-Bearing Collar */}
              <mesh position={[0, 0.226, 0]} material={materials.darkSteel}>
                <cylinderGeometry args={[0.053, 0.053, 0.028, 24]} />
              </mesh>
              <mesh position={[0, 0.238, 0]} rotation={[Math.PI / 2, 0, 0]} material={materials.machinedSteel}>
                <torusGeometry args={[0.051, 0.004, 8, 24]} />
              </mesh>

              <group
                ref={(el) => {
                  bladeExplodeRefs.current[i] = el;
                }}
              >
                <group
                  ref={(el) => {
                    bladePitchRefs.current[i] = el;
                  }}
                >
                  {/* Rotating Blade Root Cuff */}
                  <mesh position={[0, 0.185, 0]} castShadow material={materials.bladeCuff}>
                    <cylinderGeometry args={[0.046, 0.046, 0.11, 20]} />
                  </mesh>

                  {/* Pitch Horn / Crank Arm */}
                  <mesh
                    position={[CRANK_X0 * 0.5, CRANK_Y, CRANK_Z0 * 0.5]}
                    rotation={[0, 0, -Math.PI / 2]}
                    material={materials.swashplateSilver}
                  >
                    <boxGeometry args={[0.022, CRANK_X0, 0.022]} />
                  </mesh>
                  <mesh position={[CRANK_X0, CRANK_Y, CRANK_Z0]} material={materials.brassPin}>
                    <sphereGeometry args={[0.015, 12, 12]} />
                  </mesh>

                  {/* Satin White / FEA-Mapped Aerodynamic Blade */}
                  <mesh
                    geometry={bladeGeometry}
                    material={materials.bladeComposite}
                    castShadow
                    receiveShadow
                  />
                  {/* Glowing Cyan Leading-Edge Accent Strip */}
                  <mesh geometry={leadingEdgeGeometry} material={materials.leadingEdgeGlow} />
                </group>
              </group>
            </group>
          ))}
        </group>
      </group>
    </group>
  );
}
