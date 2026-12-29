import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Hand, Maximize2, Sparkles } from 'lucide-react';
import { formatClinicalAnatomyLabel } from '../domain/anatomyMapper';
import type { BodySegmentId } from '../domain/bodyComposition';
import { muscleGroupLabel } from '../domain/muscleAnatomy';
import type { MuscleGroup, Sex } from '../domain/types';
import { MuscleMap2DFallback } from './MuscleMap2DFallback';
import {
  MuscleHologramEngine,
  type BodySide,
  type FatLayer,
  type HologramFocus,
  type HologramZone,
  type MusclePick,
  type SegmentTint,
} from './muscleHologramEngine';
import { useHologramPalette } from './sectionTheme';

export interface MuscleStructureInfo {
  /** Display name of the exact muscle that was tapped, e.g. "Sternocostal Head Of Pectoralis Major Muscle (Left)" */
  clinicalName: string;
  side: BodySide;
  /** Training group the muscle belongs to, or null for muscles the app does not track (forearm, neck, …) */
  muscleGroup: MuscleGroup | null;
  /** The arm, trunk or leg segment the muscle belongs to */
  segment: BodySegmentId;
}

interface MuscleHologram3DProps {
  sex?: Sex;
  /** Training groups to light up. In body-composition mode these only feed the 2D Lite fallback. */
  primaryMuscles?: MuscleGroup[];
  secondaryMuscles?: MuscleGroup[];
  /** Body-composition mode: colour of `primaryMuscles` on the 2D Lite fallback; defaults to the theme's primary highlight */
  fallbackColor?: string;
  /** Training group the camera should frame; null shows the full body */
  focusArea?: MuscleGroup | null;
  /**
   * Body-composition mode: colours each arm, the trunk and each leg separately instead of
   * lighting training groups. Pass an empty object to leave every muscle dark (fat view).
   */
  segmentTints?: Partial<Record<BodySegmentId, SegmentTint>> | null;
  /** Body fat drawn over the muscles: subcutaneous depots on the skin, visceral fat in the abdomen */
  fatLayer?: FatLayer | null;
  /** Body-composition mode: the segment or fat depot the camera should frame; null shows the full body */
  focusZone?: HologramZone | null;
  /** Caption for `focusZone`, e.g. "Right Arm" */
  focusZoneLabel?: string;
  /** Caption while nothing is in focus; defaults to "Male / Female Muscle Anatomy" */
  idleLabel?: string;
  /** Hint beside the controls while nothing is in focus */
  idleHint?: string;
  heightPx?: number;
  /** Tap muscles to inspect them and drag sideways to rotate. Off = display only (never captures touches). */
  interactive?: boolean;
  /** Fired with the tapped muscle, or null when empty space is tapped */
  onSelectStructure?: (info: MuscleStructureInfo | null) => void;
  onZoomOut?: () => void;
  /**
   * Change this whenever the parent moves the selection by a route other than a tap on the model
   * (a ring, a list, a newly focused exercise). The model then lets go of the muscle the user last
   * tapped; otherwise a tapped muscle outside every training group would keep the camera on itself.
   */
  pickResetKey?: string | number;
}

function clinicalLabel(pick: MusclePick): string {
  const suffix = pick.side === 'LEFT' ? '.l' : pick.side === 'RIGHT' ? '.r' : '';
  return formatClinicalAnatomyLabel(`${pick.name}${suffix}`);
}

/**
 * Anatomical "hologram" muscle model: dark muscle tissue inside a translucent glowing body shell,
 * with the targeted muscle groups lit in the tab theme's primary and secondary highlight colours.
 * Tapping a muscle reports it to the parent and the camera glides in to frame it;
 * tapping empty space (or the Zoom Out button) pulls back to the full body.
 *
 * With `segmentTints` / `fatLayer` the same model becomes a body-composition map: arms, trunk
 * and legs are coloured individually and the parent chooses what to frame through `focusZone`.
 */
