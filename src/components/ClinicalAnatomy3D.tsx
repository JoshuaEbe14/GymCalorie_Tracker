import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { Maximize2, Sparkles } from 'lucide-react';
import type { BodyFatDistributionRegion } from '../domain/nutritionQuality';
import type { MuscleGroup, Sex } from '../domain/types';
import { MuscleMap2DFallback } from './MuscleMap2DFallback';

export type CameraPreset = 'FRONT' | 'BACK' | 'LEFT' | 'RIGHT' | 'UPPER' | 'LOWER';
export type AnatomyFocusArea = MuscleGroup | BodyFatDistributionRegion['id'] | null;

interface ClinicalAnatomy3DProps {
  mode: 'MUSCLE' | 'FAT';
  sex?: Sex;
  primaryMuscles?: MuscleGroup[];
  secondaryMuscles?: MuscleGroup[];
  selectedFatRegion?: BodyFatDistributionRegion['id'] | null;
  focusArea?: AnatomyFocusArea;
  visceralFatAreaCm2?: number;
  shellOpacity?: number;
  heightPx?: number;
  initialPreset?: CameraPreset;
  onZoomOut?: () => void;
  onSelectStructure?: (info: { clinicalName: string; muscleGroup: MuscleGroup | null }) => void;
}

const ALL_MUSCLES: MuscleGroup[] = [
  'CHEST',
  'BACK',
  'FRONT_DELTS',
  'SIDE_DELTS',
  'REAR_DELTS',
  'BICEPS',
  'TRICEPS',
  'QUADS',
  'HAMSTRINGS',
  'GLUTES',
  'CALVES',
  'ABS',
];

const FAT_REGION_TO_MUSCLES: Record<BodyFatDistributionRegion['id'], MuscleGroup[]> = {
  VISCERAL: [],
  TRUNK_SUBQ: ['ABS', 'CHEST', 'BACK'],
  LOWER_SUBQ: ['GLUTES', 'QUADS', 'HAMSTRINGS'],
  UPPER_SUBQ: ['BICEPS', 'TRICEPS', 'FRONT_DELTS', 'SIDE_DELTS', 'REAR_DELTS'],
};

interface CylindricalCameraTarget {
  /** Azimuth in radians: 0 = front (+Z), +PI/2 = right (+X), PI = back (-Z) */
  azimuth: number;
  /** Distance from lookAt point */
  radius: number;
  /** Camera vertical Y in normalized scene space (-0.9 feet .. +0.9 head) */
  camY: number;
  /** LookAt target [x, y, z] */
  target: [number, number, number];
}

const FULL_BODY_CAMERA: CylindricalCameraTarget = {
  azimuth: 0.28,
  radius: 2.55,
  camY: 0.14,
  target: [0, 0.02, 0],
};

