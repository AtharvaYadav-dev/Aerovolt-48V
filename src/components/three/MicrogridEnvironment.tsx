import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { LightingMode, PhysicsState, SimInputs } from '../../engine/physics';

interface MicrogridEnvironmentProps {
  physicsRef: React.MutableRefObject<PhysicsState>;
  inputsRef: React.MutableRefObject<SimInputs>;
  lightingMode: LightingMode;
}

/**
 * Generates a crisp procedural monocrystalline solar cell texture (silicon cells + silver busbars).
 */
function createSolarCellTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0c1e3d';
    ctx.fillRect(0, 0, 256, 256);

    const cols = 6;
    const rows = 4;
    const cw = 256 / cols;
    const ch = 256 / rows;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * cw;
        const y = r * ch;
        const grad = ctx.createLinearGradient(x, y, x + cw, y + ch);
        grad.addColorStop(0, '#0f2b5c');
        grad.addColorStop(0.5, '#173e7a');
        grad.addColorStop(1, '#0d2248');
        ctx.fillStyle = grad;
        ctx.fillRect(x + 2, y + 2, cw - 4, ch - 4);

        // Subtle fine busbar lines
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.25)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + cw * 0.33, y + 2);
        ctx.lineTo(x + cw * 0.33, y + ch - 2);
        ctx.moveTo(x + cw * 0.66, y + 2);
        ctx.lineTo(x + cw * 0.66, y + ch - 2);
        ctx.stroke();
      }
    }

    // Brighter cell borders
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 2;
    for (let c = 0; c <= cols; c++) {
      ctx.beginPath();
      ctx.moveTo(c * cw, 0);
      ctx.lineTo(c * cw, 256);
      ctx.stroke();
    }
    for (let r = 0; r <= rows; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * ch);
      ctx.lineTo(256, r * ch);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates procedural rolling hills & distant mountain ridge terrain around the flat test pad.
 */