export const MuscleHologram3D: React.FC<MuscleHologram3DProps> = ({
  sex = 'MALE',
  primaryMuscles = [],
  secondaryMuscles = [],
  fallbackColor,
  focusArea = null,
  segmentTints = null,
  fatLayer = null,
  focusZone = null,
  focusZoneLabel,
  idleLabel,
  idleHint,
  heightPx = 370,
  interactive = true,
  onSelectStructure,
  onZoomOut,
  pickResetKey,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MuscleHologramEngine | null>(null);
  const onSelectRef = useRef(onSelectStructure);
  onSelectRef.current = onSelectStructure;
  const palette = useHologramPalette();

  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [renderMode, setRenderMode] = useState<'3D' | '2D'>('3D');
  const [activeSex, setActiveSex] = useState<Sex>(sex);
  const [inspected, setInspected] = useState<MusclePick | null>(null);

  useEffect(() => {
    setActiveSex(sex);
  }, [sex]);

  // In body-composition mode the parent frames whole segments / fat depots instead of training groups
  const zoneMode = segmentTints !== null || fatLayer !== null;
  // The fat view selects fat depots, never single muscles, so a tap there is not kept as "inspected"
  const fatView = fatLayer !== null;
  const fatViewRef = useRef(fatView);
  fatViewRef.current = fatView;

  // A tapped muscle stays "inspected" only while the parent keeps its group (or segment) in focus
  useEffect(() => {
    setInspected((prev) => {
      if (!prev) return prev;
      if (fatView) return null;
      if (zoneMode) return prev.segment === focusZone ? prev : null;
      return prev.group !== null && prev.group !== focusArea ? null : prev;
    });
  }, [focusArea, focusZone, zoneMode, fatView]);

  // The parent moved the selection itself: let go of the tapped muscle so the camera follows the parent
  useEffect(() => {
    setInspected(null);
  }, [pickResetKey]);

  const show2D = renderMode === '2D' || failed;
  // Changes exactly when the engine below is rebuilt, so every effect that feeds it runs again
  const engineKey = `${show2D}|${heightPx}|${interactive}`;

  useEffect(() => {
    if (show2D) return;
    const container = mountRef.current;
    if (!container) return;
    setReady(false);

    let engine: MuscleHologramEngine;
    try {
      engine = new MuscleHologramEngine(container, {
        heightPx,
        interactive,
        palette,
        onReady: () => setReady(true),
        onError: (err) => {
          console.error('3D muscle model failed to load:', err);
          setFailed(true);
        },
        onPick: (pick) => {
          setInspected(fatViewRef.current ? null : pick);
          onSelectRef.current?.(
            pick
              ? { clinicalName: clinicalLabel(pick), side: pick.side, muscleGroup: pick.group, segment: pick.segment }
              : null
          );
        },
      });
    } catch (err) {
      console.error('WebGL is unavailable for the 3D muscle model:', err);
      setFailed(true);
      return;
    }
    engineRef.current = engine;
    return () => {
      engineRef.current = null;
      engine.dispose();
    };
    // The palette is applied by its own effect below, so a theme change does not rebuild the engine
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show2D, heightPx, interactive]);

  useEffect(() => {
    engineRef.current?.setPalette(palette);
  }, [palette, engineKey]);

  const primaryKey = primaryMuscles.join(',');
  const secondaryKey = secondaryMuscles.join(',');
  // Parents build these objects inline, so compare them by value
  const tintKey = segmentTints ? JSON.stringify(segmentTints) : '';
  const fatKey = fatLayer ? JSON.stringify(fatLayer) : '';

  useEffect(() => {
    engineRef.current?.setHighlights(primaryMuscles, secondaryMuscles);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [primaryKey, secondaryKey, ready, engineKey]);

  useEffect(() => {
    engineRef.current?.setSegmentTints(segmentTints);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tintKey, ready, engineKey]);

  useEffect(() => {
    engineRef.current?.setFatLayer(fatLayer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fatKey, ready, engineKey]);

  // Body-composition screens can switch to the fat view at any time: get it ready in idle time
  useEffect(() => {
    if (zoneMode) engineRef.current?.prepareFatLayer();
  }, [zoneMode, ready, engineKey]);

  useEffect(() => {
    engineRef.current?.setInspected(inspected ? { name: inspected.name, side: inspected.side } : null);
  }, [inspected, ready, engineKey]);

  const focus = useMemo<HologramFocus>(() => {
    if (zoneMode) return focusZone ? { kind: 'zone', zone: focusZone } : null;
    if (inspected && inspected.group === null) {
      return { kind: 'part', name: inspected.name, side: inspected.side };
    }
    if (!focusArea) return null;
    // When the focused group is one of several primary movers, keep all of them in frame
    const groups = primaryMuscles.includes(focusArea)
      ? [focusArea, ...primaryMuscles.filter((m) => m !== focusArea)]
      : [focusArea];
    const side = inspected && inspected.group === focusArea ? inspected.side : undefined;
    return { kind: 'groups', groups, side };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoneMode, focusZone, focusArea, inspected, primaryKey]);

  useEffect(() => {
    engineRef.current?.setFocus(focus);
  }, [focus, ready, engineKey]);

  useEffect(() => {
    engineRef.current?.setFemale(activeSex === 'FEMALE');
  }, [activeSex, ready, engineKey]);

  const isZoomed = focus !== null;
  // Without a parent handler the button could only undo a tap; when there is none it would do nothing
  const canZoomOut = isZoomed && (onZoomOut !== undefined || inspected !== null);
  const focusLabel = inspected
    ? clinicalLabel(inspected)
    : zoneMode && focusZone
      ? (focusZoneLabel ?? 'Selected area')
      : !zoneMode && focusArea
        ? muscleGroupLabel(focusArea)
        : (idleLabel ?? `${activeSex === 'FEMALE' ? 'Female' : 'Male'} Muscle Anatomy`);

  const zoomOut = () => {
    setInspected(null);
    onZoomOut?.();
  };

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.35rem', marginBottom: '0.45rem' }}>
        <div className="row-wrap" style={{ gap: '0.3rem' }}>
          {canZoomOut ? (
            <button type="button" className="cyber-toggle-btn active" onClick={zoomOut}>
              <Maximize2 size={11} aria-hidden="true" /> Zoom Out · Full Body
            </button>
          ) : (
            <span style={{ fontSize: '0.73rem', color: 'var(--hud-muted)', fontWeight: 600 }}>
              {idleHint ?? (interactive && !show2D ? 'Tap a muscle to zoom in' : 'Targeted muscles glow')}
            </span>
          )}
        </div>

        <div className="row-wrap" style={{ gap: '0.26rem' }}>
          <button
            type="button"
            className={`cyber-toggle-btn ${activeSex === 'MALE' ? 'active' : ''}`}
            onClick={() => setActiveSex('MALE')}
          >
            Male
          </button>
          <button
            type="button"
            className={`cyber-toggle-btn ${activeSex === 'FEMALE' ? 'active' : ''}`}
            onClick={() => setActiveSex('FEMALE')}
          >
            Female
          </button>
          <button
            type="button"
            className={`cyber-toggle-btn ${show2D ? 'active' : ''}`}
            onClick={() => {
              setFailed(false);
              setRenderMode((r) => (r === '3D' && !failed ? '2D' : '3D'));
            }}
          >
            {show2D ? '3D View' : '2D Lite'}
          </button>
        </div>
      </div>

      {show2D ? (
        <MuscleMap2DFallback
          sex={activeSex}
          primaryMuscles={primaryMuscles}
          secondaryMuscles={secondaryMuscles}
          primaryColor={fallbackColor}
          onSelectMuscle={
            // The flat map has no left / right or arm / leg segments to report
            zoneMode
              ? undefined
              : (m) =>
                  onSelectRef.current?.({
                    clinicalName: muscleGroupLabel(m),
                    side: 'MIDLINE',
                    muscleGroup: m,
                    segment: 'TRUNK',
                  })
          }
        />
      ) : (
        <div className="cyber-stage" style={{ margin: '0.2rem 0 0.55rem', padding: '0.2rem' }}>
          <span className="reticle tl" aria-hidden="true" />
          <span className="reticle tr" aria-hidden="true" />
          <span className="reticle bl" aria-hidden="true" />
          <span className="reticle br" aria-hidden="true" />

          <div
            ref={mountRef}
            data-hologram-ready={ready ? 'true' : 'false'}
            role="img"
            aria-label={`3D anatomy model. ${isZoomed ? `Focused on ${focusLabel}.` : 'Full body view.'}`}
            style={{
              width: '100%',
              height: heightPx,
              userSelect: 'none',
              WebkitUserSelect: 'none',
              borderRadius: 12,
              overflow: 'hidden',
              background: 'var(--hud-stage)',
            }}
          />

          {!ready && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'grid',
                placeItems: 'center',
                background: 'color-mix(in srgb, var(--hud-bg) 72%, transparent)',
                color: 'var(--hud-text-soft)',
                fontSize: '0.84rem',
                fontWeight: 600,
                borderRadius: 12,
                pointerEvents: 'none',
              }}
            >
              Loading 3D Muscle Anatomy…
            </div>
          )}

          <div
            style={{
              position: 'absolute',
              bottom: 10,
              left: 10,
              right: 10,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-end',
              gap: '0.4rem',
              pointerEvents: 'none',
            }}
          >
            <span
              style={{
                padding: '0.26rem 0.65rem',
                borderRadius: 14,
                background: 'color-mix(in srgb, var(--hud-bg) 82%, transparent)',
                border: '1px solid var(--hud-border)',
                color: isZoomed ? 'var(--hud-accent)' : 'var(--hud-text-soft)',
                fontSize: '0.72rem',
                fontWeight: 700,
                backdropFilter: 'blur(8px)',
                minWidth: 0,
              }}
            >
              <Sparkles size={10} style={{ marginRight: 4, verticalAlign: '-1px' }} aria-hidden="true" />
              {focusLabel}
            </span>
            {interactive && (
              <span
                style={{
                  padding: '0.26rem 0.6rem',
                  borderRadius: 14,
                  background: 'color-mix(in srgb, var(--hud-bg) 70%, transparent)',
                  color: 'var(--hud-muted)',
                  fontSize: '0.68rem',
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                <Hand size={10} style={{ marginRight: 4, verticalAlign: '-1px' }} aria-hidden="true" />
                Drag to rotate
              </span>
            )}
          </div>
        </div>
      )}

      {!show2D && (
        <div style={{ fontSize: '0.62rem', color: 'var(--hud-faint)', textAlign: 'right', marginBottom: '0.35rem' }}>
          Anatomy: Z-Anatomy · BodyParts3D (CC BY-SA)
        </div>
      )}
    </div>
  );
};