const AREA_CAMERA_TARGETS: Record<Exclude<AnatomyFocusArea, null>, CylindricalCameraTarget> = {
  CHEST: { azimuth: 0.18, radius: 1.05, camY: 0.44, target: [0, 0.40, 0.04] },
  BACK: { azimuth: Math.PI - 0.18, radius: 1.15, camY: 0.42, target: [0, 0.36, -0.04] },
  FRONT_DELTS: { azimuth: 0.35, radius: 1.02, camY: 0.54, target: [0.06, 0.49, 0.02] },
  SIDE_DELTS: { azimuth: 0.62, radius: 1.04, camY: 0.54, target: [0.08, 0.49, 0.0] },
  REAR_DELTS: { azimuth: Math.PI - 0.35, radius: 1.06, camY: 0.54, target: [0, 0.49, -0.02] },
  BICEPS: { azimuth: 0.52, radius: 1.02, camY: 0.34, target: [0.14, 0.31, 0.03] },
  TRICEPS: { azimuth: Math.PI + 0.45, radius: 1.05, camY: 0.34, target: [0.14, 0.31, -0.03] },
  ABS: { azimuth: 0.16, radius: 1.06, camY: 0.20, target: [0, 0.18, 0.04] },
  GLUTES: { azimuth: Math.PI - 0.24, radius: 1.08, camY: 0.02, target: [0, -0.02, -0.04] },
  QUADS: { azimuth: 0.24, radius: 1.24, camY: -0.22, target: [0, -0.26, 0.03] },
  HAMSTRINGS: { azimuth: Math.PI - 0.24, radius: 1.24, camY: -0.24, target: [0, -0.28, -0.03] },
  CALVES: { azimuth: Math.PI - 0.22, radius: 1.12, camY: -0.56, target: [0, -0.60, -0.02] },
  VISCERAL: { azimuth: 0.22, radius: 1.10, camY: 0.18, target: [0, 0.16, 0.02] },
  TRUNK_SUBQ: { azimuth: 0.24, radius: 1.18, camY: 0.24, target: [0, 0.22, 0.02] },
  LOWER_SUBQ: { azimuth: 0.32, radius: 1.32, camY: -0.18, target: [0, -0.20, 0.0] },
  UPPER_SUBQ: { azimuth: 0.48, radius: 1.16, camY: 0.38, target: [0.06, 0.36, 0.02] },
};

function gaussian(val: number, center: number, width: number): number {
  const d = (val - center) / width;
  return Math.exp(-d * d);
}

/**
 * Computes soft, feathered anatomical highlight weights (0..1) on the smooth athletic
 * mannequin's rest-pose coordinates (height 0..1.81m, arms along +/-X, front = +Z, back = -Z).
 */
function computeVertexMuscleWeight(muscle: MuscleGroup, x: number, y: number, z: number): number {
  const ax = Math.abs(x);
  switch (muscle) {
    case 'CHEST': {
      if (z < 0.015 || ax > 0.22) return 0;
      const wY = gaussian(y, 1.34, 0.095);
      const wX = gaussian(ax, 0.085, 0.085);
      const wZ = Math.min(1, Math.max(0, (z - 0.02) / 0.06));
      return wY * wX * wZ;
    }
    case 'BACK': {
      if (z > 0.005 || ax > 0.24) return 0;
      const wLats = gaussian(y, 1.30, 0.145) * gaussian(ax, 0.08, 0.12);
      const wTraps = gaussian(y, 1.46, 0.065) * gaussian(ax, 0.05, 0.09);
      const wZ = Math.min(1, Math.max(0, (-z - 0.01) / 0.055));
      return Math.min(1, (wLats + wTraps * 0.85) * wZ);
    }
    case 'ABS': {
      if (z < 0.015 || ax > 0.18) return 0;
      const wY = gaussian(y, 1.11, 0.115);
      const wX = gaussian(ax, 0.0, 0.11);
      const wZ = Math.min(1, Math.max(0, (z - 0.02) / 0.055));
      return wY * wX * wZ;
    }
    case 'FRONT_DELTS': {
      if (z < 0.005 || ax < 0.14 || ax > 0.34) return 0;
      return gaussian(y, 1.43, 0.07) * gaussian(ax, 0.22, 0.065) * Math.min(1, (z - 0.005) / 0.05);
    }
    case 'SIDE_DELTS': {
      if (ax < 0.16 || ax > 0.35) return 0;
      return gaussian(y, 1.44, 0.068) * gaussian(ax, 0.24, 0.065) * gaussian(z, 0.0, 0.075);
    }
    case 'REAR_DELTS': {
      if (z > -0.005 || ax < 0.14 || ax > 0.34) return 0;
      return gaussian(y, 1.43, 0.07) * gaussian(ax, 0.22, 0.065) * Math.min(1, (-z - 0.005) / 0.05);
    }
    case 'BICEPS': {
      if (ax < 0.25 || ax > 0.62) return 0;
      const wArm = gaussian(ax, 0.39, 0.11) * gaussian(y, 1.41, 0.085);
      const wFront = Math.min(1, Math.max(0, (z + 0.03) / 0.075));
      return wArm * wFront;
    }
    case 'TRICEPS': {
      if (ax < 0.25 || ax > 0.56) return 0;
      const wArm = gaussian(ax, 0.38, 0.10) * gaussian(y, 1.39, 0.085);
      const wBack = Math.min(1, Math.max(0, (-z + 0.02) / 0.07));
      return wArm * wBack;
    }
    case 'GLUTES': {
      if (z > -0.005 || ax > 0.22) return 0;
      return gaussian(y, 0.91, 0.105) * gaussian(ax, 0.085, 0.095) * Math.min(1, (-z - 0.005) / 0.06);
    }
    case 'QUADS': {
      if (z < -0.005 || ax > 0.21) return 0;
      return gaussian(y, 0.70, 0.155) * gaussian(ax, 0.095, 0.08) * Math.min(1, (z + 0.005) / 0.06);
    }
    case 'HAMSTRINGS': {
      if (z > 0.005 || ax > 0.21) return 0;
      return gaussian(y, 0.68, 0.14) * gaussian(ax, 0.095, 0.08) * Math.min(1, (-z + 0.005) / 0.06);
    }
    case 'CALVES': {
      if (y > 0.52 || y < 0.10 || ax > 0.18) return 0;
      return gaussian(y, 0.33, 0.11) * gaussian(ax, 0.09, 0.075) * Math.min(1, Math.max(0.25, (-z + 0.03) / 0.08));
    }
  }
}

