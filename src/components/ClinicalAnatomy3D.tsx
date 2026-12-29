import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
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
  azimuth: 0.24,
  radius: 2.55,
  camY: 0.08,
  target: [0, 0.02, 0],
};

// Calibrated to MakeHuman normalized coordinates (y from -0.90 feet to +0.90 crown)
const AREA_CAMERA_TARGETS: Record<Exclude<AnatomyFocusArea, null>, CylindricalCameraTarget> = {
  CHEST: { azimuth: 0.16, radius: 1.04, camY: 0.44, target: [0, 0.41, 0.04] },
  BACK: { azimuth: Math.PI - 0.16, radius: 1.16, camY: 0.42, target: [0, 0.38, -0.04] },
  FRONT_DELTS: { azimuth: 0.34, radius: 1.02, camY: 0.54, target: [0.06, 0.50, 0.02] },
  SIDE_DELTS: { azimuth: 0.62, radius: 1.04, camY: 0.54, target: [0.10, 0.50, 0.0] },
  REAR_DELTS: { azimuth: Math.PI - 0.34, radius: 1.06, camY: 0.54, target: [0, 0.50, -0.02] },
  BICEPS: { azimuth: 0.46, radius: 1.05, camY: 0.36, target: [0.22, 0.33, 0.04] },
  TRICEPS: { azimuth: Math.PI + 0.44, radius: 1.06, camY: 0.36, target: [0.22, 0.33, -0.04] },
  ABS: { azimuth: 0.14, radius: 1.04, camY: 0.21, target: [0, 0.20, 0.04] },
  GLUTES: { azimuth: Math.PI - 0.22, radius: 1.08, camY: 0.02, target: [0, 0.0, -0.04] },
  QUADS: { azimuth: 0.22, radius: 1.24, camY: -0.24, target: [0, -0.27, 0.03] },
  HAMSTRINGS: { azimuth: Math.PI - 0.22, radius: 1.24, camY: -0.26, target: [0, -0.29, -0.03] },
  CALVES: { azimuth: Math.PI - 0.2, radius: 1.12, camY: -0.58, target: [0, -0.61, -0.02] },
  VISCERAL: { azimuth: 0.2, radius: 1.08, camY: 0.20, target: [0, 0.18, 0.02] },
  TRUNK_SUBQ: { azimuth: 0.22, radius: 1.18, camY: 0.26, target: [0, 0.24, 0.02] },
  LOWER_SUBQ: { azimuth: 0.28, radius: 1.32, camY: -0.20, target: [0, -0.22, 0.0] },
  UPPER_SUBQ: { azimuth: 0.42, radius: 1.18, camY: 0.40, target: [0.06, 0.38, 0.02] },
};

function gaussian(val: number, center: number, width: number): number {
  const d = (val - center) / width;
  return Math.exp(-d * d);
}

/**
 * Computes smooth, feathered anatomical muscle highlight weights (0..1) directly on our
 * seamless sculpted athletic MakeHuman mannequins (y in [-0.90, +0.90], front = +Z, back = -Z,
 * arms in natural A-pose sloping cleanly down from shoulders).
 */
