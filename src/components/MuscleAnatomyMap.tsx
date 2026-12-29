import React, { Suspense, lazy, useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { MUSCLE_GROUP_ANATOMY } from '../domain/muscleAnatomy';
import type { MuscleGroup, Sex } from '../domain/types';
import { ErrorBoundary } from './ErrorBoundary';
import type { MuscleStructureInfo } from './MuscleHologram3D';
import { MuscleMap2DFallback } from './MuscleMap2DFallback';
import { useHologramPalette } from './sectionTheme';

const LazyMuscleHologram = lazy(() =>
  import('./MuscleHologram3D').then((m) => ({ default: m.MuscleHologram3D }))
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
  // Legend dots and rings take the 3D model's own highlight colours
  const palette = useHologramPalette();
  const [selectedRingMuscle, setSelectedRingMuscle] = useState<MuscleGroup | null>(null);
  /** The exact anatomical muscle last tapped on the 3D model (may belong to no tracked group) */
  const [tappedMuscle, setTappedMuscle] = useState<MuscleStructureInfo | null>(null);
  /** Bumped whenever the selection moves without a tap on the model, so the model drops its tapped muscle */
  const [pickResetKey, setPickResetKey] = useState(0);

  // A newly focused exercise (or session) replaces whatever was being isolated; without this the
  // old ring stays selected and "Show Muscles" appears to do nothing.
  const sourceKey = `${focusTitle ?? ''}|${primaryMuscles.join(',')}|${secondaryMuscles.join(',')}`;
  const [seenSourceKey, setSeenSourceKey] = useState(sourceKey);
  if (seenSourceKey !== sourceKey) {
    setSeenSourceKey(sourceKey);
    setSelectedRingMuscle(null);
    setTappedMuscle(null);
    setPickResetKey((n) => n + 1);
  }

  const activePrimary = useMemo(
    () => (selectedRingMuscle ? [selectedRingMuscle] : primaryMuscles),
    [selectedRingMuscle, primaryMuscles]
  );

  const activeSecondary = useMemo(
    () => (selectedRingMuscle ? [] : secondaryMuscles),
    [selectedRingMuscle, secondaryMuscles]
  );

  // Smooth auto-zoom area: zooms into tapped ring muscle, OR first primary muscle when an exercise is focused
  const zoomFocusArea = useMemo<MuscleGroup | null>(() => {
    if (selectedRingMuscle) return selectedRingMuscle;
    if (onClearFocus && primaryMuscles.length > 0) return primaryMuscles[0];
    return null;
  }, [selectedRingMuscle, onClearFocus, primaryMuscles]);

  const primarySet = new Set<MuscleGroup>(activePrimary);
  const secondarySet = new Set<MuscleGroup>(activeSecondary.filter((m) => !primarySet.has(m)));

  const handleRingClick = (m: MuscleGroup) => {
    setTappedMuscle(null);
    setPickResetKey((n) => n + 1);
    setSelectedRingMuscle((prev) => (prev === m ? null : m));
  };

  const showFullBody = () => {
    setTappedMuscle(null);
    setPickResetKey((n) => n + 1);
    setSelectedRingMuscle(null);
    onClearFocus?.();
  };

  /** Tap on the 3D model: isolate that muscle's group and zoom to it; empty space steps back out. */
  const handleModelTap = (info: MuscleStructureInfo | null) => {
    if (!info) {
      // One step back per tap: first out of the tapped / isolated muscle, then out of the exercise.
      // A tapped muscle outside every training group selects no ring, so check for it as well.
      setTappedMuscle(null);
      if (selectedRingMuscle || tappedMuscle) setSelectedRingMuscle(null);
      else onClearFocus?.();
      return;
    }
    setTappedMuscle(info);
    setSelectedRingMuscle(info.muscleGroup);
  };

  const detailGroup = selectedRingMuscle;
  const detailAnatomy = detailGroup ? MUSCLE_GROUP_ANATOMY[detailGroup] : null;
  const detailRing = detailGroup ? MUSCLE_RING_ORDER.find((r) => r.key === detailGroup) : undefined;
  const detailSets = detailGroup ? weeklySetsPerMuscle[detailGroup] ?? 0 : 0;
  const untrackedTap = tappedMuscle && tappedMuscle.muscleGroup === null ? tappedMuscle : null;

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
                ? `Isolating: ${MUSCLE_GROUP_ANATOMY[selectedRingMuscle].label}`
                : focusTitle ?? 'Session Focus'}
            </span>
          </div>
          <div className="cyber-hud-sub">
            3D ANATOMY VIEW · TIME SINCE TRAINED <span className="cyber-accent tabular">{recoveryCountdown}</span>
          </div>
        </div>

        <div className="row" style={{ gap: '0.85rem', flexShrink: 0 }}>
          <div style={{ textAlign: 'right' }}>
            <div className="cyber-mini-label">BUILDING</div>
            <div className="cyber-stat-num cyber-accent tabular">{buildingCount}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="cyber-mini-label">SORE</div>
            <div className="cyber-stat-num tabular" style={{ color: soreCount > 0 ? '#fbbf24' : 'var(--hud-faint)' }}>
              {soreCount}
            </div>
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.45rem' }}>
        <div className="row-wrap" style={{ gap: '0.6rem', fontSize: '0.73rem', color: 'var(--hud-muted)' }}>
          <span className="row" style={{ gap: '0.3rem' }}>
            <span className="legend-dot" style={{ background: palette.primary, boxShadow: `0 0 8px ${palette.primary}` }} />
            Primary Focus
          </span>
          <span className="row" style={{ gap: '0.3rem' }}>
            <span className="legend-dot" style={{ background: palette.secondary, boxShadow: `0 0 8px ${palette.secondary}` }} />
            Secondary Synergist
          </span>
        </div>

      </div>

      {/* Clickable anatomical muscle model: tap a muscle to isolate its group and zoom in */}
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
                height: 370,
                display: 'grid',
                placeItems: 'center',
                color: 'var(--hud-muted)',
                fontSize: '0.86rem',
              }}
            >
              Loading 3D Muscle Anatomy…
            </div>
          }
        >
          <LazyMuscleHologram
            sex={sex}
            primaryMuscles={activePrimary}
            secondaryMuscles={activeSecondary}
            focusArea={zoomFocusArea}
            heightPx={370}
            onZoomOut={showFullBody}
            onSelectStructure={handleModelTap}
            pickResetKey={pickResetKey}
          />
        </Suspense>
      </ErrorBoundary>

      {/* What was tapped: the muscles inside the isolated group and how to train them */}
      {(detailAnatomy || untrackedTap) && (
        <div className="muscle-detail-panel" aria-live="polite">
          {detailAnatomy && detailGroup ? (
            <>
              <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.4rem' }}>
                <div style={{ minWidth: 0 }}>
                  <div className="cyber-mini-label">TARGETED MUSCLE GROUP</div>
                  <div className="muscle-detail-title">{detailAnatomy.label}</div>
                </div>
                {detailRing && (
                  <span className="cyber-pill tabular">
                    {detailSets} / {detailRing.weeklyTarget} sets this week
                  </span>
                )}
              </div>
              {tappedMuscle && tappedMuscle.muscleGroup === detailGroup && (
                <div className="muscle-detail-tapped">
                  You tapped <strong>{tappedMuscle.clinicalName}</strong>
                </div>
              )}
              <div className="muscle-chip-row" role="list" aria-label={`Muscles in ${detailAnatomy.label}`}>
                {detailAnatomy.muscles.map((name) => (
                  <span key={name} role="listitem" className="muscle-chip">
                    {name}
                  </span>
                ))}
              </div>
              <div className="muscle-detail-note">{detailAnatomy.action}</div>
              <div className="muscle-detail-note">
                <span style={{ color: 'var(--hud-muted)' }}>Trained by:</span> {detailAnatomy.trainedBy}
              </div>
            </>
          ) : (
            untrackedTap && (
              <>
                <div className="cyber-mini-label">SUPPORTING MUSCLE</div>
                <div className="muscle-detail-title">{untrackedTap.clinicalName}</div>
                <div className="muscle-detail-note">
                  A stabiliser that works alongside the main movers. It is not tracked as its own training
                  target, so it has no weekly set goal.
                </div>
              </>
            )
          )}
        </div>
      )}

      {/* Weekly muscle stimulus rings */}
      <div className="cyber-rings-scroller" role="list" aria-label="Weekly muscle stimulus rings">
        {MUSCLE_RING_ORDER.map(({ key, label, weeklyTarget }) => {
          const sets = weeklySetsPerMuscle[key] ?? 0;
          const pct = Math.min(160, Math.round((sets / weeklyTarget) * 100));
          const ringFill = Math.min(1, pct / 100);
          const radius = 21;
          const circ = 2 * Math.PI * radius;
          const isActive = primarySet.has(key) || secondarySet.has(key);
          const strokeCol = primarySet.has(key)
            ? palette.primary
            : secondarySet.has(key)
              ? palette.secondary
              : pct >= 70
                ? palette.primary
                : 'var(--hud-faint)';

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
                  <circle cx="26" cy="26" r={radius} fill="none" style={{ stroke: 'var(--hud-track)' }} strokeWidth="4.2" />
                  <circle
                    cx="26"
                    cy="26"
                    r={radius}
                    fill="none"
                    style={{ stroke: strokeCol }}
                    strokeWidth="4.2"
                    strokeLinecap="round"
                    strokeDasharray={circ}
                    strokeDashoffset={circ * (1 - ringFill)}
                  />
                </svg>
                <span className="cyber-ring-pct tabular" style={{ color: isActive ? 'var(--hud-text)' : 'var(--hud-text-soft)' }}>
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
