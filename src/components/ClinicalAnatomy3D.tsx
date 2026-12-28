import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Layers, RotateCcw, Sparkles } from 'lucide-react';
import {
  classifyVisceralMesh,
  formatClinicalAnatomyLabel,
  isHeadOrFacialMesh,
  isObstructiveConnectiveMesh,
  mapAnatomyNameToMuscleGroup,
  resolveAnatomyModelSpec,
} from '../domain/anatomyMapper';
import type { BodyFatDistributionRegion } from '../domain/nutritionQuality';
import type { MuscleGroup, Sex } from '../domain/types';
import { MuscleMap2DFallback } from './MuscleMap2DFallback';

export type CameraPreset = 'FRONT' | 'BACK' | 'LEFT' | 'RIGHT' | 'UPPER' | 'LOWER';
export type AnatomyVisualStyle = 'HOLOGRAM' | 'XRAY';

interface ClinicalAnatomy3DProps {
  mode: 'MUSCLE' | 'FAT';
  sex?: Sex;
  primaryMuscles?: MuscleGroup[];
  secondaryMuscles?: MuscleGroup[];
  selectedFatRegion?: BodyFatDistributionRegion['id'];
  visceralFatAreaCm2?: number;
  shellOpacity?: number;
  visualStyle?: AnatomyVisualStyle;
  heightPx?: number;
  initialPreset?: CameraPreset;
  onSelectStructure?: (info: { clinicalName: string; muscleGroup: MuscleGroup | null }) => void;
}

// Maps each InBody fat-storage region to the anatomical muscle/body zones underneath
const FAT_REGION_TO_MUSCLES: Record<BodyFatDistributionRegion['id'], MuscleGroup[]> = {
  VISCERAL: [],
  TRUNK_SUBQ: ['ABS', 'CHEST', 'BACK'],
  LOWER_SUBQ: ['GLUTES', 'QUADS', 'HAMSTRINGS'],
  UPPER_SUBQ: ['BICEPS', 'TRICEPS', 'FRONT_DELTS', 'SIDE_DELTS', 'REAR_DELTS'],
};

let sharedLoader: GLTFLoader | null = null;
function getSharedGltfLoader(): GLTFLoader {
  if (sharedLoader) return sharedLoader;
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath('/draco/');
  draco.setWorkerLimit(2);
  draco.preload();
  loader.setDRACOLoader(draco);
  sharedLoader = loader;
  return loader;
}

interface CachedGltfAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

const glbCache = new Map<string, Promise<CachedGltfAsset>>();

function loadCachedGlb(url: string): Promise<CachedGltfAsset> {
  const existing = glbCache.get(url);
  if (existing) {
    return existing.then((a) => ({ scene: a.scene.clone(true), animations: a.animations }));
  }
  const loader = getSharedGltfLoader();
  const p = new Promise<CachedGltfAsset>((resolve, reject) => {
    loader.load(
      url,
      (gltf) => resolve({ scene: gltf.scene, animations: gltf.animations ?? [] }),
      undefined,
      (err) => {
        glbCache.delete(url);
        reject(err);
      }
    );
  });
  glbCache.set(url, p);
  return p.then((a) => ({ scene: a.scene.clone(true), animations: a.animations }));
}

/**
 * Custom GLSL Fresnel Holographic Outer Shell Shader — uses WORLD-SPACE inflation
 * so the head and body have the exact same rim thickness regardless of GLB scale.
 */