function computeVertexMuscleWeight(muscle: MuscleGroup, x: number, y: number, z: number): number {
  const ax = Math.abs(x);
  switch (muscle) {
    case 'CHEST': {
      if (z < 0.005 || ax > 0.22 || y < 0.26 || y > 0.56) return 0;
      const wY = gaussian(y, 0.42, 0.088);
      const wX = gaussian(ax, 0.095, 0.095);
      const wZ = Math.min(1, Math.max(0, (z - 0.01) / 0.065));
      return wY * wX * wZ;
    }
    case 'BACK': {
      if (z > 0.005 || ax > 0.24 || y < 0.16 || y > 0.62) return 0;
      const wLats = gaussian(y, 0.37, 0.145) * gaussian(ax, 0.10, 0.115);
      const wTraps = gaussian(y, 0.53, 0.065) * gaussian(ax, 0.055, 0.095);
      const wZ = Math.min(1, Math.max(0, (-z - 0.005) / 0.065));
      return Math.min(1, (wLats + wTraps * 0.9) * wZ);
    }
    case 'ABS': {
      if (z < 0.005 || ax > 0.17 || y < 0.04 || y > 0.36) return 0;
      const wY = gaussian(y, 0.21, 0.115);
      const wX = gaussian(ax, 0.0, 0.105);
      const wZ = Math.min(1, Math.max(0, (z - 0.01) / 0.06));
      return wY * wX * wZ;
    }
    case 'FRONT_DELTS': {
      if (z < -0.005 || ax < 0.16 || ax > 0.34 || y < 0.38 || y > 0.60) return 0;
      return gaussian(y, 0.49, 0.068) * gaussian(ax, 0.24, 0.065) * Math.min(1, (z + 0.005) / 0.055);
    }
    case 'SIDE_DELTS': {
      if (ax < 0.18 || ax > 0.36 || y < 0.38 || y > 0.60) return 0;
      return gaussian(y, 0.50, 0.065) * gaussian(ax, 0.255, 0.06) * gaussian(z, 0.0, 0.075);
    }
    case 'REAR_DELTS': {
      if (z > 0.005 || ax < 0.16 || ax > 0.34 || y < 0.38 || y > 0.60) return 0;
      return gaussian(y, 0.49, 0.068) * gaussian(ax, 0.24, 0.065) * Math.min(1, (-z + 0.005) / 0.055);
    }
    case 'BICEPS': {
      // Natural A-pose upper arm + upper forearm front
      if (ax < 0.21 || ax > 0.48 || y < 0.16 || y > 0.48) return 0;
      const wArm = gaussian(y, 0.34, 0.095) * gaussian(ax, 0.31, 0.095);
      const wFront = Math.min(1, Math.max(0, (z + 0.015) / 0.065));
      return wArm * wFront;
    }
    case 'TRICEPS': {
      if (ax < 0.21 || ax > 0.46 || y < 0.18 || y > 0.48) return 0;
      const wArm = gaussian(y, 0.35, 0.092) * gaussian(ax, 0.30, 0.088);
      const wBack = Math.min(1, Math.max(0, (-z + 0.01) / 0.065));
      return wArm * wBack;
    }
    case 'GLUTES': {
      if (z > 0.0 || ax > 0.22 || y < -0.14 || y > 0.16) return 0;
      return gaussian(y, 0.01, 0.10) * gaussian(ax, 0.09, 0.10) * Math.min(1, (-z + 0.005) / 0.065);
    }
    case 'QUADS': {
      if (z < -0.01 || ax > 0.23 || y < -0.46 || y > -0.04) return 0;
      return gaussian(y, -0.25, 0.145) * gaussian(ax, 0.115, 0.085) * Math.min(1, (z + 0.01) / 0.06);
    }
    case 'HAMSTRINGS': {
      if (z > 0.005 || ax > 0.23 || y < -0.46 || y > -0.06) return 0;
      return gaussian(y, -0.26, 0.14) * gaussian(ax, 0.115, 0.085) * Math.min(1, (-z + 0.005) / 0.06);
    }
    case 'CALVES': {
      if (y > -0.44 || y < -0.78 || ax > 0.27) return 0;
      return gaussian(y, -0.60, 0.11) * gaussian(ax, 0.17, 0.085) * Math.min(1, Math.max(0.25, (-z + 0.025) / 0.08));
    }
  }
}

/**
 * Clean Fresnel frosted-glass contour rim shader that gives the seamless athletic
 * mannequin a crisp translucent white/silver silhouette edge on dark backgrounds.
 */
function createGlassRimMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xcbd5f5) },
    },
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vec3 viewN = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = viewN;
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float fresnel = pow(1.0 - ndotv, 2.35);
        float alpha = clamp(fresnel * 0.56, 0.0, 0.58);
        gl_FragColor = vec4(uColor * (0.85 + fresnel * 0.45), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
}

let sharedGltfLoader: GLTFLoader | null = null;
function getLoader(): GLTFLoader {
  if (!sharedGltfLoader) sharedGltfLoader = new GLTFLoader();
  return sharedGltfLoader;
}

