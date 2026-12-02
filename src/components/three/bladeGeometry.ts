import * as THREE from 'three';

const BLADE_SPAN_SEGMENTS = 32;
const BLADE_PROFILE_SEGMENTS = 28;

/**
 * Computes chord, thickness ratio, and washout twist along normalized span t in [0, 1].
 */
function sampleBladeSpanParams(t: number) {
  const yStart = 0.22;
  const yEnd = 1.66;
  const y = yStart + t * (yEnd - yStart);

  const airfoilBlend = THREE.MathUtils.smoothstep(t, 0.04, 0.2);

  const chordEnvelope =
    t < 0.22
      ? THREE.MathUtils.lerp(0.088, 0.245, THREE.MathUtils.smoothstep(t, 0.0, 0.22))
      : THREE.MathUtils.lerp(0.245, 0.058, Math.pow((t - 0.22) / 0.78, 0.85));

  const tipRound = t > 0.96 ? Math.sqrt(Math.max(0.05, 1 - Math.pow((t - 0.96) / 0.04, 2))) : 1.0;
  const chord = chordEnvelope * tipRound;

  const thicknessRatio = THREE.MathUtils.lerp(0.32, 0.11, t);
  const washoutRad = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(12, -3, Math.pow(t, 0.8)));

  return { y, airfoilBlend, chord, thicknessRatio, washoutRad };
}

/**
 * Generates a realistic 3D-printable HAWT airfoil blade geometry extending along +Y,
 * including a pre-allocated vertex color buffer for 60fps FEA stress heatmap rendering.
 */
