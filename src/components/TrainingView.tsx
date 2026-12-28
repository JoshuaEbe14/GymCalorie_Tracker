import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  Calculator,
  CalendarClock,
  Check,
  Disc3,
  Dumbbell,
  Plane,
  PlayCircle,
  Plus,
  Search,
  Settings2,
  ShieldAlert,
  Shuffle,
  SkipForward,
  Timer,
  Trash2,
  Trophy,
} from 'lucide-react';
import { NativeBridge } from '../adapters/nativeBridge';
import { pickRandomWeightEquivalent } from '../domain/achievements';
import { getInjuryWarningForExercise } from '../domain/exerciseDemos';
import {
  estimateOneRepMax,
  prescribeFromOneRepMax,
  resolveExerciseOneRepMax,
  type TrainingGoalPreset,
} from '../domain/oneRepMax';
import {
  ALL_MUSCLE_GROUPS,
  EXERCISE_LIBRARY,
  InjuryScreeningService,
} from '../domain/training';
import type {
  BodyRegion,
  ExerciseReviewInput,
  LoggedSet,
  PainQuality,
  TrainingMode,
} from '../domain/types';
import { calculateBarbellPlates } from '../domain/utilities';
import { useApp } from '../services/appStore';
import { ExerciseDemoModal } from './ExerciseDemoModal';
import { ModalDialog } from './ModalDialog';
import { MuscleAnatomyMap } from './MuscleAnatomyMap';
import {
  WorkoutCelebrationModal,
  type CelebrationPayload,
} from './WorkoutCelebrationModal';

const GOAL_PRESETS: Array<{ id: TrainingGoalPreset; label: string; subtitle: string }> = [
  { id: 'LEAN_BULK', label: 'Lean Bulk', subtitle: '72-76% 1RM · Higher volume' },
  { id: 'MUSCLE_GAIN', label: 'Muscle Growth', subtitle: '65-76% 1RM · 6-12 reps' },
  { id: 'FAT_LOSS', label: 'Fat Loss', subtitle: '75-80% 1RM · Trimmed sets' },
  { id: 'RECOMP', label: 'Recomp', subtitle: '73-78% 1RM · Balanced' },
  { id: 'STRENGTH', label: 'Strength', subtitle: '80-85% 1RM · 3-5 reps' },
  { id: 'MAINTAIN', label: 'Maintain', subtitle: '70-75% 1RM · Minimal sets' },
];

const CORE_1RM_LIFTS = [
  'ex-barbell-bench',
  'ex-machine-chest-press',
  'ex-barbell-back-squat',
  'ex-hack-squat',
  'ex-rdl',
  'ex-chest-supported-row',
  'ex-lat-pulldown',
  'ex-seated-db-ohp',
];

interface DraftSetRow {
  id: string;
  setType: 'WARMUP' | 'WORKING';
  weightKg: number;
  reps: number;
  rir: number;
  done: boolean;
}

