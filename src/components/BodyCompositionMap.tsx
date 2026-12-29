import React, { Suspense, lazy, useState } from 'react';
import { ArrowDown, ArrowUp, BicepsFlexed, Check, CircleDashed, Flame, ScanLine, ShieldCheck } from 'lucide-react';
import {
  BODY_SEGMENT_ANATOMY,
  type BodySegmentId,
  type LeanStatus,
  type MuscleDistributionAnalysis,
  type SegmentLeanRegion,
} from '../domain/bodyComposition';
import { muscleGroupLabel } from '../domain/muscleAnatomy';
import type { BodyFatDistributionRegion, BodyFatStorageAnalysis } from '../domain/nutritionQuality';
import type { MuscleGroup, Sex } from '../domain/types';
import { ErrorBoundary } from './ErrorBoundary';
import type { MuscleStructureInfo } from './MuscleHologram3D';
import { MuscleMap2DFallback } from './MuscleMap2DFallback';
import type { FatLayer, SegmentTint } from './muscleHologramEngine';
import { hexNumber, useHologramPalette, type HologramPalette } from './sectionTheme';

const LazyMuscleHologram = lazy(() =>
  import('./MuscleHologram3D').then((m) => ({ default: m.MuscleHologram3D }))
);

type FatRegionId = BodyFatDistributionRegion['id'];
type CompositionView = 'MUSCLE' | 'FAT';

interface BodyCompositionMapProps {
  sex?: Sex;
  muscle: MuscleDistributionAnalysis;
  fat: BodyFatStorageAnalysis;
  /** Planned weekly sets per training group, to show how much work each segment is getting */
  weeklySetsPerMuscle: Record<MuscleGroup, number>;
  hasUploadedScan: boolean;
  onLoadSampleInBody: () => void;
}

const STAGE_HEIGHT = 365;

/** Lean-mass status is always shown as colour + icon + label, never colour alone. */
const LEAN_STATUS: Record<LeanStatus, { label: string; Icon: typeof Check }> = {
  BELOW: { label: 'Below range', Icon: ArrowDown },
  IN_RANGE: { label: 'In range', Icon: Check },
  ABOVE: { label: 'Above range', Icon: ArrowUp },
  ESTIMATED: { label: 'Estimated', Icon: CircleDashed },
};
const RATED_STATUSES: LeanStatus[] = ['BELOW', 'IN_RANGE', 'ABOVE'];

/** Not measured by a scan means not rated, so an estimate takes the plain "in range" colour. */
function leanStatusColor(status: LeanStatus, palette: HologramPalette): string {
  return status === 'BELOW' ? palette.below : status === 'ABOVE' ? palette.above : palette.inRange;
}

const formatKg = (kg: number) => (kg >= 10 ? kg.toFixed(1) : kg.toFixed(2));