function createTerrainGeometry(isDark: boolean): THREE.BufferGeometry {
  const size = 64;
  const segs = 84;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  const padColor = new THREE.Color(isDark ? '#141e2e' : '#9aa89b');
  const grassColor = new THREE.Color(isDark ? '#132a24' : '#658361');
  const ridgeColor = new THREE.Color(isDark ? '#1e293b' : '#7a8793');
  const peakColor = new THREE.Color(isDark ? '#334155' : '#9fb0bd');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);

    // Keep central r < 4.5m completely flat for turbine, solar array, shelter & anemometer
    const blend = THREE.MathUtils.smoothstep(r, 4.6, 11.5);
    const ridgeBlend = THREE.MathUtils.smoothstep(r, 12.0, 26.0);

    // Deterministic multi-octave gentle hills + distant mountain silhouette
    const hill =
      Math.sin(x * 0.24 + 0.5) * Math.cos(z * 0.22 - 0.3) * 0.85 +
      Math.sin(x * 0.52 - z * 0.38) * 0.32;
    const mountain =
      Math.abs(Math.sin(x * 0.14 + 1.1) * Math.cos(z * 0.12 + 0.7)) * 3.8 +
      Math.max(0, Math.sin(r * 0.22)) * 1.4;

    // Slight bias so rear horizon (-Z) rises slightly higher than front (+Z) camera view
    const rearMask = THREE.MathUtils.smoothstep(-z, -6, 18);
    const y = blend * Math.max(0, hill + 0.4) + ridgeBlend * mountain * (0.45 + 0.75 * rearMask);

    pos.setY(i, y - 0.012);

    if (r < 4.6) {
      tmp.copy(padColor);
    } else if (y < 1.2) {
      tmp.copy(padColor).lerp(grassColor, Math.min(1, (r - 4.6) / 4));
    } else if (y < 2.8) {
      tmp.copy(grassColor).lerp(ridgeColor, (y - 1.2) / 1.6);
    } else {
      tmp.copy(ridgeColor).lerp(peakColor, Math.min(1, (y - 2.8) / 2.2));
    }

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export function MicrogridEnvironment({
  physicsRef,
  inputsRef,
  lightingMode,
}: MicrogridEnvironmentProps) {
  const isDark = lightingMode === 'dark';

  const anemometerSpinRef = useRef<THREE.Group>(null);
  const weatherVaneRef = useRef<THREE.Group>(null);
  const dumpAuraMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const cabinetLedMatRef = useRef<THREE.MeshStandardMaterial>(null);

  const solarTexture = useMemo(() => createSolarCellTexture(), []);
  const terrainGeo = useMemo(() => createTerrainGeometry(isDark), [isDark]);

  const solarCellMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: solarTexture,
        color: '#ffffff',
        emissive: '#1d4ed8',
        emissiveIntensity: 0.22,
        metalness: 0.65,
        roughness: 0.18,
      }),
    [solarTexture]
  );

  const dumpCoilMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#64748b',
        metalness: 0.45,
        roughness: 0.35,
        toneMapped: false,
      }),
    []
  );

  // Armored power conduit paths from turbine base (0,0,0) and solar array (-1.85, 0, 0.2) to shelter (1.95, 0, -1.05)
  const conduitTurbineGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.32, 0.04, -0.15),
      new THREE.Vector3(0.75, 0.025, -0.55),
      new THREE.Vector3(1.35, 0.025, -0.88),
      new THREE.Vector3(1.75, 0.12, -1.02),
    ]);
    return new THREE.TubeGeometry(curve, 24, 0.022, 8, false);
  }, []);

  const conduitSolarGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.4, 0.04, -0.25),
      new THREE.Vector3(-0.4, 0.025, -0.75),
      new THREE.Vector3(0.8, 0.025, -1.02),
      new THREE.Vector3(1.72, 0.1, -1.06),
    ]);
    return new THREE.TubeGeometry(curve, 28, 0.02, 8, false);
  }, []);

  useFrame((state, delta) => {
    const phys = physicsRef.current;
    const inputs = inputsRef.current;
    const dt = Math.min(0.05, delta);

    // 1. Anemometer cups rotate proportionally to live wind speed
    if (anemometerSpinRef.current) {
      const cupOmega = phys.effectiveWindMs * 1.45; // rad/s
      anemometerSpinRef.current.rotation.y += cupOmega * dt;
    }

    // 2. Wind vane tracks nacelle yaw alignment
    if (weatherVaneRef.current) {
      weatherVaneRef.current.rotation.y = phys.yawAngleRad;
    }

    // 3. Solar array specular/sheen scales dynamically with Solar Irradiance slider (0..1000 W/m^2)
    const sunNorm = inputs.solarIrradianceWm2 / 1000;
    solarCellMaterial.emissiveIntensity = 0.04 + sunNorm * 0.42;
    solarCellMaterial.roughness = 0.28 - sunNorm * 0.18;

    // 4. Rooftop Dump Load Resistor Heatsink glow when Dump Load Active
    if (dumpAuraMatRef.current) {
      if (phys.dumpLoadActive) {
        const powerNorm = Math.min(1, phys.dumpLoadW / 900);
        const pulse = 0.85 + 0.15 * Math.sin(state.clock.elapsedTime * 7);
        dumpCoilMaterial.color.set('#f97316');
        dumpCoilMaterial.emissive.set('#ef4444');
        dumpCoilMaterial.emissiveIntensity = (1.1 + powerNorm * 1.6) * pulse;
        dumpAuraMatRef.current.opacity = (0.18 + powerNorm * 0.28) * pulse;
      } else {
        dumpCoilMaterial.color.set('#64748b');
        dumpCoilMaterial.emissive.set('#000000');
        dumpCoilMaterial.emissiveIntensity = 0;
        dumpAuraMatRef.current.opacity = 0;
      }
    }

    // 5. Shelter status LED indicator
    if (cabinetLedMatRef.current) {
      if (phys.dumpLoadActive) {
        cabinetLedMatRef.current.color.set('#f59e0b');
        cabinetLedMatRef.current.emissive.set('#f59e0b');
        cabinetLedMatRef.current.emissiveIntensity = 1.8;
      } else {
        cabinetLedMatRef.current.color.set('#10b981');
        cabinetLedMatRef.current.emissive.set('#10b981');
        cabinetLedMatRef.current.emissiveIntensity = 1.4;
      }
    }
  });

  const galvanizedColor = isDark ? '#94a3b8' : '#64748b';

  return (
    <group>
      {/* ===================== ROLLING HILLS & MOUNTAIN RIDGE TERRAIN ===================== */}
      <mesh geometry={terrainGeo} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.92} metalness={0.05} />
      </mesh>

      {/* ===================== CONCRETE TEST SITE FOUNDATION PAD ===================== */}
      <group position={[0, 0, 0]}>
        <mesh position={[0, 0.008, 0]} receiveShadow>
          <cylinderGeometry args={[1.15, 1.22, 0.02, 8]} />
          <meshStandardMaterial color={isDark ? '#334155' : '#94a3b8'} roughness={0.85} metalness={0.1} />
        </mesh>
        {/* Safety perimeter ring */}
        <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.92, 0.96, 32]} />
          <meshBasicMaterial color="#eab308" transparent opacity={0.65} />
        </mesh>
      </group>

      {/* ===================== 2-ROW MONOCRYSTALLINE SOLAR ARRAY ===================== */}
      <group position={[-1.95, 0, 0.15]} rotation={[0, 0.22, 0]}>
        {[0, 1].map((rowIdx) => {
          const zRow = rowIdx === 0 ? -0.52 : 0.52;
          return (
            <group key={rowIdx} position={[0, 0, zRow]}>
              {/* Concrete footing pad */}
              <mesh position={[0, 0.015, 0]} receiveShadow>
                <boxGeometry args={[1.65, 0.03, 0.72]} />
                <meshStandardMaterial color={isDark ? '#334155' : '#94a3b8'} roughness={0.88} />
              </mesh>

              {/* Galvanized steel rack posts */}
              {[-0.58, 0, 0.58].map((xPost, pIdx) => (
                <group key={pIdx}>
                  <mesh position={[xPost, 0.24, -0.18]} castShadow>
                    <cylinderGeometry args={[0.02, 0.02, 0.48, 8]} />
                    <meshStandardMaterial color={galvanizedColor} metalness={0.82} roughness={0.3} />
                  </mesh>
                  <mesh position={[xPost, 0.15, 0.16]} castShadow>
                    <cylinderGeometry args={[0.02, 0.02, 0.3, 8]} />
                    <meshStandardMaterial color={galvanizedColor} metalness={0.82} roughness={0.3} />
                  </mesh>
                </group>
              ))}

              {/* Tilted solar panel module assembly (faces +Z sun/viewer at 28 deg tilt) */}
              <group position={[0, 0.26, 0]} rotation={[0.48, 0, 0]}>
                {/* Aluminum perimeter frame */}
                <mesh castShadow receiveShadow>
                  <boxGeometry args={[1.56, 0.032, 0.72]} />
                  <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.22} />
                </mesh>
                {/* Monocrystalline silicon cell surface */}
                <mesh position={[0, 0.018, 0]} receiveShadow material={solarCellMaterial}>
                  <boxGeometry args={[1.5, 0.005, 0.66]} />
                </mesh>
              </group>
            </group>
          );
        })}
      </group>

      {/* ===================== 48V POWER & BATTERY CONTROL SHELTER ===================== */}
      <group position={[1.95, 0, -1.05]} rotation={[0, -0.45, 0]}>
        {/* Concrete equipment pad */}
        <mesh position={[0, 0.02, 0]} receiveShadow>
          <boxGeometry args={[1.1, 0.04, 0.85]} />
          <meshStandardMaterial color={isDark ? '#334155' : '#94a3b8'} roughness={0.88} />
        </mesh>

        {/* Weatherproof NEMA steel enclosure */}
        <mesh position={[0, 0.44, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.92, 0.8, 0.64]} />
          <meshStandardMaterial
            color={isDark ? '#1e293b' : '#cbd5e1'}
            metalness={0.55}
            roughness={0.35}
          />
        </mesh>

        {/* Front cabinet door seam & handle */}
        <mesh position={[0, 0.43, 0.325]}>
          <boxGeometry args={[0.8, 0.68, 0.012]} />
          <meshStandardMaterial color={isDark ? '#273449' : '#e2e8f0'} metalness={0.5} roughness={0.38} />
        </mesh>
        <mesh position={[0.32, 0.43, 0.34]}>
          <boxGeometry args={[0.025, 0.11, 0.02]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.2} />
        </mesh>

        {/* High-voltage 48V safety accent band */}
        <mesh position={[0, 0.72, 0.332]}>
          <boxGeometry args={[0.78, 0.032, 0.006]} />
          <meshStandardMaterial color="#0284c7" emissive="#0284c7" emissiveIntensity={0.4} />
        </mesh>

        {/* Ventilation louvers on side */}
        {[-0.08, 0, 0.08].map((yOff, idx) => (
          <mesh key={idx} position={[-0.465, 0.45 + yOff, 0]}>
            <boxGeometry args={[0.015, 0.03, 0.36]} />
            <meshStandardMaterial color="#0f172a" roughness={0.7} />
          </mesh>
        ))}

        {/* Cabinet live status LED */}
        <mesh position={[-0.28, 0.64, 0.336]}>
          <sphereGeometry args={[0.018, 12, 12]} />
          <meshStandardMaterial ref={cabinetLedMatRef} color="#10b981" emissive="#10b981" emissiveIntensity={1.5} />
        </mesh>

        {/* Rooftop Dump Load Resistor Heatsink Bank */}
        <group position={[0, 0.9, 0]}>
          {/* Finned aluminum heatsink base */}
          <mesh castShadow>
            <boxGeometry args={[0.56, 0.1, 0.36]} />
            <meshStandardMaterial color="#64748b" metalness={0.85} roughness={0.28} />
          </mesh>
          {/* Ceramic power resistor coils (glow amber/red when Dump Load active) */}
          {[-0.16, 0, 0.16].map((xRes, rIdx) => (
            <mesh key={rIdx} position={[xRes, 0.06, 0]} rotation={[Math.PI / 2, 0, 0]} material={dumpCoilMaterial}>
              <cylinderGeometry args={[0.038, 0.038, 0.28, 14]} />
            </mesh>
          ))}
          {/* Subtle additive thermal glow halo */}
          <mesh position={[0, 0.07, 0]}>
            <sphereGeometry args={[0.32, 16, 16]} />
            <meshBasicMaterial
              ref={dumpAuraMatRef}
              color="#f97316"
              transparent
              opacity={0}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        </group>
      </group>

      {/* ===================== ARMORED POWER CONDUIT CABLES ===================== */}
      <mesh geometry={conduitTurbineGeo} castShadow>
        <meshStandardMaterial color="#0f172a" metalness={0.45} roughness={0.5} />
      </mesh>
      <mesh geometry={conduitSolarGeo} castShadow>
        <meshStandardMaterial color="#0f172a" metalness={0.45} roughness={0.5} />
      </mesh>

      {/* ===================== METEOROLOGICAL ANEMOMETER TOWER ===================== */}
      <group position={[-2.55, 0, -2.05]}>
        {/* Mast base flange */}
        <mesh position={[0, 0.025, 0]} receiveShadow>
          <cylinderGeometry args={[0.16, 0.18, 0.05, 16]} />
          <meshStandardMaterial color={isDark ? '#334155' : '#64748b'} metalness={0.75} roughness={0.35} />
        </mesh>

        {/* 3-leg slim lattice sensor mast */}
        {[0, 1, 2].map((leg) => {
          const a = (leg / 3) * Math.PI * 2;
          return (
            <mesh
              key={leg}
              position={[Math.cos(a) * 0.06, 1.32, Math.sin(a) * 0.06]}
              castShadow
            >
              <cylinderGeometry args={[0.012, 0.015, 2.6, 8]} />
              <meshStandardMaterial color={galvanizedColor} metalness={0.82} roughness={0.28} />
            </mesh>
          );
        })}

        {/* Lattice cross-rings */}
        {[0.5, 1.0, 1.5, 2.0, 2.45].map((yRing, idx) => (
          <mesh key={idx} position={[0, yRing, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.062, 0.007, 6, 12]} />
            <meshStandardMaterial color={galvanizedColor} metalness={0.8} roughness={0.3} />
          </mesh>
        ))}

        {/* Top cross-arm */}
        <mesh position={[0, 2.62, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.01, 0.01, 0.42, 8]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.25} />
        </mesh>

        {/* Spinning 3-Cup Anemometer */}
        <group ref={anemometerSpinRef} position={[0.2, 2.68, 0]}>
          <mesh>
            <cylinderGeometry args={[0.014, 0.014, 0.08, 10]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.2} />
          </mesh>
          {[0, 1, 2].map((cIdx) => {
            const a = (cIdx / 3) * Math.PI * 2;
            return (
              <group key={cIdx} rotation={[0, a, 0]}>
                <mesh position={[0.07, 0.02, 0]} rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[0.004, 0.004, 0.14, 6]} />
                  <meshStandardMaterial color="#cbd5e1" metalness={0.85} />
                </mesh>
                <mesh position={[0.14, 0.02, 0]} rotation={[0, Math.PI / 2, 0]}>
                  <sphereGeometry args={[0.026, 10, 10, 0, Math.PI]} />
                  <meshStandardMaterial color="#38bdf8" metalness={0.4} roughness={0.3} side={THREE.DoubleSide} />
                </mesh>
              </group>
            );
          })}
        </group>

        {/* Wind Direction Vane */}
        <group ref={weatherVaneRef} position={[-0.2, 2.68, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.005, 0.005, 0.24, 6]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.85} />
          </mesh>
          <mesh position={[0, 0.02, -0.1]}>
            <boxGeometry args={[0.006, 0.065, 0.08]} />
            <meshStandardMaterial color="#f59e0b" metalness={0.5} roughness={0.3} />
          </mesh>
        </group>
      </group>
    </group>
  );
}