/**
 * Smoothly adjusts the mannequin rest geometry for authentic Female proportions
 * (slimmer shoulders & waist, subtly fuller hip contour, slightly sleeker stature).
 */
function applyFemaleMannequinProportions(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
    const geom = obj.geometry.clone();
    const pos = geom.attributes.position;
    if (!pos) return;
    for (let i = 0; i < pos.count; i += 1) {
      let x = pos.getX(i);
      const y = pos.getY(i);
      let z = pos.getZ(i);
      const shoulderBand = gaussian(y, 1.44, 0.14);
      const waistBand = gaussian(y, 1.12, 0.10);
      const hipBand = gaussian(y, 0.92, 0.11);
      const chestBand = gaussian(y, 1.33, 0.08);
      const isTorso = Math.abs(x) < 0.24;

      if (isTorso) {
        const sx = 0.95 - 0.09 * shoulderBand - 0.11 * waistBand + 0.11 * hipBand;
        const sz = 0.95 - 0.05 * shoulderBand - 0.07 * waistBand + 0.08 * hipBand + (z > 0.02 ? 0.11 * chestBand : 0);
        x *= sx;
        z *= sz;
      } else {
        // Gently pull arm roots inward to match narrower shoulders
        const sign = x >= 0 ? 1 : -1;
        x = sign * Math.max(0.14, Math.abs(x) - 0.018 * shoulderBand);
      }
      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
    geom.computeVertexNormals();
    obj.geometry = geom;
  });
}

let sharedGltfLoader: GLTFLoader | null = null;
function getLoader(): GLTFLoader {
  if (!sharedGltfLoader) sharedGltfLoader = new GLTFLoader();
  return sharedGltfLoader;
}

