import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mapAnatomyNameToBodyRegion, mapAnatomyNameToMuscleGroup, type BodyRegion } from '../domain/anatomyMapper';
import type { BodySegmentId } from '../domain/bodyComposition';
import type { BodyFatDistributionRegion } from '../domain/nutritionQuality';
import type { MuscleGroup } from '../domain/types';
import { HOLOGRAM_PALETTES, hexNumber, type HologramPalette } from './sectionTheme';

/**
 * WebGL engine behind the clickable "hologram" muscle model.
 *
 * Renders `/models/anatomy_hologram.glb` (built by `scripts/build-anatomy-hologram.mjs`):
 *  - every skeletal muscle as dark anatomical tissue with fibre striations,
 *  - targeted muscle groups lit up in the palette's primary / secondary colour with a soft glow,
 *  - a translucent wire-lattice skin shell with a mannequin head and hands,
 *  - tap-to-pick on individual muscles and a camera that frames whatever is in focus.
 *
 * The same model doubles as a body-composition map: `setSegmentTints` lights each arm, the trunk
 * and each leg in its own colour (segmental lean mass), and `setFatLayer` draws subcutaneous fat
 * as a warm layer on the skin shell plus visceral fat as a glowing mass inside the abdomen.
 *
 * The whole body is two draw calls per side: per-muscle highlight state lives in two tiny data
 * textures (one row per body side) indexed by a baked per-vertex part id, so changing what is lit
 * never rebuilds geometry.
 */

export type BodySide = 'LEFT' | 'RIGHT' | 'MIDLINE';

export interface MusclePick {
  /** Clinical atlas name without side suffix, e.g. "Sternocostal head of pectoralis major muscle" */
  name: string;
  side: BodySide;
  group: MuscleGroup | null;
  /** The arm, trunk or leg segment the muscle belongs to */
  segment: BodySegmentId;
}

type FatRegionId = BodyFatDistributionRegion['id'];
/** Subcutaneous fat depots (everything except the visceral fat inside the abdomen) */
export type FatDepotId = Exclude<FatRegionId, 'VISCERAL'>;
/** A region of the body the camera can frame: a lean-mass segment or a fat depot */
export type HologramZone = BodySegmentId | FatRegionId;

export type HologramFocus =
  | { kind: 'groups'; groups: MuscleGroup[]; side?: BodySide }
  | { kind: 'part'; name: string; side: BodySide }
  | { kind: 'zone'; zone: HologramZone }
  | null;

/** How the muscles of one body segment are lit. */
export interface SegmentTint {
  /** Display colour, 0xRRGGBB */
  color: number;
  /** 0 = resting tissue, 1 = fully lit */
  amount: number;
  /** Strength of the soft halo around the lit muscles, 0..1 */
  glow: number;
}

export interface FatLayer {
  /** Subcutaneous depots, drawn as a warm translucent layer on the skin shell */
  depots: Record<FatDepotId, { color: number; amount: number }>;
  /** Visceral fat, drawn as a glowing mass inside the abdomen; `scale` 1 = a typical healthy amount */
  visceral: { color: number; amount: number; scale: number };
}

export interface HologramEngineOptions {
  heightPx: number;
  interactive: boolean;
  onPick?: (pick: MusclePick | null) => void;
  onReady?: () => void;
  onError?: (err: unknown) => void;
  /** Colours of the stage, the resting body and the highlights; defaults to the navy theme */
  palette?: HologramPalette;
}

const MODEL_URL = '/models/anatomy_hologram.glb';
const BODY_HEIGHT = 1.708;
const FOV_DEG = 28;

// Display-space colours (shaders work directly in sRGB; no tone mapping)
const rgb = (hex: number) => new THREE.Vector3(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
const COLOR_FAT = rgb(0xfbbf24);

/** Camera yaw (radians, 0 = front) from which each training group reads best. */
const GROUP_VIEW_AZIMUTH: Record<MuscleGroup, number> = {
  CHEST: 0.26,
  ABS: 0.22,
  FRONT_DELTS: 0.4,
  SIDE_DELTS: 0.62,
  BICEPS: 0.34,
  QUADS: 0.3,
  BACK: Math.PI - 0.26,
  REAR_DELTS: Math.PI - 0.4,
  TRICEPS: Math.PI - 0.42,
  GLUTES: Math.PI - 0.3,
  HAMSTRINGS: Math.PI - 0.3,
  CALVES: Math.PI - 0.3,
};

/** Front-view camera yaw for each body zone; mirrored to the matching rear view when the user is behind the model. */
const ZONE_VIEW_AZIMUTH: Record<HologramZone, number> = {
  RIGHT_ARM: -0.5,
  LEFT_ARM: 0.5,
  TRUNK: 0.22,
  RIGHT_LEG: -0.32,
  LEFT_LEG: 0.32,
  VISCERAL: 0.2,
  TRUNK_SUBQ: 0.24,
  LOWER_SUBQ: 0.3,
  UPPER_SUBQ: 0.4,
};

const FAT_DEPOT_ORDER: FatDepotId[] = ['TRUNK_SUBQ', 'LOWER_SUBQ', 'UPPER_SUBQ'];

/** Where the visceral fat mass sits (model metres) at scale 1: behind the abdominal wall, around the gut. */
const VISCERAL_CENTER = new THREE.Vector3(0, 1.055, 0.018);
const VISCERAL_RADII = new THREE.Vector3(0.088, 0.1, 0.056);

function segmentOf(region: BodyRegion, side: BodySide): BodySegmentId {
  if (region === 'TRUNK') return 'TRUNK';
  if (region === 'ARM') return side === 'LEFT' ? 'LEFT_ARM' : 'RIGHT_ARM';
  return side === 'LEFT' ? 'LEFT_LEG' : 'RIGHT_LEG';
}

// ---------------------------------------------------------------------------------------------
// Shaders
// ---------------------------------------------------------------------------------------------

/**
 * Female proportions are applied in the vertex shader (narrower shoulders & waist, wider hips,
 * slightly shorter) so both sexes share one mesh and the switch can animate.
 * `unwarpPoint` below is the CPU inverse used for picking.
 */
const BODY_WARP_GLSL = /* glsl */ `
  uniform float uFemale;
  vec3 bodyWarp(vec3 p) {
    float t = clamp(p.y / ${BODY_HEIGHT.toFixed(3)}, 0.0, 1.0);
    float shoulder = exp(-pow((t - 0.79) / 0.11, 2.0));
    float waist = exp(-pow((t - 0.61) / 0.08, 2.0));
    float hip = exp(-pow((t - 0.49) / 0.09, 2.0));
    float chest = exp(-pow((t - 0.71) / 0.07, 2.0));
    float sx = 0.94 - 0.11 * shoulder - 0.12 * waist + 0.14 * hip;
    float sz = 0.94 - 0.06 * shoulder - 0.08 * waist + 0.09 * hip + 0.05 * chest;
    p.x *= mix(1.0, sx, uFemale);
    p.z *= mix(1.0, sz, uFemale);
    return p * mix(1.0, 0.965, uFemale);
  }
`;

function warpScales(y: number): { sx: number; sz: number } {
  const t = Math.min(1, Math.max(0, y / BODY_HEIGHT));
  const band = (c: number, w: number) => Math.exp(-(((t - c) / w) ** 2));
  const shoulder = band(0.79, 0.11);
  const waist = band(0.61, 0.08);
  const hip = band(0.49, 0.09);
  const chest = band(0.71, 0.07);
  return {
    sx: 0.94 - 0.11 * shoulder - 0.12 * waist + 0.14 * hip,
    sz: 0.94 - 0.06 * shoulder - 0.08 * waist + 0.09 * hip + 0.05 * chest,
  };
}

function warpPoint(p: THREE.Vector3, female: number): THREE.Vector3 {
  if (female <= 0) return p;
  const { sx, sz } = warpScales(p.y);
  p.x *= 1 + (sx - 1) * female;
  p.z *= 1 + (sz - 1) * female;
  return p.multiplyScalar(1 + (0.965 - 1) * female);
}

function unwarpPoint(p: THREE.Vector3, female: number): THREE.Vector3 {
  if (female <= 0) return p;
  p.multiplyScalar(1 / (1 + (0.965 - 1) * female));
  const { sx, sz } = warpScales(p.y);
  p.x /= 1 + (sx - 1) * female;
  p.z /= 1 + (sz - 1) * female;
  return p;
}

const MUSCLE_VERT = /* glsl */ `
  attribute vec3 aFiber;
  attribute float aPart;
  uniform sampler2D uState;
  uniform sampler2D uHue;
  uniform int uRow;
  ${BODY_WARP_GLSL}
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vFiber;
  varying vec4 vState;
  varying vec3 vHue;
  void main() {
    // One texel per muscle; row 0 = right side and midline, row 1 = left side
    ivec2 texel = ivec2(int(aPart + 0.5), uRow);
    vState = texelFetch(uState, texel, 0);
    vHue = texelFetch(uHue, texel, 0).rgb;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    wp.xyz = bodyWarp(wp.xyz);
    vec4 mv = viewMatrix * wp;
    vNormal = normalize(normalMatrix * normal);
    vViewPos = mv.xyz;
    vFiber = aFiber;
    gl_Position = projectionMatrix * mv;
  }
`;

const MUSCLE_FRAG = /* glsl */ `
  uniform vec3 uBase;
  uniform vec3 uTendon;
  uniform vec3 uInspect;
  uniform vec3 uSheen;
  uniform vec3 uSpecular;
  uniform float uGlowPass;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vFiber;
  varying vec4 vState;
  varying vec3 vHue;

  // Anti-aliased striation: fades to flat grey once lines get thinner than a pixel
  float fiberLines(float c, float freq) {
    float ph = c * freq;
    float fw = fwidth(ph);
    float wave = 0.5 + 0.5 * sin(ph + 0.7 * sin(ph * 0.21));
    return mix(0.5, wave, 1.0 - smoothstep(1.0, 2.6, fw));
  }

  float fiberPattern(float freq) {
    float a = fiberLines(vFiber.x, freq);
    float b = fiberLines(vFiber.y, freq);
    return mix(a, b, smoothstep(0.44, 0.56, vFiber.z));
  }

  void main() {
    float amount = clamp(vState.r, 0.0, 1.0);
    float halo = vState.g;
    float tendon = vState.b;
    float inspect = vState.a;
    vec3 hue = vHue;

    if (uGlowPass > 0.5) {
      gl_FragColor = vec4(hue * amount * halo + uInspect * inspect * 0.16, 1.0);
      return;
    }

    vec3 N = normalize(vNormal);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(-vViewPos);
    vec3 keyDir = normalize(vec3(0.42, 0.62, 0.66));
    vec3 fillDir = normalize(vec3(-0.72, 0.12, 0.5));
    float key = max(dot(N, keyDir), 0.0);
    float fill = max(dot(N, fillDir), 0.0);
    float facing = max(dot(N, V), 0.0);
    float fresnel = pow(1.0 - facing, 3.0);
    float spec = pow(max(dot(N, normalize(keyDir + V)), 0.0), 34.0);

    float coarse = fiberPattern(1050.0);
    float fine = fiberPattern(3150.0);
    float fiber = mix(coarse, fine, 0.28);

    // Resting tissue: dark, with faint fibres and a rim light in the theme's colour
    vec3 base = mix(uBase, uTendon, tendon);
    vec3 col = base * (0.44 + 0.92 * key + 0.3 * fill) * (0.86 + 0.28 * fiber * (1.0 - 0.6 * tendon));
    col += uSpecular * spec * 0.2;
    col += uSheen * fresnel * 0.4;

    // Lit tissue: saturated colour with bright striations
    vec3 deep = hue * hue * 0.82;
    vec3 lit = mix(deep, hue, 0.3 + 0.6 * key) * (0.3 + 0.58 * key + 0.2 * fill);
    lit *= 0.62 + 0.62 * fiber;
    lit += mix(hue, vec3(1.0), 0.72) * pow(coarse, 5.0) * 0.34 * (0.3 + 0.7 * key);
    lit = mix(lit, mix(hue, vec3(1.0), 0.45) * (0.42 + 0.5 * key), tendon * 0.5);
    lit += mix(hue, vec3(1.0), 0.3) * (spec * 0.3 + fresnel * 0.34);
    col = mix(col, lit, amount);

    // The exact muscle that was tapped gets a pale lift so it stands out inside its group
    col = mix(col, col * 1.18 + uInspect * (0.1 + 0.2 * fresnel + 0.1 * coarse), inspect * 0.75);

    gl_FragColor = vec4(col, 1.0);
  }
`;

const BONE_VERT = /* glsl */ `
  ${BODY_WARP_GLSL}
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    wp.xyz = bodyWarp(wp.xyz);
    vec4 mv = viewMatrix * wp;
    vNormal = normalize(normalMatrix * normal);
    vViewPos = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

const BONE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uSheen;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    vec3 N = normalize(vNormal);
    if (!gl_FrontFacing) N = -N;
    float key = max(dot(N, normalize(vec3(0.42, 0.62, 0.66))), 0.0);
    float fresnel = pow(1.0 - max(dot(N, normalize(-vViewPos)), 0.0), 3.0);
    gl_FragColor = vec4(uColor * (0.5 + 0.8 * key) + uSheen * fresnel * 0.3, 1.0);
  }
`;

const VESSEL_VERT = /* glsl */ `
  attribute vec3 aColor;
  ${BODY_WARP_GLSL}
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vColor;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    wp.xyz = bodyWarp(wp.xyz);
    vec4 mv = viewMatrix * wp;
    vNormal = normalize(normalMatrix * normal);
    vViewPos = mv.xyz;
    vColor = aColor;
    gl_Position = projectionMatrix * mv;
  }
`;

const VESSEL_FRAG = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vColor;
  void main() {
    vec3 N = normalize(vNormal);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(-vViewPos);
    vec3 keyDir = normalize(vec3(0.42, 0.62, 0.66));
    float key = max(dot(N, keyDir), 0.0);
    float spec = pow(max(dot(N, normalize(keyDir + V)), 0.0), 26.0);
    gl_FragColor = vec4(vColor * (0.5 + 0.62 * key) + vec3(1.0) * spec * 0.28, 1.0);
  }
`;

const SHELL_VERT = /* glsl */ `
  // Per-vertex weight of each subcutaneous fat depot (trunk, lower body, upper body); zero until
  // a fat layer is first shown, because the attribute is only built on demand
  attribute vec3 aDepot;
  ${BODY_WARP_GLSL}
  varying vec3 vNormal;
  varying vec3 vWorldNormal;
  varying vec3 vViewPos;
  varying vec3 vWorldPos;
  varying vec3 vDepot;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    wp.xyz = bodyWarp(wp.xyz);
    vec4 mv = viewMatrix * wp;
    vNormal = normalize(normalMatrix * normal);
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vViewPos = mv.xyz;
    vWorldPos = wp.xyz;
    vDepot = aDepot;
    gl_Position = projectionMatrix * mv;
  }
