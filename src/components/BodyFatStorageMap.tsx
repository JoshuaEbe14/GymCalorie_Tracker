import React, { useState } from 'react';
import { Flame, ScanLine, ShieldCheck } from 'lucide-react';
import type { BodyFatDistributionRegion, BodyFatStorageAnalysis } from '../domain/nutritionQuality';

interface BodyFatStorageMapProps {
  analysis: BodyFatStorageAnalysis;
  hasUploadedScan: boolean;
  onLoadSampleInBody: () => void;
}

export const BodyFatStorageMap: React.FC<BodyFatStorageMapProps> = ({
  analysis,
  hasUploadedScan,
  onLoadSampleInBody,
}) => {
  const [selectedRegionId, setSelectedRegionId] = useState<BodyFatDistributionRegion['id']>('VISCERAL');

  const getRegion = (id: BodyFatDistributionRegion['id']) =>
    analysis.regions.find((r) => r.id === id) ?? analysis.regions[0];

  const activeRegion = getRegion(selectedRegionId);
  const visceral = getRegion('VISCERAL');
  const trunk = getRegion('TRUNK_SUBQ');
  const lower = getRegion('LOWER_SUBQ');
  const upper = getRegion('UPPER_SUBQ');

  const regionColor = (region: BodyFatDistributionRegion) => {
    if (region.id === 'VISCERAL') {
      return region.status === 'LOW_HEALTHY' ? '#38bdf8' : '#f97316';
    }
    if (region.status === 'ELEVATED') return '#f97316';
    if (region.status === 'MODERATE') return '#f59e0b';
    return '#fbbf24';
  };

  return (
    <section className="cyber-hud-card fat-hud" aria-label="InBody Body Fat Storage Map">
      <div className="cyber-hud-top">
        <div>
          <div className="row-wrap" style={{ gap: '0.45rem' }}>
            <h2 className="cyber-hud-title" style={{ fontSize: '1.22rem' }}>
              Body Fat Storage Map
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

      <div className="grid-2" style={{ alignItems: 'center', gap: '0.9rem' }}>
        {/* Glowing Anatomical Fat Distribution Hologram */}
        <div className="cyber-stage" style={{ margin: 0 }}>
          <span className="reticle tl" aria-hidden="true" />
          <span className="reticle tr" aria-hidden="true" />
          <span className="reticle bl" aria-hidden="true" />
          <span className="reticle br" aria-hidden="true" />

          <svg
            viewBox="0 0 260 350"
            role="img"
            aria-label="Anatomical map showing visceral and subcutaneous fat storage"
            style={{ width: '100%', maxWidth: 215, height: 'auto', display: 'block', margin: '0 auto' }}
          >
            <defs>
              <radialGradient id="visceralCoreGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={regionColor(visceral)} stopOpacity="0.95" />
                <stop offset="65%" stopColor={regionColor(visceral)} stopOpacity="0.45" />
                <stop offset="100%" stopColor={regionColor(visceral)} stopOpacity="0" />
              </radialGradient>
              <linearGradient id="fatSubqAmber" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#fde68a" stopOpacity="0.72" />
                <stop offset="55%" stopColor="#f59e0b" stopOpacity="0.58" />
                <stop offset="100%" stopColor="#ea580c" stopOpacity="0.48" />
              </linearGradient>
              <filter id="fatGlowFilter" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Base Silhouette */}
            <g fill="#101a2c" stroke="#38bdf8" strokeOpacity="0.3" strokeWidth="1.2">
              <ellipse cx="130" cy="34" rx="18" ry="21" />
              <path d="M 118 54 L 114 72 L 146 72 L 142 54 Z" />
              <path d="M 88 80 Q 130 68 172 80 L 165 186 Q 130 202 95 186 Z" />
              <path d="M 86 82 L 66 138 L 53 192 L 65 196 L 81 146 L 94 106 Z" />
              <path d="M 174 82 L 194 138 L 207 192 L 195 196 L 179 146 L 166 106 Z" />
              <path d="M 96 188 L 91 268 L 96 338 L 116 338 L 122 268 L 127 200 Z" />
              <path d="M 164 188 L 169 268 L 164 338 L 144 338 L 138 268 L 133 200 Z" />
            </g>

            {/* UPPER SUBCUTANEOUS DEPOT (Arms & Shoulders) */}
            <g
              style={{ cursor: 'pointer' }}
              onClick={() => setSelectedRegionId('UPPER_SUBQ')}
              opacity={selectedRegionId === 'UPPER_SUBQ' ? 0.95 : 0.45 + upper.intensity * 0.35}
            >
              <path
                d="M 86 84 L 70 138 L 83 142 L 95 104 Z"
                fill="url(#fatSubqAmber)"
                stroke={selectedRegionId === 'UPPER_SUBQ' ? '#fef08a' : '#f59e0b'}
                strokeWidth={selectedRegionId === 'UPPER_SUBQ' ? 1.5 : 0.8}
                filter={selectedRegionId === 'UPPER_SUBQ' ? 'url(#fatGlowFilter)' : undefined}
              />
              <path
                d="M 174 84 L 190 138 L 177 142 L 165 104 Z"
                fill="url(#fatSubqAmber)"
                stroke={selectedRegionId === 'UPPER_SUBQ' ? '#fef08a' : '#f59e0b'}
                strokeWidth={selectedRegionId === 'UPPER_SUBQ' ? 1.5 : 0.8}
                filter={selectedRegionId === 'UPPER_SUBQ' ? 'url(#fatGlowFilter)' : undefined}
              />
            </g>

            {/* SUBCUTANEOUS TRUNK & WAIST DEPOT */}
            <path
              d="M 97 118 Q 130 112 163 118 L 161 182 Q 130 194 99 182 Z"
              fill="url(#fatSubqAmber)"
              stroke={selectedRegionId === 'TRUNK_SUBQ' ? '#fef08a' : '#f59e0b'}
              strokeWidth={selectedRegionId === 'TRUNK_SUBQ' ? 1.8 : 1}
              opacity={selectedRegionId === 'TRUNK_SUBQ' ? 0.92 : 0.42 + trunk.intensity * 0.4}
              filter={selectedRegionId === 'TRUNK_SUBQ' ? 'url(#fatGlowFilter)' : undefined}
              style={{ cursor: 'pointer' }}
              onClick={() => setSelectedRegionId('TRUNK_SUBQ')}
            />

            {/* LOWER BODY SUBCUTANEOUS (Hips, Glutes & Thighs) */}
            <g
              style={{ cursor: 'pointer' }}
              onClick={() => setSelectedRegionId('LOWER_SUBQ')}
              opacity={selectedRegionId === 'LOWER_SUBQ' ? 0.95 : 0.42 + lower.intensity * 0.4}
            >
              <path
                d="M 97 190 C 90 218 91 250 97 270 L 120 270 C 125 246 126 218 124 196 Z"
                fill="url(#fatSubqAmber)"
                stroke={selectedRegionId === 'LOWER_SUBQ' ? '#fef08a' : '#f59e0b'}
                strokeWidth={selectedRegionId === 'LOWER_SUBQ' ? 1.6 : 0.9}
                filter={selectedRegionId === 'LOWER_SUBQ' ? 'url(#fatGlowFilter)' : undefined}
              />
              <path
                d="M 163 190 C 170 218 169 250 163 270 L 140 270 C 135 246 134 218 136 196 Z"
                fill="url(#fatSubqAmber)"
                stroke={selectedRegionId === 'LOWER_SUBQ' ? '#fef08a' : '#f59e0b'}
                strokeWidth={selectedRegionId === 'LOWER_SUBQ' ? 1.6 : 0.9}
                filter={selectedRegionId === 'LOWER_SUBQ' ? 'url(#fatGlowFilter)' : undefined}
              />
            </g>

            {/* VISCERAL FAT CORE (Deep Abdominal Highlight) */}
            <g
              style={{ cursor: 'pointer' }}
              onClick={() => setSelectedRegionId('VISCERAL')}
            >
              <ellipse
                cx="130"
                cy="152"
                rx="22"
                ry="18"
                fill="url(#visceralCoreGlow)"
                filter="url(#fatGlowFilter)"
              />
              <ellipse
                cx="130"
                cy="152"
                rx="13"
                ry="10"
                fill="none"
                stroke={selectedRegionId === 'VISCERAL' ? '#ffffff' : regionColor(visceral)}
                strokeWidth="1.4"
                strokeDasharray="3 2"
              />
              <text
                x="130"
                y="155"
                textAnchor="middle"
                fontSize="8.5"
                fontWeight="800"
                fill="#ffffff"
              >
                VFA {analysis.visceralFatAreaCm2}
              </text>
            </g>
          </svg>
        </div>

        {/* Interactive Depot Breakdown List */}
        <div className="stack" style={{ gap: '0.55rem' }}>
          {analysis.regions.map((region) => {
            const isSel = region.id === selectedRegionId;
            return (
              <button
                key={region.id}
                type="button"
                onClick={() => setSelectedRegionId(region.id)}
                style={{
                  textAlign: 'start',
                  padding: '0.62rem 0.78rem',
                  borderRadius: 12,
                  border: `1px solid ${isSel ? regionColor(region) : 'rgba(148,163,184,0.18)'}`,
                  background: isSel ? 'rgba(245, 158, 11, 0.12)' : 'rgba(15, 23, 42, 0.65)',
                  color: '#f8fafc',
                  cursor: 'pointer',
                }}
              >
                <div className="row-between">
                  <strong style={{ fontSize: '0.84rem' }}>{region.label}</strong>
                  <span className="tabular" style={{ fontSize: '0.82rem', fontWeight: 800, color: regionColor(region) }}>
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

          <div
            style={{
              padding: '0.6rem 0.78rem',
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
        </div>
      </div>
    </section>
  );
};