interface CachedMannequin {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

let mannequinPromise: Promise<CachedMannequin> | null = null;
function loadMannequin(): Promise<CachedMannequin> {
  if (!mannequinPromise) {
    mannequinPromise = new Promise<CachedMannequin>((resolve, reject) => {
      getLoader().load(
        '/models/mannequin.glb',
        (gltf) => resolve({ scene: gltf.scene, animations: gltf.animations ?? [] }),
        undefined,
        (err) => {
          mannequinPromise = null;
          reject(err);
        }
      );
    });
  }
  return mannequinPromise.then((a) => ({
    scene: cloneSkinned(a.scene) as THREE.Group,
    animations: a.animations,
  }));
}

interface HighlightMeshRecord {
  colorAttr: THREE.BufferAttribute;
  vertexCount: number;
  weights: Record<MuscleGroup, Float32Array>;
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export const ClinicalAnatomy3D: React.FC<ClinicalAnatomy3DProps> = ({
  mode,
  sex = 'MALE',
  primaryMuscles = [],
  secondaryMuscles = [],
  selectedFatRegion = null,
  focusArea = null,
  visceralFatAreaCm2 = 55,
  shellOpacity = 0.32,
  heightPx = 370,
  onZoomOut,
  onSelectStructure,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const highlightRecordsRef = useRef<HighlightMeshRecord[]>([]);
  const visceralCoreRef = useRef<THREE.Mesh | null>(null);
  const targetCamRef = useRef<CylindricalCameraTarget>({ ...FULL_BODY_CAMERA });

  const [loading, setLoading] = useState(true);
  const [webglFailed, setWebglFailed] = useState(false);
  const [renderMode, setRenderMode] = useState<'3D' | '2D'>('3D');
  const [activeSex, setActiveSex] = useState<Sex>(sex);

  useEffect(() => {
    setActiveSex(sex);
  }, [sex]);

  // Resolve active zoom target from clicked area (or full body when null)
  const resolvedFocusArea: AnatomyFocusArea =
    focusArea ?? (mode === 'FAT' ? selectedFatRegion : null);

  useEffect(() => {
    if (resolvedFocusArea && AREA_CAMERA_TARGETS[resolvedFocusArea]) {
      targetCamRef.current = { ...AREA_CAMERA_TARGETS[resolvedFocusArea] };
    } else {
      targetCamRef.current = { ...FULL_BODY_CAMERA };
    }
  }, [resolvedFocusArea]);

  const primaryKey = primaryMuscles.join(',');
  const secondaryKey = secondaryMuscles.join(',');

  // Setup non-interactive Three.js scene with the smooth translucent athletic mannequin
  useEffect(() => {
    if (renderMode === '2D') return;
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;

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
    renderer.toneMappingExposure = 1.18;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.05, 20);
    // Start smoothly from current target
    const curCam = {
      azimuth: targetCamRef.current.azimuth,
      radius: targetCamRef.current.radius,
      camY: targetCamRef.current.camY,
      target: new THREE.Vector3(...targetCamRef.current.target),
    };

    const applyCamToThree = () => {
      camera.position.set(
        curCam.target.x + Math.sin(curCam.azimuth) * curCam.radius,
        curCam.camY,
        curCam.target.z + Math.cos(curCam.azimuth) * curCam.radius
      );
      camera.lookAt(curCam.target);
    };
    applyCamToThree();

    // Soft architectural studio lighting for translucent frosted-white mannequin
    const hemi = new THREE.HemisphereLight(0xf1f5f9, 0x0f172a, 1.35);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.6);
    keyLight.position.set(2.2, 3.2, 3.0);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xbae6fd, 0.95);
    fillLight.position.set(-2.4, 1.8, -1.6);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(mode === 'MUSCLE' ? 0x22f39b : 0xfbbf24, 0.75);
    rimLight.position.set(0.0, 2.0, -3.0);
    scene.add(rimLight);

    // Subtle pedestal ring under feet (inspired by the studio mannequin stand!)
    const standRing = new THREE.Mesh(
      new THREE.RingGeometry(0.36, 0.385, 64),
      new THREE.MeshBasicMaterial({
        color: mode === 'MUSCLE' ? 0x22f39b : 0xfbbf24,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
      })
    );
    standRing.rotation.x = -Math.PI / 2;
    standRing.position.y = -0.9;
    scene.add(standRing);

    const rootPivot = new THREE.Group();
    scene.add(rootPivot);

    loadMannequin()
      .then(({ scene: model, animations }) => {
        if (disposed) return;

        if (activeSex === 'FEMALE') {
          applyFemaleMannequinProportions(model);
        }

        // Freeze in the clean relaxed athletic standing stance ('idle') so arms hang naturally
        const idleClip = animations.find((a) => a.name.toLowerCase() === 'idle') ?? animations[0];
        if (idleClip) {
          const mixer = new THREE.AnimationMixer(model);
          const action = mixer.clipAction(idleClip);
          action.play();
          mixer.setTime(0.35);
          model.updateMatrixWorld(true);
        }

        // Center mannequin vertically (-0.90 feet .. +0.90 head)
        model.position.set(0, -0.9, 0);
        if (activeSex === 'FEMALE') {
          model.scale.setScalar(0.96);
          model.position.y = -0.88;
        }

        // Unified 32% translucent frosted-white mannequin material (head, body, limbs, joints!)
        const translucentMannequinMat = new THREE.MeshStandardMaterial({
          color: 0xe6f0ff,
          emissive: 0x162b47,
          emissiveIntensity: 0.34,
          roughness: 0.28,
          metalness: 0.08,
          transparent: true,
          opacity: shellOpacity,
          depthWrite: false,
        });

        const records: HighlightMeshRecord[] = [];
        const overlayMeshes: Array<{ parent: THREE.Object3D; overlay: THREE.SkinnedMesh }> = [];

        model.traverse((obj) => {
          if (!(obj instanceof THREE.SkinnedMesh)) return;
          obj.material = translucentMannequinMat;
          obj.renderOrder = 1;

          // Build per-vertex anatomical weight table in rest pose for smooth glowing highlights
          const geom = obj.geometry.clone();
          const pos = geom.attributes.position;
          const count = pos.count;
          const weights = {} as Record<MuscleGroup, Float32Array>;
          for (const m of ALL_MUSCLES) {
            weights[m] = new Float32Array(count);
          }
          for (let i = 0; i < count; i += 1) {
            const x = pos.getX(i);
            const y = pos.getY(i);
            const z = pos.getZ(i);
            for (const m of ALL_MUSCLES) {
              weights[m][i] = computeVertexMuscleWeight(m, x, y, z);
            }
          }

          const rgba = new Float32Array(count * 4);
          const colorAttr = new THREE.BufferAttribute(rgba, 4);
          geom.setAttribute('color', colorAttr);

          const highlightMat = new THREE.MeshBasicMaterial({
            vertexColors: true,
            transparent: true,
            depthWrite: false,
            blending: THREE.NormalBlending,
            polygonOffset: true,
            polygonOffsetFactor: -1,
          });

          const overlay = new THREE.SkinnedMesh(geom, highlightMat);
          overlay.bind(obj.skeleton, obj.bindMatrix);
          overlay.renderOrder = 2;
          if (obj.parent) {
            overlayMeshes.push({ parent: obj.parent, overlay });
          }

          records.push({ colorAttr, vertexCount: count, weights });
        });

        for (const { parent, overlay } of overlayMeshes) {
          parent.add(overlay);
        }

        highlightRecordsRef.current = records;
        rootPivot.add(model);

        // Internal Glowing Visceral Adipose Core (Food Diary mode)
        visceralCoreRef.current = null;
        if (mode === 'FAT') {
          const vfaScale = Math.min(1.35, Math.max(0.75, visceralFatAreaCm2 / 60));
          const core = new THREE.Mesh(
            new THREE.SphereGeometry(0.105, 32, 24),
            new THREE.MeshStandardMaterial({
              color: 0xfbbf24,
              emissive: 0xf97316,
              emissiveIntensity: 1.05,
              roughness: 0.25,
              transparent: true,
              opacity: 0.22,
              depthWrite: false,
            })
          );
          core.position.set(0, 0.16, 0.02);
          core.scale.set(1.0 * vfaScale, 1.15 * vfaScale, 0.72 * vfaScale);
          core.renderOrder = 3;
          rootPivot.add(core);
          visceralCoreRef.current = core;
        }

        setLoading(false);
      })
      .catch((err) => {
        console.error('Mannequin 3D load error:', err);
        if (!disposed) {
          setWebglFailed(true);
          setLoading(false);
        }
      });

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 360;
      camera.aspect = w / heightPx;
      camera.updateProjectionMatrix();
      renderer.setSize(w, heightPx);
    };
    window.addEventListener('resize', handleResize);