`;

/** Shared by the shell passes: how much subcutaneous fat shows at this fragment, and in what colour. */
const DEPOT_GLSL = /* glsl */ `
  uniform vec3 uDepotGlow;
  uniform vec3 uDepotColor[3];
  varying vec3 vDepot;
  vec4 depotFat() {
    vec3 w = vDepot * uDepotGlow;
    float total = w.x + w.y + w.z;
    vec3 hue = (uDepotColor[0] * w.x + uDepotColor[1] * w.y + uDepotColor[2] * w.z) / max(total, 0.0001);
    return vec4(hue, min(total, 1.0));
  }
`;

/**
 * Skin shell, rim pass. The shell's triangles wind inward, so with the default front-face culling
 * this draws its far wall: the muscles hide all of it except a band just outside the silhouette,
 * which is what gives the body its glowing outline (and the head, which has nothing inside it).
 */
const SHELL_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uHeadColor;
  uniform float uHeadY;
  ${DEPOT_GLSL}
  varying vec3 vNormal;
  varying vec3 vWorldNormal;
  varying vec3 vViewPos;
  varying vec3 vWorldPos;

  float latticeLine(float coord) {
    float fw = fwidth(coord);
    float d = abs(fract(coord - 0.5) - 0.5);
    float line = 1.0 - smoothstep(fw * 0.6, fw * 1.6, d);
    return line * (1.0 - smoothstep(0.3, 0.75, fw));
  }

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(-vViewPos);
    float facing = abs(dot(N, V));
    float fresnel = pow(1.0 - facing, 2.1);

    // Wire lattice: horizontal rings plus vertical lines picked by which way the skin faces
    vec3 wn = vWorldNormal * vWorldNormal;
    float cell = 0.0105;
    float rings = latticeLine(vWorldPos.y / cell) * (1.0 - wn.y);
    float verticals = latticeLine(vWorldPos.x / cell) * wn.z + latticeLine(vWorldPos.z / cell) * wn.x;
    float lattice = max(rings, verticals) * 0.75 + rings * verticals * 0.9;

    // Mannequin head: a dark, softly lit solid so the model is not a floating neck
    float head = smoothstep(uHeadY, uHeadY + 0.05, vWorldPos.y);
    lattice *= mix(1.0, 0.3, head);

    float rim = fresnel * (0.42 + 1.25 * lattice) + pow(fresnel, 5.0) * 0.55;
    float body = lattice * 0.07;
    float headLight = 0.34 + 1.25 * max(dot(N, normalize(vec3(0.42, 0.62, 0.66))), 0.0);
    float headAlpha = head * 0.93;

    // Where a fat depot is showing, the outline takes the depot's colour and thickens a little
    vec4 fat = depotFat();
    float fatAmount = fat.a * (1.0 - head);
    vec3 glow = mix(uColor, fat.rgb, fatAmount) * (rim + body) * (1.0 + 0.5 * fatAmount);
    gl_FragColor = vec4(glow + uHeadColor * headLight * headAlpha, headAlpha);
  }
`;

/**
 * Subcutaneous fat: the shell's near wall (see SHELL_FRAG; drawn with back-face rendering) as a
 * warm translucent layer lying over the muscles, textured with soft rounded cells so it reads as
 * tissue rather than a flat tint.
 */
const SHELL_FAT_FRAG = /* glsl */ `
  ${DEPOT_GLSL}
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vWorldPos;

  float lobules(vec3 p) {
    vec3 q = p * 92.0;
    float cells = sin(q.x + 1.3 * sin(q.y * 0.71)) * sin(q.y + 1.1 * sin(q.z * 0.83)) * sin(q.z + 1.2 * sin(q.x * 0.77));
    float fw = fwidth(q.x) + fwidth(q.y) + fwidth(q.z);
    return mix(0.5, smoothstep(-0.7, 0.8, cells), 1.0 - smoothstep(1.2, 3.2, fw));
  }

  void main() {
    vec4 fat = depotFat();
    if (fat.a < 0.004) discard;
    vec3 N = -normalize(vNormal); // the shell's normals point inward
    vec3 V = normalize(-vViewPos);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.1);
    float key = max(dot(N, normalize(vec3(0.42, 0.62, 0.66))), 0.0);
    float cells = lobules(vWorldPos);

    float light = (0.54 + 0.5 * key) * (0.82 + 0.3 * cells) + 0.4 * fresnel;
    float cover = fat.a * (0.4 + 0.1 * cells + 0.26 * fresnel);
    // Premultiplied "over": veils the muscle beneath in proportion to how much fat is showing
    gl_FragColor = vec4(fat.rgb * light * cover, cover);
  }
`;

/** The fat layer's contribution to the blurred halo pass. */
const SHELL_GLOW_FRAG = /* glsl */ `
  ${DEPOT_GLSL}
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    float fresnel = pow(1.0 - abs(dot(normalize(vNormal), normalize(-vViewPos))), 2.1);
    vec4 fat = depotFat();
    gl_FragColor = vec4(fat.rgb * fat.a * (0.2 + 0.5 * fresnel), 1.0);
  }
`;

const CORE_VERT = /* glsl */ `
  ${BODY_WARP_GLSL}
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    wp.xyz = bodyWarp(wp.xyz);
    vec4 mv = viewMatrix * wp;
    vNormal = normalize(normalMatrix * normal);
    vViewPos = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

/** Visceral fat: an additive volume that shines through the abdominal wall, brightest at its core. */
const CORE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uAmount;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    float facing = abs(dot(normalize(vNormal), normalize(-vViewPos)));
    float core = pow(facing, 1.7);
    float edge = pow(1.0 - facing, 2.4);
    vec3 col = uColor * (0.1 + 0.66 * core) + mix(uColor, vec3(1.0), 0.25) * (0.14 * core * core + 0.22 * edge);
    gl_FragColor = vec4(col * uAmount, 1.0);
  }
`;

const SHELL_DEPTH_FRAG = /* glsl */ `
  void main() {
    gl_FragColor = vec4(0.0);
  }
`;

