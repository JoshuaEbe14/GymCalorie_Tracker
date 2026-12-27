import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Layers, RotateCcw, Sparkles } from 'lucide-react';
import {
  classifyVisceralMesh,
  formatClinicalAnatomyLabel,
  isObstructiveConnectiveMesh,
  mapAnatomyNameToMuscleGroup,
} from '../domain/anatomyMapper';
import type { BodyFatDistributionRegion } from '../domain/nutritionQuality';
import type { MuscleGroup } from '../domain/types';

export type CameraPreset = 'FRONT' | 'BACK' | 'LEFT' | 'RIGHT' | 'UPPER' | 'LOWER';

interface ClinicalAnatomy3DProps {
  mode: 'MUSCLE' | 'FAT';
  primaryMuscles?: MuscleGroup[];
  secondaryMuscles?: MuscleGroup[];
  selectedFatRegion?: BodyFatDistributionRegion['id'];
  visceralFatAreaCm2?: number;
  shellOpacity?: number;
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

const glbCache = new Map<string, Promise<THREE.Group>>();

function loadCachedGlb(url: string): Promise<THREE.Group> {
  const existing = glbCache.get(url);
  if (existing) {
    return existing.then((g) => g.clone(true));
  }
  const loader = getSharedGltfLoader();
  const p = new Promise<THREE.Group>((resolve, reject) => {
    loader.load(
      url,
      (gltf) => resolve(gltf.scene),
      undefined,
      (err) => {
        glbCache.delete(url);
        reject(err);
      }
    );
  });
  glbCache.set(url, p);
  return p.then((g) => g.clone(true));
}

export const ClinicalAnatomy3D: React.FC<ClinicalAnatomy3DProps> = ({
  mode,
  primaryMuscles = [],
  secondaryMuscles = [],
  selectedFatRegion = 'VISCERAL',
  visceralFatAreaCm2 = 55,
  shellOpacity = 0.18,
  heightPx = 385,
  initialPreset = 'FRONT',
  onSelectStructure,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const muscleMeshesRef = useRef<Array<{ mesh: THREE.Mesh; rawName: string; group: MuscleGroup | null }>>([]);
  const skeletonGroupRef = useRef<THREE.Group | null>(null);
  const visceralMeshesRef = useRef<Array<{ mesh: THREE.Mesh; kind: 'OMENTUM_VISCERAL_FAT' | 'ABDOMINAL_ORGAN' | 'OTHER' }>>([]);
  const visceralCoreHaloRef = useRef<THREE.Mesh | null>(null);
  const raycasterRef = useRef(new THREE.Raycaster());

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showSkeleton, setShowSkeleton] = useState(false); // Pure transparent muscle exoskeleton by default!
  const [activePreset, setActivePreset] = useState<CameraPreset>(initialPreset);
  const [inspectedMeshName, setInspectedMeshName] = useState<string | null>(null);
  const [inspectedLabel, setInspectedLabel] = useState<string | null>(null);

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
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
    } catch {
      setErrorMsg('WebGL is unavailable on this browser.');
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

    // Clinical hologram lighting setup
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x0b1324, 1.15);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.75);
    keyLight.position.set(2.2, 3.0, 3.2);
    scene.add(keyLight);

    const sideCyanLight = new THREE.DirectionalLight(0x38bdf8, 1.05);
    sideCyanLight.position.set(-2.6, 1.5, -1.8);
    scene.add(sideCyanLight);

    const rimLight = new THREE.DirectionalLight(mode === 'MUSCLE' ? 0x22f39b : 0xf59e0b, 0.9);
    rimLight.position.set(0.4, 2.2, -3.2);
    scene.add(rimLight);

    // Subtle clinical circular scanner ring under feet
    const floorRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.445, 64),
      new THREE.MeshBasicMaterial({
        color: mode === 'MUSCLE' ? 0x22f39b : 0xf59e0b,
        transparent: true,
        opacity: 0.3,
        side: THREE.DoubleSide,
      })
    );
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.y = -0.9;
    scene.add(floorRing);

    const rootPivot = new THREE.Group();
    scene.add(rootPivot);

    const loads: Array<Promise<THREE.Group | null>> = [
      loadCachedGlb('/models/muscular.glb'),
      loadCachedGlb('/models/skeletal.glb').catch(() => null),
      mode === 'FAT' ? loadCachedGlb('/models/visceral.glb').catch(() => null) : Promise.resolve(null),
    ];

    Promise.all(loads)
      .then(([muscular, skeletal, visceral]) => {
        if (disposed || !muscular) return;

        const box = new THREE.Box3().setFromObject(muscular);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        const scale = 1.8 / maxDim;

        const alignLayer = (grp: THREE.Group) => {
          grp.scale.setScalar(scale);
          grp.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
          if (size.z > size.y * 1.2) {
            grp.rotation.x = -Math.PI / 2;
          }
          rootPivot.add(grp);
        };

        // 1. Transparent Clinical Muscular Exoskeleton Shell
        const collected: Array<{ mesh: THREE.Mesh; rawName: string; group: MuscleGroup | null }> = [];
        muscular.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          const rawName = obj.name || obj.parent?.name || '';
          if (isObstructiveConnectiveMesh(rawName)) {
            obj.visible = false;
            return;
          }
          const group = mapAnatomyNameToMuscleGroup(rawName);
          obj.material = new THREE.MeshStandardMaterial({
            color: 0x7dd3fc,
            emissive: 0x164e63,
            emissiveIntensity: 0.28,
            roughness: 0.25,
            metalness: 0.12,
            transparent: true,
            opacity: shellOpacity,
            depthWrite: false,
          });
          collected.push({ mesh: obj, rawName, group });
        });
        muscleMeshesRef.current = collected;
        alignLayer(muscular);

        // 2. Optional Skeletal Reference (off by default so pure transparent muscle exoskeleton shines)
        if (skeletal) {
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

        // 3. Visceral Organs + Greater Omentum Adipose Core (Food / Fat Storage Mode)
        if (mode === 'FAT') {
          const vMeshes: typeof visceralMeshesRef.current = [];
          if (visceral) {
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

          // Deep abdominal visceral fat core halo scaled to user's InBody 770 VFA cm^2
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
        console.error('ClinicalAnatomy3D load error:', err);
        if (!disposed) {
          setErrorMsg('Could not load 3D medical anatomy model.');
          setLoading(false);
        }
      });

    // Click / Tap Raycasting: highlight & name any individual muscle on the transparent exoskeleton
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
  }, [mode, heightPx]);

  // Apply Transparent Exoskeleton + Vivid Selective Highlighting (Both MUSCLE & FAT modes!)
  useEffect(() => {
    const pSet = new Set(primaryMuscles);
    const sSet = new Set(secondaryMuscles.filter((m) => !pSet.has(m)));
    const fatHighlightSet = new Set(
      mode === 'FAT' ? FAT_REGION_TO_MUSCLES[selectedFatRegion] ?? [] : []
    );

    for (const { mesh, rawName, group } of muscleMeshesRef.current) {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (!mat) continue;

      const isDirectlyTapped = inspectedMeshName === rawName;

      if (isDirectlyTapped) {
        // Directly tapped single muscle pops in bright clinical gold-mint
        mat.color.setHex(0x6ee7b7);
        mat.emissive.setHex(0x22f39b);
        mat.emissiveIntensity = 0.85;
        mat.roughness = 0.25;
        mat.transparent = false;
        mat.opacity = 1.0;
        mat.depthWrite = true;
      } else if (mode === 'MUSCLE' && group && pSet.has(group)) {
        // Primary workout focus: vivid solid glowing neon emerald inside transparent shell
        mat.color.setHex(0x22f39b);
        mat.emissive.setHex(0x10b981);
        mat.emissiveIntensity = 0.72;
        mat.roughness = 0.28;
        mat.transparent = false;
        mat.opacity = 1.0;
        mat.depthWrite = true;
      } else if (mode === 'MUSCLE' && group && sSet.has(group)) {
        // Secondary synergist: luminous electric cyan inside transparent shell
        mat.color.setHex(0x38bdf8);
        mat.emissive.setHex(0x0284c7);
        mat.emissiveIntensity = 0.55;
        mat.roughness = 0.32;
        mat.transparent = true;
        mat.opacity = 0.86;
        mat.depthWrite = true;
      } else if (mode === 'FAT' && group && fatHighlightSet.has(group)) {
        // Highlighted InBody subcutaneous fat region over transparent muscle shell
        mat.color.setHex(0xfbbf24);
        mat.emissive.setHex(0xd97706);
        mat.emissiveIntensity = 0.68;
        mat.roughness = 0.3;
        mat.transparent = true;
        mat.opacity = 0.88;
        mat.depthWrite = true;
      } else {
        // Transparent clinical muscular exoskeleton ("ghost glass" shell doctors/physios inspect through)
        mat.color.setHex(mode === 'MUSCLE' ? 0x7dd3fc : 0x93c5fd);
        mat.emissive.setHex(0x0f2942);
        mat.emissiveIntensity = 0.32;
        mat.roughness = 0.22;
        mat.transparent = true;
        mat.opacity = shellOpacity;
        mat.depthWrite = false;
      }
      mat.needsUpdate = true;
    }

    // In FAT mode, illuminate internal Greater Omentum & Visceral Core brightly when VISCERAL is active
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
  }, [mode, primaryKey, secondaryKey, selectedFatRegion, shellOpacity, inspectedMeshName, loading]);

  useEffect(() => {
    if (skeletonGroupRef.current) {
      skeletonGroupRef.current.visible = showSkeleton;
    }
  }, [showSkeleton, loading]);

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      {/* Camera Preset & Layer Controls */}
      <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.35rem', marginBottom: '0.45rem' }}>
        <div className="row-wrap" style={{ gap: '0.28rem' }}>
          {(['FRONT', 'BACK', 'LEFT', 'RIGHT', 'UPPER', 'LOWER'] as CameraPreset[]).map((p) => (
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
        <div className="row" style={{ gap: '0.3rem' }}>
          <button
            type="button"
            className={`cyber-toggle-btn ${showSkeleton ? 'active' : ''}`}
            onClick={() => setShowSkeleton((s) => !s)}
            title="Toggle optional skeletal bone layer inside muscle shell"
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
        </div>
      </div>

      {/* 3D Transparent Exoskeleton Viewport */}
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
            Loading Transparent 3D Muscle Atlas...
          </div>
        )}

        {errorMsg && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'grid',
              placeItems: 'center',
              padding: '1rem',
              textAlign: 'center',
              color: '#fbbf24',
              fontSize: '0.84rem',
            }}
          >
            {errorMsg}
          </div>
        )}

        {/* Interactive Clinical Structure Inspector Pill */}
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
              : 'Transparent Muscle Shell · Drag 360° · Tap any muscle'}
          </span>
        </div>
      </div>

      <div style={{ fontSize: '0.67rem', color: '#64748b', textAlign: 'right', marginBottom: '0.25rem' }}>
        3D Clinical Model: Z-Anatomy (CC-BY-SA 4.0) &amp; BodyParts3D (DBCLS, CC-BY-SA 2.1 JP)
      </div>
    </div>
  );
};