function createFresnelShellMaterial(
  glowColorHex: number,
  rimStrength = 0.62,
  worldInflate = 0.009
): THREE.ShaderMaterial {
  const col = new THREE.Color(glowColorHex);
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: col },
      uRimStrength: { value: rimStrength },
      uWorldInflate: { value: worldInflate },
    },
    vertexShader: `
      uniform float uWorldInflate;
      varying vec3 vNormalWorld;
      varying vec3 vViewDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        worldPos.xyz += vNormalWorld * uWorldInflate;
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uRimStrength;
      varying vec3 vNormalWorld;
      varying vec3 vViewDir;
      void main() {
        float ndotv = abs(dot(normalize(vNormalWorld), normalize(vViewDir)));
        float fresnel = pow(1.0 - ndotv, 2.8);
        float alpha = clamp(fresnel * uRimStrength, 0.0, 0.72);
        gl_FragColor = vec4(uColor * (0.75 + fresnel * 0.85), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
}

/**
 * Builds a realistic, non-skull holographic human mannequin head from the bundled
 * 3D-scanned `head_mannequin.glb` (Lee Perry-Smith scan, CC BY 3.0).
 * Returns references to both the main head mesh and Fresnel rim mesh so their colors
 * and opacity stay 100% identical to the rest of the body across Hologram, X-Ray & Fat modes.
 */
function buildRealMannequinHead(
  headScene: THREE.Group,
  headCenter: THREE.Vector3,
  targetHeadHeight: number,
  sex: Sex,
  sharedRimMat: THREE.ShaderMaterial
): { group: THREE.Group; headMesh: THREE.Mesh | null; rimMesh: THREE.Mesh | null } {
  const isFemale = sex === 'FEMALE';
  const group = new THREE.Group();
  group.name = 'Realistic Human Mannequin Head';

  let srcMesh: THREE.Mesh | null = null;
  headScene.traverse((obj) => {
    if (!srcMesh && obj instanceof THREE.Mesh && obj.geometry) {
      srcMesh = obj;
    }
  });
  if (!srcMesh) return { group, headMesh: null, rimMesh: null };

  const baseGeom = (srcMesh as THREE.Mesh).geometry.clone();
  const posAttr = baseGeom.attributes.position;
  const idxAttr = baseGeom.index;

  // Clip out the shoulder/collar bust triangles below mid-neck (y < -1.15)
  const NECK_CUT_Y = -1.15;
  if (idxAttr && posAttr) {
    const kept: number[] = [];
    for (let i = 0; i < idxAttr.count; i += 3) {
      const a = idxAttr.getX(i);
      const b = idxAttr.getX(i + 1);
      const c = idxAttr.getX(i + 2);
      if (
        posAttr.getY(a) >= NECK_CUT_Y &&
        posAttr.getY(b) >= NECK_CUT_Y &&
        posAttr.getY(c) >= NECK_CUT_Y
      ) {
        kept.push(a, b, c);
      }
    }
    baseGeom.setIndex(kept);
  }

  // Gently soften jawline/width when rendering the female profile
  if (isFemale && posAttr) {
    for (let i = 0; i < posAttr.count; i += 1) {
      let x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      const jawFactor = y < 0.7 ? Math.max(0, Math.min(1, (0.7 - y) / 1.85)) : 0;
      x *= 0.94 - jawFactor * 0.06;
      posAttr.setXYZ(i, x, y, z * 0.96);
    }
    posAttr.needsUpdate = true;
  }

  baseGeom.computeVertexNormals();
  baseGeom.computeBoundingBox();
  const hBox = baseGeom.boundingBox ?? new THREE.Box3();
  const hSize = new THREE.Vector3();
  const hCenter = new THREE.Vector3();
  hBox.getSize(hSize);
  hBox.getCenter(hCenter);

  // Center geometry at origin so scaling & placement are exact
  baseGeom.translate(-hCenter.x, -hCenter.y, -hCenter.z);

  // Initial material matches the exact unselected body color (synced dynamically in useEffect)
  const mannequinMat = new THREE.MeshStandardMaterial({
    color: 0x151c29,
    emissive: 0x070d18,
    emissiveIntensity: 0.22,
    roughness: 0.5,
    metalness: 0.14,
  });
  const headMesh = new THREE.Mesh(baseGeom, mannequinMat);
  headMesh.raycast = () => undefined;

  // Shares the EXACT same world-space Fresnel shell shader as the body for seamless consistency
  const rimMesh = new THREE.Mesh(baseGeom, sharedRimMat);
  rimMesh.raycast = () => undefined;

  group.add(headMesh);
  group.add(rimMesh);

  const headScale = Math.max(0.01, targetHeadHeight / Math.max(0.001, hSize.y));
  group.scale.setScalar(headScale);
  group.position.copy(headCenter);
  return { group, headMesh, rimMesh };
}

/**
 * World-space Additive Neon Aura Material cloned onto highlighted muscles so they
 * radiate a crisp, vivid neon glow (emerald for primary, cyan for secondary) regardless of GLB scale.
 */
function createMuscleGlowAuraMaterial(colorHex: number, worldInflate = 0.0085): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uWorldInflate: { value: worldInflate },
    },
    vertexShader: `
      uniform float uWorldInflate;
      varying vec3 vNormalWorld;
      varying vec3 vViewDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        worldPos.xyz += vNormalWorld * uWorldInflate;
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying vec3 vNormalWorld;
      varying vec3 vViewDir;
      void main() {
        float fresnel = pow(1.0 - abs(dot(normalize(vNormalWorld), normalize(vViewDir))), 1.35);
        float alpha = clamp(0.18 + fresnel * 0.55, 0.0, 0.72);
        gl_FragColor = vec4(uColor * 1.15, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
}

/**
 * Applies smooth, anatomically calibrated female body proportions (narrower biacromial
 * shoulder breadth, narrower waist, proportionally wider pelvis/hips, slightly sleeker stature)
 * to a cloned mesh when using the open-source fallback GLB (until a purchased female GLB is dropped
 * into `/public/models/female/muscular.glb`).
 */
function applyFemaleAnatomicalMorph(root: THREE.Group): void {
  root.updateMatrixWorld(true);
  const fullBox = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  fullBox.getSize(size);
  fullBox.getCenter(center);

  // Detect vertical axis (Z-Anatomy GLB is sometimes Z-up before rotation)
  const zUp = size.z > size.y * 1.2;
  const minH = zUp ? fullBox.min.z : fullBox.min.y;
  const spanH = Math.max(0.001, zUp ? size.z : size.y);

  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const v = new THREE.Vector3();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
    // Clone geometry so cached male asset is never mutated
    const geom = obj.geometry.clone();
    const pos = geom.attributes.position;
    if (!pos) return;

    const toRoot = new THREE.Matrix4().multiplyMatrices(invRoot, obj.matrixWorld);
    const fromRoot = new THREE.Matrix4().copy(toRoot).invert();

    for (let i = 0; i < pos.count; i += 1) {
      v.fromBufferAttribute(pos, i).applyMatrix4(toRoot);
      const hVal = zUp ? v.z : v.y;
      const t = Math.max(0, Math.min(1, (hVal - minH) / spanH)); // 0=feet, 1=head

      // Smooth Gaussian height-band curves for authentic female skeletal/muscular contour
      const shoulderBand = Math.exp(-Math.pow((t - 0.79) / 0.11, 2));
      const waistBand = Math.exp(-Math.pow((t - 0.61) / 0.08, 2));
      const hipBand = Math.exp(-Math.pow((t - 0.49) / 0.09, 2));
      const chestBand = Math.exp(-Math.pow((t - 0.71) / 0.07, 2));

      const scaleX = 0.94 - 0.11 * shoulderBand - 0.12 * waistBand + 0.14 * hipBand;
      const scaleDepth = 0.94 - 0.06 * shoulderBand - 0.08 * waistBand + 0.09 * hipBand + 0.05 * chestBand;

      v.x = center.x + (v.x - center.x) * scaleX;
      if (zUp) {
        v.y = center.y + (v.y - center.y) * scaleDepth;
      } else {
        v.z = center.z + (v.z - center.z) * scaleDepth;
      }

      v.applyMatrix4(fromRoot);
      pos.setXYZ(i, v.x, v.y, v.z);
    }

    pos.needsUpdate = true;
    geom.computeVertexNormals();
    obj.geometry = geom;
  });

  // Slightly sleeker overall female stature proportion
  root.scale.multiplyScalar(0.96);
}