const QUAD_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const BACKGROUND_FRAG = /* glsl */ `
  uniform vec2 uResolution;
  uniform float uGridPx;
  uniform vec3 uEdge;
  uniform vec3 uGlow;
  uniform vec3 uGrid;
  varying vec2 vUv;
  void main() {
    vec2 c = vUv - vec2(0.5, 0.56);
    c.x *= uResolution.x / uResolution.y;
    float glow = smoothstep(0.95, 0.05, length(c));
    vec3 col = mix(uEdge, uGlow, glow);
    vec2 g = abs(fract(gl_FragCoord.xy / uGridPx - 0.5) - 0.5) * uGridPx;
    float line = 1.0 - smoothstep(0.0, 1.25, min(g.x, g.y));
    col += uGrid * line * 0.13;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const BLUR_FRAG = /* glsl */ `
  uniform sampler2D tSource;
  uniform vec2 uStep;
  varying vec2 vUv;
  void main() {
    vec3 sum = texture2D(tSource, vUv).rgb * 0.227027;
    sum += (texture2D(tSource, vUv + uStep * 1.3846).rgb + texture2D(tSource, vUv - uStep * 1.3846).rgb) * 0.316216;
    sum += (texture2D(tSource, vUv + uStep * 3.2308).rgb + texture2D(tSource, vUv - uStep * 3.2308).rgb) * 0.070270;
    gl_FragColor = vec4(sum, 1.0);
  }
`;

const COMPOSITE_FRAG = /* glsl */ `
  uniform sampler2D tGlow;
  uniform float uStrength;
  varying vec2 vUv;
  void main() {
    vec3 g = texture2D(tGlow, vUv).rgb;
    // Compress the bright core so the halo reads at the silhouette without bleaching the muscle
    g = g / (1.0 + 1.6 * max(g.r, max(g.g, g.b)));
    gl_FragColor = vec4(g * uStrength, 1.0);
  }
