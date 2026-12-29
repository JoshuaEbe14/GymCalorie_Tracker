import React, { Suspense, lazy, useState } from 'react';
import { Flame, ScanLine, ShieldCheck } from 'lucide-react';
import type { BodyFatDistributionRegion, BodyFatStorageAnalysis } from '../domain/nutritionQuality';
import type { Sex } from '../domain/types';
import { ErrorBoundary } from './ErrorBoundary';
import { MuscleMap2DFallback } from './MuscleMap2DFallback';

const LazyAnatomy3D = lazy(() =>
  import('./ClinicalAnatomy3D').then((m) => ({ default: m.ClinicalAnatomy3D }))
);

interface BodyFatStorageMapProps {
  sex?: Sex;
  analysis: BodyFatStorageAnalysis;
  hasUploadedScan: boolean;
  onLoadSampleInBody: () => void;
}

export const BodyFatStorageMap: React.FC<BodyFatStorageMapProps> = ({
  sex = 'MALE',
  analysis,
  hasUploadedScan,
  onLoadSampleInBody,
}) => {
  // Starts at null (Full Body view) — tapping a fat depot card smoothly zooms into that area; tapping again zooms out!
  const [selectedRegionId, setSelectedRegionId] = useState<BodyFatDistributionRegion['id'] | null>(null);

  const activeRegion =
    analysis.regions.find((r) => r.id === selectedRegionId) ?? analysis.regions[0];

  const regionColor = (region: BodyFatDistributionRegion) => {
    if (region.id === 'VISCERAL') {
      return region.status === 'LOW_HEALTHY' ? '#38bdf8' : '#f97316';
    }
    if (region.status === 'ELEVATED') return '#f97316';
    if (region.status === 'MODERATE') return '#f59e0b';
    return '#fbbf24';
  };

  return (
    <section className="cyber-hud-card fat-hud" aria-label="3D Body Fat Anatomy View">
      <div className="cyber-hud-top" style={{ flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0, flex: '1 1 200px' }}>
          <div className="row-wrap" style={{ gap: '0.45rem' }}>
            <h2 className="cyber-hud-title" style={{ fontSize: '1.22rem' }}>
              3D Body Fat &amp; Visceral Map
            </h2>
            <span
              className="cyber-pill"
              style={{
                background: 'rgba(245, 158, 11, 0.14)',
                color: '#fbbf24',
                borderColor: 'rgba(245, 158, 11, 0.35)',
              }}
            >
              <Flame size={11} aria-hidden="true" />
              {analysis.sourceLabel}
            </span>
          </div>
          <div className="cyber-hud-sub">
            TOTAL FAT: <span className="cyber-amber tabular">{analysis.totalFatMassKg} KG ({analysis.bodyFatPct}%)</span> · VFA{' '}
            <span className="cyber-green tabular">{analysis.visceralFatAreaCm2} CM²</span>
          </div>
        </div>

        {!hasUploadedScan && (
          <button type="button" className="cyber-toggle-btn active" onClick={onLoadSampleInBody}>
            <ScanLine size={12} aria-hidden="true" /> Use InBody 770
          </button>
        )}
      </div>

      {/* Lazy-Loaded 3D Hologram Body + Highlighted Visceral & Subcutaneous Fat Regions */}
      <ErrorBoundary
        fallback={
          <MuscleMap2DFallback
            sex={sex}
            primaryMuscles={selectedRegionId === 'LOWER_SUBQ' ? ['GLUTES', 'QUADS'] : selectedRegionId === 'UPPER_SUBQ' ? ['BICEPS', 'TRICEPS'] : ['ABS', 'CHEST']}
            secondaryMuscles={[]}
          />
        }
      >
        <Suspense
          fallback={
            <div
              className="cyber-stage"
              style={{
                height: 365,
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
            mode="FAT"
            sex={sex}
            selectedFatRegion={selectedRegionId}
            focusArea={selectedRegionId}
            visceralFatAreaCm2={analysis.visceralFatAreaCm2}
            shellOpacity={0.32}
            heightPx={365}
            onZoomOut={() => setSelectedRegionId(null)}
          />
        </Suspense>
      </ErrorBoundary>

      {/* Interactive Anatomical Fat Depot Cards (Tap to Zoom In / Tap Again to Zoom Out) */}
      <div className="grid-2" style={{ gap: '0.55rem' }}>
        {analysis.regions.map((region) => {
          const isSel = region.id === selectedRegionId;
          return (
            <button
              key={region.id}
              type="button"
              onClick={() =>
                setSelectedRegionId((prev) => (prev === region.id ? null : region.id))
              }
              style={{
                textAlign: 'start',
                padding: '0.62rem 0.78rem',
                borderRadius: 12,
                border: `1px solid ${isSel ? regionColor(region) : 'rgba(148,163,184,0.18)'}`,
                background: isSel ? 'rgba(245, 158, 11, 0.13)' : 'rgba(15, 23, 42, 0.65)',
                color: '#f8fafc',
                cursor: 'pointer',
              }}
            >
              <div className="row-between" style={{ gap: '0.4rem' }}>
                <strong style={{ fontSize: '0.82rem' }}>{region.label}</strong>
                <span className="tabular" style={{ fontSize: '0.8rem', fontWeight: 800, color: regionColor(region), whiteSpace: 'nowrap' }}>
                  {region.kg} kg ({region.pctOfTotalFat}%)
                </span>
              </div>
              <div className="macro-bar-track" style={{ marginTop: '0.35rem', background: '#1e293b', height: 6 }}>
                <div
                  className="macro-bar-fill"
                  style={{
                    width: `${Math.min(100, Math.max(10, region.pctOfTotalFat))}%`,
                    background: regionColor(region),
                  }}
                />
              </div>
            </button>
          );
        })}
      </div>

      <div
        style={{
          marginTop: '0.65rem',
          padding: '0.62rem 0.78rem',
          borderRadius: 12,
          background: 'rgba(34, 243, 155, 0.08)',
          border: '1px solid rgba(34, 243, 155, 0.22)',
          fontSize: '0.78rem',
          color: '#cbd5e1',
        }}
      >
        <div className="row" style={{ gap: '0.35rem', color: '#22f39b', fontWeight: 700, marginBottom: '0.2rem' }}>
          <ShieldCheck size={13} aria-hidden="true" />
          {activeRegion.label}
        </div>
        {activeRegion.description}
      </div>
    </section>
  );
};