const mannequinCache = new Map<string, Promise<THREE.Group>>();
function loadAthleticMannequin(sex: Sex): Promise<THREE.Group> {
  const url = sex === 'FEMALE' ? '/models/mannequin_female.glb' : '/models/mannequin_male.glb';
  let p = mannequinCache.get(url);
  if (!p) {
    p = new Promise<THREE.Group>((resolve, reject) => {
      getLoader().load(
        url,
        (gltf) => resolve(gltf.scene),
        undefined,
        (err) => {
          mannequinCache.delete(url);
          reject(err);
        }
      );
    });
    mannequinCache.set(url, p);
  }
  return p.then((g) => g.clone(true));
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
  heightPx = 375,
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
    renderer.toneMappingExposure = 1.22;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.05, 20);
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

    // Sculptural studio lighting to show lean athletic chest, shoulders, abs & quad definition
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x0f172a, 1.35);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.75);
    keyLight.position.set(2.4, 3.2, 3.0);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xbae6fd, 0.95);
    fillLight.position.set(-2.5, 1.6, -1.5);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(mode === 'MUSCLE' ? 0x22f39b : 0xfbbf24, 0.72);
    rimLight.position.set(0.0, 2.2, -3.0);
    scene.add(rimLight);

    // Subtle mannequin pedestal ring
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

    loadAthleticMannequin(activeSex)
      .then((model) => {
        if (disposed) return;

        // Clean 32% translucent frosted-white athletic glass mannequin (seamless single mesh!)
        const translucentMat = new THREE.MeshStandardMaterial({
          color: 0xeaf2ff,
          emissive: 0x162b47,
          emissiveIntensity: 0.34,
          roughness: 0.26,
          metalness: 0.08,
          transparent: true,
          opacity: shellOpacity,
          depthWrite: false,
        });

        const rimMat = createGlassRimMaterial();
        const records: HighlightMeshRecord[] = [];
        const extras: Array<{ parent: THREE.Object3D; child: THREE.Mesh }> = [];

        model.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
          obj.material = translucentMat;
          obj.renderOrder = 1;

          // Subtle frosted-glass edge contour
          const rimMesh = new THREE.Mesh(obj.geometry, rimMat);
          rimMesh.renderOrder = 2;
          if (obj.parent) extras.push({ parent: obj.parent, child: rimMesh });

          // Soft feathered glowing muscle / fat overlay right on the athletic surface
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

          const overlayMesh = new THREE.Mesh(geom, highlightMat);
          overlayMesh.renderOrder = 3;
          if (obj.parent) extras.push({ parent: obj.parent, child: overlayMesh });

          records.push({ colorAttr, vertexCount: count, weights });
        });

        for (const { parent, child } of extras) {
          parent.add(child);
        }

        highlightRecordsRef.current = records;
        rootPivot.add(model);

        // Internal Glowing Visceral Adipose Core (Food Diary mode)
        visceralCoreRef.current = null;
        if (mode === 'FAT') {
          const vfaScale = Math.min(1.35, Math.max(0.75, visceralFatAreaCm2 / 60));
          const core = new THREE.Mesh(
            new THREE.SphereGeometry(0.095, 32, 24),
            new THREE.MeshStandardMaterial({
              color: 0xfbbf24,
              emissive: 0xf97316,
              emissiveIntensity: 1.05,
              roughness: 0.25,
              transparent: true,
              opacity: 0.24,
              depthWrite: false,
            })
          );
          core.position.set(0, 0.19, 0.01);
          core.scale.set(0.95 * vfaScale, 1.15 * vfaScale, 0.68 * vfaScale);
          core.renderOrder = 4;
          rootPivot.add(core);
          visceralCoreRef.current = core;
        }

        setLoading(false);
      })
      .catch((err) => {
        console.error('Athletic Mannequin 3D load error:', err);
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

    const primaryCol = [0.13, 0.95, 0.61]; // Vivid neon emerald #22f39b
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
          arr[o + 3] = Math.min(0.92, pW * 1.1);
        } else if (mode === 'MUSCLE' && sW > 0.08) {
          arr[o] = secondaryCol[0];
          arr[o + 1] = secondaryCol[1];
          arr[o + 2] = secondaryCol[2];
          arr[o + 3] = Math.min(0.66, sW * 0.78);
        } else if (mode === 'FAT' && fW > 0.08) {
          arr[o] = fatCol[0];
          arr[o + 1] = fatCol[1];
          arr[o + 2] = fatCol[2];
          arr[o + 3] = Math.min(0.88, fW * 1.0);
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
      mat.opacity = isVisceral ? 0.92 : selectedFatRegion === null ? 0.34 : 0.14;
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
              Loading Athletic 3D Mannequin…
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
              {isZoomed ? `Focused: ${focusLabel}` : `${activeSex === 'FEMALE' ? 'Female' : 'Male'} Athletic Mannequin`}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
