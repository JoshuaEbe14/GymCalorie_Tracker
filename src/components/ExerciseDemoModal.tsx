import React, { Suspense, lazy, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  DownloadCloud,
  ExternalLink,
  HardDrive,
  Play,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { cacheDemoClip, isDemoClipCached } from '../adapters/demoClipCache';
import {
  getExerciseDemoGuide,
  getInjuryWarningForExercise,
  type DemoMotionPattern,
} from '../domain/exerciseDemos';
import type { EquipmentType, Exercise, InjuryRecord, Sex } from '../domain/types';
import { ModalDialog } from './ModalDialog';
import { useHologramPalette } from './sectionTheme';

const LazyMuscleHologram = lazy(() =>
  import('./MuscleHologram3D').then((m) => ({ default: m.MuscleHologram3D }))
);

interface ExerciseDemoModalProps {
  sex?: Sex;
  exercise: Exercise | null;
  injuries: InjuryRecord[];
  availableEquipment: EquipmentType[];
  onSwapExercise: (oldId: string, newId: string, scope: 'THIS_SESSION_ONLY' | 'PERMANENT') => void;
  onClose: () => void;
}

/**
 * Clean looping biomechanical motion preview used when no commercial MuscleWiki / ExerciseDB
 * MP4 clip URL is configured in local dev. Never pulls video from YouTube.
 */
const MotionLoopPreview: React.FC<{ pattern: DemoMotionPattern; tempoLabel: string }> = ({
  pattern,
  tempoLabel,
}) => {
  const isVertical =
    pattern === 'SQUAT' ||
    pattern === 'PULLDOWN' ||
    pattern === 'OVERHEAD_PRESS' ||
    pattern === 'CALF_RAISE' ||
    pattern === 'HINGE' ||
    pattern === 'HIP_THRUST' ||
    pattern === 'CRUNCH';

  const isArc =
    pattern === 'CURL' ||
    pattern === 'TRICEP_EXT' ||
    pattern === 'LATERAL_RAISE' ||
    pattern === 'FLY' ||
    pattern === 'LEG_EXT' ||
    pattern === 'LEG_CURL';

  const motionClass = isArc
    ? 'demo-loop-arc'
    : isVertical
      ? 'demo-loop-vertical'
      : 'demo-loop-horizontal';

  return (
    <div className="demo-clip-stage" role="img" aria-label={`Looping movement path preview (${tempoLabel})`}>
      <div className="demo-clip-grid" aria-hidden="true" />
      <svg viewBox="0 0 220 150" className="demo-clip-svg" aria-hidden="true">
        {/* Track guides */}
        {isArc ? (
          <path
            d="M 55 110 A 62 62 0 0 1 165 110"
            fill="none"
            style={{ stroke: 'var(--hud-accent-2)' }}
            strokeOpacity="0.35"
            strokeWidth="3"
            strokeDasharray="5 5"
          />
        ) : isVertical ? (
          <line
            x1="110"
            y1="26"
            x2="110"
            y2="124"
            style={{ stroke: 'var(--hud-accent-2)' }}
            strokeOpacity="0.35"
            strokeWidth="3"
            strokeDasharray="5 5"
          />
        ) : (
          <line
            x1="44"
            y1="75"
            x2="176"
            y2="75"
            style={{ stroke: 'var(--hud-accent-2)' }}
            strokeOpacity="0.35"
            strokeWidth="3"
            strokeDasharray="5 5"
          />
        )}

        {/* Anchor joint */}
        <circle cx="110" cy={isArc ? 112 : 75} r="6" style={{ fill: 'var(--hud-accent-2)' }} opacity="0.6" />

        {/* Moving resistance load / bar path */}
        <g className={motionClass} style={{ fill: 'var(--hud-accent)', stroke: 'var(--hud-accent)' }}>
          <rect x="86" y="65" width="48" height="20" rx="10" stroke="none" opacity="0.22" />
          <line x1="92" y1="75" x2="128" y2="75" strokeWidth="4" strokeLinecap="round" />
          <circle cx="92" cy="75" r="5.5" stroke="none" />
          <circle cx="128" cy="75" r="5.5" stroke="none" />
        </g>

        {/* Bottom stretch & peak labels */}
        <text x="110" y="142" textAnchor="middle" fontSize="9.5" style={{ fill: 'var(--hud-muted)' }} fontWeight="600">
          {tempoLabel}
        </text>
      </svg>
    </div>
  );
};

export const ExerciseDemoModal: React.FC<ExerciseDemoModalProps> = ({
  sex = 'MALE',
  exercise,
  injuries,
  availableEquipment,
  onSwapExercise,
  onClose,
}) => {
  const palette = useHologramPalette();
  const [cachedOffline, setCachedOffline] = useState(false);
  const [cachingBusy, setCachingBusy] = useState(false);

  const guide = exercise ? getExerciseDemoGuide(exercise) : null;

  useEffect(() => {
    let active = true;
    if (guide?.licensedClipUrl) {
      isDemoClipCached(guide.licensedClipUrl).then((hit) => {
        if (active) setCachedOffline(hit);
      });
    } else {
      setCachedOffline(true); // Built-in offline motion path requires zero signal
    }
    return () => {
      active = false;
    };
  }, [guide?.licensedClipUrl, exercise?.id]);

  if (!exercise || !guide) {
    return <ModalDialog open={false} onClose={onClose} title="Exercise Demo">{null}</ModalDialog>;
  }

  const injuryCheck = getInjuryWarningForExercise(exercise, injuries, availableEquipment);

  const handleCacheClip = async () => {
    if (!guide.licensedClipUrl) return;
    setCachingBusy(true);
    const ok = await cacheDemoClip(guide.licensedClipUrl);
    setCachedOffline(ok);
    setCachingBusy(false);
  };

  return (
    <ModalDialog open={Boolean(exercise)} onClose={onClose} title={exercise.name}>
      <div className="stack" style={{ gap: '0.85rem' }}>
        {/* Same-Screen Injury Flag & 1-Tap Safe Substitutions */}
        {injuryCheck.flagged && (
          <div className="caution-box stack" style={{ gap: '0.55rem' }}>
            <div className="row" style={{ gap: '0.45rem' }}>
              <ShieldAlert size={17} aria-hidden="true" />
              <strong>
                Injury Flag ({injuryCheck.flaggedRegions.map((r) => r.replace(/_/g, ' ')).join(', ')})
              </strong>
            </div>
            <div style={{ fontSize: '0.83rem' }}>
              This movement loads a joint flagged in your active injury profile. Swap directly right
              here without losing your session:
            </div>
            {injuryCheck.safeAlternatives.length > 0 ? (
              <div className="stack" style={{ gap: '0.4rem' }}>
                {injuryCheck.safeAlternatives.slice(0, 3).map((alt) => (
                  <div
                    key={alt.id}
                    className="row-between"
                    style={{
                      flexWrap: 'wrap',
                      gap: '0.4rem',
                      padding: '0.5rem 0.65rem',
                      borderRadius: 10,
                      background: 'var(--surface)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div>
                      <strong style={{ fontSize: '0.86rem' }}>{alt.name}</strong>
                      <div className="card-subtitle" style={{ fontSize: '0.74rem' }}>
                        Stretch {alt.stretchTensionScore}/10 · {alt.nippardTier ?? 'A'}-Tier · Joint-friendly
                      </div>
                    </div>
                    <div className="row" style={{ gap: '0.3rem' }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          onSwapExercise(exercise.id, alt.id, 'THIS_SESSION_ONLY');
                          onClose();
                        }}
                      >
                        <ArrowLeftRight size={13} aria-hidden="true" /> Swap Today
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          onSwapExercise(exercise.id, alt.id, 'PERMANENT');
                          onClose();
                        }}
                      >
                        Permanent
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: '0.8rem' }}>
                No matching equipment swap found — reduce load or skip this movement today.
              </div>
            )}
          </div>
        )}

        {/* PART 1: Licensed Movement Clip (ExerciseDB / MuscleWiki, Cached Offline) */}
        <section
          className="stack"
          style={{
            padding: '0.75rem',
            borderRadius: 14,
            background: 'var(--hud-bg)',
            border: '1px solid var(--hud-border)',
            color: 'var(--hud-text)',
            gap: '0.55rem',
          }}
        >
          <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.4rem' }}>
            <div className="row" style={{ gap: '0.4rem' }}>
              <Play size={14} style={{ color: 'var(--hud-accent)' }} aria-hidden="true" />
              <strong style={{ fontSize: '0.88rem' }}>Looping Movement Demo</strong>
            </div>
            <div className="row-wrap" style={{ gap: '0.35rem' }}>
              <span
                className="cyber-pill"
                style={{ fontSize: '0.7rem' }}
                title="Short looping clip slot licensed from MuscleWiki or ExerciseDB (never pulled from YouTube)"
              >
                Source: {guide.provider === 'MUSCLEWIKI' ? 'MuscleWiki' : 'ExerciseDB'}
              </span>
              {cachedOffline ? (
                <span className="cyber-pill" style={{ fontSize: '0.7rem' }}>
                  <HardDrive size={11} aria-hidden="true" /> Cached Offline
                </span>
              ) : (
                <button
                  type="button"
                  className="cyber-toggle-btn active"
                  disabled={cachingBusy}
                  onClick={handleCacheClip}
                >
                  <DownloadCloud size={11} aria-hidden="true" /> {cachingBusy ? 'Caching…' : 'Cache Offline'}
                </button>
              )}
            </div>
          </div>

          {guide.licensedClipUrl ? (
            <video
              src={guide.licensedClipUrl}
              autoPlay
              loop
              muted
              playsInline
              style={{ width: '100%', maxHeight: 200, borderRadius: 10, background: 'var(--hud-stage)' }}
            />
          ) : (
            <MotionLoopPreview pattern={guide.motionPattern} tempoLabel={guide.tempoLabel} />
          )}

          <div style={{ fontSize: '0.72rem', color: 'var(--hud-muted)' }}>
            Licensed clip slot (<code>{guide.provider.toLowerCase()}/{guide.providerSlug}</code>) — cached
            on-device for low-signal gyms. Verify commercial license before launch; clips are never
            pulled from YouTube.
          </div>
        </section>

        {/* PART 2: Form Cues, Common Mistakes & Jeff Nippard Full Technique Link */}
        <div className="grid-2" style={{ gap: '0.7rem' }}>
          <section
            style={{
              padding: '0.75rem 0.85rem',
              borderRadius: 12,
              background: 'var(--surface-subtle)',
              border: '1px solid var(--border)',
            }}
          >
            <div className="row" style={{ gap: '0.35rem', marginBottom: '0.45rem', color: 'var(--success)' }}>
              <CheckCircle2 size={15} aria-hidden="true" />
              <strong style={{ fontSize: '0.88rem', color: 'var(--text)' }}>Form Cues</strong>
            </div>
            <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.83rem', display: 'grid', gap: '0.35rem' }}>
              {guide.formCues.map((cue) => (
                <li key={cue}>{cue}</li>
              ))}
            </ul>
          </section>

          <section
            style={{
              padding: '0.75rem 0.85rem',
              borderRadius: 12,
              background: 'color-mix(in srgb, var(--warm) 8%, var(--surface))',
              border: '1px solid color-mix(in srgb, var(--warm) 30%, var(--border))',
            }}
          >
            <div className="row" style={{ gap: '0.35rem', marginBottom: '0.45rem', color: 'var(--warm)' }}>
              <AlertTriangle size={15} aria-hidden="true" />
              <strong style={{ fontSize: '0.88rem', color: 'var(--text)' }}>Common Mistakes</strong>
            </div>
            <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.83rem', display: 'grid', gap: '0.35rem' }}>
              {guide.commonMistakes.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </section>
        </div>

        {/* PART 3: Static 3D Muscle Highlight (display-only anatomical hologram model) */}
        <section
          className="stack"
          style={{
            padding: '0.75rem',
            borderRadius: 14,
            background: 'var(--hud-bg)',
            border: '1px solid color-mix(in srgb, var(--hud-accent) 25%, transparent)',
            color: 'var(--hud-text)',
            gap: '0.45rem',
          }}
        >
          <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.4rem' }}>
            <div className="row" style={{ gap: '0.35rem' }}>
              <Sparkles size={14} style={{ color: 'var(--hud-accent)' }} aria-hidden="true" />
              <strong style={{ fontSize: '0.88rem' }}>Muscles Worked (Static 3D Highlight)</strong>
            </div>
            <div className="row-wrap" style={{ gap: '0.5rem', fontSize: '0.72rem', color: 'var(--hud-text-soft)' }}>
              <span className="row" style={{ gap: '0.28rem' }}>
                <span className="legend-dot" style={{ background: palette.primary }} />
                Primary: {exercise.primaryMuscles.map((m) => m.replace(/_/g, ' ')).join(', ')}
              </span>
              {exercise.secondaryMuscles.length > 0 && (
                <span className="row" style={{ gap: '0.28rem' }}>
                  <span className="legend-dot" style={{ background: palette.secondary }} />
                  Secondary: {exercise.secondaryMuscles.map((m) => m.replace(/_/g, ' ')).join(', ')}
                </span>
              )}
            </div>
          </div>

          <div style={{ fontSize: '0.73rem', color: 'var(--hud-muted)' }}>
            Static highlight by design — muscles stay active across the whole rep rather than
            switching on/off by phase.
          </div>

          <Suspense
            fallback={
              <div style={{ height: 240, display: 'grid', placeItems: 'center', color: 'var(--hud-muted)', fontSize: '0.82rem' }}>
                Loading 3D Muscle Highlight…
              </div>
            }
          >
            <LazyMuscleHologram
              sex={sex}
              primaryMuscles={exercise.primaryMuscles}
              secondaryMuscles={exercise.secondaryMuscles}
              focusArea={exercise.primaryMuscles[0] ?? null}
              heightPx={240}
              interactive={false}
            />
          </Suspense>
        </section>

        {/* Outbound Jeff Nippard Full Technique Link + Quick Dismiss */}
        <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem', paddingTop: '0.2rem' }}>
          <a
            href={guide.nippardVideoUrl}
            target="_blank"
            rel="noreferrer"
            className="btn btn-ghost btn-sm"
            style={{ textDecoration: 'none' }}
          >
            <ExternalLink size={14} aria-hidden="true" /> Full Technique (Jeff Nippard)
          </a>
          <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
            Back to Logging
          </button>
        </div>

        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
          Note: Demos illustrate target movement &amp; cues; live camera form checking is intentionally
          excluded.
        </div>
      </div>
    </ModalDialog>
  );
};