export const ClinicalAnatomy3D: React.FC<ClinicalAnatomy3DProps> = ({
  mode,
  sex = 'MALE',
  primaryMuscles = [],
  secondaryMuscles = [],
  selectedFatRegion = 'VISCERAL',
  visceralFatAreaCm2 = 55,
  shellOpacity = 0.22,
  visualStyle: initialVisualStyle = 'XRAY',
  heightPx = 385,
  initialPreset = 'FRONT',
  onSelectStructure,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const muscleMeshesRef = useRef<
    Array<{
      mesh: THREE.Mesh;
      glowMesh: THREE.Mesh | null;
      rawName: string;
      group: MuscleGroup | null;
    }>
  >([]);
  const primaryGlowMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const secondaryGlowMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const fatGlowMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const hologramShellRef = useRef<THREE.Group | null>(null);
  const headMeshRef = useRef<THREE.Mesh | null>(null);
  const headRimRef = useRef<THREE.Mesh | null>(null);
  const skeletonGroupRef = useRef<THREE.Group | null>(null);
  const visceralMeshesRef = useRef<
    Array<{ mesh: THREE.Mesh; kind: 'OMENTUM_VISCERAL_FAT' | 'ABDOMINAL_ORGAN' | 'OTHER' }>
  >([]);
  const visceralCoreHaloRef = useRef<THREE.Mesh | null>(null);
  const raycasterRef = useRef(new THREE.Raycaster());

  const [loading, setLoading] = useState(true);
  const [webglFailed, setWebglFailed] = useState(false);
  const [renderMode, setRenderMode] = useState<'3D' | '2D'>('3D');
  const [activeSex, setActiveSex] = useState<Sex>(sex);
  const [visualStyle, setVisualStyle] = useState<AnatomyVisualStyle>(initialVisualStyle);
  const [loadedSourceLabel, setLoadedSourceLabel] = useState<string>('Z-Anatomy 3D');
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [activePreset, setActivePreset] = useState<CameraPreset>(initialPreset);
  const [inspectedMeshName, setInspectedMeshName] = useState<string | null>(null);
  const [inspectedLabel, setInspectedLabel] = useState<string | null>(null);

  useEffect(() => {
    setActiveSex(sex);
  }, [sex]);

  const primaryKey = primaryMuscles.join(',');
  const secondaryKey = secondaryMuscles.join(',');

  const applyCameraPreset = (preset: CameraPreset) => {
    setActivePreset(preset);
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;

    const map: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
      FRONT: { pos: [0, 0.12, 2.32], target: [0, 0.04, 0] },
      BACK: { pos: [0, 0.12, -2.32], target: [0, 0.04, 0] },
      LEFT: { pos: [2.25, 0.1, 0.2], target: [0, 0.04, 0] },
      RIGHT: { pos: [-2.25, 0.1, 0.2], target: [0, 0.04, 0] },
      UPPER: { pos: [0, 0.42, 1.35], target: [0, 0.34, 0] },
      LOWER: { pos: [0, -0.35, 1.52], target: [0, -0.4, 0] },
    };
    const cfg = map[preset];
    cam.position.set(...cfg.pos);
    ctrl.target.set(...cfg.target);
    ctrl.update();
  };

  useEffect(() => {
    if (renderMode === '2D') return;
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;
    let mixer: THREE.AnimationMixer | null = null;
    const clock = new THREE.Clock();

    setLoading(true);
    setWebglFailed(false);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
    } catch {
      setWebglFailed(true);
      setLoading(false);
      return;
    }

    const width = container.clientWidth || 360;
    const height = heightPx;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.24;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.05, 30);
    camera.position.set(0, 0.12, 2.32);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 0.72;
    controls.maxDistance = 4.2;
    controls.target.set(0, 0.04, 0);
    controls.update();
    controlsRef.current = controls;

    // Studio Hologram Lighting (dark dramatic base + crisp cyan & emerald rim lights)
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x070c17, 1.1);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.65);
    keyLight.position.set(2.0, 2.8, 3.0);
    scene.add(keyLight);

    const sideCyanLight = new THREE.DirectionalLight(0x38bdf8, 1.25);
    sideCyanLight.position.set(-2.6, 1.6, -1.6);
    scene.add(sideCyanLight);

    const rimLight = new THREE.DirectionalLight(mode === 'MUSCLE' ? 0x22f39b : 0xf59e0b, 1.05);
    rimLight.position.set(0.4, 2.0, -3.1);
    scene.add(rimLight);

    // Scanner ring under feet
    const floorRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.445, 64),
      new THREE.MeshBasicMaterial({
        color: mode === 'MUSCLE' ? 0x22f39b : 0xf59e0b,
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
      })
    );
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.y = -0.9;
    scene.add(floorRing);

    const rootPivot = new THREE.Group();
    scene.add(rootPivot);

    const modelSpec = resolveAnatomyModelSpec(activeSex);

    // Try commercial Male/Female GLB first (CGTrader/TurboSquid drop-in), fallback seamlessly to Z-Anatomy
    const loadMuscularAsset = async (): Promise<{
      asset: CachedGltfAsset;
      usedCommercial: boolean;
    }> => {
      try {
        const commercial = await loadCachedGlb(modelSpec.commercialUrl);
        return { asset: commercial, usedCommercial: true };
      } catch {
        const fallback = await loadCachedGlb(modelSpec.fallbackUrl);
        return { asset: fallback, usedCommercial: false };
      }
    };

    Promise.all([
      loadMuscularAsset(),
      loadCachedGlb('/models/head_mannequin.glb').catch(() => null),
      loadCachedGlb('/models/skeletal.glb').catch(() => null),
      mode === 'FAT' ? loadCachedGlb('/models/visceral.glb').catch(() => null) : Promise.resolve(null),
    ])
      .then(([{ asset, usedCommercial }, headAsset, skeletalAsset, visceralAsset]) => {
        if (disposed || !asset?.scene) return;

        const muscular = asset.scene;
        const isFemaleFallback = !usedCommercial && modelSpec.applyFemaleMorphOnFallback;

        if (isFemaleFallback) {
          applyFemaleAnatomicalMorph(muscular);
        }

        setLoadedSourceLabel(
          usedCommercial
            ? `${activeSex === 'FEMALE' ? 'Female' : 'Male'} Pro 3D Pack (GLB)`
            : activeSex === 'FEMALE'
              ? 'Female 3D Anatomy (Proportioned) · Drop-In Ready'
              : 'Male 3D Anatomy · Z-Anatomy'
        );

        const box = new THREE.Box3().setFromObject(muscular);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        const scale = 1.8 / maxDim;

        const alignLayer = (grp: THREE.Group) => {
          grp.scale.multiplyScalar(scale);
          grp.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
          if (size.z > size.y * 1.2) {
            grp.rotation.x = -Math.PI / 2;
          }
          rootPivot.add(grp);
        };

        // Track real anatomical head bounds before hiding exposed skull/facial muscles
        const headBox = new THREE.Box3();
        let hasHiddenHeadMeshes = false;
        const zUpRaw = size.z > size.y * 1.2;
        const rawMinH = zUpRaw ? box.min.z : box.min.y;
        const rawSpanH = Math.max(0.001, zUpRaw ? size.z : size.y);
        const headThresholdH = rawMinH + rawSpanH * 0.872;
        const tmpMeshBox = new THREE.Box3();
        const tmpMeshCenter = new THREE.Vector3();

        const shouldHideAsHead = (obj: THREE.Mesh, rawName: string): boolean => {
          if (isHeadOrFacialMesh(rawName)) return true;
          tmpMeshBox.setFromObject(obj);
          tmpMeshBox.getCenter(tmpMeshCenter);
          const hVal = zUpRaw ? tmpMeshCenter.z : tmpMeshCenter.y;
          return hVal >= headThresholdH;
        };

        // 1. Sculpted Muscle Meshes + World-Space Neon Glow Aura Clones
        const collected: typeof muscleMeshesRef.current = [];
        const primaryGlowMat = createMuscleGlowAuraMaterial(0x22f39b, 0.0085);
        const secondaryGlowMat = createMuscleGlowAuraMaterial(0x38bdf8, 0.006);
        const fatGlowMat = createMuscleGlowAuraMaterial(0xfbbf24, 0.0085);
        primaryGlowMatRef.current = primaryGlowMat;
        secondaryGlowMatRef.current = secondaryGlowMat;
        fatGlowMatRef.current = fatGlowMat;

        muscular.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          const rawName = obj.name || obj.parent?.name || '';
          if (isObstructiveConnectiveMesh(rawName)) {
            obj.visible = false;
            return;
          }
          if (shouldHideAsHead(obj, rawName)) {
            headBox.expandByObject(obj);
            hasHiddenHeadMeshes = true;
            obj.visible = false;
            return;
          }
          const group = mapAnatomyNameToMuscleGroup(rawName);
          obj.material = new THREE.MeshStandardMaterial({
            color: 0x151c29,
            emissive: 0x070d18,
            emissiveIntensity: 0.22,
            roughness: 0.5,
            metalness: 0.14,
          });

          // Create lightweight additive neon aura mesh for highlighted muscles
          let glowMesh: THREE.Mesh | null = null;
          if (group) {
            glowMesh = new THREE.Mesh(obj.geometry, primaryGlowMat);
            glowMesh.visible = false;
            glowMesh.raycast = () => undefined;
            obj.add(glowMesh);
          }

          collected.push({ mesh: obj, glowMesh, rawName, group });
        });
        muscleMeshesRef.current = collected;

        // Build Translucent Glowing Blue Fresnel Outer Contour Shell (world-space thickness!)
        const holoShell = muscular.clone(true);
        const fresnelMat = createFresnelShellMaterial(0x38bdf8, 0.46, 0.008);
        holoShell.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          if (!obj.visible) return;
          obj.material = fresnelMat;
          obj.raycast = () => undefined;
        });
        hologramShellRef.current = holoShell;

        alignLayer(muscular);
        alignLayer(holoShell);

        // Place Real 3D-Scanned Human Mannequin Head cleanly atop the neck using exact aligned matrix!
        headMeshRef.current = null;
        headRimRef.current = null;
        if (hasHiddenHeadMeshes && !headBox.isEmpty() && headAsset?.scene) {
          muscular.updateMatrix();
          const rawHeadCenter = new THREE.Vector3();
          const rawHeadSize = new THREE.Vector3();
          headBox.getCenter(rawHeadCenter);
          headBox.getSize(rawHeadSize);

          const alignedHeadCenter = rawHeadCenter.clone().applyMatrix4(muscular.matrix);
          const alignedHeadHeight = Math.max(0.22, (zUpRaw ? rawHeadSize.z : rawHeadSize.y) * scale * 1.14);
          // Slight vertical alignment so the mannequin chin & neck merge smoothly into SCM
          alignedHeadCenter.y -= alignedHeadHeight * 0.04;
          alignedHeadCenter.z += alignedHeadHeight * 0.03;

          const { group: realHead, headMesh, rimMesh } = buildRealMannequinHead(
            headAsset.scene,
            alignedHeadCenter,
            alignedHeadHeight,
            activeSex,
            fresnelMat
          );
          headMeshRef.current = headMesh;
          headRimRef.current = rimMesh;
          rootPivot.add(realHead);
        }

        // Support embedded animations automatically if a rigged commercial GLB is dropped in
        if (asset.animations && asset.animations.length > 0) {
          mixer = new THREE.AnimationMixer(muscular);
          const action = mixer.clipAction(asset.animations[0]);
          action.play();
        }

        // 2. Optional Skeletal Layer
        if (skeletalAsset?.scene) {
          const skeletal = skeletalAsset.scene;
          if (isFemaleFallback) applyFemaleAnatomicalMorph(skeletal);
          skeletal.traverse((obj) => {
            if (!(obj instanceof THREE.Mesh)) return;
            obj.material = new THREE.MeshStandardMaterial({
              color: 0xe2e8f0,
              roughness: 0.6,
              metalness: 0.05,
              transparent: true,
              opacity: 0.35,
              depthWrite: false,
            });
          });
          skeletal.visible = showSkeleton;
          skeletonGroupRef.current = skeletal;
          alignLayer(skeletal);
        }

        // 3. Visceral Organs & Fat Core (Food / Fat Mode)
        if (mode === 'FAT') {
          const vMeshes: typeof visceralMeshesRef.current = [];
          if (visceralAsset?.scene) {
            const visceral = visceralAsset.scene;
            visceral.traverse((obj) => {
              if (!(obj instanceof THREE.Mesh)) return;
              const rawName = obj.name || obj.parent?.name || '';
              const kind = classifyVisceralMesh(rawName);
              if (kind === 'OTHER') {
                obj.visible = false;
                return;
              }
              obj.material = new THREE.MeshStandardMaterial({
                color: kind === 'OMENTUM_VISCERAL_FAT' ? 0xf59e0b : 0x38bdf8,
                emissive: kind === 'OMENTUM_VISCERAL_FAT' ? 0xf97316 : 0x0284c7,
                emissiveIntensity: kind === 'OMENTUM_VISCERAL_FAT' ? 0.85 : 0.3,
                roughness: 0.3,
                transparent: true,
                opacity: kind === 'OMENTUM_VISCERAL_FAT' ? 0.96 : 0.42,
                depthWrite: kind === 'OMENTUM_VISCERAL_FAT',
              });
              vMeshes.push({ mesh: obj, kind });
            });
            visceralMeshesRef.current = vMeshes;
            alignLayer(visceral);
          }

          const vfaScale = Math.min(1.35, Math.max(0.72, visceralFatAreaCm2 / 65));
          const halo = new THREE.Mesh(
            new THREE.SphereGeometry(0.11, 32, 24),
            new THREE.MeshStandardMaterial({
              color: 0x38bdf8,
              emissive: 0x0ea5e9,
              emissiveIntensity: 0.75,
              roughness: 0.2,
              transparent: true,
              opacity: 0.36,
              depthWrite: false,
            })
          );
          halo.position.set(0, 0.1, 0.03);
          halo.scale.set(1.05 * vfaScale, 1.2 * vfaScale, 0.78 * vfaScale);
          halo.name = 'Visceral Adipose Core (InBody VFA)';
          rootPivot.add(halo);
          visceralCoreHaloRef.current = halo;
        }

        applyCameraPreset(initialPreset);
        setLoading(false);
      })
      .catch((err) => {
        console.error('Anatomy3D load error:', err);
        if (!disposed) {
          setWebglFailed(true);
          setLoading(false);
        }
      });

    // Click / Tap Raycasting
    let pointerDownPos = { x: 0, y: 0 };
    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 6) return;

      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycasterRef.current.setFromCamera(ndc, camera);

      const targets = muscleMeshesRef.current.map((m) => m.mesh);
      const hits = raycasterRef.current.intersectObjects(targets, false);
      if (hits.length > 0) {
        const hitMesh = hits[0].object as THREE.Mesh;
        const rec = muscleMeshesRef.current.find((m) => m.mesh === hitMesh);
        if (rec) {
          const label = formatClinicalAnatomyLabel(rec.rawName);
          setInspectedMeshName((prev) => (prev === rec.rawName ? null : rec.rawName));
          setInspectedLabel((prev) => (prev === label ? null : label));
          onSelectStructure?.({ clinicalName: label, muscleGroup: rec.group });
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 360;
      camera.aspect = w / heightPx;
      camera.updateProjectionMatrix();
      renderer.setSize(w, heightPx);
    };
    window.addEventListener('resize', handleResize);

    const animate = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);
      if (mixer) mixer.update(clock.getDelta());
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      renderer.dispose();
    };
  }, [mode, activeSex, heightPx, renderMode]);

  // Apply Hologram (Dark Charcoal + Translucent Blue Fresnel Shell + Glowing Emerald Muscles) vs X-Ray Mode
  useEffect(() => {
    const pSet = new Set(primaryMuscles);
    const sSet = new Set(secondaryMuscles.filter((m) => !pSet.has(m)));
    const fatHighlightSet = new Set(
      mode === 'FAT' ? FAT_REGION_TO_MUSCLES[selectedFatRegion] ?? [] : []
    );

    const isSolidHologram = visualStyle === 'HOLOGRAM';
    // Keep crisp translucent blue Fresnel rim outline visible in BOTH Transparent & Solid modes!
    if (hologramShellRef.current) {
      hologramShellRef.current.visible = true;
    }
    if (headRimRef.current) {
      headRimRef.current.visible = true;
    }

    // Keep head material 100% consistent with the unselected body in BOTH Transparent Mannequin & Solid modes!
    if (headMeshRef.current) {
      const hMat = headMeshRef.current.material as THREE.MeshStandardMaterial;
      if (isSolidHologram) {
        hMat.color.setHex(0x151c29);
        hMat.emissive.setHex(0x070d18);
        hMat.emissiveIntensity = 0.22;
        hMat.roughness = 0.5;
        hMat.metalness = 0.14;
        hMat.transparent = false;
        hMat.opacity = 1.0;
        hMat.depthWrite = true;
      } else {
        // Transparent glass mannequin head matching the transparent body
        hMat.color.setHex(0x60a5fa);
        hMat.emissive.setHex(0x0f2942);
        hMat.emissiveIntensity = 0.34;
        hMat.roughness = 0.22;
        hMat.metalness = 0.12;
        hMat.transparent = true;
        hMat.opacity = shellOpacity;
        hMat.depthWrite = false;
      }
      hMat.needsUpdate = true;
    }

    for (const { mesh, glowMesh, rawName, group } of muscleMeshesRef.current) {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (!mat) continue;

      const isDirectlyTapped = inspectedMeshName === rawName;

      if (isDirectlyTapped) {
        mat.color.setHex(0x6ee7b7);
        mat.emissive.setHex(0x22f39b);
        mat.emissiveIntensity = 0.92;
        mat.roughness = 0.25;
        mat.transparent = false;
        mat.opacity = 1.0;
        mat.depthWrite = true;
        if (glowMesh) {
          if (primaryGlowMatRef.current) glowMesh.material = primaryGlowMatRef.current;
          glowMesh.visible = true;
        }
      } else if (mode === 'MUSCLE' && group && pSet.has(group)) {
        // Primary targeted muscle: vivid glowing neon emerald + world-space green outer aura
        mat.color.setHex(0x22f39b);
        mat.emissive.setHex(0x10b981);
        mat.emissiveIntensity = 0.72;
        mat.roughness = 0.3;
        mat.transparent = false;
        mat.opacity = 1.0;
        mat.depthWrite = true;
        if (glowMesh) {
          if (primaryGlowMatRef.current) glowMesh.material = primaryGlowMatRef.current;
          glowMesh.visible = true;
        }
      } else if (mode === 'MUSCLE' && group && sSet.has(group)) {
        // Secondary synergist: luminous electric cyan + subtle cyan aura
        mat.color.setHex(0x38bdf8);
        mat.emissive.setHex(0x0284c7);
        mat.emissiveIntensity = 0.56;
        mat.roughness = 0.34;
        mat.transparent = false;
        mat.opacity = 1.0;
        mat.depthWrite = true;
        if (glowMesh) {
          if (secondaryGlowMatRef.current) glowMesh.material = secondaryGlowMatRef.current;
          glowMesh.visible = true;
        }
      } else if (mode === 'FAT' && group && fatHighlightSet.has(group)) {
        // Highlighted subcutaneous fat storage depot: vivid glowing amber-gold + world-space amber aura
        mat.color.setHex(0xfbbf24);
        mat.emissive.setHex(0xd97706);
        mat.emissiveIntensity = 0.72;
        mat.roughness = 0.3;
        mat.transparent = false;
        mat.opacity = 1.0;
        mat.depthWrite = true;
        if (glowMesh) {
          if (fatGlowMatRef.current) glowMesh.material = fatGlowMatRef.current;
          glowMesh.visible = true;
        }
      } else if (
        mode === 'FAT' &&
        visualStyle === 'HOLOGRAM' &&
        selectedFatRegion === 'VISCERAL' &&
        group === 'ABS'
      ) {
        // Keep anterior abs translucent when inspecting deep internal Visceral Fat so core shines through!
        mat.color.setHex(0x38bdf8);
        mat.emissive.setHex(0x0f2942);
        mat.emissiveIntensity = 0.3;
        mat.roughness = 0.22;
        mat.transparent = true;
        mat.opacity = Math.min(0.28, Math.max(0.14, shellOpacity));
        mat.depthWrite = false;
        if (glowMesh) glowMesh.visible = false;
      } else if (visualStyle === 'HOLOGRAM') {
        // Deep sculpted matte charcoal unselected body inside the glowing blue silhouette (same in Workout & Diary!)
        mat.color.setHex(0x151c29);
        mat.emissive.setHex(0x070d18);
        mat.emissiveIntensity = 0.22;
        mat.roughness = 0.5;
        mat.transparent = false;
        mat.opacity = 1.0;
        mat.depthWrite = true;
        if (glowMesh) glowMesh.visible = false;
      } else {
        // Transparent glass mannequin body (default on BOTH Workout & Diary pages!)
        mat.color.setHex(0x60a5fa);
        mat.emissive.setHex(0x0f2942);
        mat.emissiveIntensity = 0.34;
        mat.roughness = 0.22;
        mat.metalness = 0.12;
        mat.transparent = true;
        mat.opacity = shellOpacity;
        mat.depthWrite = false;
        if (glowMesh) glowMesh.visible = false;
      }
      mat.needsUpdate = true;
    }

    if (mode === 'FAT') {
      const visceralActive = selectedFatRegion === 'VISCERAL';
      for (const { mesh, kind } of visceralMeshesRef.current) {
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (!mat) continue;
        if (kind === 'OMENTUM_VISCERAL_FAT') {
          mat.color.setHex(visceralActive ? 0xfbbf24 : 0xf59e0b);
          mat.emissive.setHex(visceralActive ? 0xf97316 : 0xb45309);
          mat.emissiveIntensity = visceralActive ? 0.95 : 0.45;
          mat.opacity = visceralActive ? 0.98 : 0.55;
          mat.depthWrite = visceralActive;
        } else {
          mat.opacity = visceralActive ? 0.58 : 0.22;
        }
        mat.needsUpdate = true;
      }
      if (visceralCoreHaloRef.current) {
        const hMat = visceralCoreHaloRef.current.material as THREE.MeshStandardMaterial;
        hMat.opacity = visceralActive ? 0.44 : 0.16;
        hMat.emissiveIntensity = visceralActive ? 0.85 : 0.3;
        hMat.needsUpdate = true;
      }
    }
  }, [mode, primaryKey, secondaryKey, selectedFatRegion, shellOpacity, visualStyle, inspectedMeshName, loading]);

  useEffect(() => {
    if (skeletonGroupRef.current) {
      skeletonGroupRef.current.visible = showSkeleton;
    }
  }, [showSkeleton, loading]);

  const show2D = renderMode === '2D' || webglFailed;

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      {/* Sex Toggle, Visual Style (Hologram vs X-Ray), 3D/2D Fallback & Camera Presets */}
      <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.35rem', marginBottom: '0.45rem' }}>
        <div className="row-wrap" style={{ gap: '0.26rem' }}>
          {!show2D &&
            (['FRONT', 'BACK', 'LEFT', 'RIGHT', 'UPPER', 'LOWER'] as CameraPreset[]).map((p) => (
              <button
                key={p}
                type="button"
                className={`cyber-toggle-btn ${activePreset === p ? 'active' : ''}`}
                onClick={() => applyCameraPreset(p)}
              >
                {p.charAt(0) + p.slice(1).toLowerCase()}
              </button>
            ))}
        </div>

        <div className="row-wrap" style={{ gap: '0.26rem' }}>
          {/* Male / Female Anatomy Selector (defaults to user profile sex) */}
          <button
            type="button"
            className={`cyber-toggle-btn ${activeSex === 'MALE' ? 'active' : ''}`}
            onClick={() => setActiveSex('MALE')}
            title="Show Male anatomy model"
          >
            Male
          </button>
          <button
            type="button"
            className={`cyber-toggle-btn ${activeSex === 'FEMALE' ? 'active' : ''}`}
            onClick={() => setActiveSex('FEMALE')}
            title="Show Female anatomy model"
          >
            Female
          </button>

          {!show2D && (
            <button
              type="button"
              className={`cyber-toggle-btn ${visualStyle === 'XRAY' ? 'active' : ''}`}
              onClick={() => setVisualStyle((v) => (v === 'XRAY' ? 'HOLOGRAM' : 'XRAY'))}
              title="Toggle Transparent Glass Mannequin vs Solid Dark Shell"
            >
              {visualStyle === 'XRAY' ? 'Transparent' : 'Solid'}
            </button>
          )}

          {mode === 'MUSCLE' && (
            <button
              type="button"
              className={`cyber-toggle-btn ${show2D ? 'active' : ''}`}
              onClick={() => setRenderMode((r) => (r === '3D' ? '2D' : '3D'))}
              title="Switch between interactive 3D WebGL and lightweight 2D SVG"
            >
              {show2D ? '3D View' : '2D Lite'}
            </button>
          )}

          {!show2D && (
            <>
              <button
                type="button"
                className={`cyber-toggle-btn ${showSkeleton ? 'active' : ''}`}
                onClick={() => setShowSkeleton((s) => !s)}
                title="Toggle optional skeletal bone layer"
              >
                <Layers size={11} aria-hidden="true" /> Bones
              </button>
              <button
                type="button"
                className="cyber-toggle-btn"
                onClick={() => {
                  setInspectedMeshName(null);
                  setInspectedLabel(null);
                  applyCameraPreset('FRONT');
                }}
                aria-label="Reset 3D camera"
              >
                <RotateCcw size={11} aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </div>

      {show2D ? (
        <MuscleMap2DFallback
          sex={activeSex}
          primaryMuscles={primaryMuscles}
          secondaryMuscles={secondaryMuscles}
          onSelectMuscle={(m) => {
            const label = m.replace(/_/g, ' ');
            setInspectedLabel(label);
            onSelectStructure?.({ clinicalName: label, muscleGroup: m });
          }}
        />
      ) : (
        <div className="cyber-stage" style={{ margin: '0.2rem 0 0.55rem', padding: '0.2rem' }}>
          <span className="reticle tl" aria-hidden="true" />
          <span className="reticle tr" aria-hidden="true" />
          <span className="reticle bl" aria-hidden="true" />
          <span className="reticle br" aria-hidden="true" />

          <div
            ref={mountRef}
            style={{
              width: '100%',
              height: heightPx,
              cursor: 'grab',
              touchAction: 'none',
              borderRadius: 12,
              overflow: 'hidden',
            }}
          />

          {loading && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'grid',
                placeItems: 'center',
                background: 'rgba(6, 11, 20, 0.72)',
                color: '#cbd5e1',
                fontSize: '0.84rem',
                fontWeight: 600,
                borderRadius: 12,
              }}
            >
              Loading {activeSex === 'FEMALE' ? 'Female' : 'Male'} 3D Hologram Anatomy…
            </div>
          )}

          {/* Interactive Structure Inspector Pill */}
          <div
            style={{
              position: 'absolute',
              bottom: 10,
              left: 10,
              right: 10,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              pointerEvents: 'none',
              gap: '0.4rem',
            }}
          >
            <span
              style={{
                padding: '0.26rem 0.65rem',
                borderRadius: 999,
                background: 'rgba(6, 11, 20, 0.84)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                color: inspectedLabel ? '#22f39b' : '#94a3b8',
                fontSize: '0.72rem',
                fontWeight: 700,
                backdropFilter: 'blur(8px)',
              }}
            >
              <Sparkles size={10} style={{ marginRight: 4, verticalAlign: '-1px' }} aria-hidden="true" />
              {inspectedLabel
                ? inspectedLabel
                : `${activeSex === 'FEMALE' ? 'Female' : 'Male'} Transparent Mannequin · Drag 360° · Tap any muscle`}
            </span>
          </div>
        </div>
      )}

      <div style={{ fontSize: '0.67rem', color: '#64748b', textAlign: 'right', marginBottom: '0.25rem' }}>
        {show2D
          ? `Lightweight 2D ${activeSex === 'FEMALE' ? 'Female' : 'Male'} Muscle Map`
          : `3D Anatomy: ${loadedSourceLabel} (Z-Anatomy CC-BY-SA 4.0 · Head Scan CC-BY 3.0)`}
      </div>
    </div>
  );
};