function formatScanDate(iso: string): string {
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function fatRegionColor(region: BodyFatDistributionRegion, palette: HologramPalette): string {
  if (region.id === 'VISCERAL') return region.status === 'LOW_HEALTHY' ? palette.above : '#f97316';
  if (region.status === 'ELEVATED') return '#f97316';
  if (region.status === 'MODERATE') return '#f59e0b';
  return '#fbbf24';
}

/** Which fat depot lies over a tapped muscle. */
function fatRegionForSegment(segment: BodySegmentId): FatRegionId {
  const region = BODY_SEGMENT_ANATOMY[segment].region;
  return region === 'ARM' ? 'UPPER_SUBQ' : region === 'LEG' ? 'LOWER_SUBQ' : 'TRUNK_SUBQ';
}

const FAT_FALLBACK_MUSCLES: Record<FatRegionId, MuscleGroup[]> = {
  VISCERAL: ['ABS'],
  TRUNK_SUBQ: ['ABS', 'CHEST', 'BACK'],
  LOWER_SUBQ: ['GLUTES', 'QUADS', 'HAMSTRINGS'],
  UPPER_SUBQ: ['BICEPS', 'TRICEPS', 'FRONT_DELTS', 'SIDE_DELTS', 'REAR_DELTS'],
};

const StatusChip: React.FC<{ status: LeanStatus }> = ({ status }) => {
  const { label, Icon } = LEAN_STATUS[status];
  const color = leanStatusColor(status, useHologramPalette());
  return (
    <span className="status-chip">
      <Icon size={11} strokeWidth={3} color={color} aria-hidden="true" />
      {label}
    </span>
  );
};

/**
 * Where a segment sits against its typical band, on the same scale the InBody sheet prints:
 * the band takes the middle third, 100 % (ideal) is ticked, and the dot is the user's value.
 */
const LeanMeter: React.FC<{ region: SegmentLeanRegion }> = ({ region }) => {
  const palette = useHologramPalette();
  const span = region.rangeHighPct - region.rangeLowPct;
  const min = region.rangeLowPct - span;
  const max = region.rangeHighPct + span;
  const at = (pct: number) => `${Math.min(100, Math.max(0, ((pct - min) / (max - min)) * 100))}%`;
  return (
    <div className="lean-meter" aria-hidden="true">
      <div className="lean-meter-track" />
      {region.measured && (
        <div className="lean-meter-band" style={{ left: at(region.rangeLowPct), width: `${(span / (max - min)) * 100}%` }} />
      )}
      <div className="lean-meter-ideal" style={{ left: at(100) }} />
      <div
        className="lean-meter-marker"
        style={{ left: at(region.pctOfIdeal), background: leanStatusColor(region.status, palette) }}
      />
    </div>
  );
};

/**
 * Diary body-composition map: the tappable 3D anatomy model coloured by where the user's muscle
 * sits (segmental lean mass per arm, trunk and leg from their InBody / DEXA scan, or an estimate
 * from their height, weight, sex and body-fat %), with a Fat view of the fat depots on the same
 * model. Tapping the model or a card zooms into that area.
 */
export const BodyCompositionMap: React.FC<BodyCompositionMapProps> = ({
  sex = 'MALE',
  muscle,
  fat,
  weeklySetsPerMuscle,
  hasUploadedScan,
  onLoadSampleInBody,
}) => {
  const palette = useHologramPalette();
  const [view, setView] = useState<CompositionView>('MUSCLE');
  const [segmentId, setSegmentId] = useState<BodySegmentId | null>(null);
  const [fatRegionId, setFatRegionId] = useState<FatRegionId | null>(null);
  const [tapped, setTapped] = useState<MuscleStructureInfo | null>(null);

  const segment = muscle.regions.find((r) => r.id === segmentId) ?? null;
  const fatRegion = fat.regions.find((r) => r.id === fatRegionId) ?? null;
  const visceral = fat.regions.find((r) => r.id === 'VISCERAL');

  const switchView = (next: CompositionView) => {
    if (next === view) return;
    setView(next);
    setSegmentId(null);
    setFatRegionId(null);
    setTapped(null);
  };

  const clearSelection = () => {
    setSegmentId(null);
    setFatRegionId(null);
    setTapped(null);
  };

  const handleModelTap = (info: MuscleStructureInfo | null) => {
    if (!info) {
      clearSelection();
      return;
    }
    setTapped(info);
    if (view === 'MUSCLE') setSegmentId(info.segment);
    else setFatRegionId(fatRegionForSegment(info.segment));
  };

  // -- what the 3D model shows -------------------------------------------------------------------

  // Muscle view: every segment glows in its status colour, brighter the more lean mass it carries
  // against its band; selecting one isolates it.
  const segmentTints: Partial<Record<BodySegmentId, SegmentTint>> = {};
  if (view === 'MUSCLE') {
    for (const r of muscle.regions) {
      // Dimmest at the bottom of the typical band, fully lit at the top of it; estimates sit mid-way
      const fill = r.measured
        ? Math.min(1, Math.max(0, (r.pctOfIdeal - r.rangeLowPct) / (r.rangeHighPct - r.rangeLowPct)))
        : 0.5;
      const color = hexNumber(leanStatusColor(r.status, palette));
      segmentTints[r.id] =
        segmentId === null
          ? { color, amount: 0.3 + 0.5 * fill, glow: 0.4 }
          : segmentId === r.id
            ? { color, amount: 1, glow: 1 }
            : { color, amount: 0.16, glow: 0 };
    }
  }

  // Fat view: muscles stay dark; fat shows as a layer on the skin plus the visceral mass inside
  let fatLayer: FatLayer | null = null;
  if (view === 'FAT') {
    const depot = (id: Exclude<FatRegionId, 'VISCERAL'>) => {
      const r = fat.regions.find((x) => x.id === id);
      const base = 0.42 + 0.58 * (r?.intensity ?? 0.4);
      const amount = fatRegionId === null ? base : fatRegionId === id ? Math.min(1, base + 0.2) : base * 0.28;
      return { color: hexNumber(r ? fatRegionColor(r, palette) : '#fbbf24'), amount };
    };
    fatLayer = {
      depots: { TRUNK_SUBQ: depot('TRUNK_SUBQ'), LOWER_SUBQ: depot('LOWER_SUBQ'), UPPER_SUBQ: depot('UPPER_SUBQ') },
      visceral: {
        color: hexNumber(visceral ? fatRegionColor(visceral, palette) : palette.above),
        amount: fatRegionId === null ? 0.6 : fatRegionId === 'VISCERAL' ? 1 : 0.18,
        // The scan reports visceral fat as an area, so its width grows with the square root
        scale: Math.sqrt(Math.max(10, fat.visceralFatAreaCm2) / 60),
      },
    };
  }

  const fallbackMuscles: MuscleGroup[] =
    view === 'MUSCLE'
      ? segmentId
        ? BODY_SEGMENT_ANATOMY[segmentId].trainedBy
        : []
      : FAT_FALLBACK_MUSCLES[fatRegionId ?? 'TRUNK_SUBQ'];
  // The flat map lights those muscles in the colour the 3D model gives that area (the segment's
  // status, or the fat depot), not in the theme's plain muscle colour
  const fallbackFatRegion = fat.regions.find((r) => r.id === (fatRegionId ?? 'TRUNK_SUBQ'));
  const fallbackColor =
    view === 'MUSCLE'
      ? segment
        ? leanStatusColor(segment.status, palette)
        : undefined
      : fallbackFatRegion
        ? fatRegionColor(fallbackFatRegion, palette)
        : '#fbbf24';

  // -- selected segment details --------------------------------------------------------------------

  const segmentAnatomy = segment ? BODY_SEGMENT_ANATOMY[segment.id] : null;
  // Left-right comparison only means something when the scan measured both sides
  const mirror =
    segment?.measured && segmentAnatomy?.mirror
      ? muscle.regions.find((r) => r.id === segmentAnatomy.mirror && r.measured) ?? null
      : null;
  const mirrorGap = segment && mirror ? Number((segment.pctOfIdeal - mirror.pctOfIdeal).toFixed(1)) : 0;
  const plannedSets = segmentAnatomy
    ? segmentAnatomy.trainedBy
        .map((group) => ({ group, sets: weeklySetsPerMuscle[group] ?? 0 }))
        .filter((entry) => entry.sets > 0)
    : [];
  const plannedTotal = plannedSets.reduce((sum, entry) => sum + entry.sets, 0);

  const sourcePill =
    muscle.basis === 'SCAN_ESTIMATED'
      ? `${muscle.sourceLabel} · segments estimated`
      : muscle.basis === 'SCAN_SEGMENTAL'
        ? `${muscle.sourceLabel} · ${formatScanDate(muscle.scanDate)}`
        : muscle.sourceLabel;
  const isFat = view === 'FAT';
  const anyMeasured = muscle.regions.some((r) => r.measured);
  const anyEstimated = muscle.regions.some((r) => !r.measured);

  return (
    <section className={`cyber-hud-card ${isFat ? 'fat-hud' : ''}`} aria-label="3D body composition map">
      <div className="cyber-hud-top" style={{ flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0, flex: '1 1 200px' }}>
          <div className="row-wrap" style={{ gap: '0.45rem' }}>
            <h2 className="cyber-hud-title" style={{ fontSize: '1.22rem' }}>
              3D Body Composition Map
            </h2>
            <span
              className="cyber-pill"
              style={
                isFat
                  ? { background: 'rgba(245, 158, 11, 0.14)', color: '#fbbf24', borderColor: 'rgba(245, 158, 11, 0.35)' }
                  : undefined
              }
            >
              {isFat ? <Flame size={11} aria-hidden="true" /> : <BicepsFlexed size={11} aria-hidden="true" />}
              {sourcePill}
            </span>
          </div>
          {isFat ? (
            <div className="cyber-hud-sub">
              TOTAL FAT:{' '}
              <span className="cyber-amber tabular">
                {fat.totalFatMassKg} KG ({fat.bodyFatPct}%)
              </span>{' '}
              · VFA <span className="cyber-accent tabular">{fat.visceralFatAreaCm2} CM²</span>
            </div>
          ) : (
            <div className="cyber-hud-sub">
              SKELETAL MUSCLE:{' '}
              <span className="cyber-accent tabular">
                {muscle.skeletalMuscleMeasured ? '' : '≈ '}
                {muscle.skeletalMuscleKg} KG
              </span>{' '}
              · LEAN MASS <span className="cyber-accent tabular">{muscle.leanBodyMassKg} KG</span>
            </div>
          )}
        </div>

        {!hasUploadedScan && (
          <button type="button" className="cyber-toggle-btn active" onClick={onLoadSampleInBody}>
            <ScanLine size={12} aria-hidden="true" /> Use InBody 770
          </button>
        )}
      </div>

      <div className="row-wrap" role="group" aria-label="Show muscle or fat" style={{ gap: '0.3rem', marginBottom: '0.5rem' }}>
        <button
          type="button"
          className={`cyber-toggle-btn ${!isFat ? 'active' : ''}`}
          aria-pressed={!isFat}
          onClick={() => switchView('MUSCLE')}
        >
          <BicepsFlexed size={12} aria-hidden="true" /> Muscle
        </button>
        <button
          type="button"
          className={`cyber-toggle-btn ${isFat ? 'active fat' : ''}`}
          aria-pressed={isFat}
          onClick={() => switchView('FAT')}
        >
          <Flame size={12} aria-hidden="true" /> Fat
        </button>
      </div>

      <ErrorBoundary
        fallback={
          <MuscleMap2DFallback sex={sex} primaryMuscles={fallbackMuscles} secondaryMuscles={[]} primaryColor={fallbackColor} />
        }
      >
        <Suspense
          fallback={
            <div
              className="cyber-stage"
              style={{ height: STAGE_HEIGHT, display: 'grid', placeItems: 'center', color: 'var(--hud-muted)', fontSize: '0.86rem' }}
            >
              Loading 3D Anatomy View…
            </div>
          }
        >
          <LazyMuscleHologram
            sex={sex}
            primaryMuscles={fallbackMuscles}
            fallbackColor={fallbackColor}
            segmentTints={segmentTints}
            fatLayer={fatLayer}
            focusZone={isFat ? fatRegionId : segmentId}
            focusZoneLabel={isFat ? fatRegion?.label : segment?.label}
            idleLabel={isFat ? 'Where your fat is stored' : 'Where your muscle sits'}
            idleHint={isFat ? 'Tap the body or a card to zoom in' : 'Tap an arm, the trunk or a leg'}
            heightPx={STAGE_HEIGHT}
            onSelectStructure={handleModelTap}
            onZoomOut={clearSelection}
          />
        </Suspense>
      </ErrorBoundary>

      {isFat ? (
        <>
          <div className="composition-legend">
            <span className="status-chip">
              <span className="legend-dot" style={{ background: '#fbbf24' }} /> Under the skin (subcutaneous)
            </span>
            <span className="status-chip">
              <span className="legend-dot" style={{ background: visceral ? fatRegionColor(visceral, palette) : palette.above }} /> Around
              the organs (visceral)
            </span>
          </div>

          <div className="segment-grid">
            {fat.regions.map((region) => {
              const selected = region.id === fatRegionId;
              const color = fatRegionColor(region, palette);
              return (
                <button
                  key={region.id}
                  type="button"
                  className={`segment-card ${selected ? 'selected' : ''}`}
                  aria-pressed={selected}
                  style={selected ? { borderColor: color, background: 'rgba(245, 158, 11, 0.13)' } : undefined}
                  onClick={() => {
                    setTapped(null);
                    setFatRegionId((prev) => (prev === region.id ? null : region.id));
                  }}
                >
                  <span className="segment-card-label start">
                    <span className="legend-dot" style={{ background: color, flexShrink: 0 }} />
                    <span>{region.label}</span>
                  </span>
                  <span className="segment-card-value tabular">
                    <span>{region.kg} kg</span>
                    <small>{region.pctOfTotalFat}% of fat</small>
                  </span>
                  <span className="macro-bar-track" style={{ background: 'var(--hud-track)', height: 4, display: 'block' }}>
                    <span
                      className="macro-bar-fill"
                      style={{
                        display: 'block',
                        width: `${Math.min(100, Math.max(6, region.pctOfTotalFat))}%`,
                        background: color,
                      }}
                    />
                  </span>
                </button>
              );
            })}
          </div>

          <div className="composition-note fat">
            <div className="composition-note-title">
              <ShieldCheck size={13} aria-hidden="true" />
              {fatRegion ? fatRegion.label : 'Fat storage overview'}
            </div>
            {fatRegion ? fatRegion.description : fat.insight}
          </div>
        </>
      ) : (
        <>
          <div className="composition-legend">
            {anyMeasured ? (
              <>
                {RATED_STATUSES.map((status) => (
                  <StatusChip key={status} status={status} />
                ))}
                {anyEstimated && <StatusChip status="ESTIMATED" />}
                <span className="status-chip" style={{ color: 'var(--hud-muted)' }}>
                  Brighter = more muscle
                </span>
              </>
            ) : (
              <>
                <StatusChip status="ESTIMATED" />
                <span className="status-chip" style={{ color: 'var(--hud-muted)', whiteSpace: 'normal' }}>
                  Add a scan to rate each segment against its typical range
                </span>
              </>
            )}
          </div>

          <div className="segment-grid">
            {muscle.regions.map((region) => {
              const selected = region.id === segmentId;
              return (
                <button
                  key={region.id}
                  type="button"
                  className={`segment-card ${selected ? 'selected' : ''} ${region.id === 'TRUNK' ? 'wide' : ''}`}
                  aria-pressed={selected}
                  style={selected ? { borderColor: leanStatusColor(region.status, palette) } : undefined}
                  onClick={() => {
                    setTapped(null);
                    setSegmentId((prev) => (prev === region.id ? null : region.id));
                  }}
                >
                  <span className="segment-card-label">
                    {region.label}
                    <StatusChip status={region.status} />
                  </span>
                  <span className="segment-card-value tabular">
                    <span>
                      {region.leanKgMeasured ? '' : '≈ '}
                      {formatKg(region.leanKg)} kg
                    </span>
                    <small>{region.pctOfIdeal}% of ideal</small>
                  </span>
                  <LeanMeter region={region} />
                </button>
              );
            })}
          </div>

          {segment && segmentAnatomy ? (
            <div className="muscle-detail-panel" style={{ marginTop: '0.65rem', marginBottom: 0 }}>
              <div className="row-between" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
                <span className="muscle-detail-title">{segment.label}</span>
                <StatusChip status={segment.status} />
              </div>
              <div className="muscle-detail-note tabular">
                <strong style={{ color: 'var(--hud-text)' }}>
                  {segment.leanKgMeasured ? '' : '≈ '}
                  {formatKg(segment.leanKg)} kg
                </strong>{' '}
                lean mass · {segment.pctOfIdeal}% of the ideal for your height · {segment.shareOfLeanPct}% of the lean
                mass in your limbs and trunk
              </div>
              {tapped && tapped.segment === segment.id && (
                <div className="muscle-detail-tapped">
                  You tapped <strong>{tapped.clinicalName}</strong>
                </div>
              )}
              <div className="muscle-chip-row">
                {segmentAnatomy.muscles.map((name) => (
                  <span key={name} className="muscle-chip">
                    {name}
                  </span>
                ))}
              </div>
              <div className="muscle-detail-note">{segment.description}</div>
              {mirror && (
                <div className="muscle-detail-note tabular">
                  <strong style={{ color: 'var(--hud-text)' }}>{mirror.label}:</strong> {mirror.leanKgMeasured ? '' : '≈ '}
                  {formatKg(mirror.leanKg)} kg (
                  {mirror.pctOfIdeal}%).{' '}
                  {Math.abs(mirrorGap) < 5
                    ? `The two sides are balanced (${Math.abs(mirrorGap)} points apart).`
                    : mirrorGap < 0
                      ? `This side is ${Math.abs(mirrorGap)} points behind — start single-side work here.`
                      : `This side is ${mirrorGap} points ahead — start single-side work on the other one.`}
                </div>
              )}
              <div className="muscle-detail-note tabular">
                <strong style={{ color: 'var(--hud-text)' }}>Your training plan:</strong>{' '}
                {plannedTotal > 0
                  ? `${plannedTotal} sets a week load this segment (${plannedSets
                      .map((entry) => `${muscleGroupLabel(entry.group)} ${entry.sets}`)
                      .join(' · ')}).`
                  : 'no weekly sets load this segment directly yet.'}
              </div>
            </div>
          ) : (
            <div className="composition-note">
              <div className="composition-note-title">
                <ShieldCheck size={13} aria-hidden="true" />
                Where your muscle sits
              </div>
              {muscle.insight}
              <div style={{ marginTop: '0.3rem', color: 'var(--hud-muted)' }}>
                Lean mass is muscle plus the water it holds (and, in the trunk, organs), which is why the trunk reads
                highest.
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
};
