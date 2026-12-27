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
  subcutaneousOpacity?: number;
  heightPx?: number;
  initialPreset?: CameraPreset;
  onSelectStructure?: (info: { clinicalName: string; muscleGroup: MuscleGroup | null }) => void;
}

// Shared singleton GLTF/Draco loader & cache so switching tabs or Workout <-> Diary is fast & mobile-friendly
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
  subcutaneousOpacity = 0.42,
  heightPx = 370,
  initialPreset = 'FRONT',
  onSelectStructure,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const muscleMeshesRef = useRef<Array<{ mesh: THREE.Mesh; rawName: string; group: MuscleGroup | null }>>([]);
  const skeletonGroupRef = useRef<THREE.Group | null>(null);
  const visceralGroupRef = useRef<THREE.Group | null>(null);
  const fatOverlaysRef = useRef<Record<string, THREE.Mesh>>({});
  const raycasterRef = useRef(new THREE.Raycaster());

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [activePreset, setActivePreset] = useState<CameraPreset>(initialPreset);
  const [inspectedLabel, setInspectedLabel] = useState<string | null>(null);

  const primaryKey = primaryMuscles.join(',');
  const secondaryKey = secondaryMuscles.join(',');

  // Camera framing presets calibrated to normalized 1.8m human centered at (0, 0, 0)
  const applyCameraPreset = (preset: CameraPreset) => {
    setActivePreset(preset);
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;

    const map: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
      FRONT: { pos: [0, 0.12, 2.35], target: [0, 0.04, 0] },
      BACK: { pos: [0, 0.12, -2.35], target: [0, 0.04, 0] },
      LEFT: { pos: [2.3, 0.1, 0.2], target: [0, 0.04, 0] },
      RIGHT: { pos: [-2.3, 0.1, 0.2], target: [0, 0.04, 0] },
      UPPER: { pos: [0, 0.42, 1.38], target: [0, 0.34, 0] },
      LOWER: { pos: [0, -0.35, 1.55], target: [0, -0.4, 0] },
    };
    const cfg = map[preset];
    cam.position.set(...cfg.pos);
    ctrl.target.set(...cfg.target);
    ctrl.update();
  };

  // Initialize Three.js WebGL scene + load real Z-Anatomy GLB models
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
    renderer.toneMappingExposure = 1.18;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.05, 30);
    camera.position.set(0, 0.12, 2.35);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 0.75;
    controls.maxDistance = 4.2;
    controls.target.set(0, 0.04, 0);
    controls.update();
    controlsRef.current = controls;

    // Studio clinical 3-point lighting + subtle rim highlight
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 1.05);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.65);
    keyLight.position.set(2.2, 3.2, 3.0);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x38bdf8, 0.85);
    fillLight.position.set(-2.5, 1.4, -2.2);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(mode === 'MUSCLE' ? 0x22f39b : 0xf59e0b, 0.7);
    rimLight.position.set(0, 2.0, -3.2);
    scene.add(rimLight);

    // Subtle clinical circular floor platform ring
    const floorRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.44, 64),
      new THREE.MeshBasicMaterial({
        color: mode === 'MUSCLE' ? 0x22f39b : 0xf59e0b,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
      })
    );
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.y = -0.9;
    scene.add(floorRing);

    const rootPivot = new THREE.Group();
    scene.add(rootPivot);

    // Load medical Z-Anatomy GLB layers
    const loads: Array<Promise<THREE.Group | null>> = [
      loadCachedGlb('/models/muscular.glb'),
      loadCachedGlb('/models/skeletal.glb').catch(() => null),
      mode === 'FAT' ? loadCachedGlb('/models/visceral.glb').catch(() => null) : Promise.resolve(null),
    ];

    Promise.all(loads)
      .then(([muscular, skeletal, visceral]) => {
        if (disposed || !muscular) return;

        // Compute unified bounding box on muscular model so all layers align identically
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
          // Check if model is Z-up vs Y-up (Z-Anatomy Blender glTF exports Y-up, verify height axis)
          if (size.z > size.y * 1.2) {
            grp.rotation.x = -Math.PI / 2;
          }
          rootPivot.add(grp);
        };

        // 1. Muscular System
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
            color: mode === 'MUSCLE' ? 0x3b242c : 0x2a3447,
            roughness: 0.48,
            metalness: 0.08,
            transparent: mode === 'FAT',
            opacity: mode === 'FAT' ? 0.34 : 1.0,
          });
          collected.push({ mesh: obj, rawName, group });
        });
        muscleMeshesRef.current = collected;
        alignLayer(muscular);

        // 2. Skeletal Reference System
        if (skeletal) {
          skeletal.traverse((obj) => {
            if (!(obj instanceof THREE.Mesh)) return;
            obj.material = new THREE.MeshStandardMaterial({
              color: 0xd9d3c5,
              roughness: 0.65,
              metalness: 0.05,
              transparent: true,
              opacity: mode === 'FAT' ? 0.55 : 0.72,
            });
          });
          skeletonGroupRef.current = skeletal;
          alignLayer(skeletal);
        }

        // 3. Visceral Organ & Adipose Envelopes (Fat Analysis Mode)
        if (mode === 'FAT') {
          if (visceral) {
            visceral.traverse((obj) => {
              if (!(obj instanceof THREE.Mesh)) return;
              const rawName = obj.name || obj.parent?.name || '';
              const kind = classifyVisceralMesh(rawName);
              if (kind === 'OMENTUM_VISCERAL_FAT') {
                obj.material = new THREE.MeshStandardMaterial({
                  color: 0xf59e0b,
                  emissive: 0xf97316,
                  emissiveIntensity: 0.65,
                  roughness: 0.32,
                  transparent: true,
                  opacity: 0.92,
                });
              } else if (kind === 'ABDOMINAL_ORGAN') {
                obj.material = new THREE.MeshStandardMaterial({
                  color: 0x993b4b,
                  emissive: 0x38bdf8,
                  emissiveIntensity: 0.14,
                  roughness: 0.42,
                  transparent: true,
                  opacity: 0.78,
                });
              } else {
                obj.visible = false;
              }
            });
            visceralGroupRef.current = visceral;
            alignLayer(visceral);
          }

          // Translucent anatomical Subcutaneous & Visceral Core volumetric shells aligned to torso/hips/arms
          const fatOverlays: Record<string, THREE.Mesh> = {};
          const makeShell = (
            geom: THREE.BufferGeometry,
            pos: [number, number, number],
            scaleVec: [number, number, number],
            colorHex: number,
            emissiveHex: number,
            name: string
          ) => {
            const mat = new THREE.MeshPhysicalMaterial({
              color: colorHex,
              emissive: emissiveHex,
              emissiveIntensity: 0.22,
              roughness: 0.35,
              transmission: 0.12,
              transparent: true,
              opacity: subcutaneousOpacity,
              depthWrite: false,
            });
            const m = new THREE.Mesh(geom, mat);
            m.position.set(...pos);
            m.scale.set(...scaleVec);
            m.name = name;
            rootPivot.add(m);
            return m;
          };

          // Visceral Deep Core glowing halo inside abdominal cavity
          const vfaScale = Math.min(1.35, Math.max(0.75, visceralFatAreaCm2 / 65));
          fatOverlays.VISCERAL = makeShell(
            new THREE.SphereGeometry(0.115, 32, 24),
            [0, 0.1, 0.03],
            [1.05 * vfaScale, 1.25 * vfaScale, 0.8 * vfaScale],
            0x38bdf8,
            0x0ea5e9,
            'Visceral Adipose Core (Internal Cavity)'
          );
          // Subcutaneous Trunk & Waist Shell
          fatOverlays.TRUNK_SUBQ = makeShell(
            new THREE.CylinderGeometry(0.155, 0.165, 0.36, 32, 1, false),
            [0, 0.12, 0.01],
            [1.08, 1.0, 0.76],
            0xf59e0b,
            0xd97706,
            'Subcutaneous Trunk & Waist Adipose Layer'
          );
          // Lower Body (Hips / Glutes / Thighs)
          fatOverlays.LOWER_SUBQ = makeShell(
            new THREE.CylinderGeometry(0.175, 0.145, 0.34, 32, 1, false),
            [0, -0.18, 0],
            [1.05, 1.0, 0.76],
            0xfbbf24,
            0xb45309,
            'Gluteofemoral Subcutaneous Fat (Hips & Thighs)'
          );
          // Upper Body (Arms / Upper Torso)
          fatOverlays.UPPER_SUBQ = makeShell(
            new THREE.CylinderGeometry(0.22, 0.16, 0.22, 32, 1, false),
            [0, 0.38, 0],
            [1.05, 1.0, 0.65],
            0xfde68a,
            0xd97706,
            'Upper Body Subcutaneous Layer (Arms & Shoulders)'
          );

          fatOverlaysRef.current = fatOverlays;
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

    // Click / Tap Raycasting to inspect individual muscles or fat depots
    let pointerDownPos = { x: 0, y: 0 };
    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 6) return; // Ignore drag-orbit gestures

      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycasterRef.current.setFromCamera(ndc, camera);

      const targets =
        mode === 'MUSCLE'
          ? muscleMeshesRef.current.map((m) => m.mesh)
          : [
              ...Object.values(fatOverlaysRef.current),
              ...muscleMeshesRef.current.map((m) => m.mesh),
            ];

      const hits = raycasterRef.current.intersectObjects(targets, false);
      if (hits.length > 0) {
        const hitMesh = hits[0].object as THREE.Mesh;
        const rec = muscleMeshesRef.current.find((m) => m.mesh === hitMesh);
        const label = rec
          ? formatClinicalAnatomyLabel(rec.rawName)
          : hitMesh.name || 'Anatomical Structure';
        setInspectedLabel(label);
        onSelectStructure?.({ clinicalName: label, muscleGroup: rec?.group ?? null });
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

  // Reactively re-color 3D muscles when targeted primary/secondary muscles change
  useEffect(() => {
    if (mode !== 'MUSCLE') return;
    const pSet = new Set(primaryMuscles);
    const sSet = new Set(secondaryMuscles.filter((m) => !pSet.has(m)));

    for (const { mesh, group } of muscleMeshesRef.current) {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (!mat) continue;
      if (group && pSet.has(group)) {
        mat.color.setHex(0x22f39b);
        mat.emissive.setHex(0x10b981);
        mat.emissiveIntensity = 0.62;
        mat.roughness = 0.32;
        mat.opacity = 1.0;
        mat.transparent = false;
      } else if (group && sSet.has(group)) {
        mat.color.setHex(0x38bdf8);
        mat.emissive.setHex(0x0284c7);
        mat.emissiveIntensity = 0.42;
        mat.roughness = 0.38;
        mat.opacity = 0.96;
        mat.transparent = false;
      } else {
        // Realistic dimmed anatomical muscle tissue (clinical burgundy-slate)
        mat.color.setHex(0x3a2630);
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
        mat.roughness = 0.56;
        mat.opacity = 0.88;
        mat.transparent = true;
      }
      mat.needsUpdate = true;
    }
  }, [mode, primaryKey, secondaryKey, loading]);

  // Reactively highlight selected fat region & opacity in Fat Mode
  useEffect(() => {
    if (mode !== 'FAT') return;
    for (const [key, mesh] of Object.entries(fatOverlaysRef.current)) {
      const mat = mesh.material as THREE.MeshPhysicalMaterial;
      if (!mat) continue;
      const isSelected = key === selectedFatRegion;
      mat.opacity = isSelected
        ? Math.min(0.75, subcutaneousOpacity + 0.25)
        : Math.max(0.08, subcutaneousOpacity * 0.42);
      mat.emissiveIntensity = isSelected ? 0.55 : 0.12;
      mat.needsUpdate = true;
    }
  }, [mode, selectedFatRegion, subcutaneousOpacity, loading]);

  // Toggle skeleton visibility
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
            title="Toggle clinical skeletal bone reference layer"
          >
            <Layers size={11} aria-hidden="true" /> Bones
          </button>
          <button
            type="button"
            className="cyber-toggle-btn"
            onClick={() => {
              setInspectedLabel(null);
              applyCameraPreset('FRONT');
            }}
            aria-label="Reset 3D camera"
          >
            <RotateCcw size={11} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* 3D Interactive WebGL Viewport */}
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
            Loading Clinical 3D Anatomy Atlas (Z-Anatomy)...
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
              background: 'rgba(6, 11, 20, 0.82)',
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
              : 'Drag to rotate 360° · Pinch to zoom · Tap any muscle'}
          </span>
        </div>
      </div>

      {/* Required CC-BY-SA Attribution (Z-Anatomy / BodyParts3D) */}
      <div style={{ fontSize: '0.67rem', color: '#64748b', textAlign: 'right', marginBottom: '0.25rem' }}>
        3D Clinical Model: Z-Anatomy (CC-BY-SA 4.0) &amp; BodyParts3D (DBCLS, CC-BY-SA 2.1 JP)
      </div>
    </div>
  );
};
