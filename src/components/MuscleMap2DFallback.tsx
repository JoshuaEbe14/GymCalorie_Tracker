import React from 'react';
import type { MuscleGroup, Sex } from '../domain/types';
import { useHologramPalette } from './sectionTheme';

interface MuscleMap2DFallbackProps {
  sex: Sex;
  primaryMuscles: MuscleGroup[];
  secondaryMuscles: MuscleGroup[];
  /** Colour of `primaryMuscles`; defaults to the theme's primary highlight */
  primaryColor?: string;
  onSelectMuscle?: (muscle: MuscleGroup) => void;
}

/**
 * Option 5: Lightweight 2D Male / Female Holographic Muscle Map Fallback.
 * Zero WebGL overhead — ideal for low-end phones, list views, or 1-tap 2D toggle.
 */
export const MuscleMap2DFallback: React.FC<MuscleMap2DFallbackProps> = ({
  sex,
  primaryMuscles,
  secondaryMuscles,
  primaryColor,
  onSelectMuscle,
}) => {
  const isFemale = sex === 'FEMALE';
  const palette = useHologramPalette();
  const pSet = new Set(primaryMuscles);
  const sSet = new Set(secondaryMuscles.filter((m) => !pSet.has(m)));

  const fillFor = (m: MuscleGroup) => {
    if (pSet.has(m)) return primaryColor ?? palette.primary;
    if (sSet.has(m)) return palette.secondary;
    return palette.muscle;
  };

  const opacityFor = (m: MuscleGroup) => {
    if (pSet.has(m)) return 0.95;
    if (sSet.has(m)) return 0.78;
    return 0.85;
  };

  const filterFor = (m: MuscleGroup) => {
    if (pSet.has(m)) return 'url(#neonGreenGlow)';
    if (sSet.has(m)) return 'url(#neonCyanGlow)';
    return undefined;
  };

  // Distinct anatomical silhouette proportions for Female vs Male
  const torsoPath = isFemale
    ? 'M 72 52 C 70 46 84 44 100 44 C 116 44 130 46 128 52 L 122 88 C 118 104 117 112 124 128 C 132 144 132 162 126 176 L 74 176 C 68 162 68 144 76 128 C 83 112 82 104 78 88 Z'
    : 'M 63 50 C 62 43 82 41 100 41 C 118 41 138 43 137 50 L 128 96 C 124 112 122 122 124 140 L 123 176 L 77 176 L 76 140 C 78 122 76 112 72 96 Z';

  const shoulderX = isFemale ? 69 : 60;
  const shoulderRX = isFemale ? 131 : 140;
  const armW = isFemale ? 11 : 13.5;
  const hipOffset = isFemale ? 18 : 14;

  const renderFigure = (side: 'FRONT' | 'BACK') => (
    <div style={{ flex: 1, minWidth: 135, textAlign: 'center' }}>
      <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--hud-muted)', letterSpacing: '0.08em', marginBottom: '0.2rem' }}>
        {side} ({isFemale ? 'FEMALE' : 'MALE'})
      </div>
      <svg viewBox="0 0 200 320" style={{ width: '100%', maxWidth: 195, height: 'auto', display: 'block', margin: '0 auto' }}>
        <defs>
          <filter id="neonGreenGlow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="neonCyanGlow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Translucent holographic outer silhouette */}
        <g stroke={palette.shell} strokeOpacity="0.45" strokeWidth="1.6" fill={palette.bone} fillOpacity="0.48">
          <ellipse cx="100" cy="24" rx={isFemale ? 13.5 : 15} ry="17" />
          <rect x="92" y="38" width="16" height="10" rx="4" />
          <path d={torsoPath} />
          {/* Left & Right Arms */}
          <rect x={shoulderX - armW} y="54" width={armW} height="108" rx="7" transform={`rotate(7 ${shoulderX} 54)`} />
          <rect x={shoulderRX} y="54" width={armW} height="108" rx="7" transform={`rotate(-7 ${shoulderRX} 54)`} />
          {/* Left & Right Legs */}
          <path
            d={`M ${100 - hipOffset - 10} 174 L ${100 - 4} 174 L ${100 - 8} 298 L ${100 - 22} 298 Z`}
          />
          <path
            d={`M ${100 + 4} 174 L ${100 + hipOffset + 10} 174 L ${100 + 22} 298 L ${100 + 8} 298 Z`}
          />
        </g>

        {side === 'FRONT' ? (
          <g style={{ cursor: onSelectMuscle ? 'pointer' : 'default' }}>
            {/* Chest / Pectorals */}
            <path
              d={
                isFemale
                  ? 'M 77 57 Q 88 53 99 60 L 99 79 Q 86 83 76 74 Z M 123 57 Q 112 53 101 60 L 101 79 Q 114 83 124 74 Z'
                  : 'M 70 55 Q 84 50 99 58 L 99 81 Q 83 84 69 75 Z M 130 55 Q 116 50 101 58 L 101 81 Q 117 84 131 75 Z'
              }
              fill={fillFor('CHEST')}
              opacity={opacityFor('CHEST')}
              filter={filterFor('CHEST')}
              onClick={() => onSelectMuscle?.('CHEST')}
            />
            {/* Front & Side Delts */}
            <ellipse cx={shoulderX - 2} cy="60" rx={isFemale ? 7 : 9} ry="11" fill={fillFor('FRONT_DELTS')} opacity={opacityFor('FRONT_DELTS')} filter={filterFor('FRONT_DELTS')} onClick={() => onSelectMuscle?.('FRONT_DELTS')} />
            <ellipse cx={shoulderRX + 2} cy="60" rx={isFemale ? 7 : 9} ry="11" fill={fillFor('SIDE_DELTS')} opacity={opacityFor('SIDE_DELTS')} filter={filterFor('SIDE_DELTS')} onClick={() => onSelectMuscle?.('SIDE_DELTS')} />
            {/* Biceps / Forearms */}
            <rect x={shoulderX - armW + 1} y="76" width={armW - 2} height="58" rx="5" transform={`rotate(7 ${shoulderX} 54)`} fill={fillFor('BICEPS')} opacity={opacityFor('BICEPS')} filter={filterFor('BICEPS')} onClick={() => onSelectMuscle?.('BICEPS')} />
            <rect x={shoulderRX + 1} y="76" width={armW - 2} height="58" rx="5" transform={`rotate(-7 ${shoulderRX} 54)`} fill={fillFor('BICEPS')} opacity={opacityFor('BICEPS')} filter={filterFor('BICEPS')} onClick={() => onSelectMuscle?.('BICEPS')} />
            {/* Core / Abs */}
            <rect x="86" y="86" width="28" height="58" rx="7" fill={fillFor('ABS')} opacity={opacityFor('ABS')} filter={filterFor('ABS')} onClick={() => onSelectMuscle?.('ABS')} />
            {/* Quads */}
            <ellipse cx={100 - hipOffset} cy="210" rx={isFemale ? 11.5 : 12.5} ry="34" fill={fillFor('QUADS')} opacity={opacityFor('QUADS')} filter={filterFor('QUADS')} onClick={() => onSelectMuscle?.('QUADS')} />
            <ellipse cx={100 + hipOffset} cy="210" rx={isFemale ? 11.5 : 12.5} ry="34" fill={fillFor('QUADS')} opacity={opacityFor('QUADS')} filter={filterFor('QUADS')} onClick={() => onSelectMuscle?.('QUADS')} />
            {/* Front Calves / Shins */}
            <ellipse cx={100 - 15} cy="270" rx="6.5" ry="21" fill={fillFor('CALVES')} opacity={opacityFor('CALVES')} filter={filterFor('CALVES')} onClick={() => onSelectMuscle?.('CALVES')} />
            <ellipse cx={100 + 15} cy="270" rx="6.5" ry="21" fill={fillFor('CALVES')} opacity={opacityFor('CALVES')} filter={filterFor('CALVES')} onClick={() => onSelectMuscle?.('CALVES')} />
          </g>
        ) : (
          <g style={{ cursor: onSelectMuscle ? 'pointer' : 'default' }}>
            {/* Upper Back & Lats */}
            <path
              d={
                isFemale
                  ? 'M 75 56 L 125 56 L 116 116 L 84 116 Z'
                  : 'M 68 54 L 132 54 L 120 118 L 80 118 Z'
              }
              fill={fillFor('BACK')}
              opacity={opacityFor('BACK')}
              filter={filterFor('BACK')}
              onClick={() => onSelectMuscle?.('BACK')}
            />
            {/* Rear Delts */}
            <ellipse cx={shoulderX - 2} cy="60" rx={isFemale ? 7 : 9} ry="10" fill={fillFor('REAR_DELTS')} opacity={opacityFor('REAR_DELTS')} filter={filterFor('REAR_DELTS')} onClick={() => onSelectMuscle?.('REAR_DELTS')} />
            <ellipse cx={shoulderRX + 2} cy="60" rx={isFemale ? 7 : 9} ry="10" fill={fillFor('REAR_DELTS')} opacity={opacityFor('REAR_DELTS')} filter={filterFor('REAR_DELTS')} onClick={() => onSelectMuscle?.('REAR_DELTS')} />
            {/* Triceps */}
            <rect x={shoulderX - armW + 1} y="74" width={armW - 2} height="42" rx="5" transform={`rotate(7 ${shoulderX} 54)`} fill={fillFor('TRICEPS')} opacity={opacityFor('TRICEPS')} filter={filterFor('TRICEPS')} onClick={() => onSelectMuscle?.('TRICEPS')} />
            <rect x={shoulderRX + 1} y="74" width={armW - 2} height="42" rx="5" transform={`rotate(-7 ${shoulderRX} 54)`} fill={fillFor('TRICEPS')} opacity={opacityFor('TRICEPS')} filter={filterFor('TRICEPS')} onClick={() => onSelectMuscle?.('TRICEPS')} />
            {/* Glutes */}
            <ellipse cx={100 - hipOffset + 2} cy="156" rx={isFemale ? 15 : 13} ry={isFemale ? 20 : 17} fill={fillFor('GLUTES')} opacity={opacityFor('GLUTES')} filter={filterFor('GLUTES')} onClick={() => onSelectMuscle?.('GLUTES')} />
            <ellipse cx={100 + hipOffset - 2} cy="156" rx={isFemale ? 15 : 13} ry={isFemale ? 20 : 17} fill={fillFor('GLUTES')} opacity={opacityFor('GLUTES')} filter={filterFor('GLUTES')} onClick={() => onSelectMuscle?.('GLUTES')} />
            {/* Hamstrings */}
            <ellipse cx={100 - hipOffset} cy="214" rx={isFemale ? 10.5 : 11.5} ry="32" fill={fillFor('HAMSTRINGS')} opacity={opacityFor('HAMSTRINGS')} filter={filterFor('HAMSTRINGS')} onClick={() => onSelectMuscle?.('HAMSTRINGS')} />
            <ellipse cx={100 + hipOffset} cy="214" rx={isFemale ? 10.5 : 11.5} ry="32" fill={fillFor('HAMSTRINGS')} opacity={opacityFor('HAMSTRINGS')} filter={filterFor('HAMSTRINGS')} onClick={() => onSelectMuscle?.('HAMSTRINGS')} />
            {/* Calves */}
            <ellipse cx={100 - 15} cy="268" rx="7.5" ry="22" fill={fillFor('CALVES')} opacity={opacityFor('CALVES')} filter={filterFor('CALVES')} onClick={() => onSelectMuscle?.('CALVES')} />
            <ellipse cx={100 + 15} cy="268" rx="7.5" ry="22" fill={fillFor('CALVES')} opacity={opacityFor('CALVES')} filter={filterFor('CALVES')} onClick={() => onSelectMuscle?.('CALVES')} />
          </g>
        )}
      </svg>
    </div>
  );

  return (
    <div
      className="cyber-stage"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '0.5rem',
        padding: '0.75rem 0.5rem',
        margin: '0.2rem 0 0.55rem',
        justifyContent: 'center',
      }}
    >
      {renderFigure('FRONT')}
      {renderFigure('BACK')}
    </div>
  );
};
