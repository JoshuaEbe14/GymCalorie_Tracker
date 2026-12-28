import React, { Suspense, lazy, useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { MuscleGroup, Sex } from '../domain/types';
import type { CameraPreset } from './ClinicalAnatomy3D';
import { ErrorBoundary } from './ErrorBoundary';
import { MuscleMap2DFallback } from './MuscleMap2DFallback';

const LazyAnatomy3D = lazy(() =>
  import('./ClinicalAnatomy3D').then((m) => ({ default: m.ClinicalAnatomy3D }))
);

interface MuscleAnatomyMapProps {
  sex?: Sex;
  primaryMuscles: MuscleGroup[];
  secondaryMuscles: MuscleGroup[];
  weeklySetsPerMuscle: Record<MuscleGroup, number>;
  focusTitle?: string;
  buildingCount?: number;
  soreCount?: number;
  recoveryCountdown?: string;
  onClearFocus?: () => void;
}

const BACK_ONLY_MUSCLES: MuscleGroup[] = ['BACK', 'REAR_DELTS', 'TRICEPS', 'GLUTES', 'HAMSTRINGS', 'CALVES'];

const MUSCLE_RING_ORDER: Array<{ key: MuscleGroup; label: string; weeklyTarget: number }> = [
  { key: 'CHEST', label: 'Chest', weeklyTarget: 12 },
  { key: 'BACK', label: 'Lats / Back', weeklyTarget: 14 },
  { key: 'BICEPS', label: 'Biceps', weeklyTarget: 10 },
  { key: 'TRICEPS', label: 'Triceps', weeklyTarget: 10 },
  { key: 'SIDE_DELTS', label: 'Side Delts', weeklyTarget: 12 },
  { key: 'FRONT_DELTS', label: 'Front Delts', weeklyTarget: 10 },
  { key: 'QUADS', label: 'Quads', weeklyTarget: 12 },
  { key: 'HAMSTRINGS', label: 'Hamstrings', weeklyTarget: 10 },
  { key: 'GLUTES', label: 'Glutes', weeklyTarget: 10 },
  { key: 'ABS', label: 'Core', weeklyTarget: 8 },
];

export const MuscleAnatomyMap: React.FC<MuscleAnatomyMapProps> = ({
  sex = 'MALE',
  primaryMuscles,
  secondaryMuscles,
  weeklySetsPerMuscle,
  focusTitle,
  buildingCount = 8,
  soreCount = 0,
  recoveryCountdown = '36:15:00',
  onClearFocus,
}) => {
  const [selectedRingMuscle, setSelectedRingMuscle] = useState<MuscleGroup | null>(null);
  const [tappedClinical, setTappedClinical] = useState<string | null>(null);
  const [shellOpacity, setShellOpacity] = useState(0.18);

  const activePrimary = useMemo(
    () => (selectedRingMuscle ? [selectedRingMuscle] : primaryMuscles),
    [selectedRingMuscle, primaryMuscles]
  );

  const activeSecondary = useMemo(
    () => (selectedRingMuscle ? [] : secondaryMuscles),
    [selectedRingMuscle, secondaryMuscles]
  );

  const initialPreset: CameraPreset = useMemo(() => {
    const backHits = activePrimary.filter((m) => BACK_ONLY_MUSCLES.includes(m)).length;
    return backHits > activePrimary.length - backHits ? 'BACK' : 'FRONT';
  }, [activePrimary]);

  const primarySet = new Set<MuscleGroup>(activePrimary);
  const secondarySet = new Set<MuscleGroup>(activeSecondary.filter((m) => !primarySet.has(m)));

  const handleRingClick = (m: MuscleGroup) => {
    setTappedClinical(null);
    setSelectedRingMuscle((prev) => (prev === m ? null : m));
  };

  return (
    <section className="cyber-hud-card" aria-label="3D Muscle Anatomy View">
      {/* Top HUD Header Bar */}
      <div className="cyber-hud-top" style={{ flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0, flex: '1 1 180px' }}>
          <div className="row-wrap" style={{ gap: '0.4rem' }}>
            <h2 className="cyber-hud-title">3D Muscles</h2>
            <span className="cyber-pill">
              <Sparkles size={11} aria-hidden="true" />
              {selectedRingMuscle
                ? `Isolating: ${selectedRingMuscle.replace(/_/g, ' ')}`
                : focusTitle ?? 'Session Focus'}
            </span>
          </div>
          <div className="cyber-hud-sub">
            3D ANATOMY VIEW · TIME SINCE TRAINED <span className="cyber-green tabular">{recoveryCountdown}</span>
          </div>
        </div>

        <div className="row" style={{ gap: '0.85rem', flexShrink: 0 }}>
          <div style={{ textAlign: 'right' }}>
            <div className="cyber-mini-label">BUILDING</div>
            <div className="cyber-stat-num cyber-green tabular">{buildingCount}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="cyber-mini-label">SORE</div>
            <div className="cyber-stat-num tabular" style={{ color: soreCount > 0 ? '#fbbf24' : '#64748b' }}>
              {soreCount}
            </div>
          </div>
        </div>
      </div>

      {/* Legend & Reset */}
      <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.45rem' }}>
        <div className="row-wrap" style={{ gap: '0.6rem', fontSize: '0.73rem', color: '#94a3b8' }}>
          <span className="row" style={{ gap: '0.3rem' }}>
            <span className="legend-dot" style={{ background: '#22f39b', boxShadow: '0 0 8px #22f39b' }} />
            Primary Focus
          </span>
          <span className="row" style={{ gap: '0.3rem' }}>
            <span className="legend-dot" style={{ background: '#38bdf8', boxShadow: '0 0 8px #38bdf8' }} />
            Secondary Synergist
          </span>
          {tappedClinical && (
            <span className="cyber-pill" style={{ fontSize: '0.7rem' }}>
              {tappedClinical}
            </span>
          )}
        </div>

        {(selectedRingMuscle || onClearFocus) && (
          <button
            type="button"
            className="cyber-toggle-btn"
            onClick={() => {
              setSelectedRingMuscle(null);
              setTappedClinical(null);
              onClearFocus?.();
            }}
          >
            Show Full Session
          </button>
        )}
      </div>

      {/* Lazy-Loaded 3D Transparent Muscular Exoskeleton + Selective Muscle Highlighting */}
      <ErrorBoundary
        fallback={
          <MuscleMap2DFallback
            sex={sex}
            primaryMuscles={activePrimary}
            secondaryMuscles={activeSecondary}
            onSelectMuscle={handleRingClick}
          />
        }
      >
        <Suspense
          fallback={
            <div
              className="cyber-stage"
              style={{
                height: 385,
                display: 'grid',
                placeItems: 'center',
                color: '#94a3b8',
                fontSize: '0.86rem',
              }}
            >
              Loading 3D Anatomy View…
            </div>
          }
        >
          <LazyAnatomy3D
            mode="MUSCLE"
            sex={sex}
            visualStyle="HOLOGRAM"
            primaryMuscles={activePrimary}
            secondaryMuscles={activeSecondary}
            shellOpacity={shellOpacity}
            heightPx={385}
            initialPreset={initialPreset}
            onSelectStructure={({ clinicalName }) => setTappedClinical(clinicalName)}
          />
        </Suspense>
      </ErrorBoundary>

      {/* Shell Transparency Control */}
      <div className="row-between" style={{ gap: '0.65rem', marginBottom: '0.45rem' }}>
        <label htmlFor="muscle-shell-slider" style={{ fontSize: '0.74rem', color: '#94a3b8', fontWeight: 600 }}>
          Muscle Shell Transparency
        </label>
        <input
          id="muscle-shell-slider"
          type="range"
          min={0.08}
          max={0.45}
          step={0.02}
          value={shellOpacity}
          onChange={(e) => setShellOpacity(Number(e.target.value))}
          style={{ flex: 1, maxWidth: 170 }}
        />
        <span className="tabular" style={{ fontSize: '0.74rem', color: '#22f39b', fontWeight: 700 }}>
          {Math.round(shellOpacity * 100)}%
        </span>
      </div>

      {/* Bottom Neon Emerald Muscle Stimulus Rings */}
      <div className="cyber-rings-scroller" role="list" aria-label="Weekly muscle stimulus rings">
        {MUSCLE_RING_ORDER.map(({ key, label, weeklyTarget }) => {
          const sets = weeklySetsPerMuscle[key] ?? 0;
          const pct = Math.min(160, Math.round((sets / weeklyTarget) * 100));
          const ringFill = Math.min(1, pct / 100);
          const radius = 21;
          const circ = 2 * Math.PI * radius;
          const isActive = primarySet.has(key) || secondarySet.has(key);
          const strokeCol = primarySet.has(key)
            ? '#22f39b'
            : secondarySet.has(key)
              ? '#38bdf8'
              : pct >= 70
                ? '#22f39b'
                : '#475569';

          return (
            <button
              key={key}
              type="button"
              role="listitem"
              className={`cyber-ring-item ${selectedRingMuscle === key ? 'selected' : ''}`}
              onClick={() => handleRingClick(key)}
              title={`Tap to isolate ${label} in 3D (${sets} sets/wk)`}
            >
              <div className="cyber-mini-ring">
                <svg viewBox="0 0 52 52" aria-hidden="true">
                  <circle cx="26" cy="26" r={radius} fill="none" stroke="#1e293b" strokeWidth="4.2" />
                  <circle
                    cx="26"
                    cy="26"
                    r={radius}
                    fill="none"
                    stroke={strokeCol}
                    strokeWidth="4.2"
                    strokeLinecap="round"
                    strokeDasharray={circ}
                    strokeDashoffset={circ * (1 - ringFill)}
                  />
                </svg>
                <span className="cyber-ring-pct tabular" style={{ color: isActive ? '#ffffff' : '#cbd5e1' }}>
                  {pct}%
                </span>
              </div>
              <span className="cyber-ring-label">{label}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