export const TrainingView: React.FC = () => {
  const {
    state,
    activeGym,
    todayIso,
    regenerateTrainingPlan,
    swapExerciseInPlan,
    setActiveGym,
    addActivity,
    removeActivity,
    addInjury,
    removeInjury,
    saveCompletedWorkout,
    setOneRepMax,
    setTrainingGoalPreset,
    toggleTravelMode,
    shiftWorkoutSchedule,
    skipWorkoutSession,
    openWhyDrawer,
  } = useApp();

  const [tab, setTab] = useState<'WORKOUT' | 'LIBRARY' | 'ONE_RM' | 'VOLUME'>('WORKOUT');
  const [selectedSessionIdx, setSelectedSessionIdx] = useState(0);
  const [focusedExerciseId, setFocusedExerciseId] = useState<string | null>(null);
  const [libraryQuery, setLibraryQuery] = useState('');
  const [libraryMuscleFilter, setLibraryMuscleFilter] = useState<string>('ALL');

  // Hevy-style live session rows keyed by exerciseId
  const [sessionRows, setSessionRows] = useState<Record<string, DraftSetRow[]>>({});
  const [elapsedSec, setElapsedSec] = useState(0);
  const [sessionStarted, setSessionStarted] = useState(false);

  // Compact rest timer
  const [restSeconds, setRestSeconds] = useState(0);
  const [restRunning, setRestRunning] = useState(false);

  // Modals (keeps main screen super clean!)
  const [swapTargetId, setSwapTargetId] = useState<string | null>(null);
  const [demoExerciseId, setDemoExerciseId] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [celebration, setCelebration] = useState<CelebrationPayload | null>(null);
  const [lifetimeShuffleSeed, setLifetimeShuffleSeed] = useState(0);
  const [plateTargetKg, setPlateTargetKg] = useState<number | null>(null);
  const [plateBarKg, setPlateBarKg] = useState(20);

  // 1RM Estimator Calculator state
  const [calcExerciseId, setCalcExerciseId] = useState('ex-barbell-bench');
  const [calcWeight, setCalcWeight] = useState(75);
  const [calcReps, setCalcReps] = useState(6);

  // Post-workout review state
  const [overallRpe, setOverallRpe] = useState(8);
  const [enjoyment, setEnjoyment] = useState(4);
  const [perExReview, setPerExReview] = useState<Record<string, ExerciseReviewInput>>({});
  const [swellingOrNumbness, setSwellingOrNumbness] = useState(false);

  // Quick setup modal inputs
  const [newSportName, setNewSportName] = useState('');
  const [newInjuryRegion, setNewInjuryRegion] = useState<BodyRegion>('SHOULDER');

  const plan = state.trainingPlan;
  const session = plan.sessions[selectedSessionIdx] ?? plan.sessions[0];

  // Compute active muscles for the Glowing Muscle HUD (either tapped exercise or full session)
  const hudMuscleFocus = useMemo(() => {
    if (!session) return { primary: [], secondary: [], label: 'Session Focus' };
    if (focusedExerciseId) {
      const ex = EXERCISE_LIBRARY.find((e) => e.id === focusedExerciseId);
      if (ex) {
        return {
          primary: ex.primaryMuscles,
          secondary: ex.secondaryMuscles,
          label: ex.name,
        };
      }
    }
    const primarySet = new Set<typeof ALL_MUSCLE_GROUPS[number]>();
    const secondarySet = new Set<typeof ALL_MUSCLE_GROUPS[number]>();
    for (const pe of session.exercises) {
      const ex = EXERCISE_LIBRARY.find((e) => e.id === pe.exerciseId);
      if (!ex) continue;
      ex.primaryMuscles.forEach((m) => primarySet.add(m));
      ex.secondaryMuscles.forEach((m) => secondarySet.add(m));
    }
    return {
      primary: [...primarySet],
      secondary: [...secondarySet].filter((m) => !primarySet.has(m)),
      label: session.label,
    };
  }, [session, focusedExerciseId]);

  const buildingMuscleCount = useMemo(
    () => Object.values(plan.weeklySetsPerMuscle).filter((sets) => sets >= 4).length,
    [plan.weeklySetsPerMuscle]
  );

  // Previous-lift lookup from completed workouts (shows last logged top working set per exercise)
  const previousLiftByExercise = useMemo(() => {
    const map: Record<string, { weightKg: number; reps: number; e1rm: number; date: string }> = {};
    for (const wk of state.completedWorkouts ?? []) {
      for (const s of wk.sets ?? []) {
        if (s.setType !== 'WORKING' || map[s.exerciseId]) continue;
        map[s.exerciseId] = {
          weightKg: s.weightKg,
          reps: s.reps,
          e1rm: estimateOneRepMax(s.weightKg, s.reps),
          date: wk.date,
        };
      }
    }
    return map;
  }, [state.completedWorkouts]);

  // Build default Hevy set rows from 1RM-prescribed plan whenever session or plan changes
  useEffect(() => {
    if (!session) return;
    const next: Record<string, DraftSetRow[]> = {};
    for (const pe of session.exercises) {
      const targetW = pe.prescription.targetWeightKg ?? 50;
      const targetReps = pe.prescription.repRange[0];
      const targetRir = pe.prescription.rirTarget[0];
      next[pe.exerciseId] = Array.from({ length: pe.prescription.sets }, (_, i) => ({
        id: `${pe.exerciseId}-s-${i + 1}`,
        setType: 'WORKING',
        weightKg: targetW,
        reps: targetReps,
        rir: targetRir,
        done: false,
      }));
    }
    setSessionRows(next);
    setElapsedSec(0);
    setSessionStarted(false);
  }, [session?.id, plan.id]);

  // Live session clock
  useEffect(() => {
    if (!sessionStarted) return;
    const id = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [sessionStarted]);

  // Rest countdown timer
  useEffect(() => {
    if (!restRunning || restSeconds <= 0) {
      if (restRunning && restSeconds <= 0) {
        setRestRunning(false);
        NativeBridge.hapticTap('MEDIUM');
      }
      return;
    }
    const id = setInterval(() => setRestSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [restRunning, restSeconds]);

  const liveStats = useMemo(() => {
    let completedSets = 0;
    let totalVolumeKg = 0;
    for (const rows of Object.values(sessionRows)) {
      for (const r of rows) {
        if (r.done) {
          completedSets += 1;
          if (r.setType === 'WORKING') {
            totalVolumeKg += r.weightKg * r.reps;
          }
        }
      }
    }
    return { completedSets, totalVolumeKg: Math.round(totalVolumeKg) };
  }, [sessionRows]);

  const toggleSetDone = async (exerciseId: string, rowId: string, defaultRestSec: number) => {
    setSessionStarted(true);
    await NativeBridge.hapticTap('LIGHT');
    let becameDone = false;
    setSessionRows((prev) => ({
      ...prev,
      [exerciseId]: (prev[exerciseId] ?? []).map((r) => {
        if (r.id !== rowId) return r;
        becameDone = !r.done;
        return { ...r, done: !r.done };
      }),
    }));
    if (becameDone) {
      setRestSeconds(defaultRestSec);
      setRestRunning(true);
    }
  };

  const updateRowField = (
    exerciseId: string,
    rowId: string,
    field: 'weightKg' | 'reps' | 'rir',
    value: number
  ) => {
    setSessionRows((prev) => ({
      ...prev,
      [exerciseId]: (prev[exerciseId] ?? []).map((r) =>
        r.id === rowId ? { ...r, [field]: value } : r
      ),
    }));
  };

  const addSetRow = (exerciseId: string, setType: 'WARMUP' | 'WORKING') => {
    setSessionRows((prev) => {
      const existing = prev[exerciseId] ?? [];
      const last = existing[existing.length - 1];
      const nextRow: DraftSetRow = {
        id: `${exerciseId}-${Date.now()}`,
        setType,
        weightKg:
          setType === 'WARMUP'
            ? Math.max(10, Math.round(((last?.weightKg ?? 40) * 0.6) / 2.5) * 2.5)
            : last?.weightKg ?? 40,
        reps: setType === 'WARMUP' ? 8 : last?.reps ?? 8,
        rir: setType === 'WARMUP' ? 4 : last?.rir ?? 2,
        done: false,
      };
      return {
        ...prev,
        [exerciseId]: setType === 'WARMUP' ? [nextRow, ...existing] : [...existing, nextRow],
      };
    });
  };

  const openFinishReview = () => {
    if (!session) return;
    const defaults: Record<string, ExerciseReviewInput> = {};
    for (const pe of session.exercises) {
      defaults[pe.exerciseId] = {
        exerciseId: pe.exerciseId,
        pumpScore: 4,
        painScore: 0,
        painQuality: 'NONE',
        difficulty: 'JUST_RIGHT',
      };
    }
    setPerExReview(defaults);
    setSwellingOrNumbness(false);
    setReviewOpen(true);
  };

  const handleCompleteWorkout = (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    const completedSets: LoggedSet[] = [];
    for (const [exerciseId, rows] of Object.entries(sessionRows)) {
      rows
        .filter((r) => r.done)
        .forEach((r, idx) => {
          completedSets.push({
            setIndex: idx + 1,
            exerciseId,
            setType: r.setType,
            weightKg: r.weightKg,
            reps: r.reps,
            rir: r.rir,
            timestamp: new Date().toISOString(),
          });
        });
    }

    const durationMinutes = Math.max(1, Math.round(elapsedSec / 60) || session.estimatedMinutes);
    const savedRes = saveCompletedWorkout(
      {
        sessionId: session.id,
        sessionLabel: session.label,
        date: todayIso,
        gymId: activeGym.id,
        sets: completedSets,
        durationMinutes,
        totalVolumeKg: liveStats.totalVolumeKg > 0 ? liveStats.totalVolumeKg : undefined,
      },
      {
        sessionId: session.id,
        date: todayIso,
        overallRpe,
        enjoyment,
        perExercise: Object.values(perExReview),
        swellingOrNumbness,
      }
    );
    setReviewOpen(false);
    setSessionStarted(false);
    setElapsedSec(0);
    setCelebration({
      sessionLabel: session.label,
      totalVolumeKg: savedRes.totalVolumeKg,
      completedSets: completedSets.length || liveStats.completedSets || session.exercises.length * 3,
      durationMinutes,
      weightEquivalent: savedRes.weightEquivalent,
      newlyUnlockedBadges: savedRes.newlyUnlockedBadges,
    });
  };

  const swapAlternatives = swapTargetId
    ? InjuryScreeningService.suggestSubstitutions(
        swapTargetId,
        state.injuries,
        activeGym.equipment.map((e) => e.type)
      )
    : [];

  const estimatedCalc1RM = estimateOneRepMax(calcWeight, calcReps);

  return (
    <div className="stack" style={{ gap: '1.1rem' }}>
      {/* Clean Hevy Header */}
      <div className="row-between" style={{ flexWrap: 'wrap' }}>
        <div>
          <h1 className="page-title">Workout</h1>
          <p className="card-subtitle">
            {plan.splitName} · {state.trainingGoalPreset.replace(/_/g, ' ')} · {activeGym.name}
          </p>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSetupOpen(true)}>
          <Settings2 size={15} aria-hidden="true" /> Split &amp; Gym
        </button>
      </div>

      {/* 4-Way Kinora-Style Training Control */}
      <div className="segmented" role="group" aria-label="Training sections">
        <button type="button" aria-pressed={tab === 'WORKOUT'} onClick={() => setTab('WORKOUT')}>
          <Dumbbell size={14} aria-hidden="true" /> Live Workout
        </button>
        <button type="button" aria-pressed={tab === 'LIBRARY'} onClick={() => setTab('LIBRARY')}>
          <BookOpen size={14} aria-hidden="true" /> Exercise Library
        </button>
        <button type="button" aria-pressed={tab === 'ONE_RM'} onClick={() => setTab('ONE_RM')}>
          <Trophy size={14} aria-hidden="true" /> 1RM Planner
        </button>
        <button type="button" aria-pressed={tab === 'VOLUME'} onClick={() => setTab('VOLUME')}>
          Progress
        </button>
      </div>

      {/* TAB 1: HEVY-INSPIRED ACTIVE WORKOUT LOGGER + GLOWING MUSCLE HUD */}
      {tab === 'WORKOUT' && session && (
        <div className="stack" style={{ gap: '0.95rem' }}>
          {/* Routine Picker Pills + Flexible Scheduling Controls */}
          <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
            <div className="row-wrap">
              {plan.sessions.map((s, idx) => {
                const isSkipped = state.skippedSessionIds.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    className={`btn btn-sm ${idx === selectedSessionIdx ? 'btn-primary' : 'btn-ghost'}`}
                    onClick={() => {
                      setSelectedSessionIdx(idx);
                      setFocusedExerciseId(null);
                    }}
                  >
                    {s.label}
                    {isSkipped ? ' (Skipped)' : ''}
                  </button>
                );
              })}
            </div>

            <div className="row-wrap" style={{ gap: '0.35rem' }}>
              <button
                type="button"
                className={`btn btn-sm ${state.travelModeEnabled ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => toggleTravelMode()}
                title="Switch between Travel / Home Gym and main gym without breaking your split"
              >
                <Plane size={13} aria-hidden="true" /> {state.travelModeEnabled ? 'Travel Mode: ON' : 'Travel Mode'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => shiftWorkoutSchedule(1)}
                title="Missed a day? Shift your workout schedule forward by 1 day"
              >
                <CalendarClock size={13} aria-hidden="true" /> Shift +1d
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => skipWorkoutSession(session.id)}
                title="Skip this session cleanly without penalty"
              >
                <SkipForward size={13} aria-hidden="true" /> Skip
              </button>
            </div>
          </div>

          {/* Cyber-Anatomical Glowing Muscle Focus HUD */}
          <MuscleAnatomyMap
            sex={state.profile.sex}
            primaryMuscles={hudMuscleFocus.primary}
            secondaryMuscles={hudMuscleFocus.secondary}
            weeklySetsPerMuscle={plan.weeklySetsPerMuscle}
            focusTitle={hudMuscleFocus.label}
            buildingCount={buildingMuscleCount}
            soreCount={state.injuries.length}
            onClearFocus={focusedExerciseId ? () => setFocusedExerciseId(null) : undefined}
          />

          {/* Sticky Hevy Live Session Header */}
          <div className="hevy-session-bar">
            <div className="hevy-stat-pair">
              <div>
                <div className="hevy-stat-label">Duration</div>
                <div className="hevy-stat-val">
                  {Math.floor(elapsedSec / 60)}:{String(elapsedSec % 60).padStart(2, '0')}
                </div>
              </div>
              <div>
                <div className="hevy-stat-label">Volume</div>
                <div className="hevy-stat-val">{liveStats.totalVolumeKg.toLocaleString()} kg</div>
              </div>
              <div>
                <div className="hevy-stat-label">Sets</div>
                <div className="hevy-stat-val">{liveStats.completedSets}</div>
              </div>
            </div>

            <div className="row">
              {restSeconds > 0 && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm tabular"
                  onClick={() => {
                    setRestRunning(false);
                    setRestSeconds(0);
                  }}
                  title="Tap to clear rest timer"
                >
                  <Timer size={14} color="var(--brand)" aria-hidden="true" />
                  {Math.floor(restSeconds / 60)}:{String(restSeconds % 60).padStart(2, '0')}
                </button>
              )}
              <button type="button" className="btn btn-primary btn-sm" onClick={openFinishReview}>
                Finish
              </button>
            </div>
          </div>

          {/* Hevy Exercise Cards */}
          {session.exercises.map((pe) => {
            const ex = EXERCISE_LIBRARY.find((e) => e.id === pe.exerciseId);
            if (!ex) return null;
            const rows = sessionRows[ex.id] ?? [];
            let workingCounter = 0;
            const prevLift = previousLiftByExercise[ex.id];
            const injuryInfo = getInjuryWarningForExercise(
              ex,
              state.injuries,
              activeGym.equipment.map((e) => e.type)
            );
            const bestDoneE1rm = rows
              .filter((r) => r.done && r.setType === 'WORKING')
              .reduce((max, r) => Math.max(max, estimateOneRepMax(r.weightKg, r.reps)), 0);
            const baseline1rm = pe.prescription.oneRepMaxKg ?? prevLift?.e1rm ?? 0;
            const isLivePr = bestDoneE1rm > 0 && baseline1rm > 0 && bestDoneE1rm > baseline1rm;

            return (
              <article
                key={ex.id}
                className="card"
                style={{
                  borderColor:
                    injuryInfo.flagged
                      ? 'var(--warm)'
                      : focusedExerciseId === ex.id
                        ? '#22f39b'
                        : 'var(--border)',
                }}
              >
                <div className="row-between" style={{ marginBottom: '0.65rem', flexWrap: 'wrap' }}>
                  <div>
                    <div className="row-wrap" style={{ gap: '0.4rem', alignItems: 'center' }}>
                      <button
                        type="button"
                        onClick={() => setDemoExerciseId(ex.id)}
                        style={{
                          background: 'none',
                          border: 'none',
                          padding: 0,
                          textAlign: 'left',
                          fontWeight: 700,
                          fontSize: '1.02rem',
                          color: 'var(--brand)',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                        }}
                        title="Tap for 1-tap exercise demo, cues & static 3D muscle highlight"
                      >
                        <PlayCircle size={16} aria-hidden="true" />
                        {ex.name}
                      </button>
                      {injuryInfo.flagged && (
                        <button
                          type="button"
                          className="badge badge-warm"
                          style={{ border: 'none', cursor: 'pointer' }}
                          onClick={() => setDemoExerciseId(ex.id)}
                        >
                          <ShieldAlert size={11} aria-hidden="true" /> Injury Flag · Tap for Safe Swap
                        </button>
                      )}
                      {isLivePr && (
                        <span className="badge badge-warm tabular">
                          🏆 New e1RM PR: {bestDoneE1rm}kg
                        </span>
                      )}
                    </div>
                    <div className="row-wrap" style={{ marginTop: '0.25rem' }}>
                      {ex.primaryMuscles.map((m) => (
                        <span key={m} className="badge badge-success">
                          {m.replace(/_/g, ' ')}
                        </span>
                      ))}
                      {ex.secondaryMuscles.map((m) => (
                        <span key={m} className="badge badge-accent">
                          + {m.replace(/_/g, ' ')}
                        </span>
                      ))}
                      {pe.prescription.pct1RM && pe.prescription.oneRepMaxKg && (
                        <span className="badge badge-brand tabular">
                          {pe.prescription.pct1RM}% of {pe.prescription.oneRepMaxKg}kg 1RM
                        </span>
                      )}
                      {prevLift ? (
                        <span className="badge tabular">
                          Prev: {prevLift.weightKg}kg × {prevLift.reps}
                        </span>
                      ) : (
                        pe.prescription.targetWeightKg && (
                          <span className="badge tabular">
                            Baseline: {pe.prescription.targetWeightKg}kg × {pe.prescription.repRange[0]}
                          </span>
                        )
                      )}
                    </div>
                  </div>
                  <div className="row-wrap" style={{ gap: '0.35rem' }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setDemoExerciseId(ex.id)}
                      title="Open movement demo, cues & muscles worked"
                    >
                      <PlayCircle size={14} aria-hidden="true" /> Demo
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() =>
                        setPlateTargetKg(rows[0]?.weightKg ?? pe.prescription.targetWeightKg ?? 60)
                      }
                      title="Calculate Olympic barbell plates per side"
                    >
                      <Disc3 size={14} aria-hidden="true" /> Plates
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${focusedExerciseId === ex.id ? 'btn-success' : 'btn-ghost'}`}
                      onClick={() => {
                        setFocusedExerciseId(focusedExerciseId === ex.id ? null : ex.id);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                    >
                      {focusedExerciseId === ex.id ? 'Focused' : 'Show Muscles'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setSwapTargetId(ex.id)}
                    >
                      <ArrowLeftRight size={14} aria-hidden="true" /> Swap
                    </button>
                  </div>
                </div>

                {/* Tabular Set Header */}
                <div className="hevy-set-grid hevy-set-header">
                  <span>Set</span>
                  <span>Target</span>
                  <span style={{ textAlign: 'center' }}>KG</span>
                  <span style={{ textAlign: 'center' }}>Reps</span>
                  <span className="hevy-rir-col" style={{ textAlign: 'center' }}>
                    RIR
                  </span>
                  <span style={{ textAlign: 'center' }}>✓</span>
                </div>

                {/* Tabular Set Rows */}
                <div className="stack" style={{ gap: '0.35rem' }}>
                  {rows.map((row) => {
                    if (row.setType === 'WORKING') workingCounter += 1;
                    return (
                      <div
                        key={row.id}
                        className={`hevy-set-grid hevy-set-row ${row.done ? 'done' : ''}`}
                      >
                        <span
                          className={`set-badge-pill ${row.setType === 'WARMUP' ? 'warmup' : ''}`}
                        >
                          {row.setType === 'WARMUP' ? 'W' : workingCounter}
                        </span>

                        <button
                          type="button"
                          onClick={() => setDemoExerciseId(ex.id)}
                          className="tabular"
                          style={{
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            textAlign: 'left',
                            fontSize: '0.8rem',
                            color: 'var(--text-muted)',
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.25rem',
                          }}
                          title={`Tap for ${ex.name} demo & cues`}
                        >
                          <PlayCircle size={12} color="var(--brand)" aria-hidden="true" />
                          <span>
                            {row.setType === 'WARMUP'
                              ? 'Warm-up'
                              : `${pe.prescription.targetWeightKg ?? row.weightKg}kg × ${pe.prescription.repRange[0]}-${pe.prescription.repRange[1]}`}
                          </span>
                        </button>

                        <input
                          type="number"
                          inputMode="decimal"
                          step="2.5"
                          aria-label={`${ex.name} weight kg`}
                          className="hevy-cell-input"
                          value={row.weightKg}
                          onChange={(e) =>
                            updateRowField(ex.id, row.id, 'weightKg', Number(e.target.value))
                          }
                        />

                        <input
                          type="number"
                          inputMode="numeric"
                          aria-label={`${ex.name} reps`}
                          className="hevy-cell-input"
                          value={row.reps}
                          onChange={(e) =>
                            updateRowField(ex.id, row.id, 'reps', Number(e.target.value))
                          }
                        />

                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={5}
                          aria-label={`${ex.name} RIR`}
                          className="hevy-cell-input hevy-rir-col"
                          value={row.rir}
                          onChange={(e) =>
                            updateRowField(ex.id, row.id, 'rir', Number(e.target.value))
                          }
                        />

                        <button
                          type="button"
                          className={`hevy-check-btn ${row.done ? 'done' : ''}`}
                          aria-label={row.done ? 'Mark set incomplete' : 'Complete set'}
                          aria-pressed={row.done}
                          onClick={() =>
                            toggleSetDone(
                              ex.id,
                              row.id,
                              row.setType === 'WARMUP' ? 60 : pe.prescription.restSeconds[0]
                            )
                          }
                        >
                          <Check size={16} aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="row" style={{ marginTop: '0.7rem' }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ flex: 1 }}
                    onClick={() => addSetRow(ex.id, 'WORKING')}
                  >
                    <Plus size={14} aria-hidden="true" /> Add Set
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => addSetRow(ex.id, 'WARMUP')}
                  >
                    + Warm-Up
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* KINORA-STYLE FILTERABLE EXERCISE LIBRARY */}
      {tab === 'LIBRARY' && (
        <div className="stack" style={{ gap: '0.95rem' }}>
          <section className="card stack" style={{ gap: '0.75rem' }}>
            <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.45rem' }}>
              <div>
                <h2 className="card-title">Exercise Library</h2>
                <p className="card-subtitle">
                  Filter by muscle group — tap any movement for its looping demo, cues &amp; static
                  3D muscle highlight.
                </p>
              </div>
              <span className="badge badge-brand tabular">{EXERCISE_LIBRARY.length} lifts</span>
            </div>

            <div className="row" style={{ gap: '0.5rem' }}>
              <Search size={16} color="var(--text-muted)" aria-hidden="true" />
              <input
                type="search"
                aria-label="Search exercises"
                placeholder="Search by name, muscle, or equipment…"
                value={libraryQuery}
                onChange={(e) => setLibraryQuery(e.target.value)}
              />
            </div>

            <div className="row-wrap" style={{ gap: '0.35rem' }}>
              {['ALL', ...ALL_MUSCLE_GROUPS].map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`btn btn-sm ${libraryMuscleFilter === m ? 'btn-primary' : 'btn-ghost'}`}
                  style={{ minHeight: 32, padding: '0.2rem 0.6rem', fontSize: '0.75rem' }}
                  onClick={() => setLibraryMuscleFilter(m)}
                >
                  {m === 'ALL' ? 'All Muscles' : m.replace(/_/g, ' ')}
                </button>
              ))}
            </div>
          </section>

          <div className="grid-2">
            {EXERCISE_LIBRARY.filter((ex) => {
              const matchesMuscle =
                libraryMuscleFilter === 'ALL' ||
                ex.primaryMuscles.includes(libraryMuscleFilter as typeof ALL_MUSCLE_GROUPS[number]) ||
                ex.secondaryMuscles.includes(libraryMuscleFilter as typeof ALL_MUSCLE_GROUPS[number]);
              const q = libraryQuery.trim().toLowerCase();
              const matchesQuery =
                !q ||
                ex.name.toLowerCase().includes(q) ||
                ex.primaryMuscles.some((m) => m.toLowerCase().includes(q)) ||
                ex.equipmentRequired.some((eq) => eq.toLowerCase().includes(q));
              return matchesMuscle && matchesQuery;
            }).map((ex) => {
              const inj = getInjuryWarningForExercise(
                ex,
                state.injuries,
                activeGym.equipment.map((e) => e.type)
              );
              return (
                <article
                  key={ex.id}
                  className="card stack"
                  style={{
                    gap: '0.55rem',
                    borderColor: inj.flagged ? 'var(--warm)' : 'var(--border)',
                  }}
                >
                  <div className="row-between" style={{ gap: '0.4rem' }}>
                    <strong style={{ fontSize: '0.96rem' }}>{ex.name}</strong>
                    <span className="badge badge-brand">{ex.nippardTier ?? 'A'}-Tier</span>
                  </div>

                  <div className="row-wrap" style={{ gap: '0.3rem' }}>
                    {ex.primaryMuscles.map((m) => (
                      <span key={m} className="badge badge-success">
                        {m.replace(/_/g, ' ')}
                      </span>
                    ))}
                    {ex.secondaryMuscles.map((m) => (
                      <span key={m} className="badge badge-accent">
                        + {m.replace(/_/g, ' ')}
                      </span>
                    ))}
                    <span className="badge">Stretch {ex.stretchTensionScore}/10</span>
                    {inj.flagged && (
                      <span className="badge badge-warm">
                        <ShieldAlert size={11} aria-hidden="true" /> Injury Flag
                      </span>
                    )}
                  </div>

                  <div className="card-subtitle" style={{ fontSize: '0.76rem' }}>
                    Equipment: {ex.equipmentRequired.map((e) => e.replace(/_/g, ' ')).join(', ')}
                  </div>

                  <div className="row-between" style={{ marginTop: 'auto', paddingTop: '0.25rem' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => setDemoExerciseId(ex.id)}
                    >
                      <PlayCircle size={14} aria-hidden="true" /> Demo &amp; 3D Muscles
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        setFocusedExerciseId(ex.id);
                        setTab('WORKOUT');
                      }}
                    >
                      Inspect in 3D
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: 1-REP MAX (1RM) & GOAL-BASED LOAD PLANNER */}
      {tab === 'ONE_RM' && (
        <div className="stack" style={{ gap: '1.1rem' }}>
          {/* Training Goal Selector */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Choose Training Goal</h2>
                <p className="card-subtitle">
                  Automatically scales % of 1RM, working weight (kg), rep ranges, and sets across
                  your entire plan.
                </p>
              </div>
            </div>
            <div className="grid-3">
              {GOAL_PRESETS.map((preset) => {
                const active = state.trainingGoalPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setTrainingGoalPreset(preset.id)}
                    style={{
                      textAlign: 'start',
                      padding: '0.8rem 0.95rem',
                      borderRadius: 14,
                      border: `1.5px solid ${active ? 'var(--brand)' : 'var(--border)'}`,
                      background: active
                        ? 'color-mix(in srgb, var(--brand) 10%, var(--surface))'
                        : 'var(--surface)',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: '0.94rem' }}>{preset.label}</div>
                    <div className="card-subtitle" style={{ fontSize: '0.78rem' }}>
                      {preset.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 1RM Estimator Calculator (from weight x reps) */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">
                  <Calculator size={16} aria-hidden="true" /> Don’t Know Your 1RM? Calculate It
                </h2>
                <p className="card-subtitle">
                  Enter any recent hard set (weight &times; reps) to estimate your 1RM and apply it
                  directly.
                </p>
              </div>
              <span className="badge badge-brand tabular" style={{ fontSize: '0.85rem' }}>
                Est. 1RM: {estimatedCalc1RM} kg
              </span>
            </div>

            <div className="grid-3">
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="calc-ex">Exercise</label>
                <select
                  id="calc-ex"
                  value={calcExerciseId}
                  onChange={(e) => setCalcExerciseId(e.target.value)}
                >
                  {CORE_1RM_LIFTS.map((id) => {
                    const ex = EXERCISE_LIBRARY.find((e) => e.id === id);
                    return (
                      <option key={id} value={id}>
                        {ex?.name ?? id}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="calc-w">Weight Lifted (kg)</label>
                <input
                  id="calc-w"
                  type="number"
                  step="2.5"
                  min={5}
                  value={calcWeight}
                  onChange={(e) => setCalcWeight(Number(e.target.value))}
                />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="calc-r">Reps Completed</label>
                <input
                  id="calc-r"
                  type="number"
                  min={1}
                  max={20}
                  value={calcReps}
                  onChange={(e) => setCalcReps(Number(e.target.value))}
                />
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ marginTop: '0.85rem' }}
              onClick={() => setOneRepMax(calcExerciseId, estimatedCalc1RM)}
            >
              Apply {estimatedCalc1RM} kg 1RM to Plan
            </button>
          </section>

          {/* Direct 1RM Table + Instant Goal Prescription */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Your 1RM &amp; Prescribed Working Loads</h2>
                <p className="card-subtitle">
                  Edit any 1RM below to update your target working weights for{' '}
                  <strong>{state.trainingGoalPreset.replace(/_/g, ' ')}</strong>.
                </p>
              </div>
            </div>

            <div className="stack" style={{ gap: '0.55rem' }}>
              {CORE_1RM_LIFTS.map((id) => {
                const ex = EXERCISE_LIBRARY.find((e) => e.id === id);
                if (!ex) return null;
                const resolved = resolveExerciseOneRepMax(ex, state.oneRepMaxes);
                const rx = prescribeFromOneRepMax(
                  resolved.oneRepMaxKg,
                  state.trainingGoalPreset,
                  ex.kind
                );
                return (
                  <div
                    key={id}
                    className="row-between"
                    style={{
                      flexWrap: 'wrap',
                      padding: '0.7rem 0.9rem',
                      borderRadius: 12,
                      background: 'var(--surface-subtle)',
                    }}
                  >
                    <div style={{ minWidth: 180 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>{ex.name}</div>
                      <div className="card-subtitle tabular">
                        Plan: <strong style={{ color: 'var(--brand)' }}>{rx.targetWeightKg} kg</strong>{' '}
                        ({rx.pct1RM}% 1RM) · {rx.sets} sets &times; {rx.repRange[0]}-{rx.repRange[1]}{' '}
                        reps
                      </div>
                    </div>
                    <div className="row">
                      <label htmlFor={`rm-${id}`} className="metric-label">
                        1RM (kg)
                      </label>
                      <input
                        id={`rm-${id}`}
                        type="number"
                        step="2.5"
                        min={10}
                        max={400}
                        defaultValue={resolved.oneRepMaxKg}
                        key={`${id}-${resolved.oneRepMaxKg}`}
                        onBlur={(e) => {
                          const v = Number(e.target.value);
                          if (v >= 10 && v !== resolved.oneRepMaxKg) setOneRepMax(id, v);
                        }}
                        style={{ width: 90, minHeight: 38, textAlign: 'center', fontWeight: 700 }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: WEEKLY MUSCLE VOLUME, KINORA PERFORMANCE SCORES & TROPHY SHELF */}
      {tab === 'VOLUME' && (
        <div className="stack" style={{ gap: '1.1rem' }}>
          {/* Kinora 4-Dimension Performance Score Strip */}
          {(() => {
            const totalWeeklySets = Object.values(plan.weeklySetsPerMuscle).reduce((a, b) => a + b, 0);
            const strengthScore = Math.min(99, Math.round(68 + Object.keys(state.oneRepMaxes).length * 3.2));
            const consistencyScore = Math.min(
              99,
              Math.round(55 + state.profile.gamificationSettings.currentStreakDays * 4)
            );
            const volumeScore = Math.min(99, Math.round((totalWeeklySets / 110) * 100));
            const recoveryScore = state.injuries.length === 0 ? 88 : 74;
            return (
              <div className="kpi-bento-grid">
                {[
                  { label: 'Strength Index', val: strengthScore, delta: '+4% vs 4w' },
                  { label: 'Consistency', val: consistencyScore, delta: `${state.profile.gamificationSettings.currentStreakDays}d streak` },
                  { label: 'Volume Target', val: volumeScore, delta: `${totalWeeklySets} sets/wk` },
                  { label: 'Joint Readiness', val: recoveryScore, delta: state.injuries.length === 0 ? 'All clear' : `${state.injuries.length} filtered` },
                ].map((s) => (
                  <article key={s.label} className="kpi-bento-card">
                    <span className="metric-label">{s.label}</span>
                    <div className="kpi-bento-value" style={{ color: 'var(--brand)' }}>
                      {s.val}
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>/100</span>
                    </div>
                    <span className="card-subtitle" style={{ fontSize: '0.74rem' }}>{s.delta}</span>
                  </article>
                ))}
              </div>
            );
          })()}

          {/* Cute Lifetime Weight Equivalent & Unlocked Badges */}
          {(() => {
            const lifetimeKg = state.completedWorkouts.reduce(
              (acc, w) => acc + (w.totalVolumeKg ?? 0),
              0
            );
            const lifetimeMatch = pickRandomWeightEquivalent(
              Math.max(1000, lifetimeKg),
              undefined,
              () => ((lifetimeShuffleSeed * 0.37 + 0.19) % 1)
            );
            return (
              <section className="card stack">
                <div className="row-between" style={{ flexWrap: 'wrap' }}>
                  <div className="row" style={{ gap: '0.85rem' }}>
                    <div
                      style={{
                        width: 58,
                        height: 58,
                        borderRadius: '999px',
                        background: 'var(--surface-subtle)',
                        display: 'grid',
                        placeItems: 'center',
                        fontSize: '1.9rem',
                        flexShrink: 0,
                      }}
                      aria-hidden="true"
                    >
                      {lifetimeMatch.emoji}
                    </div>
                    <div>
                      <span className="badge badge-brand">Lifetime Weight Lifted</span>
                      <h2 className="card-title tabular" style={{ marginTop: '0.2rem' }}>
                        {lifetimeKg.toLocaleString()} kg ≈ {lifetimeMatch.displayHeadline}
                      </h2>
                      <p className="card-subtitle">“{lifetimeMatch.funFact}”</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setLifetimeShuffleSeed((n) => n + 1)}
                  >
                    <Shuffle size={14} aria-hidden="true" /> Shuffle
                  </button>
                </div>

                {state.unlockedAchievements.length > 0 && (
                  <div className="row-wrap">
                    {state.unlockedAchievements.map((badge) => (
                      <span
                        key={badge.id}
                        className="badge badge-success"
                        title={badge.description}
                        style={{ padding: '0.32rem 0.7rem', fontSize: '0.78rem' }}
                      >
                        <span>{badge.emoji}</span> {badge.title}
                      </span>
                    ))}
                  </div>
                )}

                {state.completedWorkouts.length > 0 && (
                  <div className="stack" style={{ gap: '0.45rem' }}>
                    <strong style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                      Recent Completed Sessions
                    </strong>
                    {state.completedWorkouts.slice(0, 4).map((wk) => (
                      <div
                        key={wk.id}
                        className="row-between"
                        style={{
                          padding: '0.55rem 0.8rem',
                          borderRadius: 11,
                          background: 'var(--surface-subtle)',
                          fontSize: '0.86rem',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div>
                          <strong>{wk.sessionLabel}</strong>
                          <span className="card-subtitle" style={{ marginLeft: '0.5rem' }}>
                            {wk.date}
                          </span>
                        </div>
                        <span className="tabular" style={{ fontWeight: 700, color: 'var(--brand)' }}>
                          {(wk.totalVolumeKg ?? 0).toLocaleString()} kg
                          {wk.weightEquivalent
                            ? ` · ${wk.weightEquivalent.emoji} ${wk.weightEquivalent.displayHeadline}`
                            : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })()}

          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Weekly Hard Sets per Muscle</h2>
                <p className="card-subtitle">
                  Counts both direct and synergist sets across your current split
                </p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => openWhyDrawer()}>
                Evidence
              </button>
            </div>
            <div className="grid-2">
              {ALL_MUSCLE_GROUPS.map((m) => {
                const sets = plan.weeklySetsPerMuscle[m] ?? 0;
                const pct = Math.min(100, Math.round((sets / 20) * 100));
                return (
                  <div key={m} className="macro-bar-row">
                    <div className="macro-bar-header">
                      <span style={{ fontWeight: 600, fontSize: '0.86rem' }}>
                        {m.replace(/_/g, ' ')}
                      </span>
                      <span className="tabular" style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                        <strong style={{ color: 'var(--text)' }}>{sets}</strong> sets/wk
                      </span>
                    </div>
                    <div className="macro-bar-track">
                      <div className="macro-bar-fill" style={{ width: `${pct}%`, background: 'var(--brand)' }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* Split, Gym, Sports & Injuries Modal (keeps main screen super clean!) */}
      <ModalDialog open={setupOpen} onClose={() => setSetupOpen(false)} title="Split, Gym & Recovery Setup">
        <div className="stack">
          <div>
            <strong style={{ fontSize: '0.88rem' }}>Training Mode</strong>
            <div className="row-wrap" style={{ marginTop: '0.4rem' }}>
              {(['STANDARD', 'MINIMALIST', 'RETURN_RAMP'] as TrainingMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`btn btn-sm ${plan.mode === m ? 'btn-primary' : 'btn-ghost'}`}
                  onClick={() => regenerateTrainingPlan({ modeOverride: m })}
                >
                  {m === 'MINIMALIST' ? 'Minimalist (<45m)' : m === 'RETURN_RAMP' ? 'Return Ramp' : 'Standard'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <strong style={{ fontSize: '0.88rem' }}>Active Gym Profile</strong>
            <div className="row-wrap" style={{ marginTop: '0.4rem' }}>
              {state.gyms.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className={`btn btn-sm ${g.isActive ? 'btn-primary' : 'btn-ghost'}`}
                  onClick={() => setActiveGym(g.id)}
                >
                  {g.name} ({g.equipment.length})
                </button>
              ))}
            </div>
          </div>

          <hr className="divider" />

          <div>
            <strong style={{ fontSize: '0.88rem' }}>Concurrent Sports</strong>
            {state.activities.map((a) => (
              <div key={a.id} className="row-between" style={{ padding: '0.35rem 0' }}>
                <span style={{ fontSize: '0.88rem' }}>
                  {a.name} ({a.typicalSessionsPerWeek}x/wk)
                </span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => removeActivity(a.id)}>
                  <Trash2 size={13} aria-hidden="true" />
                </button>
              </div>
            ))}
            <div className="row" style={{ marginTop: '0.35rem' }}>
              <input
                type="text"
                placeholder="Add sport (e.g. Soccer, Swimming)"
                value={newSportName}
                onChange={(e) => setNewSportName(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  if (!newSportName.trim()) return;
                  addActivity({
                    name: newSportName.trim(),
                    category: 'TEAM_SPORT',
                    typicalSessionsPerWeek: 2,
                    typicalMinutes: 45,
                    impactLevel: 'HIGH',
                    musclesTaxed: ['QUADS', 'HAMSTRINGS', 'CALVES'],
                  });
                  setNewSportName('');
                }}
              >
                Add
              </button>
            </div>
          </div>

          <hr className="divider" />

          <div>
            <strong style={{ fontSize: '0.88rem' }}>Active Injuries (Auto-Filters Exercises)</strong>
            {state.injuries.map((inj) => (
              <div key={inj.id} className="row-between" style={{ padding: '0.35rem 0' }}>
                <span style={{ fontSize: '0.88rem' }}>{inj.bodyRegion.replace(/_/g, ' ')}</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => removeInjury(inj.id)}>
                  <Trash2 size={13} aria-hidden="true" />
                </button>
              </div>
            ))}
            <div className="row" style={{ marginTop: '0.35rem' }}>
              <select
                value={newInjuryRegion}
                onChange={(e) => setNewInjuryRegion(e.target.value as BodyRegion)}
              >
                {(['SHOULDER', 'LOWER_BACK', 'KNEE', 'ELBOW', 'WRIST', 'HIP'] as BodyRegion[]).map((r) => (
                  <option key={r} value={r}>
                    {r.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() =>
                  addInjury({
                    bodyRegion: newInjuryRegion,
                    side: 'BOTH',
                    status: 'ACTIVE',
                    professionallyDiagnosed: false,
                    painfulMovements: [],
                  })
                }
              >
                Filter
              </button>
            </div>
          </div>
        </div>
      </ModalDialog>

      {/* Instant Exercise Swap Modal */}
      <ModalDialog
        open={Boolean(swapTargetId)}
        onClose={() => setSwapTargetId(null)}
        title="Swap Exercise"
      >
        <div className="stack">
          {swapAlternatives.map((alt) => (
            <div key={alt.id} className="row-between card card-compact">
              <div>
                <strong>{alt.name}</strong>
                <div className="card-subtitle">
                  Stretch {alt.stretchTensionScore}/10 · {alt.nippardTier ?? 'A'}-Tier
                </div>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  if (swapTargetId) swapExerciseInPlan(swapTargetId, alt.id, 'PERMANENT');
                  setSwapTargetId(null);
                }}
              >
                Use Swap
              </button>
            </div>
          ))}
        </div>
      </ModalDialog>

      {/* 30-Second Post-Workout Review Modal */}
      <ModalDialog
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title="Finish Workout — Quick Check-In"
      >
        <form onSubmit={handleCompleteWorkout} className="stack">
          <div className="notice-box tabular">
            Completed <strong>{liveStats.completedSets} sets</strong> · Total Volume{' '}
            <strong>{liveStats.totalVolumeKg.toLocaleString()} kg</strong>
          </div>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="f-rpe">Overall Effort (RPE 1-10)</label>
              <input id="f-rpe" type="number" min={1} max={10} value={overallRpe} onChange={(e) => setOverallRpe(Number(e.target.value))} />
            </div>
            <div className="field">
              <label htmlFor="f-enj">Enjoyment (1-5)</label>
              <input id="f-enj" type="number" min={1} max={5} value={enjoyment} onChange={(e) => setEnjoyment(Number(e.target.value))} />
            </div>
          </div>

          <fieldset>
            <legend>Joint Comfort Check</legend>
            <div className="stack">
              {Object.values(perExReview).map((item) => {
                const exName = EXERCISE_LIBRARY.find((e) => e.id === item.exerciseId)?.name ?? item.exerciseId;
                return (
                  <div key={item.exerciseId} className="row-between" style={{ gap: '0.5rem' }}>
                    <span style={{ fontSize: '0.86rem', fontWeight: 600 }}>{exName}</span>
                    <select
                      aria-label={`${exName} comfort`}
                      value={item.painQuality}
                      style={{ width: 'auto', minHeight: 38, fontSize: '0.82rem' }}
                      onChange={(e) =>
                        setPerExReview((prev) => ({
                          ...prev,
                          [item.exerciseId]: {
                            ...item,
                            painQuality: e.target.value as PainQuality,
                            painScore: e.target.value === 'SHARP_JOINT_PAIN' ? 6 : 0,
                          },
                        }))
                      }
                    >
                      <option value="NONE">Felt Great</option>
                      <option value="MUSCLE_BURN_DOMS">Muscle Burn / Pump</option>
                      <option value="SHARP_JOINT_PAIN">Sharp Joint Pain</option>
                    </select>
                  </div>
                );
              })}
            </div>
          </fieldset>

          <label className="checkbox-row">
            <input type="checkbox" checked={swellingOrNumbness} onChange={(e) => setSwellingOrNumbness(e.target.checked)} />
            <span>Any swelling, numbness, or acute red-flag pain?</span>
          </label>

          <button type="submit" className="btn btn-primary">
            Save Workout
          </button>
        </form>
      </ModalDialog>

      {/* 1-Tap Olympic Barbell Plate Calculator Modal */}
      <ModalDialog
        open={plateTargetKg !== null}
        onClose={() => setPlateTargetKg(null)}
        title="Barbell Plate Calculator"
      >
        {plateTargetKg !== null && (() => {
          const calc = calculateBarbellPlates(plateTargetKg, plateBarKg);
          const plateColor = (w: number) =>
            w >= 25
              ? '#ef4444'
              : w >= 20
                ? '#2563eb'
                : w >= 15
                  ? '#eab308'
                  : w >= 10
                    ? '#16a34a'
                    : '#64748b';
          return (
            <div className="stack">
              <div className="grid-2">
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="plate-target">Target Weight (kg)</label>
                  <input
                    id="plate-target"
                    type="number"
                    step="2.5"
                    min={plateBarKg}
                    value={plateTargetKg}
                    onChange={(e) => setPlateTargetKg(Number(e.target.value))}
                  />
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="plate-bar">Barbell Weight</label>
                  <select
                    id="plate-bar"
                    value={plateBarKg}
                    onChange={(e) => setPlateBarKg(Number(e.target.value))}
                  >
                    <option value={20}>Standard Olympic (20 kg)</option>
                    <option value={15}>Women’s / Technique (15 kg)</option>
                  </select>
                </div>
              </div>

              <div className="notice-box tabular">
                <strong>Load on EACH side:</strong> {calc.summary} (Total:{' '}
                <strong>{calc.achievableWeightKg} kg</strong>)
              </div>

              <div className="row-wrap" style={{ justifyContent: 'center', padding: '0.6rem 0', gap: '0.45rem' }}>
                <span className="badge">Bar {plateBarKg}kg</span>
                {calc.perSidePlatesKg.length === 0 ? (
                  <span className="card-subtitle">No plates needed</span>
                ) : (
                  calc.perSidePlatesKg.map((p, idx) => (
                    <span
                      key={`${p}-${idx}`}
                      className="tabular"
                      style={{
                        padding: '0.45rem 0.65rem',
                        borderRadius: 10,
                        background: plateColor(p),
                        color: '#ffffff',
                        fontWeight: 800,
                        fontSize: '0.84rem',
                      }}
                    >
                      {p} kg
                    </span>
                  ))
                )}
              </div>
            </div>
          );
        })()}
      </ModalDialog>

      {/* 1-Tap Exercise Demo & Technique Sheet (Licensed Clip + Static 3D Muscle Highlight + Cues + Injury Swap) */}
      <ExerciseDemoModal
        sex={state.profile.sex}
        exercise={demoExerciseId ? EXERCISE_LIBRARY.find((e) => e.id === demoExerciseId) ?? null : null}
        injuries={state.injuries}
        availableEquipment={activeGym.equipment.map((e) => e.type)}
        onSwapExercise={swapExerciseInPlan}
        onClose={() => setDemoExerciseId(null)}
      />

      {/* Cute Hevy-Style Post-Workout Weight Equivalent Celebration Modal */}
      <WorkoutCelebrationModal
        celebration={celebration}
        onClose={() => setCelebration(null)}
      />
    </div>
  );
};