`;

// ---------------------------------------------------------------------------------------------
// Asset loading (shared across every mounted viewer)
// ---------------------------------------------------------------------------------------------

interface PartInfo {
  name: string;
  tendon: boolean;
  group: MuscleGroup | null;
  region: BodyRegion;
}

/** CPU-side copy of one muscle mesh, bucketed by part so a tap only tests nearby triangles. */
interface PickMesh {
  positions: Float32Array;
  partTriangles: Uint32Array[];
  /** min xyz, max xyz per part */
  partBounds: Float32Array;
}

interface OccluderMesh {
  positions: Float32Array;
  index: ArrayLike<number>;
  bounds: THREE.Box3;
}

interface HologramAsset {
  parts: PartInfo[];
  musclesRight: THREE.BufferGeometry;
  musclesMid: THREE.BufferGeometry;
  bonesRight: THREE.BufferGeometry;
  bonesMid: THREE.BufferGeometry;
  vessels: THREE.BufferGeometry;
  shell: THREE.BufferGeometry;
  pickRight: PickMesh;
  pickMid: PickMesh;
  boneRight: OccluderMesh;
  boneMid: OccluderMesh;
  /** Right-side (or midline) bounds per clinical muscle name */
  nameBounds: Map<string, THREE.Box3>;
  /** Both-sides bounds per training group */
  groupBounds: Map<MuscleGroup, THREE.Box3>;
  /** Framing box per lean-mass segment and fat depot */
  zoneBounds: Map<HologramZone, THREE.Box3>;
  bodyBounds: THREE.Box3;
}

/** Copies an attribute into a tightly packed Float32Array, whatever its GPU layout is. */
function packedAttribute(attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): Float32Array {
  if (attribute instanceof THREE.BufferAttribute && attribute.array instanceof Float32Array) return attribute.array;
  const out = new Float32Array(attribute.count * attribute.itemSize);
  for (let i = 0; i < attribute.count; i += 1) {
    for (let k = 0; k < attribute.itemSize; k += 1) out[i * attribute.itemSize + k] = attribute.getComponent(i, k);
  }
  return out;
}

function buildPickMesh(geometry: THREE.BufferGeometry, partCount: number): PickMesh {
  const positions = packedAttribute(geometry.getAttribute('position'));
  const ids = (geometry.getAttribute('aPart') as THREE.BufferAttribute).array;
  const index = geometry.index!.array;

  const counts = new Uint32Array(partCount);
  for (let t = 0; t < index.length; t += 3) counts[ids[index[t]]] += 3;
  const partTriangles = Array.from(counts, (c) => new Uint32Array(c));
  const cursor = new Uint32Array(partCount);
  const partBounds = new Float32Array(partCount * 6);
  for (let p = 0; p < partCount; p += 1) {
    partBounds.fill(Infinity, p * 6, p * 6 + 3);
    partBounds.fill(-Infinity, p * 6 + 3, p * 6 + 6);
  }
  for (let t = 0; t < index.length; t += 3) {
    const id = ids[index[t]];
    const tri = partTriangles[id];
    const o = cursor[id];
    cursor[id] += 3;
    for (let k = 0; k < 3; k += 1) {
      const v = index[t + k];
      tri[o + k] = v;
      for (let a = 0; a < 3; a += 1) {
        const value = positions[v * 3 + a];
        if (value < partBounds[id * 6 + a]) partBounds[id * 6 + a] = value;
        if (value > partBounds[id * 6 + 3 + a]) partBounds[id * 6 + 3 + a] = value;
      }
    }
  }
  return { positions, partTriangles, partBounds };
}

function buildOccluder(geometry: THREE.BufferGeometry): OccluderMesh {
  geometry.computeBoundingBox();
  return {
    positions: packedAttribute(geometry.getAttribute('position')),
    index: geometry.index!.array,
    bounds: geometry.boundingBox!.clone(),
  };
}

/** Camera framing boxes for the arm / trunk / leg segments and the fat depots. */
function buildZoneBounds(region: Record<BodyRegion, THREE.Box3>): Map<HologramZone, THREE.Box3> {
  const mirrored = (box: THREE.Box3) =>
    new THREE.Box3(
      new THREE.Vector3(-box.max.x, box.min.y, box.min.z),
      new THREE.Vector3(-box.min.x, box.max.y, box.max.z)
    );
  const bothSides = (box: THREE.Box3) => box.clone().union(mirrored(box));
  const between = (box: THREE.Box3, low: number, high: number) => {
    const out = box.clone();
    out.min.y = Math.max(out.min.y, low);
    out.max.y = Math.min(out.max.y, high);
    return out;
  };

  // Trunk muscles run from the skull base down to deep hip-flexor tendons; frame collarbones to pelvis
  const trunk = between(bothSides(region.TRUNK), 0.84, 1.5);
  const visceral = new THREE.Box3().setFromCenterAndSize(
    VISCERAL_CENTER,
    VISCERAL_RADII.clone().multiplyScalar(3.4)
  );

  return new Map<HologramZone, THREE.Box3>([
    ['RIGHT_ARM', region.ARM.clone()],
    ['LEFT_ARM', mirrored(region.ARM)],
    ['TRUNK', trunk],
    ['RIGHT_LEG', region.LEG.clone()],
    ['LEFT_LEG', mirrored(region.LEG)],
    ['VISCERAL', visceral],
    ['TRUNK_SUBQ', between(trunk, 0.86, 1.4)],
    // Hips, glutes and thighs: knee to iliac crest
    ['LOWER_SUBQ', between(bothSides(region.LEG), 0.46, 1.0)],
    // Upper arms, shoulders and upper back
    ['UPPER_SUBQ', between(bothSides(region.ARM).union(trunk), 0.98, 1.46)],
  ]);
}

const SHOULDER_GIRDLE_RE = /trapezius|rhomboid|spinatus|teres|levator scapulae|subscapularis/i;

/**
 * Paints the three subcutaneous fat depots onto the skin shell as a vertex attribute: every shell
 * vertex takes the depot of the muscle lying closest beneath it (so the layer follows the anatomy
 * rather than straight cut-off lines), and the weights are then feathered across the surface.
 * Built once, the first time a fat layer is shown, and shared by every viewer.
 */
function ensureShellDepots(asset: HologramAsset): void {
  if (asset.shell.getAttribute('aDepot')) return;

  // Depot (0 trunk, 1 lower body, 2 upper body) under each muscle part
  const depotOfPart = asset.parts.map((part) => {
    if (part.region === 'LEG') return 1;
    if (part.region === 'ARM') return 2;
    return SHOULDER_GIRDLE_RE.test(part.name) ? 2 : 0;
  });

  // Bucket the right-side and midline muscle vertices into a uniform grid
  const sources = [
    { positions: asset.pickRight.positions, ids: (asset.musclesRight.getAttribute('aPart') as THREE.BufferAttribute).array },
    { positions: asset.pickMid.positions, ids: (asset.musclesMid.getAttribute('aPart') as THREE.BufferAttribute).array },
  ];
  const CELL = 0.03;
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  let total = 0;
  for (const { positions } of sources) {
    total += positions.length / 3;
    for (let i = 0; i < positions.length; i += 1) {
      const a = i % 3;
      if (positions[i] < lo[a]) lo[a] = positions[i];
      if (positions[i] > hi[a]) hi[a] = positions[i];
    }
  }
  const nx = Math.floor((hi[0] - lo[0]) / CELL) + 1;
  const ny = Math.floor((hi[1] - lo[1]) / CELL) + 1;
  const nz = Math.floor((hi[2] - lo[2]) / CELL) + 1;
  const cellIndex = (x: number, y: number, z: number) =>
    (Math.floor((z - lo[2]) / CELL) * ny + Math.floor((y - lo[1]) / CELL)) * nx + Math.floor((x - lo[0]) / CELL);

  const cellStart = new Uint32Array(nx * ny * nz + 1);
  for (const { positions } of sources) {
    for (let i = 0; i < positions.length; i += 3) cellStart[cellIndex(positions[i], positions[i + 1], positions[i + 2]) + 1] += 1;
  }
  for (let c = 0; c < nx * ny * nz; c += 1) cellStart[c + 1] += cellStart[c];
  const cursor = cellStart.slice(0, -1);
  const sorted = new Float32Array(total * 3);
  const sortedPart = new Uint16Array(total);
  for (const { positions, ids } of sources) {
    for (let i = 0; i < positions.length; i += 3) {
      const slot = cursor[cellIndex(positions[i], positions[i + 1], positions[i + 2])];
      cursor[cellIndex(positions[i], positions[i + 1], positions[i + 2])] += 1;
      sorted[slot * 3] = positions[i];
      sorted[slot * 3 + 1] = positions[i + 1];
      sorted[slot * 3 + 2] = positions[i + 2];
      sortedPart[slot] = ids[i / 3];
    }
  }

  const nearestPart = (x: number, y: number, z: number): number => {
    const cx = Math.floor((x - lo[0]) / CELL);
    const cy = Math.floor((y - lo[1]) / CELL);
    const cz = Math.floor((z - lo[2]) / CELL);
    let best = -1;
    // Skin sits within a centimetre of muscle, so one ring of cells nearly always finds it
    for (const reach of [1, 2]) {
      let bestD = (reach * CELL) ** 2;
      for (let iz = Math.max(0, cz - reach); iz <= Math.min(nz - 1, cz + reach); iz += 1) {
        const gapZ = Math.max(lo[2] + iz * CELL - z, z - (lo[2] + (iz + 1) * CELL), 0);
        for (let iy = Math.max(0, cy - reach); iy <= Math.min(ny - 1, cy + reach); iy += 1) {
          const gapY = Math.max(lo[1] + iy * CELL - y, y - (lo[1] + (iy + 1) * CELL), 0);
          for (let ix = Math.max(0, cx - reach); ix <= Math.min(nx - 1, cx + reach); ix += 1) {
            const gapX = Math.max(lo[0] + ix * CELL - x, x - (lo[0] + (ix + 1) * CELL), 0);
            // Nothing in a cell can beat the best hit if the whole cell is farther away than it
            if (gapX * gapX + gapY * gapY + gapZ * gapZ >= bestD) continue;
            const cell = (iz * ny + iy) * nx + ix;
            for (let v = cellStart[cell]; v < cellStart[cell + 1]; v += 1) {
              const dx = sorted[v * 3] - x;
              const dy = sorted[v * 3 + 1] - y;
              const dz = sorted[v * 3 + 2] - z;
              const d = dx * dx + dy * dy + dz * dz;
              if (d < bestD) {
                bestD = d;
                best = sortedPart[v];
              }
            }
          }
        }
      }
      if (best >= 0) break;
    }
    return best;
  };

  const shellPos = packedAttribute(asset.shell.getAttribute('position'));
  const count = shellPos.length / 3;
  let weights = new Float32Array(count * 3);
  const ramp = (from: number, to: number, value: number) => {
    const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
    return t * t * (3 - 2 * t);
  };
  for (let i = 0; i < count; i += 1) {
    const y = shellPos[i * 3 + 1];
    const part = nearestPart(-Math.abs(shellPos[i * 3]), y, shellPos[i * 3 + 2]);
    if (part < 0) continue; // head: no muscle beneath, no fat drawn
    const region = asset.parts[part].region;
    // Fat thins out toward the hands, the lower legs and the neck
    const strength =
      region === 'ARM' ? ramp(0.86, 0.96, y) : region === 'LEG' ? ramp(0.43, 0.54, y) : 1 - ramp(1.4, 1.47, y);
    weights[i * 3 + depotOfPart[part]] = strength;
  }

  // Feather the borders between depots across the surface
  const index = asset.shell.index!.array;
  const degree = new Uint16Array(count);
  for (let i = 0; i < index.length; i += 1) degree[index[i]] += 2;
  for (let pass = 0; pass < 6; pass += 1) {
    const sum = new Float32Array(count * 3);
    for (let t = 0; t < index.length; t += 3) {
      for (let k = 0; k < 3; k += 1) {
        const a = index[t + k];
        const b = index[t + ((k + 1) % 3)];
        for (let c = 0; c < 3; c += 1) {
          sum[a * 3 + c] += weights[b * 3 + c];
          sum[b * 3 + c] += weights[a * 3 + c];
        }
      }
    }
    for (let i = 0; i < count; i += 1) {
      if (degree[i] === 0) continue;
      for (let c = 0; c < 3; c += 1) sum[i * 3 + c] = 0.5 * weights[i * 3 + c] + (0.5 * sum[i * 3 + c]) / degree[i];
    }
    weights = sum;
  }

  asset.shell.setAttribute('aDepot', new THREE.BufferAttribute(weights, 3));
}

/** A lumpy unit blob for the visceral fat mass, so it reads as soft tissue instead of a perfect orb. */
function buildVisceralGeometry(): THREE.BufferGeometry {
  // Weld the icosphere's per-face vertices so the lumps shade smoothly
  const faceted = new THREE.IcosahedronGeometry(1, 8);
  faceted.deleteAttribute('uv');
  faceted.deleteAttribute('normal');
  const geometry = mergeVertices(faceted, 1e-4);
  faceted.dispose();
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 1) {
    v.fromBufferAttribute(position, i).normalize();
    const lumps =
      0.085 * Math.sin(v.x * 5.1 + 0.6) * Math.sin(v.y * 4.3 + 1.9) +
      0.06 * Math.sin(v.y * 7.7 + v.z * 5.2) +
      0.045 * Math.sin(v.x * 9.4 - v.z * 6.8 + 2.4);
    // Narrower toward the pelvis, like the cavity it fills
    const taper = 1 - 0.16 * Math.max(0, -v.y);
    v.multiplyScalar(1 + lumps);
    v.x *= taper;
    position.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

let assetPromise: Promise<HologramAsset> | null = null;

function loadHologramAsset(): Promise<HologramAsset> {
  if (assetPromise) return assetPromise;
  const draco = new DRACOLoader();
  draco.setDecoderPath('/draco/');
  draco.setWorkerLimit(2);
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);

  assetPromise = loader
    .loadAsync(MODEL_URL)
    .then((gltf) => {
      const geometryOf = (name: string): THREE.BufferGeometry => {
        const obj = gltf.scene.getObjectByName(name);
        if (!(obj instanceof THREE.Mesh)) throw new Error(`Anatomy model is missing mesh "${name}"`);
        return obj.geometry as THREE.BufferGeometry;
      };
      const rawParts = (gltf.scene.userData?.parts ?? []) as Array<{ n: string; t: number }>;
      if (rawParts.length === 0) throw new Error('Anatomy model is missing its muscle table');
      const parts: PartInfo[] = rawParts.map((p) => ({
        name: p.n,
        tendon: p.t === 1,
        group: mapAnatomyNameToMuscleGroup(p.n),
        region: mapAnatomyNameToBodyRegion(p.n),
      }));

      // The Draco loader may hand custom attributes back interleaved; unpack them into plain
      // arrays so the picking code can index them directly.
      const prepareMuscles = (geometry: THREE.BufferGeometry) => {
        const fiberSrc = geometry.getAttribute('_fiber');
        const partSrc = geometry.getAttribute('_muscle');
        const fiber = new Float32Array(fiberSrc.count * 3);
        const partIds = new Uint16Array(partSrc.count);
        for (let i = 0; i < fiberSrc.count; i += 1) {
          fiber[i * 3] = fiberSrc.getX(i);
          fiber[i * 3 + 1] = fiberSrc.getY(i);
          fiber[i * 3 + 2] = fiberSrc.getZ(i);
          partIds[i] = partSrc.getX(i);
        }
        geometry.setAttribute('aFiber', new THREE.BufferAttribute(fiber, 3));
        geometry.setAttribute('aPart', new THREE.BufferAttribute(partIds, 1));
        geometry.deleteAttribute('_fiber');
        geometry.deleteAttribute('_muscle');
        return geometry;
      };
      const musclesRight = prepareMuscles(geometryOf('muscles_r'));
      const musclesMid = prepareMuscles(geometryOf('muscles_mid'));
      const bonesRight = geometryOf('bones_r');
      const bonesMid = geometryOf('bones_mid');
      const vessels = geometryOf('vessels_r');
      const vesselColor = vessels.getAttribute('color');
      vessels.setAttribute('aColor', new THREE.BufferAttribute(packedAttribute(vesselColor).slice(), vesselColor.itemSize));
      vessels.deleteAttribute('color');
      const shell = geometryOf('shell');

      const pickRight = buildPickMesh(musclesRight, parts.length);
      const pickMid = buildPickMesh(musclesMid, parts.length);

      const nameBounds = new Map<string, THREE.Box3>();
      const groupBounds = new Map<MuscleGroup, THREE.Box3>();
      // Right-side (and midline) extent of everything in an arm, the trunk and a leg
      const regionBounds: Record<BodyRegion, THREE.Box3> = {
        ARM: new THREE.Box3(),
        TRUNK: new THREE.Box3(),
        LEG: new THREE.Box3(),
      };
      const addBounds = (mesh: PickMesh, mirrored: boolean) => {
        parts.forEach((part, id) => {
          const b = mesh.partBounds;
          if (!Number.isFinite(b[id * 6])) return;
          const box = new THREE.Box3(
            new THREE.Vector3(b[id * 6], b[id * 6 + 1], b[id * 6 + 2]),
            new THREE.Vector3(b[id * 6 + 3], b[id * 6 + 4], b[id * 6 + 5])
          );
          regionBounds[part.region].union(box);
          const byName = nameBounds.get(part.name);
          if (byName) byName.union(box);
          else nameBounds.set(part.name, box.clone());
          if (part.group) {
            const full = box.clone();
            if (mirrored) {
              full.expandByPoint(new THREE.Vector3(-box.min.x, box.min.y, box.min.z));
              full.expandByPoint(new THREE.Vector3(-box.max.x, box.max.y, box.max.z));
            }
            const byGroup = groupBounds.get(part.group);
            if (byGroup) byGroup.union(full);
            else groupBounds.set(part.group, full);
          }
        });
      };
      addBounds(pickRight, true);
      addBounds(pickMid, false);

      shell.computeBoundingBox();
      const bodyBounds = shell.boundingBox!.clone();
      const zoneBounds = buildZoneBounds(regionBounds);

      draco.dispose();
      return {
        parts,
        musclesRight,
        musclesMid,
        bonesRight,
        bonesMid,
        vessels,
        shell,
        pickRight,
        pickMid,
        boneRight: buildOccluder(bonesRight),
        boneMid: buildOccluder(bonesMid),
        nameBounds,
        groupBounds,
        zoneBounds,
        bodyBounds,
      };
    })
    .catch((err) => {
      assetPromise = null;
      throw err;
    });
  return assetPromise;
}

// ---------------------------------------------------------------------------------------------
// Ray casting
// ---------------------------------------------------------------------------------------------

/** Ray vs axis-aligned box; returns entry distance or Infinity. */
function rayBox(
  ox: number, oy: number, oz: number,
  ix: number, iy: number, iz: number,
  minX: number, minY: number, minZ: number,
  maxX: number, maxY: number, maxZ: number
): number {
  let t0 = (minX - ox) * ix;
  let t1 = (maxX - ox) * ix;
  let tMin = Math.min(t0, t1);
  let tMax = Math.max(t0, t1);
  t0 = (minY - oy) * iy;
  t1 = (maxY - oy) * iy;
  tMin = Math.max(tMin, Math.min(t0, t1));
  tMax = Math.min(tMax, Math.max(t0, t1));
  t0 = (minZ - oz) * iz;
  t1 = (maxZ - oz) * iz;
  tMin = Math.max(tMin, Math.min(t0, t1));
  tMax = Math.min(tMax, Math.max(t0, t1));
  return tMax >= Math.max(tMin, 0) ? Math.max(tMin, 0) : Infinity;
}

/** Möller–Trumbore, two-sided. Returns distance along the ray or Infinity. */
function rayTriangle(
  P: Float32Array, a: number, b: number, c: number,
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number
): number {
  const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
  const e1x = P[b * 3] - ax, e1y = P[b * 3 + 1] - ay, e1z = P[b * 3 + 2] - az;
  const e2x = P[c * 3] - ax, e2y = P[c * 3 + 1] - ay, e2z = P[c * 3 + 2] - az;
  const px = dy * e2z - dz * e2y;
  const py = dz * e2x - dx * e2z;
  const pz = dx * e2y - dy * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (det > -1e-12 && det < 1e-12) return Infinity;
  const inv = 1 / det;
  const tx = ox - ax, ty = oy - ay, tz = oz - az;
  const u = (tx * px + ty * py + tz * pz) * inv;
  if (u < 0 || u > 1) return Infinity;
  const qx = ty * e1z - tz * e1y;
  const qy = tz * e1x - tx * e1z;
  const qz = tx * e1y - ty * e1x;
  const v = (dx * qx + dy * qy + dz * qz) * inv;
  if (v < 0 || u + v > 1) return Infinity;
  const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
  return t > 1e-6 ? t : Infinity;
}

interface RayHit {
  t: number;
  part: number;
}

function castPickMesh(
  mesh: PickMesh,
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  best: RayHit
): boolean {
  const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz;
  const b = mesh.partBounds;
  let improved = false;
  for (let p = 0; p < mesh.partTriangles.length; p += 1) {
    const tri = mesh.partTriangles[p];
    if (tri.length === 0) continue;
    const entry = rayBox(ox, oy, oz, ix, iy, iz, b[p * 6], b[p * 6 + 1], b[p * 6 + 2], b[p * 6 + 3], b[p * 6 + 4], b[p * 6 + 5]);
    if (entry >= best.t) continue;
    for (let i = 0; i < tri.length; i += 3) {
      const t = rayTriangle(mesh.positions, tri[i], tri[i + 1], tri[i + 2], ox, oy, oz, dx, dy, dz);
      if (t < best.t) {
        best.t = t;
        best.part = p;
        improved = true;
      }
    }
  }
  return improved;
}

function castOccluder(
  mesh: OccluderMesh,
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  limit: number
): number {
  const { min, max } = mesh.bounds;
  if (rayBox(ox, oy, oz, 1 / dx, 1 / dy, 1 / dz, min.x, min.y, min.z, max.x, max.y, max.z) >= limit) return Infinity;
  let best = limit;
  const idx = mesh.index;
  for (let i = 0; i < idx.length; i += 3) {
    const t = rayTriangle(mesh.positions, idx[i], idx[i + 1], idx[i + 2], ox, oy, oz, dx, dy, dz);
    if (t < best) best = t;
  }
  return best < limit ? best : Infinity;
}

// ---------------------------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------------------------

interface OrbitState {
  azimuth: number;
  elevation: number;
  radius: number;
  target: THREE.Vector3;
}

function shortestAngle(from: number, to: number): number {
  const twoPi = Math.PI * 2;
  return ((((to - from + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
}

export class MuscleHologramEngine {
  private readonly container: HTMLElement;
  private readonly options: HologramEngineOptions;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly backgroundScene = new THREE.Scene();
  private readonly bodyScene = new THREE.Scene();
  private readonly shellScene = new THREE.Scene();
  private readonly glowScene = new THREE.Scene();
  private readonly blurScene = new THREE.Scene();
  private readonly compositeScene = new THREE.Scene();
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private readonly shared = {
    uFemale: { value: 0 },
    uState: { value: null as THREE.DataTexture | null },
    uHue: { value: null as THREE.DataTexture | null },
  };
  /** Theme colours, shared by reference so setPalette() recolours every material at once */
  private readonly paletteUniforms = {
    uBase: { value: new THREE.Vector3() },
    uTendon: { value: new THREE.Vector3() },
    uBone: { value: new THREE.Vector3() },
    uHead: { value: new THREE.Vector3() },
    uSheen: { value: new THREE.Vector3() },
    uSpecular: { value: new THREE.Vector3() },
    uShell: { value: new THREE.Vector3() },
    uInspect: { value: new THREE.Vector3() },
    uEdge: { value: new THREE.Vector3() },
    uGlow: { value: new THREE.Vector3() },
    uGrid: { value: new THREE.Vector3() },
  };
  private readonly primaryColor = new THREE.Vector3();
  private readonly secondaryColor = new THREE.Vector3();
  private backdropHex = 0;
  /** Shared by the shell's colour and halo passes */
  private readonly fatUniforms = {
    uDepotGlow: { value: new THREE.Vector3() },
    uDepotColor: { value: [COLOR_FAT.clone(), COLOR_FAT.clone(), COLOR_FAT.clone()] },
  };
  private readonly coreUniforms = {
    uColor: { value: COLOR_FAT.clone() },
    uAmount: { value: 0 },
  };
  private backgroundMaterial!: THREE.ShaderMaterial;
  private blurMaterial!: THREE.ShaderMaterial;
  private compositeMaterial!: THREE.ShaderMaterial;
  private glowTargetA: THREE.WebGLRenderTarget | null = null;
  private glowTargetB: THREE.WebGLRenderTarget | null = null;

  private asset: HologramAsset | null = null;
  // Per muscle and body side: [lit amount, halo strength, tendon flag, inspected] and the lit colour
  private stateBytes = new Uint8Array(8);
  private stateCurrent = new Float32Array(8);
  private stateGoal = new Float32Array(8);
  private hueBytes = new Uint8Array(8);
  private hueCurrent = new Float32Array(8);
  private hueGoal = new Float32Array(8);
  private stateAnimating = false;
  private anyHighlight = false;

  private primary: MuscleGroup[] = [];
  private secondary: MuscleGroup[] = [];
  private segmentTints: Partial<Record<BodySegmentId, SegmentTint>> | null = null;
  private inspected: { name: string; side: BodySide } | null = null;
  private focus: HologramFocus = null;
  /** True when a zone focus was chosen while the user was looking at the model's back */
  private zoneFromBehind = false;
  private femaleGoal = 0;

  // Fat layer: [trunk, lower body, upper body, visceral] strengths and the visceral mass size
  private fatCurrent = new Float32Array(4);
  private fatGoal = new Float32Array(4);
  private visceralScaleCurrent = 1;
  private visceralScaleGoal = 1;
  private visceralMeshes: THREE.Mesh[] = [];
  private shellGlowMesh: THREE.Mesh | null = null;
  private shellFatMesh: THREE.Mesh | null = null;
  private fatWanted = false;

  private orbit: OrbitState = { azimuth: 0.24, elevation: 0.04, radius: 4.2, target: new THREE.Vector3(0, 0.86, 0) };
  private orbitGoal: OrbitState = { azimuth: 0.24, elevation: 0.04, radius: 4.2, target: new THREE.Vector3(0, 0.86, 0) };
  private userYaw = 0;
  /** Viewing angle a single tapped muscle is framed from: wherever the camera was when it was tapped */
  private partAzimuth = 0.24;
  private orbitSnapPending = true;

  private width = 1;
  private height = 1;
  private disposed = false;
  private visible = true;
  private dirty = true;
  private rafId = 0;
  private lastFrameMs = 0;
  private resizeObserver: ResizeObserver | null = null;
  private intersectionObserver: IntersectionObserver | null = null;
  private readonly reducedMotion: boolean;

  private pointer: { id: number; startX: number; startY: number; lastX: number; startMs: number; dragging: boolean } | null = null;

  constructor(container: HTMLElement, options: HologramEngineOptions) {
    this.container = container;
    this.options = options;
    this.reducedMotion =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.autoClear = false;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.setPalette(options.palette ?? HOLOGRAM_PALETTES.core);

    this.camera = new THREE.PerspectiveCamera(FOV_DEG, 1, 0.1, 20);

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    if (options.interactive) {
      canvas.style.touchAction = 'pan-y';
      canvas.style.cursor = 'grab';
      canvas.addEventListener('pointerdown', this.onPointerDown);
      canvas.addEventListener('pointermove', this.onPointerMove);
      canvas.addEventListener('pointerup', this.onPointerUp);
      canvas.addEventListener('pointercancel', this.onPointerCancel);
    } else {
      canvas.style.pointerEvents = 'none';
    }
    canvas.addEventListener('webglcontextrestored', this.onContextRestored);
    container.innerHTML = '';
    container.appendChild(canvas);

    this.buildPostProcessing();
    this.resize();

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(container);
    } else {
      window.addEventListener('resize', this.resize);
    }
    if (typeof IntersectionObserver !== 'undefined') {
      this.intersectionObserver = new IntersectionObserver((entries) => {
        this.visible = entries.some((e) => e.isIntersecting);
        if (this.visible) this.dirty = true;
      });
      this.intersectionObserver.observe(container);
    }

    loadHologramAsset()
      .then((asset) => {
        if (this.disposed) return;
        this.buildBody(asset);
        if (this.fatGoal.some((v) => v > 0)) ensureShellDepots(asset);
        else if (this.fatWanted) this.scheduleFatPrepare();
        this.applyHighlights(true);
        this.updateOrbitGoal();
        this.options.onReady?.();
      })
      .catch((err) => {
        if (!this.disposed) this.options.onError?.(err);
      });

    this.rafId = requestAnimationFrame(this.frame);
  }

  // -- public API ------------------------------------------------------------------------------

  /** Recolours the stage, the resting body and the primary / secondary highlights. */
  setPalette(palette: HologramPalette): void {
    const u = this.paletteUniforms;
    const set = (target: THREE.Vector3, hex: string) => target.copy(rgb(hexNumber(hex)));
    set(u.uBase.value, palette.muscle);
    set(u.uTendon.value, palette.tendon);
    set(u.uBone.value, palette.bone);
    set(u.uHead.value, palette.head);
    set(u.uSheen.value, palette.sheen);
    set(u.uSpecular.value, palette.specular);
    set(u.uShell.value, palette.shell);
    set(u.uInspect.value, palette.inspect);
    set(u.uEdge.value, palette.backdrop);
    set(u.uGlow.value, palette.backdropGlow);
    set(u.uGrid.value, palette.grid);
    set(this.primaryColor, palette.primary);
    set(this.secondaryColor, palette.secondary);
    this.backdropHex = hexNumber(palette.backdrop);
    this.renderer.setClearColor(this.backdropHex, 1);
    this.applyHighlights(false);
    this.dirty = true;
  }

  /** Lights training groups: primary movers in the palette's primary colour, secondary movers in its secondary. Ignored while segment tints are set. */
  setHighlights(primary: MuscleGroup[], secondary: MuscleGroup[]): void {
    this.primary = primary;
    this.secondary = secondary;
    this.applyHighlights(false);
  }

  /**
   * Lights whole body segments (each arm, the trunk, each leg) in their own colours, for
   * body-composition views. Pass null to go back to training-group highlights.
   */
  setSegmentTints(tints: Partial<Record<BodySegmentId, SegmentTint>> | null): void {
    this.segmentTints = tints;
    this.applyHighlights(false);
  }

  /** Gives the one muscle the user tapped a pale lift so it stands out from its neighbours. */
  setInspected(inspected: { name: string; side: BodySide } | null): void {
    this.inspected = inspected;
    this.applyHighlights(false);
  }

  /** Shows body fat: subcutaneous depots on the skin shell and visceral fat inside the abdomen. Null hides it. */
  setFatLayer(layer: FatLayer | null): void {
    if (layer) {
      FAT_DEPOT_ORDER.forEach((id, i) => {
        this.fatGoal[i] = Math.min(1, Math.max(0, layer.depots[id].amount));
        this.fatUniforms.uDepotColor.value[i].copy(rgb(layer.depots[id].color));
      });
      this.fatGoal[3] = Math.min(1, Math.max(0, layer.visceral.amount));
      this.coreUniforms.uColor.value.copy(rgb(layer.visceral.color));
      this.visceralScaleGoal = Math.min(1.6, Math.max(0.6, layer.visceral.scale));
      if (this.asset) ensureShellDepots(this.asset);
    } else {
      this.fatGoal.fill(0);
    }
    if (this.reducedMotion) {
      this.fatCurrent.set(this.fatGoal);
      this.visceralScaleCurrent = this.visceralScaleGoal;
      this.applyFatLayer();
    }
    this.dirty = true;
  }

  /**
   * Builds the fat layer's skin map ahead of time, while the page is idle, so the first switch
   * to a fat view does not stall. Call it on screens that can show fat.
   */
  prepareFatLayer(): void {
    this.fatWanted = true;
    this.scheduleFatPrepare();
  }

  setFocus(focus: HologramFocus): void {
    // Keep the user on the side of the body they are looking at when a zone is framed
    this.zoneFromBehind = Math.cos(this.orbitGoal.azimuth) < 0;
    // A single muscle is framed from where the user is looking. Fix that angle now: reading it
    // back from the camera goal on every update would cancel out any later drag.
    if (focus?.kind === 'part') this.partAzimuth = this.orbitGoal.azimuth;
    this.focus = focus;
    this.userYaw = 0;
    this.updateOrbitGoal();
  }

  setFemale(female: boolean): void {
    this.femaleGoal = female ? 1 : 0;
    // The proportions change, so the point the camera frames moves with them
    this.updateOrbitGoal();
    this.dirty = true;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();
    this.intersectionObserver?.disconnect();
    window.removeEventListener('resize', this.resize);
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('pointercancel', this.onPointerCancel);
    canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    for (const d of this.disposables) d.dispose();
    this.glowTargetA?.dispose();
    this.glowTargetB?.dispose();
    this.shared.uState.value?.dispose();
    this.shared.uHue.value?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    canvas.remove();
  }

  private scheduleFatPrepare(): void {
    if (!this.asset) return; // runs again once the model has loaded
    const run = () => {
      if (!this.disposed && this.asset) ensureShellDepots(this.asset);
    };
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(run, { timeout: 2500 });
    else window.setTimeout(run, 600);
  }

  // -- scene construction ----------------------------------------------------------------------

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  private makeQuad(material: THREE.ShaderMaterial): THREE.Mesh {
    const mesh = new THREE.Mesh(this.track(new THREE.PlaneGeometry(2, 2)), material);
    mesh.frustumCulled = false;
    return mesh;
  }

  private buildPostProcessing(): void {
    this.backgroundMaterial = this.track(
      new THREE.ShaderMaterial({
        uniforms: {
          uResolution: { value: new THREE.Vector2(1, 1) },
          uGridPx: { value: 44 },
          uEdge: this.paletteUniforms.uEdge,
          uGlow: this.paletteUniforms.uGlow,
          uGrid: this.paletteUniforms.uGrid,
        },
        vertexShader: QUAD_VERT,
        fragmentShader: BACKGROUND_FRAG,
        depthTest: false,
        depthWrite: false,
      })
    );
    this.backgroundScene.add(this.makeQuad(this.backgroundMaterial));

    this.blurMaterial = this.track(
      new THREE.ShaderMaterial({
        uniforms: { tSource: { value: null }, uStep: { value: new THREE.Vector2() } },
        vertexShader: QUAD_VERT,
        fragmentShader: BLUR_FRAG,
        depthTest: false,
        depthWrite: false,
      })
    );
    this.blurScene.add(this.makeQuad(this.blurMaterial));

    this.compositeMaterial = this.track(
      new THREE.ShaderMaterial({
        uniforms: { tGlow: { value: null }, uStrength: { value: 0.5 } },
        vertexShader: QUAD_VERT,
        fragmentShader: COMPOSITE_FRAG,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: THREE.AdditiveBlending,
      })
    );
    this.compositeScene.add(this.makeQuad(this.compositeMaterial));
  }

  private buildBody(asset: HologramAsset): void {
    this.asset = asset;
    const partCount = asset.parts.length;
    // Two rows per texture: row 0 = right side and midline, row 1 = left side
    const texels = partCount * 2;
    this.stateBytes = new Uint8Array(texels * 4);
    this.stateCurrent = new Float32Array(texels * 4);
    this.stateGoal = new Float32Array(texels * 4);
    this.hueBytes = new Uint8Array(texels * 4).fill(255);
    this.hueCurrent = new Float32Array(texels * 4);
    this.hueGoal = new Float32Array(texels * 4);
    for (let t = 0; t < texels; t += 1) {
      const tendon = asset.parts[t % partCount].tendon ? 1 : 0;
      this.stateCurrent[t * 4 + 2] = tendon;
      this.stateGoal[t * 4 + 2] = tendon;
      this.stateBytes[t * 4 + 2] = tendon * 255;
    }
    const dataTexture = (bytes: Uint8Array) => {
      const texture = new THREE.DataTexture(bytes, partCount, 2, THREE.RGBAFormat, THREE.UnsignedByteType);
      texture.minFilter = THREE.NearestFilter;
      texture.magFilter = THREE.NearestFilter;
      texture.generateMipmaps = false;
      texture.needsUpdate = true;
      return texture;
    };
    this.shared.uState.value = dataTexture(this.stateBytes);
    this.shared.uHue.value = dataTexture(this.hueBytes);

    const muscleMaterial = (glowPass: boolean, row: 0 | 1) =>
      this.track(
        new THREE.ShaderMaterial({
          uniforms: {
            ...this.shared,
            uRow: { value: row },
            uBase: this.paletteUniforms.uBase,
            uTendon: this.paletteUniforms.uTendon,
            uInspect: this.paletteUniforms.uInspect,
            uSheen: this.paletteUniforms.uSheen,
            uSpecular: this.paletteUniforms.uSpecular,
            uGlowPass: { value: glowPass ? 1 : 0 },
          },
          vertexShader: MUSCLE_VERT,
          fragmentShader: MUSCLE_FRAG,
        })
      );
    const boneMaterial = () =>
      this.track(
        new THREE.ShaderMaterial({
          uniforms: { ...this.shared, uColor: this.paletteUniforms.uBone, uSheen: this.paletteUniforms.uSheen },
          vertexShader: BONE_VERT,
          fragmentShader: BONE_FRAG,
        })
      );

    const vesselMaterial = () =>
      this.track(
        new THREE.ShaderMaterial({
          uniforms: { ...this.shared },
          vertexShader: VESSEL_VERT,
          fragmentShader: VESSEL_FRAG,
        })
      );

    // Visceral fat mass: drawn additively with no depth test, so it shines out through the abdominal wall
    const visceralGeometry = this.track(buildVisceralGeometry());
    const visceralMaterial = this.track(
      new THREE.ShaderMaterial({
        uniforms: { ...this.shared, ...this.coreUniforms },
        vertexShader: CORE_VERT,
        fragmentShader: CORE_FRAG,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );

    const addBody = (scene: THREE.Scene, glowPass: boolean) => {
      const musclesRight = muscleMaterial(glowPass, 0);
      const musclesLeft = muscleMaterial(glowPass, 1);
      const add = (geometry: THREE.BufferGeometry, material: THREE.Material, mirrored: boolean) => {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.frustumCulled = false;
        if (mirrored) mesh.scale.x = -1;
        scene.add(mesh);
        return mesh;
      };
      add(asset.musclesRight, musclesRight, false);
      add(asset.musclesRight, musclesLeft, true);
      add(asset.musclesMid, musclesRight, false);

      const visceral = add(visceralGeometry, visceralMaterial, false);
      visceral.position.copy(VISCERAL_CENTER);
      visceral.renderOrder = 5;
      visceral.visible = false;
      this.visceralMeshes.push(visceral);
      if (glowPass) return;
      const bones = boneMaterial();
      const vessels = vesselMaterial();
      add(asset.bonesRight, bones, false);
      add(asset.bonesRight, bones, true);
      add(asset.bonesMid, bones, false);
      add(asset.vessels, vessels, false);
      add(asset.vessels, vessels, true);
    };
    addBody(this.bodyScene, false);
    addBody(this.glowScene, true);

    // Skin shell: depth pre-pass first so only its outermost surface is drawn
    const shellDepth = new THREE.Mesh(
      asset.shell,
      this.track(
        new THREE.ShaderMaterial({
          uniforms: { ...this.shared },
          vertexShader: SHELL_VERT,
          fragmentShader: SHELL_DEPTH_FRAG,
          colorWrite: false,
        })
      )
    );
    shellDepth.frustumCulled = false;
    const shellColor = new THREE.Mesh(
      asset.shell,
      this.track(
        new THREE.ShaderMaterial({
          uniforms: {
            ...this.shared,
            ...this.fatUniforms,
            uColor: this.paletteUniforms.uShell,
            uHeadColor: this.paletteUniforms.uHead,
            uHeadY: { value: 1.488 },
          },
          vertexShader: SHELL_VERT,
          fragmentShader: SHELL_FRAG,
          transparent: true,
          depthWrite: false,
          depthFunc: THREE.LessEqualDepth,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -2,
          blending: THREE.CustomBlending,
          blendEquation: THREE.AddEquation,
          blendSrc: THREE.OneFactor,
          blendDst: THREE.OneMinusSrcAlphaFactor,
        })
      )
    );
    shellColor.frustumCulled = false;
    shellColor.renderOrder = 2;
    const shellFat = new THREE.Mesh(
      asset.shell,
      this.track(
        new THREE.ShaderMaterial({
          uniforms: { ...this.shared, ...this.fatUniforms },
          vertexShader: SHELL_VERT,
          fragmentShader: SHELL_FAT_FRAG,
          side: THREE.BackSide,
          transparent: true,
          depthWrite: false,
          blending: THREE.CustomBlending,
          blendEquation: THREE.AddEquation,
          blendSrc: THREE.OneFactor,
          blendDst: THREE.OneMinusSrcAlphaFactor,
        })
      )
    );
    shellFat.frustumCulled = false;
    shellFat.renderOrder = 3;
    shellFat.visible = false;
    this.shellFatMesh = shellFat;
    this.shellScene.add(shellDepth, shellColor, shellFat);

    // The fat layer's share of the halo pass (only drawn while a fat layer is showing)
    const shellGlow = new THREE.Mesh(
      asset.shell,
      this.track(
        new THREE.ShaderMaterial({
          uniforms: { ...this.shared, ...this.fatUniforms },
          vertexShader: SHELL_VERT,
          fragmentShader: SHELL_GLOW_FRAG,
        })
      )
    );
    shellGlow.frustumCulled = false;
    shellGlow.visible = false;
    this.glowScene.add(shellGlow);
    this.shellGlowMesh = shellGlow;

    this.applyFatLayer();
    this.dirty = true;
  }

  // -- state -----------------------------------------------------------------------------------

  private applyHighlights(immediate: boolean): void {
    const asset = this.asset;
    if (!asset) return;
    const partCount = asset.parts.length;
    const primary = new Set(this.primary);
    const secondary = new Set(this.secondary);
    const tints = this.segmentTints;
    const tintColors = new Map<BodySegmentId, THREE.Vector3>();
    if (tints) {
      for (const [id, tint] of Object.entries(tints) as Array<[BodySegmentId, SegmentTint]>) tintColors.set(id, rgb(tint.color));
    }
    const inspected = this.inspected;
    let any = false;

    for (let row = 0; row < 2; row += 1) {
      const side: BodySide = row === 1 ? 'LEFT' : 'RIGHT';
      for (let i = 0; i < partCount; i += 1) {
        const part = asset.parts[i];
        const o = (row * partCount + i) * 4;
        let amount = 0;
        let halo = 0;
        let hue: THREE.Vector3 | null = null;
        if (tints) {
          const segment = segmentOf(part.region, side);
          const tint = tints[segment];
          if (tint && tint.amount > 0) {
            amount = Math.min(1, tint.amount);
            halo = Math.min(1, Math.max(0, tint.glow));
            hue = tintColors.get(segment) ?? null;
          }
        } else if (part.group !== null && primary.has(part.group)) {
          amount = 1;
          halo = 1;
          hue = this.primaryColor;
        } else if (part.group !== null && secondary.has(part.group)) {
          amount = 1;
          halo = 0.85;
          hue = this.secondaryColor;
        }
        // The right-side row also carries the midline muscles
        const isInspected =
          inspected !== null && part.name === inspected.name && (inspected.side === 'LEFT') === (row === 1);

        this.stateGoal[o] = amount;
        this.stateGoal[o + 1] = halo;
        this.stateGoal[o + 3] = isInspected ? 1 : 0;
        if (hue) {
          this.hueGoal[o] = hue.x;
          this.hueGoal[o + 1] = hue.y;
          this.hueGoal[o + 2] = hue.z;
          // A muscle that is dark right now lights up directly in its new colour
          if (this.stateCurrent[o] < 0.02) {
            this.hueCurrent[o] = hue.x;
            this.hueCurrent[o + 1] = hue.y;
            this.hueCurrent[o + 2] = hue.z;
          }
        }
        if (amount * halo > 0 || isInspected) any = true;
      }
    }
    this.anyHighlight = any;
    if (immediate || this.reducedMotion) {
      this.stateCurrent.set(this.stateGoal);
      this.hueCurrent.set(this.hueGoal);
    }
    this.uploadState();
    this.stateAnimating = true;
    this.dirty = true;
  }

  private uploadState(): void {
    for (let i = 0; i < this.stateCurrent.length; i += 1) {
      this.stateBytes[i] = Math.round(Math.min(1, Math.max(0, this.stateCurrent[i])) * 255);
      if (i % 4 !== 3) this.hueBytes[i] = Math.round(Math.min(1, Math.max(0, this.hueCurrent[i])) * 255);
    }
    if (this.shared.uState.value) this.shared.uState.value.needsUpdate = true;
    if (this.shared.uHue.value) this.shared.uHue.value.needsUpdate = true;
  }

  /** Pushes the animated fat strengths into the shell and visceral materials. */
  private applyFatLayer(): void {
    const f = this.fatCurrent;
    this.fatUniforms.uDepotGlow.value.set(f[0], f[1], f[2]);
    this.coreUniforms.uAmount.value = f[3];
    const showCore = f[3] > 0.004;
    for (const mesh of this.visceralMeshes) {
      mesh.visible = showCore;
      mesh.scale.copy(VISCERAL_RADII).multiplyScalar(this.visceralScaleCurrent);
    }
    const showDepots = f[0] + f[1] + f[2] > 0.004;
    if (this.shellGlowMesh) this.shellGlowMesh.visible = showDepots;
    if (this.shellFatMesh) this.shellFatMesh.visible = showDepots;
  }

  private get fatVisible(): boolean {
    const f = this.fatCurrent;
    return f[0] + f[1] + f[2] + f[3] > 0.004;
  }

  private focusBounds(): { box: THREE.Box3; azimuth: number } | null {
    const asset = this.asset;
    const focus = this.focus;
    if (!asset || !focus) return null;

    if (focus.kind === 'part') {
      const source = asset.nameBounds.get(focus.name);
      if (!source) return null;
      const box = source.clone();
      if (focus.side === 'LEFT') {
        const minX = -box.max.x;
        box.max.x = -box.min.x;
        box.min.x = minX;
      }
      // Keep looking from where the user tapped it
      return { box, azimuth: this.partAzimuth };
    }

    if (focus.kind === 'zone') {
      const zone = asset.zoneBounds.get(focus.zone);
      if (!zone) return null;
      const front = ZONE_VIEW_AZIMUTH[focus.zone];
      return { box: zone, azimuth: this.zoneFromBehind ? Math.PI - front : front };
    }

    const box = new THREE.Box3();
    for (const group of focus.groups) {
      const b = asset.groupBounds.get(group);
      if (b) box.union(b);
    }
    if (box.isEmpty()) return null;
    let azimuth = GROUP_VIEW_AZIMUTH[focus.groups[0]] ?? 0.24;
    if (focus.side === 'RIGHT') azimuth = -azimuth;
    return { box, azimuth };
  }

  private updateOrbitGoal(): void {
    const asset = this.asset;
    if (!asset) return;
    const focused = this.focusBounds();
    const box = focused?.box ?? asset.bodyBounds;
    const azimuth = (focused?.azimuth ?? 0.24) + this.userYaw;

    const size = box.getSize(new THREE.Vector3());
    const center = warpPoint(box.getCenter(new THREE.Vector3()), this.femaleGoal);
    const halfWidth = 0.5 * (Math.abs(Math.cos(azimuth)) * size.x + Math.abs(Math.sin(azimuth)) * size.z);
    const halfDepth = 0.5 * (Math.abs(Math.sin(azimuth)) * size.x + Math.abs(Math.cos(azimuth)) * size.z);
    const tanV = Math.tan(THREE.MathUtils.degToRad(FOV_DEG) / 2);
    const tanH = tanV * (this.width / this.height);
    // Zones are whole limbs, so they need less breathing room than a single muscle group
    const margin = !focused ? 1.1 : this.focus?.kind === 'zone' ? 1.3 : 1.42;
    let radius = Math.max((size.y / 2) / tanV, halfWidth / tanH) * margin + halfDepth;
    // Never dive so close that a small muscle loses its surroundings
    if (focused) radius = Math.max(radius, this.focus?.kind === 'part' ? 1.3 : 1.05);
    // Leave room for the caption strip along the bottom edge of the stage
    center.y -= radius * tanV * 0.07;

    this.orbitGoal = {
      azimuth,
      elevation: focused ? 0.09 : 0.04,
      radius,
      target: center,
    };
    if (this.orbitSnapPending || this.reducedMotion) {
      this.orbit = { ...this.orbitGoal, target: this.orbitGoal.target.clone() };
      this.orbitSnapPending = false;
    }
    this.dirty = true;
  }

  private applyCamera(): void {
    const { azimuth, elevation, radius, target } = this.orbit;
    const flat = Math.cos(elevation) * radius;
    this.camera.position.set(
      target.x + Math.sin(azimuth) * flat,
      target.y + Math.sin(elevation) * radius,
      target.z + Math.cos(azimuth) * flat
    );
    this.camera.lookAt(target);
    this.camera.updateMatrixWorld();
  }

  // -- sizing ----------------------------------------------------------------------------------

  private resize = (): void => {
    if (this.disposed) return;
    const width = Math.max(1, Math.round(this.container.clientWidth || 360));
    const height = Math.max(1, this.options.heightPx);
    if (width === this.width && height === this.height && this.glowTargetA) return;
    this.width = width;
    this.height = height;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    const pixelRatio = this.renderer.getPixelRatio();
    this.backgroundMaterial.uniforms.uResolution.value.set(width * pixelRatio, height * pixelRatio);
    this.backgroundMaterial.uniforms.uGridPx.value = 44 * pixelRatio;

    const glowW = Math.max(2, Math.round((width * pixelRatio) / 4));
    const glowH = Math.max(2, Math.round((height * pixelRatio) / 4));
    this.glowTargetA?.dispose();
    this.glowTargetB?.dispose();
    this.glowTargetA = new THREE.WebGLRenderTarget(glowW, glowH, { depthBuffer: true });
    this.glowTargetB = new THREE.WebGLRenderTarget(glowW, glowH, { depthBuffer: false });

    this.updateOrbitGoal();
    this.dirty = true;
  };

  // -- frame loop ------------------------------------------------------------------------------

  private frame = (nowMs: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    if (!this.visible || document.hidden) return;

    // Highlight fade
    if (this.stateAnimating) {
      const k = 1 - Math.exp(-9 * dt);
      let moving = false;
      for (let i = 0; i < this.stateCurrent.length; i += 1) {
        const diff = this.stateGoal[i] - this.stateCurrent[i];
        if (Math.abs(diff) > 0.004) {
          this.stateCurrent[i] += diff * k;
          moving = true;
        } else {
          this.stateCurrent[i] = this.stateGoal[i];
        }
        const hueDiff = this.hueGoal[i] - this.hueCurrent[i];
        if (Math.abs(hueDiff) > 0.004) {
          this.hueCurrent[i] += hueDiff * k;
          moving = true;
        } else {
          this.hueCurrent[i] = this.hueGoal[i];
        }
      }
      this.uploadState();
      this.stateAnimating = moving;
      this.dirty = true;
    }

    // Fat layer fade and visceral mass size
    let fatMoving = false;
    for (let i = 0; i < 4; i += 1) {
      const diff = this.fatGoal[i] - this.fatCurrent[i];
      if (diff === 0) continue;
      this.fatCurrent[i] = Math.abs(diff) < 0.004 ? this.fatGoal[i] : this.fatCurrent[i] + diff * (1 - Math.exp(-7 * dt));
      fatMoving = true;
    }
    const scaleDiff = this.visceralScaleGoal - this.visceralScaleCurrent;
    if (scaleDiff !== 0) {
      this.visceralScaleCurrent =
        Math.abs(scaleDiff) < 0.003 ? this.visceralScaleGoal : this.visceralScaleCurrent + scaleDiff * (1 - Math.exp(-7 * dt));
      fatMoving = true;
    }
    if (fatMoving) {
      this.applyFatLayer();
      this.dirty = true;
    }

    // Male <-> female morph
    const femaleDiff = this.femaleGoal - this.shared.uFemale.value;
    if (femaleDiff !== 0) {
      this.shared.uFemale.value =
        Math.abs(femaleDiff) < 0.003 || this.reducedMotion
          ? this.femaleGoal
          : this.shared.uFemale.value + femaleDiff * (1 - Math.exp(-7 * dt));
      this.dirty = true;
    }

    // Camera glide
    const o = this.orbit;
    const g = this.orbitGoal;
    const dAz = shortestAngle(o.azimuth, g.azimuth);
    const dEl = g.elevation - o.elevation;
    const dR = g.radius - o.radius;
    const dT = o.target.distanceTo(g.target);
    if (Math.abs(dAz) > 0.0004 || Math.abs(dEl) > 0.0004 || Math.abs(dR) > 0.0006 || dT > 0.0004) {
      const k = 1 - Math.exp(-(this.pointer?.dragging ? 16 : 5.2) * dt);
      o.azimuth += dAz * k;
      o.elevation += dEl * k;
      o.radius += dR * k;
      o.target.lerp(g.target, k);
      this.dirty = true;
    }

    // Nothing animates at rest, so an idle stage costs no GPU time or battery
    if (!this.dirty) return;
    this.dirty = false;
    this.render();
  };

  private render(): void {
    const renderer = this.renderer;
    this.applyCamera();

    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(this.backgroundScene, this.quadCamera);
    if (!this.asset) return;
    renderer.render(this.bodyScene, this.camera);
    renderer.render(this.shellScene, this.camera);

    if ((!this.anyHighlight && !this.fatVisible) || !this.glowTargetA || !this.glowTargetB) return;
    const a = this.glowTargetA;
    const b = this.glowTargetB;
    renderer.setRenderTarget(a);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.render(this.glowScene, this.camera);

    const blur = (source: THREE.WebGLRenderTarget, dest: THREE.WebGLRenderTarget, x: number, y: number) => {
      this.blurMaterial.uniforms.tSource.value = source.texture;
      this.blurMaterial.uniforms.uStep.value.set(x / source.width, y / source.height);
      renderer.setRenderTarget(dest);
      renderer.render(this.blurScene, this.quadCamera);
    };
    blur(a, b, 1, 0);
    blur(b, a, 0, 1);
    blur(a, b, 2.4, 0);
    blur(b, a, 0, 2.4);

    renderer.setRenderTarget(null);
    renderer.setClearColor(this.backdropHex, 1);
    this.compositeMaterial.uniforms.tGlow.value = a.texture;
    renderer.render(this.compositeScene, this.quadCamera);
  }

  /**
   * The browser can take the WebGL context away (app sent to the background, GPU reset) and hand
   * it back later. Nothing else marks the frame stale then, so ask for a redraw or the stage
   * stays blank until the next tap.
   */
  private onContextRestored = (): void => {
    this.dirty = true;
  };

  // -- interaction -----------------------------------------------------------------------------

  private onPointerDown = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.pointer = { id: e.pointerId, startX: e.clientX, startY: e.clientY, lastX: e.clientX, startMs: e.timeStamp, dragging: false };
  };

  private onPointerMove = (e: PointerEvent): void => {
    const p = this.pointer;
    if (!p || p.id !== e.pointerId) return;
    // A mouse button released outside the canvas sends no pointerup here. Without this the press
    // would still count when the mouse comes back, and the model would spin with no button held.
    if (e.pointerType === 'mouse' && e.buttons === 0) {
      this.pointer = null;
      this.renderer.domElement.style.cursor = 'grab';
      return;
    }
    const dx = e.clientX - p.startX;
    const dy = e.clientY - p.startY;
    if (!p.dragging && Math.abs(dx) > 7 && Math.abs(dx) > Math.abs(dy)) {
      p.dragging = true;
      p.lastX = e.clientX;
      this.renderer.domElement.setPointerCapture(e.pointerId);
      this.renderer.domElement.style.cursor = 'grabbing';
    }
    if (p.dragging) {
      this.userYaw -= (e.clientX - p.lastX) * 0.0085;
      p.lastX = e.clientX;
      this.updateOrbitGoal();
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    const p = this.pointer;
    if (!p || p.id !== e.pointerId) return;
    this.pointer = null;
    this.renderer.domElement.style.cursor = 'grab';
    if (p.dragging) return;
    const moved = Math.hypot(e.clientX - p.startX, e.clientY - p.startY);
    if (moved > 8 || e.timeStamp - p.startMs > 700) return;
    // Still loading: there is nothing to hit yet, and reporting "empty space" would clear the selection
    if (!this.asset) return;
    const result = this.pickForgiving(e.clientX, e.clientY);
    if (result === 'BLOCKED') return;
    this.options.onPick?.(result);
  };

  private onPointerCancel = (e: PointerEvent): void => {
    if (this.pointer?.id === e.pointerId) {
      this.pointer = null;
      this.renderer.domElement.style.cursor = 'grab';
    }
  };

  /**
   * Finger-friendly pick: when the exact point misses (empty space just off the silhouette, or
   * exposed bone such as the sternum), probe a small ring around it and take the nearest muscle.
   */
  private pickForgiving(clientX: number, clientY: number): MusclePick | null | 'BLOCKED' {
    const direct = this.pick(clientX, clientY);
    if (direct !== null && direct !== 'BLOCKED') return direct;
    for (const radius of [7, 13]) {
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2;
        const near = this.pick(clientX + Math.cos(a) * radius, clientY + Math.sin(a) * radius);
        if (near !== null && near !== 'BLOCKED') return near;
      }
    }
    return direct;
  }

  /** Returns the muscle under a screen point, null for empty space, or BLOCKED when bone is in front. */
  pick(clientX: number, clientY: number): MusclePick | null | 'BLOCKED' {
    const asset = this.asset;
    if (!asset) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -(((clientY - rect.top) / rect.height) * 2 - 1)
    );
    this.applyCamera();
    const near = new THREE.Vector3(ndc.x, ndc.y, -1).unproject(this.camera);
    const far = new THREE.Vector3(ndc.x, ndc.y, 1).unproject(this.camera);

    // Undo the female body warp approximately: un-warp where the ray enters and leaves the body
    const female = this.shared.uFemale.value;
    const dir = far.clone().sub(near).normalize();
    const reach = this.camera.position.distanceTo(this.orbit.target);
    const a = unwarpPoint(near.clone().addScaledVector(dir, Math.max(0.1, reach - 0.6)), female);
    const b = unwarpPoint(near.clone().addScaledVector(dir, reach + 0.6), female);
    const d = b.clone().sub(a).normalize();
    // Slab tests divide by the direction, so keep every component away from exactly zero
    if (Math.abs(d.x) < 1e-9) d.x = 1e-9;
    if (Math.abs(d.y) < 1e-9) d.y = 1e-9;
    if (Math.abs(d.z) < 1e-9) d.z = 1e-9;
    const o = a.clone().addScaledVector(d, -2);

    const best: RayHit = { t: Infinity, part: -1 };
    let side: BodySide = 'RIGHT';
    if (castPickMesh(asset.pickRight, o.x, o.y, o.z, d.x, d.y, d.z, best)) side = 'RIGHT';
    if (castPickMesh(asset.pickRight, -o.x, o.y, o.z, -d.x, d.y, d.z, best)) side = 'LEFT';
    if (castPickMesh(asset.pickMid, o.x, o.y, o.z, d.x, d.y, d.z, best)) side = 'MIDLINE';

    const limit = best.t - 0.002;
    const bone = Math.min(
      castOccluder(asset.boneRight, o.x, o.y, o.z, d.x, d.y, d.z, limit),
      castOccluder(asset.boneRight, -o.x, o.y, o.z, -d.x, d.y, d.z, limit),
      castOccluder(asset.boneMid, o.x, o.y, o.z, d.x, d.y, d.z, limit)
    );
    if (bone < limit) return 'BLOCKED';
    if (best.part < 0) return null;
    const part = asset.parts[best.part];
    return { name: part.name, side, group: part.group, segment: segmentOf(part.region, side) };
  }
}