export function createWindBladeGeometry(): THREE.BufferGeometry {
  const spanSegments = BLADE_SPAN_SEGMENTS;
  const profileSegments = BLADE_PROFILE_SEGMENTS;

  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= spanSegments; i++) {
    const t = i / spanSegments;
    const { y, airfoilBlend, chord, thicknessRatio, washoutRad } = sampleBladeSpanParams(t);
    const maxHalfThick = (chord * thicknessRatio) / 2;

    for (let j = 0; j <= profileSegments; j++) {
      const s = j / profileSegments;
      const theta = s * Math.PI * 2;

      const xc = 0.5 * (1 - Math.cos(theta));
      const isUpper = Math.sin(theta) >= 0;

      const yt =
        5 *
        thicknessRatio *
        chord *
        (0.2969 * Math.sqrt(Math.max(0, xc)) -
          0.126 * xc -
          0.3516 * xc * xc +
          0.2843 * Math.pow(xc, 3) -
          0.1015 * Math.pow(xc, 4));

      const camber = 0.042 * chord * 4 * xc * (1 - xc);

      const afX = (0.28 - xc) * chord; // +X is leading edge
      const afZ = camber + (isUpper ? yt : -yt);

      const rootRadius = 0.044;
      const circX = Math.cos(theta) * rootRadius;
      const circZ = Math.sin(theta) * rootRadius;

      const localX = THREE.MathUtils.lerp(circX, afX, airfoilBlend);
      const localZ = THREE.MathUtils.lerp(circZ, afZ, airfoilBlend);

      const cosW = Math.cos(washoutRad);
      const sinW = Math.sin(washoutRad);
      const finalX = localX * cosW - localZ * sinW;
      const finalZ = localX * sinW + localZ * cosW;

      const safeZ = Math.abs(finalZ) < 0.0001 && maxHalfThick < 0.001 ? 0 : finalZ;

      positions.push(finalX, y, safeZ);
      colors.push(1, 1, 1);
      uvs.push(s, t);
    }
  }

  const rowStride = profileSegments + 1;
  for (let i = 0; i < spanSegments; i++) {
    for (let j = 0; j < profileSegments; j++) {
      const a = i * rowStride + j;
      const b = (i + 1) * rowStride + j;
      const c = (i + 1) * rowStride + (j + 1);
      const d = i * rowStride + (j + 1);

      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a sleek glowing cyan leading-edge accent strip hugging the twisted blade leading edge.
 */
export function createBladeLeadingEdgeGeometry(): THREE.BufferGeometry {
  const points: THREE.Vector3[] = [];
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const t = 0.1 + (i / steps) * 0.87;
    const { y, airfoilBlend, chord, washoutRad } = sampleBladeSpanParams(t);
    const afX = 0.28 * chord + 0.0025;
    const circX = 0.045;
    const localX = THREE.MathUtils.lerp(circX, afX, airfoilBlend);
    const cosW = Math.cos(washoutRad);
    const sinW = Math.sin(washoutRad);
    points.push(new THREE.Vector3(localX * cosW, y, localX * sinW));
  }
  const curve = new THREE.CatmullRomCurve3(points);
  return new THREE.TubeGeometry(curve, 36, 0.0042, 6, false);
}

// Reusable FEA color stops: Cool Blue -> Emerald -> Amber -> Crimson Red
const FEA_BLUE = new THREE.Color('#3b82f6');
const FEA_EMERALD = new THREE.Color('#10b981');
const FEA_AMBER = new THREE.Color('#f59e0b');
const FEA_RED = new THREE.Color('#ef4444');
const TMP_FEA_COLOR = new THREE.Color();

export function sampleFeaColor(ratio: number, out: THREE.Color): THREE.Color {
  const r = Math.max(0, Math.min(1, ratio));
  if (r < 0.34) {
    return out.copy(FEA_BLUE).lerp(FEA_EMERALD, r / 0.34);
  }
  if (r < 0.68) {
    return out.copy(FEA_EMERALD).lerp(FEA_AMBER, (r - 0.34) / 0.34);
  }
  return out.copy(FEA_AMBER).lerp(FEA_RED, (r - 0.68) / 0.32);
}

/**
 * Updates blade vertex colors in-place for FEA Stress / Aero Load Heatmap mode.
 * Root bears peak bending moment and tapers smoothly toward the tip.
 */
export function updateBladeHeatmapColors(
  geo: THREE.BufferGeometry,
  stressRatio: number,
  heatmapEnabled: boolean
): void {
  const colorAttr = geo.getAttribute('color') as THREE.BufferAttribute;
  const arr = colorAttr.array as Float32Array;
  const rowStride = BLADE_PROFILE_SEGMENTS + 1;

  if (!heatmapEnabled) {
    for (let i = 0; i < arr.length; i++) {
      arr[i] = 1;
    }
    colorAttr.needsUpdate = true;
    return;
  }

  for (let i = 0; i <= BLADE_SPAN_SEGMENTS; i++) {
    const t = i / BLADE_SPAN_SEGMENTS;
    // Root concentration (t=0..0.18 peak stress, tapering toward tip)
    const spanFalloff = 1.0 - 0.84 * Math.pow(t, 0.72);
    const localStress = Math.min(1, stressRatio * spanFalloff + 0.06 * (1 - t));
    sampleFeaColor(localStress, TMP_FEA_COLOR);

    const rowOffset = i * rowStride * 3;
    for (let j = 0; j < rowStride; j++) {
      const idx = rowOffset + j * 3;
      arr[idx] = TMP_FEA_COLOR.r;
      arr[idx + 1] = TMP_FEA_COLOR.g;
      arr[idx + 2] = TMP_FEA_COLOR.b;
    }
  }

  colorAttr.needsUpdate = true;
}

/**
 * Generates a sleek, single-piece parabolic/bullet spinner nose cone centered coaxially on +Z.
 * Rear backplate sits at z = -0.14 (R = 0.228) and tapers smoothly to a rounded nose tip at z = +0.52.
 */
export function createSpinnerNoseGeometry(): THREE.BufferGeometry {
  // LatheGeometry revolves around +Y; we build profile (r, y) and rotate +90deg around X so +Y becomes +Z.
  const pts: THREE.Vector2[] = [];
  const zBack = -0.14;
  const zShoulder = 0.03;
  const zTip = 0.52;
  const maxR = 0.228;

  // Rear cylindrical shoulder (zBack .. zShoulder)
  pts.push(new THREE.Vector2(maxR, zBack));
  pts.push(new THREE.Vector2(maxR, zShoulder));

  // Smooth aerodynamic parabolic/bullet profile to rounded nose tip
  const steps = 28;
  for (let i = 1; i <= steps; i++) {
    const u = i / steps; // 0..1
    const z = THREE.MathUtils.lerp(zShoulder, zTip, u);
    // Smooth elliptical-parabolic bullet curve with rounded tip tangent
    const r = maxR * Math.sqrt(Math.max(0, 1 - Math.pow(u, 1.65)));
    pts.push(new THREE.Vector2(r, z));
  }

  const geo = new THREE.LatheGeometry(pts, 48);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export interface SpringMeshSpec {
  geometry: THREE.BufferGeometry;
  tubularSegments: number;
  radialSegments: number;
  turns: number;
  coilRadius: number;
  wireRadius: number;
}

/**
 * Allocates a reusable BufferGeometry for an 8-turn helical compression spring along Z.
 */
export function createDynamicSpringSpec(
  turns = 8.5,
  coilRadius = 0.044,
  wireRadius = 0.0085,
  tubularSegments = 180,
  radialSegments = 10
): SpringMeshSpec {
  const vertexCount = (tubularSegments + 1) * (radialSegments + 1);
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const indices: number[] = [];

  const rowStride = radialSegments + 1;
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * rowStride + j;
      const b = (i + 1) * rowStride + j;
      const c = (i + 1) * rowStride + (j + 1);
      const d = i * rowStride + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setIndex(indices);

  updateDynamicSpringGeometry(
    { geometry, tubularSegments, radialSegments, turns, coilRadius, wireRadius },
    -0.14,
    0.16
  );
  geometry.computeBoundingSphere();

  return {
    geometry,
    tubularSegments,
    radialSegments,
    turns,
    coilRadius,
    wireRadius,
  };
}

/**
 * Updates the helical compression spring geometry between zStart and zEnd in-place.
 */
export function updateDynamicSpringGeometry(
  spec: SpringMeshSpec,
  zStart: number,
  zEnd: number
): void {
  const { geometry, tubularSegments, radialSegments, turns, coilRadius, wireRadius } = spec;
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = geometry.getAttribute('normal') as THREE.BufferAttribute;
  const posArr = posAttr.array as Float32Array;
  const normArr = normAttr.array as Float32Array;

  const length = zEnd - zStart;
  const totalAngle = turns * Math.PI * 2;
  const dzDt = length;

  let vIdx = 0;
  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    const angle = t * totalAngle;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    const cx = coilRadius * cosA;
    const cy = coilRadius * sinA;
    const cz = zStart + t * length;

    const txRaw = -coilRadius * totalAngle * sinA;
    const tyRaw = coilRadius * totalAngle * cosA;
    const tzRaw = dzDt;
    const tLen = Math.hypot(txRaw, tyRaw, tzRaw) || 1;
    const tx = txRaw / tLen;
    const ty = tyRaw / tLen;
    const tz = tzRaw / tLen;

    const nx = cosA;
    const ny = sinA;
    const nz = 0;

    const bxRaw = ty * nz - tz * ny;
    const byRaw = tz * nx - tx * nz;
    const bzRaw = tx * ny - ty * nx;
    const bLen = Math.hypot(bxRaw, byRaw, bzRaw) || 1;
    const bx = bxRaw / bLen;
    const by = byRaw / bLen;
    const bz = bzRaw / bLen;

    for (let j = 0; j <= radialSegments; j++) {
      const phi = (j / radialSegments) * Math.PI * 2;
      const cosP = Math.cos(phi);
      const sinP = Math.sin(phi);

      const rx = nx * cosP + bx * sinP;
      const ry = ny * cosP + by * sinP;
      const rz = nz * cosP + bz * sinP;

      const offset = vIdx * 3;
      posArr[offset] = cx + wireRadius * rx;
      posArr[offset + 1] = cy + wireRadius * ry;
      posArr[offset + 2] = cz + wireRadius * rz;

      normArr[offset] = rx;
      normArr[offset + 1] = ry;
      normArr[offset + 2] = rz;
      vIdx++;
    }
  }

  posAttr.needsUpdate = true;
  normAttr.needsUpdate = true;
}
