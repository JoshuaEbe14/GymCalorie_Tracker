import React, { useMemo, useState } from 'react';
import { Eye, Sparkles } from 'lucide-react';
import type { MuscleGroup } from '../domain/types';

interface MuscleAnatomyMapProps {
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
  primaryMuscles,
  secondaryMuscles,
  weeklySetsPerMuscle,
  focusTitle,
  buildingCount = 8,
  soreCount = 0,
  recoveryCountdown = '36:15:00',
  onClearFocus,
}) => {
  const autoView: 'FRONT' | 'BACK' = useMemo(() => {
    const backHits = primaryMuscles.filter((m) => BACK_ONLY_MUSCLES.includes(m)).length;
    const frontHits = primaryMuscles.length - backHits;
    return backHits > frontHits ? 'BACK' : 'FRONT';
  }, [primaryMuscles]);

  const [manualView, setManualView] = useState<'FRONT' | 'BACK' | null>(null);
  const [selectedRingMuscle, setSelectedRingMuscle] = useState<MuscleGroup | null>(null);

  const activeView = manualView ?? autoView;

  const primarySet = useMemo(() => {
    if (selectedRingMuscle) return new Set<MuscleGroup>([selectedRingMuscle]);
    return new Set<MuscleGroup>(primaryMuscles);
  }, [primaryMuscles, selectedRingMuscle]);

  const secondarySet = useMemo(() => {
    if (selectedRingMuscle) return new Set<MuscleGroup>();
    return new Set<MuscleGroup>(secondaryMuscles.filter((m) => !primarySet.has(m)));
  }, [secondaryMuscles, primarySet, selectedRingMuscle]);

  const getMuscleStyle = (muscle: MuscleGroup) => {
    if (primarySet.has(muscle)) {
      return {
        fill: 'url(#neonPrimaryGrad)',
        stroke: '#7dffcc',
        strokeWidth: 1.35,
        filter: 'url(#neonEmeraldGlow)',
        opacity: 0.98,
      };
    }
    if (secondarySet.has(muscle)) {
      return {
        fill: 'url(#neonSecondaryGrad)',
        stroke: '#7dd3fc',
        strokeWidth: 1.05,
        filter: 'url(#neonCyanGlow)',
        opacity: 0.85,
      };
    }
    return {
      fill: '#131d2f',
      stroke: '#253752',
      strokeWidth: 0.85,
      filter: undefined,
      opacity: 0.92,
    };
  };

  const handleRingClick = (m: MuscleGroup) => {
    if (selectedRingMuscle === m) {
      setSelectedRingMuscle(null);
      setManualView(null);
    } else {
      setSelectedRingMuscle(m);
      setManualView(BACK_ONLY_MUSCLES.includes(m) ? 'BACK' : 'FRONT');
    }
  };

  return (
    <section className="cyber-hud-card" aria-label="Targeted Muscle Anatomy HUD">
      {/* Top HUD Header Bar */}
      <div className="cyber-hud-top" style={{ flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0, flex: '1 1 180px' }}>
          <div className="row-wrap" style={{ gap: '0.4rem' }}>
            <h2 className="cyber-hud-title">Muscles</h2>
            <span className="cyber-pill" style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              <Sparkles size={11} aria-hidden="true" />
              {selectedRingMuscle
                ? `Inspecting: ${selectedRingMuscle.replace(/_/g, ' ')}`
                : focusTitle ?? 'Session Target'}
            </span>
          </div>
          <div className="cyber-hud-sub">
            ACTIVE HYPERTROPHY WINDOW · <span className="cyber-green tabular">{recoveryCountdown}</span>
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

      {/* Controls Bar: Front / Back toggle + legend */}
      <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.35rem' }}>
        <div className="row-wrap" style={{ gap: '0.6rem', fontSize: '0.73rem', color: '#94a3b8' }}>
          <span className="row" style={{ gap: '0.3rem' }}>
            <span className="legend-dot" style={{ background: '#22f39b', boxShadow: '0 0 8px #22f39b' }} />
            Primary Focus
          </span>
          <span className="row" style={{ gap: '0.3rem' }}>
            <span className="legend-dot" style={{ background: '#38bdf8', boxShadow: '0 0 8px #38bdf8' }} />
            Secondary Synergist
          </span>
        </div>

        <div className="row" style={{ gap: '0.35rem' }}>
          {(selectedRingMuscle || onClearFocus) && (
            <button
              type="button"
              className="cyber-toggle-btn"
              onClick={() => {
                setSelectedRingMuscle(null);
                setManualView(null);
                onClearFocus?.();
              }}
            >
              Show All
            </button>
          )}
          <button
            type="button"
            className={`cyber-toggle-btn ${activeView === 'FRONT' ? 'active' : ''}`}
            onClick={() => setManualView('FRONT')}
          >
            <Eye size={12} aria-hidden="true" /> Front
          </button>
          <button
            type="button"
            className={`cyber-toggle-btn ${activeView === 'BACK' ? 'active' : ''}`}
            onClick={() => setManualView('BACK')}
          >
            Back
          </button>
        </div>
      </div>

      {/* Reticle-Framed Holographic Anatomical Model */}
      <div className="cyber-stage">
        <span className="reticle tl" aria-hidden="true" />
        <span className="reticle tr" aria-hidden="true" />
        <span className="reticle bl" aria-hidden="true" />
        <span className="reticle br" aria-hidden="true" />

        <svg
          viewBox="0 0 280 390"
          role="img"
          aria-label={`${activeView === 'FRONT' ? 'Front' : 'Back'} anatomical muscle focus diagram`}
          style={{ width: '100%', maxWidth: 268, height: 'auto', display: 'block', margin: '0 auto' }}
        >
          <defs>
            <linearGradient id="neonPrimaryGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#6ee7b7" />
              <stop offset="45%" stopColor="#22f39b" />
              <stop offset="100%" stopColor="#059669" />
            </linearGradient>
            <linearGradient id="neonSecondaryGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#7dd3fc" />
              <stop offset="55%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#0284c7" />
            </linearGradient>
            <linearGradient id="holoBodyGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#1b2d47" stopOpacity="0.65" />
              <stop offset="50%" stopColor="#0e1726" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#080e1a" stopOpacity="0.98" />
            </linearGradient>
            <filter id="neonEmeraldGlow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="4.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter id="neonCyanGlow" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="3.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <pattern id="fiberLines" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(24)">
              <line x1="0" y1="0" x2="0" y2="6" stroke="rgba(255,255,255,0.22)" strokeWidth="0.8" />
            </pattern>
          </defs>

          {/* Subtle Holographic Silhouette Head, Neck, Torso & Limbs */}
          <g fill="url(#holoBodyGrad)" stroke="#38bdf8" strokeOpacity="0.28" strokeWidth="1.2">
            {/* Head */}
            <ellipse cx="140" cy="36" rx="19" ry="23" />
            {/* Neck & Traps Base */}
            <path d="M 127 56 L 122 76 L 158 76 L 153 56 Z" />
            {/* Torso Core */}
            <path d="M 96 86 Q 140 72 184 86 L 176 196 Q 140 212 104 196 Z" />
            {/* Left & Right Arm Outlines */}
            <path d="M 94 88 L 72 146 L 56 206 L 69 211 L 87 156 L 103 114 Z" />
            <path d="M 186 88 L 208 146 L 224 206 L 211 211 L 193 156 L 177 114 Z" />
            {/* Left & Right Leg Outlines */}
            <path d="M 105 198 L 99 286 L 104 372 L 124 372 L 130 286 L 137 212 Z" />
            <path d="M 175 198 L 181 286 L 176 372 L 156 372 L 150 286 L 143 212 Z" />
          </g>

          {activeView === 'FRONT' ? (
            <g>
              {/* FRONT & SIDE DELTOIDS */}
              <path
                d="M 96 85 C 82 88 76 105 83 121 C 92 117 100 105 103 93 Z"
                {...getMuscleStyle('SIDE_DELTS')}
              />
              <path
                d="M 184 85 C 198 88 204 105 197 121 C 188 117 180 105 177 93 Z"
                {...getMuscleStyle('SIDE_DELTS')}
              />
              <path
                d="M 103 87 C 93 93 88 106 94 118 C 102 113 107 102 109 91 Z"
                {...getMuscleStyle('FRONT_DELTS')}
              />
              <path
                d="M 177 87 C 187 93 192 106 186 118 C 178 113 173 102 171 91 Z"
                {...getMuscleStyle('FRONT_DELTS')}
              />

              {/* PECTORALIS MAJOR (CHEST) — Sculpted glowing chest plates */}
              <path
                d="M 138 92 C 122 90 106 95 102 111 C 104 127 122 135 138 131 Z"
                {...getMuscleStyle('CHEST')}
              />
              <path
                d="M 142 92 C 158 90 174 95 178 111 C 176 127 158 135 142 131 Z"
                {...getMuscleStyle('CHEST')}
              />
              {primarySet.has('CHEST') && (
                <g opacity="0.55" pointerEvents="none">
                  <path d="M 138 92 C 122 90 106 95 102 111 C 104 127 122 135 138 131 Z" fill="url(#fiberLines)" />
                  <path d="M 142 92 C 158 90 174 95 178 111 C 176 127 158 135 142 131 Z" fill="url(#fiberLines)" />
                </g>
              )}

              {/* BICEPS + FOREARMS */}
              <path
                d="M 84 122 C 76 136 74 152 80 163 C 89 156 96 140 97 123 Z"
                {...getMuscleStyle('BICEPS')}
              />
              <path
                d="M 196 122 C 204 136 206 152 200 163 C 191 156 184 140 183 123 Z"
                {...getMuscleStyle('BICEPS')}
              />
              <path
                d="M 75 166 L 63 203 L 71 206 L 84 169 Z"
                {...getMuscleStyle('BICEPS')}
                opacity={primarySet.has('BICEPS') ? 0.72 : 0.4}
              />
              <path
                d="M 205 166 L 217 203 L 209 206 L 196 169 Z"
                {...getMuscleStyle('BICEPS')}
                opacity={primarySet.has('BICEPS') ? 0.72 : 0.4}
              />

              {/* RECTUS ABDOMINIS (ABS 6-PACK) */}
              <g {...getMuscleStyle('ABS')}>
                <rect x="124" y="137" width="14" height="14" rx="4" />
                <rect x="142" y="137" width="14" height="14" rx="4" />
                <rect x="125" y="155" width="13" height="15" rx="4" />
                <rect x="142" y="155" width="13" height="15" rx="4" />
                <rect x="127" y="174" width="11" height="18" rx="4" />
                <rect x="142" y="174" width="11" height="18" rx="4" />
              </g>

              {/* QUADRICEPS (THIGHS) */}
              <path
                d="M 107 204 C 98 228 97 262 105 286 C 117 288 128 278 133 256 C 136 234 135 214 131 206 Z"
                {...getMuscleStyle('QUADS')}
              />
              <path
                d="M 173 204 C 182 228 183 262 175 286 C 163 288 152 278 147 256 C 144 234 145 214 149 206 Z"
                {...getMuscleStyle('QUADS')}
              />
              {primarySet.has('QUADS') && (
                <g opacity="0.5" pointerEvents="none">
                  <path d="M 107 204 C 98 228 97 262 105 286 C 117 288 128 278 133 256 C 136 234 135 214 131 206 Z" fill="url(#fiberLines)" />
                  <path d="M 173 204 C 182 228 183 262 175 286 C 163 288 152 278 147 256 C 144 234 145 214 149 206 Z" fill="url(#fiberLines)" />
                </g>
              )}

              {/* LOWER LEG / CALF ACCENT */}
              <path
                d="M 106 300 C 102 322 104 345 110 364 L 122 364 C 125 344 125 320 121 300 Z"
                {...getMuscleStyle('CALVES')}
              />
              <path
                d="M 174 300 C 178 322 176 345 170 364 L 158 364 C 155 344 155 320 159 300 Z"
                {...getMuscleStyle('CALVES')}
              />
            </g>
          ) : (
            <g>
              {/* BACK VIEW: TRAPS & WIDE LATS */}
              <path
                d="M 124 72 L 156 72 L 168 96 L 140 132 L 112 96 Z"
                {...getMuscleStyle('BACK')}
              />
              <path
                d="M 104 106 L 138 134 L 136 184 L 110 170 C 102 148 100 124 104 106 Z"
                {...getMuscleStyle('BACK')}
              />
              <path
                d="M 176 106 L 142 134 L 144 184 L 170 170 C 178 148 180 124 176 106 Z"
                {...getMuscleStyle('BACK')}
              />
              {primarySet.has('BACK') && (
                <g opacity="0.5" pointerEvents="none">
                  <path d="M 104 106 L 138 134 L 136 184 L 110 170 C 102 148 100 124 104 106 Z" fill="url(#fiberLines)" />
                  <path d="M 176 106 L 142 134 L 144 184 L 170 170 C 178 148 180 124 176 106 Z" fill="url(#fiberLines)" />
                </g>
              )}

              {/* REAR DELTOIDS */}
              <path
                d="M 96 86 C 83 92 80 108 88 120 C 97 115 104 104 106 92 Z"
                {...getMuscleStyle('REAR_DELTS')}
              />
              <path
                d="M 184 86 C 197 92 200 108 192 120 C 183 115 176 104 174 92 Z"
                {...getMuscleStyle('REAR_DELTS')}
              />

              {/* TRICEPS */}
              <path
                d="M 85 122 C 75 138 74 156 82 167 C 91 158 98 141 98 124 Z"
                {...getMuscleStyle('TRICEPS')}
              />
              <path
                d="M 195 122 C 205 138 206 156 198 167 C 189 158 182 141 182 124 Z"
                {...getMuscleStyle('TRICEPS')}
              />

              {/* GLUTES */}
              <path
                d="M 108 186 C 101 206 104 226 122 230 C 133 230 139 220 139 204 L 138 186 Z"
                {...getMuscleStyle('GLUTES')}
              />
              <path
                d="M 172 186 C 179 206 176 226 158 230 C 147 230 141 220 141 204 L 142 186 Z"
                {...getMuscleStyle('GLUTES')}
              />

              {/* HAMSTRINGS */}
              <path
                d="M 106 232 C 100 254 101 276 108 292 L 128 292 C 134 274 136 250 134 232 Z"
                {...getMuscleStyle('HAMSTRINGS')}
              />
              <path
                d="M 174 232 C 180 254 179 276 172 292 L 152 292 C 146 274 144 250 146 232 Z"
                {...getMuscleStyle('HAMSTRINGS')}
              />

              {/* CALVES (GASTROCNEMIUS) */}
              <path
                d="M 108 302 C 100 322 102 344 111 364 L 123 364 C 127 344 127 320 122 302 Z"
                {...getMuscleStyle('CALVES')}
              />
              <path
                d="M 172 302 C 180 322 178 344 169 364 L 157 364 C 153 344 153 320 158 302 Z"
                {...getMuscleStyle('CALVES')}
              />
            </g>
          )}
        </svg>
      </div>

      {/* Bottom Neon Emerald Percentage Ring Scroller (Matching Reference UI) */}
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
              title={`Tap to inspect ${label} (${sets} sets/wk)`}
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