    const clock = new THREE.Clock();
    const desiredTargetVec = new THREE.Vector3();

    const animate = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);

      const dt = Math.min(0.05, clock.getDelta());
      const smooth = 1 - Math.exp(-5.8 * dt);
      const tgt = targetCamRef.current;

      // Smooth cylindrical arc orbit + zoom into selected area (or back out to full body!)
      curCam.azimuth += shortestAngleDiff(curCam.azimuth, tgt.azimuth) * smooth;
      curCam.radius += (tgt.radius - curCam.radius) * smooth;
      curCam.camY += (tgt.camY - curCam.camY) * smooth;
      desiredTargetVec.set(tgt.target[0], tgt.target[1], tgt.target[2]);
      curCam.target.lerp(desiredTargetVec, smooth);

      applyCamToThree();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      renderer.dispose();
    };
  }, [mode, activeSex, heightPx, renderMode, shellOpacity, visceralFatAreaCm2]);

  // Update vertex highlight glow whenever selected muscles or fat depot changes
  useEffect(() => {
    const pSet = new Set(primaryMuscles);
    const sSet = new Set(secondaryMuscles.filter((m) => !pSet.has(m)));
    const fatMuscles =
      mode === 'FAT' && selectedFatRegion ? FAT_REGION_TO_MUSCLES[selectedFatRegion] ?? [] : [];
    const fatSet = new Set(fatMuscles);

    // RGB colors (linear-friendly vibrant values)
    const primaryCol = [0.13, 0.95, 0.61]; // Neon emerald #22f39b
    const secondaryCol = [0.22, 0.74, 0.97]; // Electric cyan #38bdf8
    const fatCol = [0.98, 0.75, 0.14]; // Warm amber-gold #fbbf24

    for (const rec of highlightRecordsRef.current) {
      const arr = rec.colorAttr.array as Float32Array;
      for (let i = 0; i < rec.vertexCount; i += 1) {
        let pW = 0;
        let sW = 0;
        let fW = 0;

        if (mode === 'MUSCLE') {
          for (const m of pSet) {
            const w = rec.weights[m]?.[i] ?? 0;
            if (w > pW) pW = w;
          }
          for (const m of sSet) {
            const w = rec.weights[m]?.[i] ?? 0;
            if (w > sW) sW = w;
          }
        } else {
          for (const m of fatSet) {
            const w = rec.weights[m]?.[i] ?? 0;
            if (w > fW) fW = w;
          }
        }

        const o = i * 4;
        if (mode === 'MUSCLE' && pW > 0.08) {
          arr[o] = primaryCol[0];
          arr[o + 1] = primaryCol[1];
          arr[o + 2] = primaryCol[2];
          arr[o + 3] = Math.min(0.92, pW * 1.05);
        } else if (mode === 'MUSCLE' && sW > 0.08) {
          arr[o] = secondaryCol[0];
          arr[o + 1] = secondaryCol[1];
          arr[o + 2] = secondaryCol[2];
          arr[o + 3] = Math.min(0.68, sW * 0.75);
        } else if (mode === 'FAT' && fW > 0.08) {
          arr[o] = fatCol[0];
          arr[o + 1] = fatCol[1];
          arr[o + 2] = fatCol[2];
          arr[o + 3] = Math.min(0.88, fW * 0.98);
        } else {
          arr[o] = 0;
          arr[o + 1] = 0;
          arr[o + 2] = 0;
          arr[o + 3] = 0;
        }
      }
      rec.colorAttr.needsUpdate = true;
    }

    if (visceralCoreRef.current) {
      const mat = visceralCoreRef.current.material as THREE.MeshStandardMaterial;
      const isVisceral = selectedFatRegion === 'VISCERAL';
      mat.opacity = isVisceral ? 0.9 : selectedFatRegion === null ? 0.34 : 0.14;
      mat.emissiveIntensity = isVisceral ? 1.25 : 0.45;
      mat.needsUpdate = true;
    }
  }, [mode, primaryKey, secondaryKey, selectedFatRegion, loading]);

  const show2D = renderMode === '2D' || webglFailed;
  const isZoomed = Boolean(resolvedFocusArea);

  const focusLabel = resolvedFocusArea
    ? resolvedFocusArea.replace(/_/g, ' ')
    : 'Full Body View';

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      {/* Clean Minimal Control Strip: Zoom Out to Full Body + Male/Female + Optional 2D Lite */}
      <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.35rem', marginBottom: '0.45rem' }}>
        <div className="row-wrap" style={{ gap: '0.3rem' }}>
          {isZoomed ? (
            <button
              type="button"
              className="cyber-toggle-btn active"
              onClick={() => onZoomOut?.()}
            >
              <Maximize2 size={11} aria-hidden="true" /> Zoom Out · Full Body
            </button>
          ) : (
            <span style={{ fontSize: '0.73rem', color: '#94a3b8', fontWeight: 600 }}>
              Tap an area below to zoom in
            </span>
          )}
        </div>

        <div className="row-wrap" style={{ gap: '0.26rem' }}>
          <button
            type="button"
            className={`cyber-toggle-btn ${activeSex === 'MALE' ? 'active' : ''}`}
            onClick={() => setActiveSex('MALE')}
          >
            Male
          </button>
          <button
            type="button"
            className={`cyber-toggle-btn ${activeSex === 'FEMALE' ? 'active' : ''}`}
            onClick={() => setActiveSex('FEMALE')}
          >
            Female
          </button>
          {mode === 'MUSCLE' && (
            <button
              type="button"
              className={`cyber-toggle-btn ${show2D ? 'active' : ''}`}
              onClick={() => setRenderMode((r) => (r === '3D' ? '2D' : '3D'))}
            >
              {show2D ? '3D View' : '2D Lite'}
            </button>
          )}
        </div>
      </div>

      {show2D ? (
        <MuscleMap2DFallback
          sex={activeSex}
          primaryMuscles={primaryMuscles}
          secondaryMuscles={secondaryMuscles}
          onSelectMuscle={(m) =>
            onSelectStructure?.({ clinicalName: m.replace(/_/g, ' '), muscleGroup: m })
          }
        />
      ) : (
        <div className="cyber-stage" style={{ margin: '0.2rem 0 0.55rem', padding: '0.2rem' }}>
          <span className="reticle tl" aria-hidden="true" />
          <span className="reticle tr" aria-hidden="true" />
          <span className="reticle bl" aria-hidden="true" />
          <span className="reticle br" aria-hidden="true" />

          {/* Strictly Non-Interactive 3D Stage — never hijacks touch/scroll */}
          <div
            ref={mountRef}
            style={{
              width: '100%',
              height: heightPx,
              pointerEvents: 'none',
              userSelect: 'none',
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
              Loading Translucent 3D Mannequin…
            </div>
          )}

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
            }}
          >
            <span
              style={{
                padding: '0.26rem 0.65rem',
                borderRadius: 999,
                background: 'rgba(6, 11, 20, 0.82)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                color: isZoomed ? '#22f39b' : '#cbd5e1',
                fontSize: '0.72rem',
                fontWeight: 700,
                backdropFilter: 'blur(8px)',
              }}
            >
              <Sparkles size={10} style={{ marginRight: 4, verticalAlign: '-1px' }} aria-hidden="true" />
              {isZoomed ? `Focused: ${focusLabel}` : `${activeSex === 'FEMALE' ? 'Female' : 'Male'} Full Body`}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
