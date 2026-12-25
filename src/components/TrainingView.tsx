import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Building2,
  CheckCircle2,
  Dumbbell,
  Play,
  Plus,
  ShieldAlert,
  Timer,
  Trash2,
} from 'lucide-react';
import { NativeBridge } from '../adapters/nativeBridge';
import {
  ALL_MUSCLE_GROUPS,
  EXERCISE_LIBRARY,
  InjuryScreeningService,
  TrainingPlanService,
} from '../domain/training';
import type {
  BodyRegion,
  EquipmentType,
  ExerciseReviewInput,
  LoggedSet,
  PainQuality,
  TrainingMode,
} from '../domain/types';
import { useApp } from '../services/appStore';
import { ModalDialog } from './ModalDialog';

const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const EQUIPMENT_TYPES: EquipmentType[] = [
  'MACHINE_CHEST_PRESS',
  'MACHINE_ROW',
  'LAT_PULLDOWN',
  'CABLE',
  'DUMBBELL',
  'BARBELL',
  'BENCH',
  'HACK_SQUAT',
  'LEG_PRESS',
  'SEATED_LEG_CURL',
  'LEG_EXTENSION',
  'PREACHER_BENCH',
  'PULLUP_BAR',
];

export const TrainingView: React.FC = () => {
  const {
    state,
    activeGym,
    todayIso,
    regenerateTrainingPlan,
    swapExerciseInPlan,
    setActiveGym,
    addEquipmentToActiveGym,
    addActivity,
    removeActivity,
    addInjury,
    removeInjury,
    saveCompletedWorkout,
    openWhyDrawer,
  } = useApp();

  const [subTab, setSubTab] = useState<'WORKOUT' | 'VOLUME' | 'GYMS' | 'SPORTS_INJURIES'>('WORKOUT');
  const [selectedSessionIdx, setSelectedSessionIdx] = useState(0);
  const [loggedSets, setLoggedSets] = useState<LoggedSet[]>([]);

  // Rest timer (distinct warm-up vs working rest, JT-9 / JT-13)
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerLabel, setTimerLabel] = useState('Working Rest');

  // Instant swap dialog
  const [swapTargetId, setSwapTargetId] = useState<string | null>(null);

  // 30-second Post-Workout Review modal
  const [reviewOpen, setReviewOpen] = useState(false);
  const [overallRpe, setOverallRpe] = useState(8);
  const [enjoyment, setEnjoyment] = useState(4);
  const [perExReview, setPerExReview] = useState<Record<string, ExerciseReviewInput>>({});
  const [swellingOrNumbness, setSwellingOrNumbness] = useState(false);
  const [reviewResultMsg, setReviewResultMsg] = useState<string | null>(null);

  // New Sport / Injury / Equipment inputs
  const [newSportName, setNewSportName] = useState('');
  const [newSportFreq, setNewSportFreq] = useState(2);
  const [newInjuryRegion, setNewInjuryRegion] = useState<BodyRegion>('SHOULDER');
  const [newInjuryNotes, setNewInjuryNotes] = useState('');
  const [newEquipType, setNewEquipType] = useState<EquipmentType>('CABLE');
  const [newEquipLabel, setNewEquipLabel] = useState('');

  useEffect(() => {
    if (!timerRunning || timerSeconds <= 0) {
      if (timerSeconds <= 0 && timerRunning) {
        setTimerRunning(false);
        NativeBridge.hapticTap('MEDIUM');
      }
      return;
    }
    const id = setInterval(() => {
      setTimerSeconds((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning, timerSeconds]);

  const plan = state.trainingPlan;
  const session = plan.sessions[selectedSessionIdx] ?? plan.sessions[0];
  const warmUpSteps = session ? TrainingPlanService.warmUp(session) : [];
  const clearanceCheck = InjuryScreeningService.requiresClearance(
    state.injuries,
    state.profile.safetyFlags.parqFlagged
  );

  const startRestTimer = (seconds: number, label: string) => {
    setTimerLabel(label);
    setTimerSeconds(seconds);
    setTimerRunning(true);
    NativeBridge.hapticTap('LIGHT');
  };

  const handleLogSet = async (
    exerciseId: string,
    setType: 'WARMUP' | 'WORKING',
    weightKg: number,
    reps: number,
    rir: number,
    restSec: number
  ) => {
    await NativeBridge.hapticTap('LIGHT');
    setLoggedSets((prev) => [
      ...prev,
      {
        setIndex: prev.filter((s) => s.exerciseId === exerciseId).length + 1,
        exerciseId,
        setType,
        weightKg,
        reps,
        rir,
        timestamp: new Date().toISOString(),
      },
    ]);
    startRestTimer(setType === 'WARMUP' ? 60 : restSec, setType === 'WARMUP' ? 'Warm-Up Rest' : 'Working Rest (JT-9)');
  };

  const openPostWorkoutReview = () => {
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

  const submitPostWorkoutReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    const outcome = saveCompletedWorkout(
      {
        sessionId: session.id,
        sessionLabel: session.label,
        date: todayIso,
        gymId: activeGym.id,
        sets: loggedSets,
        durationMinutes: session.estimatedMinutes,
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
    setReviewResultMsg(outcome.messages.join(' '));
    setLoggedSets([]);
    setReviewOpen(false);
  };

  const swapAlternatives = swapTargetId
    ? InjuryScreeningService.suggestSubstitutions(
        swapTargetId,
        state.injuries,
        activeGym.equipment.map((e) => e.type)
      )
    : [];

  return (
    <div className="stack" style={{ gap: '1rem' }}>
      {/* Header & Split Controls */}
      <section className="card">
        <div className="row-between" style={{ flexWrap: 'wrap' }}>
          <div>
            <div className="row-wrap" style={{ marginBottom: '0.3rem' }}>
              <span className="badge badge-brand">{plan.splitName}</span>
              <span className="badge">Mode: {plan.mode}</span>
              <span className="badge">Gym: {activeGym.name}</span>
            </div>
            <h1 className="card-title" style={{ fontSize: '1.25rem' }}>
              Science-Based Hypertrophy &amp; Strength Engine
            </h1>
            <p className="card-subtitle">
              JT-1 hard-set volume · JT-12 stretch &amp; comfort ranking · JT-17 sport separation
            </p>
          </div>
          <div className="row-wrap">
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

        <div className="segmented" style={{ marginTop: '0.85rem' }}>
          <button type="button" aria-pressed={subTab === 'WORKOUT'} onClick={() => setSubTab('WORKOUT')}>
            <Dumbbell size={14} aria-hidden="true" /> Active Workout
          </button>
          <button type="button" aria-pressed={subTab === 'VOLUME'} onClick={() => setSubTab('VOLUME')}>
            Weekly Volume (JT-1)
          </button>
          <button type="button" aria-pressed={subTab === 'GYMS'} onClick={() => setSubTab('GYMS')}>
            <Building2 size={14} aria-hidden="true" /> Gyms ({state.gyms.length})
          </button>
          <button type="button" aria-pressed={subTab === 'SPORTS_INJURIES'} onClick={() => setSubTab('SPORTS_INJURIES')}>
            <ShieldAlert size={14} aria-hidden="true" /> Sports &amp; Injuries ({state.injuries.length})
          </button>
        </div>
      </section>

      {clearanceCheck.required && (
        <div className="caution-box">
          <div className="row">
            <AlertTriangle size={18} aria-hidden="true" />
            <strong>Clinician Clearance Notice</strong>
          </div>
          <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.2rem' }}>
            {clearanceCheck.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}

      {reviewResultMsg && (
        <div className="notice-box row-between" style={{ flexWrap: 'wrap' }}>
          <span>{reviewResultMsg}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => openWhyDrawer()}>
            Inspect DecisionRecord
          </button>
        </div>
      )}

      {plan.sportNotes.length > 0 && (
        <div className="notice-box">
          <strong>Concurrent Sport Integration (JT-17):</strong> {plan.sportNotes.join(' ')}
        </div>
      )}

      {/* SUBTAB 1: ACTIVE WORKOUT LOGGER */}
      {subTab === 'WORKOUT' && session && (
        <div className="stack">
          {/* Session Picker + Non-Monday Start Offset */}
          <div className="card row-between" style={{ flexWrap: 'wrap' }}>
            <div className="row-wrap">
              {plan.sessions.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  className={`btn btn-sm ${idx === selectedSessionIdx ? 'btn-primary' : 'btn-ghost'}`}
                  onClick={() => setSelectedSessionIdx(idx)}
                >
                  {DAYS_OF_WEEK[s.dayIndex]}: {s.label}
                </button>
              ))}
            </div>
            <div className="row">
              <label htmlFor="start-day-offset" className="metric-label">
                Week starts:
              </label>
              <select
                id="start-day-offset"
                value={plan.startDayOffset}
                onChange={(e) => regenerateTrainingPlan({ startDayOffset: Number(e.target.value) })}
                style={{ width: 'auto', minHeight: 38, padding: '0.25rem 0.5rem' }}
              >
                {DAYS_OF_WEEK.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Floating / Inline Rest Timer */}
          <div className="card row-between" style={{ flexWrap: 'wrap', background: 'var(--surface-subtle)' }}>
            <div className="row">
              <Timer size={20} color="var(--brand)" aria-hidden="true" />
              <div>
                <strong>{timerLabel}</strong>
                <div className="card-subtitle">
                  Compounds: 3-5 min · Isolations: 1-2 min (JT-9)
                </div>
              </div>
            </div>
            <div className="row-wrap">
              <span className="metric-value" style={{ fontSize: '1.45rem', minWidth: 74, textAlign: 'center' }}>
                {Math.floor(timerSeconds / 60)}:{String(timerSeconds % 60).padStart(2, '0')}
              </span>
              <button type="button" className="btn btn-sm" onClick={() => startRestTimer(90, 'Isolation Rest')}>
                1:30
              </button>
              <button type="button" className="btn btn-sm" onClick={() => startRestTimer(180, 'Compound Rest')}>
                3:00
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setTimerRunning(false);
                  setTimerSeconds(0);
                }}
              >
                Reset
              </button>
            </div>
          </div>

          {/* Warm-Up Protocol (JT-13) */}
          <div className="card">
            <h2 className="card-title">Warm-Up Protocol (JT-13)</h2>
            <ul style={{ margin: '0.45rem 0 0', paddingLeft: '1.2rem', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              {warmUpSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ul>
          </div>

          {/* Exercise Cards */}
          {session.exercises.map((pe) => {
            const ex = EXERCISE_LIBRARY.find((e) => e.id === pe.exerciseId);
            if (!ex) return null;
            const exLogs = loggedSets.filter((s) => s.exerciseId === ex.id);
            return (
              <ExerciseLoggerCard
                key={ex.id}
                exerciseName={ex.name}
                tier={ex.nippardTier}
                muscles={[...ex.primaryMuscles, ...ex.secondaryMuscles]}
                prescription={pe.prescription}
                supersetGroup={pe.supersetGroup}
                notes={pe.notes}
                loggedSets={exLogs}
                onLogSet={(setType, w, r, rir) =>
                  handleLogSet(ex.id, setType, w, r, rir, pe.prescription.restSeconds[0])
                }
                onOpenSwap={() => setSwapTargetId(ex.id)}
              />
            );
          })}

          <button type="button" className="btn btn-primary" onClick={openPostWorkoutReview}>
            <CheckCircle2 size={18} aria-hidden="true" /> Finish Session &amp; 30-Second Review
          </button>
        </div>
      )}

      {/* SUBTAB 2: WEEKLY VOLUME PER MUSCLE (JT-1) */}
      {subTab === 'VOLUME' && (
        <section className="card">
          <h2 className="card-title">Weekly Hard Sets per Muscle (JT-1 Full-Count Method)</h2>
          <p className="card-subtitle" style={{ marginBottom: '0.9rem' }}>
            Target: Beginner 4-12 · Intermediate 8-15 · Advanced 12-20 sets/wk (JT-2). Per-session
            capped at &lt;=10 sets/muscle (JT-4).
          </p>
          <div className="grid-2">
            {ALL_MUSCLE_GROUPS.map((m) => {
              const sets = plan.weeklySetsPerMuscle[m] ?? 0;
              const pct = Math.min(100, Math.round((sets / 20) * 100));
              return (
                <div key={m}>
                  <div className="row-between" style={{ marginBottom: '0.25rem' }}>
                    <strong style={{ fontSize: '0.88rem' }}>{m.replace(/_/g, ' ')}</strong>
                    <span className="badge">{sets} hard sets/wk</span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* SUBTAB 3: MULTI-GYM EQUIPMENT PROFILES */}
      {subTab === 'GYMS' && (
        <section className="card stack">
          <h2 className="card-title">Multi-Gym Profiles (Commercial, Home, Travel)</h2>
          <p className="card-subtitle">
            Switching gyms automatically filters your plan to available machines and preserves
            per-machine PR context.
          </p>
          <div className="row-wrap">
            {state.gyms.map((g) => (
              <button
                key={g.id}
                type="button"
                className={`btn ${g.isActive ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setActiveGym(g.id)}
              >
                {g.name} ({g.equipment.length} items)
              </button>
            ))}
          </div>

          <div className="row-wrap">
            {activeGym.equipment.map((eq) => (
              <span key={eq.id} className="badge">
                {eq.name} {eq.customLabel ? `(${eq.customLabel})` : ''}
              </span>
            ))}
          </div>

          <hr className="divider" />
          <form
            className="grid-3"
            onSubmit={(e) => {
              e.preventDefault();
              addEquipmentToActiveGym(
                newEquipType,
                newEquipLabel.trim() || newEquipType.replace(/_/g, ' ')
              );
              setNewEquipLabel('');
            }}
          >
            <div className="field">
              <label htmlFor="eq-type-sel">Equipment Taxonomy</label>
              <select
                id="eq-type-sel"
                value={newEquipType}
                onChange={(e) => setNewEquipType(e.target.value as EquipmentType)}
              >
                {EQUIPMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="eq-custom-name">Machine Name / Photo ID Label</label>
              <input
                id="eq-custom-name"
                type="text"
                placeholder="e.g., LifeFitness Pulldown #2"
                value={newEquipLabel}
                onChange={(e) => setNewEquipLabel(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary" style={{ alignSelf: 'center' }}>
              <Plus size={15} aria-hidden="true" /> Add to {activeGym.name}
            </button>
          </form>
        </section>
      )}

      {/* SUBTAB 4: SPORTS & INJURIES */}
      {subTab === 'SPORTS_INJURIES' && (
        <div className="grid-2">
          <section className="card stack">
            <h2 className="card-title">Concurrent Sports &amp; Cardio (JT-17)</h2>
            {state.activities.map((a) => (
              <div key={a.id} className="row-between" style={{ padding: '0.5rem 0', borderBottom: '1px solid var(--border)' }}>
                <div>
                  <strong>{a.name}</strong>
                  <div className="card-subtitle">
                    {a.typicalSessionsPerWeek}x/wk · {a.typicalMinutes} min · Impact: {a.impactLevel}
                  </div>
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => removeActivity(a.id)} aria-label={`Remove ${a.name}`}>
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
            ))}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newSportName.trim()) return;
                addActivity({
                  name: newSportName.trim(),
                  category: 'TEAM_SPORT',
                  typicalSessionsPerWeek: newSportFreq,
                  typicalMinutes: 45,
                  impactLevel: 'HIGH',
                  musclesTaxed: ['QUADS', 'HAMSTRINGS', 'CALVES'],
                });
                setNewSportName('');
              }}
              className="stack"
            >
              <div className="field">
                <label htmlFor="sport-add-name">Add Sport / Hobby</label>
                <input id="sport-add-name" type="text" placeholder="Soccer, Ultimate Frisbee, Cycling..." value={newSportName} onChange={(e) => setNewSportName(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="sport-add-freq">Sessions / Week</label>
                <input id="sport-add-freq" type="number" min={1} max={10} value={newSportFreq} onChange={(e) => setNewSportFreq(Number(e.target.value))} />
              </div>
              <button type="submit" className="btn btn-primary btn-sm">
                Add Sport &amp; Adjust Leg Volume
              </button>
            </form>
          </section>

          <section className="card stack">
            <h2 className="card-title">Active Injury Records (JT-12)</h2>
            {state.injuries.length === 0 ? (
              <p className="card-subtitle">No active injuries logged.</p>
            ) : (
              state.injuries.map((inj) => (
                <div key={inj.id} className="row-between" style={{ padding: '0.5rem 0', borderBottom: '1px solid var(--border)' }}>
                  <div>
                    <strong>{inj.bodyRegion.replace(/_/g, ' ')}</strong>{' '}
                    <span className="badge badge-warm">{inj.status}</span>
                    {inj.notes && <div className="card-subtitle">{inj.notes}</div>}
                  </div>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => removeInjury(inj.id)} aria-label={`Clear ${inj.bodyRegion}`}>
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
              ))
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addInjury({
                  bodyRegion: newInjuryRegion,
                  side: 'BOTH',
                  status: 'ACTIVE',
                  professionallyDiagnosed: false,
                  painfulMovements: [],
                  notes: newInjuryNotes.trim() || undefined,
                });
                setNewInjuryNotes('');
              }}
              className="stack"
            >
              <div className="field">
                <label htmlFor="inj-region-sel">Joint / Region</label>
                <select id="inj-region-sel" value={newInjuryRegion} onChange={(e) => setNewInjuryRegion(e.target.value as BodyRegion)}>
                  {(['SHOULDER', 'LOWER_BACK', 'KNEE', 'ELBOW', 'WRIST', 'HIP', 'ANKLE'] as BodyRegion[]).map((r) => (
                    <option key={r} value={r}>
                      {r.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="inj-notes-in">Painful Movements / Notes</label>
                <input id="inj-notes-in" type="text" placeholder="e.g., Overhead pressing feels pinchy" value={newInjuryNotes} onChange={(e) => setNewInjuryNotes(e.target.value)} />
              </div>
              <button type="submit" className="btn btn-primary btn-sm">
                Add Injury &amp; Auto-Filter Exercises
              </button>
            </form>
          </section>
        </div>
      )}

      {/* Instant Machine Swap Modal */}
      <ModalDialog
        open={Boolean(swapTargetId)}
        onClose={() => setSwapTargetId(null)}
        title="Instant Machine / Comfort Swap (JT-12)"
      >
        <p className="card-subtitle">
          Matched to your active gym ({activeGym.name}) &amp; injury screen, ranked by stretch
          tension, joint comfort, and progressability.
        </p>
        {swapAlternatives.length === 0 ? (
          <p className="card-subtitle">No alternatives available with current gym equipment.</p>
        ) : (
          <div className="stack">
            {swapAlternatives.map((alt) => (
              <div key={alt.id} className="card">
                <div className="row-between">
                  <strong>{alt.name}</strong>
                  <span className="badge badge-brand">{alt.nippardTier ?? 'A'}-Tier</span>
                </div>
                <div className="card-subtitle" style={{ margin: '0.25rem 0 0.6rem' }}>
                  Stretch: {alt.stretchTensionScore}/10 · Progressability: {alt.progressabilityScore}/10 ·{' '}
                  {alt.failureSafe ? 'Failure-safe machine/cable' : 'Keep 1-2 RIR'}
                </div>
                <div className="row-wrap">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      if (swapTargetId) swapExerciseInPlan(swapTargetId, alt.id, 'PERMANENT');
                      setSwapTargetId(null);
                    }}
                  >
                    Swap Permanently
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      if (swapTargetId) swapExerciseInPlan(swapTargetId, alt.id, 'THIS_SESSION_ONLY');
                      setSwapTargetId(null);
                    }}
                  >
                    This Session Only
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </ModalDialog>

      {/* 30-Second Post-Workout Review Modal */}
      <ModalDialog
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title="30-Second Post-Workout Check-In"
      >
        <form onSubmit={submitPostWorkoutReview} className="stack">
          <div className="grid-2">
            <div className="field">
              <label htmlFor="rev-rpe">Overall Session RPE (1-10)</label>
              <input id="rev-rpe" type="number" min={1} max={10} value={overallRpe} onChange={(e) => setOverallRpe(Number(e.target.value))} />
            </div>
            <div className="field">
              <label htmlFor="rev-enj">Enjoyment (1-5)</label>
              <input id="rev-enj" type="number" min={1} max={5} value={enjoyment} onChange={(e) => setEnjoyment(Number(e.target.value))} />
            </div>
          </div>

          <fieldset>
            <legend>Per-Exercise Comfort (DOMS vs Sharp Joint Pain)</legend>
            <div className="stack">
              {Object.values(perExReview).map((item) => {
                const exName = EXERCISE_LIBRARY.find((e) => e.id === item.exerciseId)?.name ?? item.exerciseId;
                return (
                  <div key={item.exerciseId} style={{ paddingBottom: '0.5rem', borderBottom: '1px solid var(--border)' }}>
                    <strong style={{ fontSize: '0.9rem' }}>{exName}</strong>
                    <div className="grid-2" style={{ marginTop: '0.35rem' }}>
                      <select
                        aria-label={`${exName} sensation`}
                        value={item.painQuality}
                        onChange={(e) =>
                          setPerExReview((prev) => ({
                            ...prev,
                            [item.exerciseId]: {
                              ...item,
                              painQuality: e.target.value as PainQuality,
                              painScore: e.target.value === 'SHARP_JOINT_PAIN' ? Math.max(4, item.painScore) : 0,
                            },
                          }))
                        }
                      >
                        <option value="NONE">Felt Great (No Pain)</option>
                        <option value="MUSCLE_BURN_DOMS">Normal Muscle Burn / DOMS</option>
                        <option value="SHARP_JOINT_PAIN">Sharp Joint Pain / Pinching</option>
                      </select>
                      {item.painQuality === 'SHARP_JOINT_PAIN' && (
                        <input
                          type="number"
                          min={1}
                          max={10}
                          aria-label={`${exName} pain score 1 to 10`}
                          value={item.painScore}
                          onChange={(e) =>
                            setPerExReview((prev) => ({
                              ...prev,
                              [item.exerciseId]: { ...item, painScore: Number(e.target.value) },
                            }))
                          }
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </fieldset>

          <label className="checkbox-row">
            <input type="checkbox" checked={swellingOrNumbness} onChange={(e) => setSwellingOrNumbness(e.target.checked)} />
            <span>Any acute swelling, numbness, tingling, or rest pain? (Triggers medical red-flag pause)</span>
          </label>

          <button type="submit" className="btn btn-primary">
            Submit Review &amp; Save Workout
          </button>
        </form>
      </ModalDialog>
    </div>
  );
};

interface ExerciseLoggerCardProps {
  exerciseName: string;
  tier?: string;
  muscles: string[];
  prescription: {
    sets: number;
    repRange: [number, number];
    rirTarget: [number, number];
    lastSetToFailure: boolean;
    restSeconds: [number, number];
    eccentricSeconds: [number, number];
  };
  supersetGroup?: string;
  notes?: string;
  loggedSets: LoggedSet[];
  onLogSet: (setType: 'WARMUP' | 'WORKING', weightKg: number, reps: number, rir: number) => void;
  onOpenSwap: () => void;
}

const ExerciseLoggerCard: React.FC<ExerciseLoggerCardProps> = ({
  exerciseName,
  tier,
  muscles,
  prescription,
  supersetGroup,
  notes,
  loggedSets,
  onLogSet,
  onOpenSwap,
}) => {
  const [weight, setWeight] = useState(50);
  const [reps, setReps] = useState(prescription.repRange[0]);
  const [rir, setRir] = useState(prescription.rirTarget[0]);

  return (
    <article className="card">
      <div className="row-between" style={{ flexWrap: 'wrap', marginBottom: '0.45rem' }}>
        <div>
          <div className="row-wrap">
            <strong>{exerciseName}</strong>
            {tier && <span className="badge badge-brand">{tier}-Tier</span>}
            {supersetGroup && <span className="badge badge-accent">{supersetGroup}</span>}
          </div>
          <div className="card-subtitle">
            {prescription.sets} sets &times; {prescription.repRange[0]}-{prescription.repRange[1]} reps ·{' '}
            {prescription.rirTarget[0]}-{prescription.rirTarget[1]} RIR ·{' '}
            {prescription.eccentricSeconds[0]}-{prescription.eccentricSeconds[1]}s eccentric
            {prescription.lastSetToFailure ? ' · Last set to failure safe (JT-7)' : ''}
          </div>
          <div className="card-subtitle">
            Muscles: {muscles.map((m) => m.replace(/_/g, ' ')).join(', ')}
          </div>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenSwap}>
          <ArrowLeftRight size={14} aria-hidden="true" /> Instant Swap
        </button>
      </div>

      {notes && <p className="card-subtitle" style={{ marginBottom: '0.5rem' }}>{notes}</p>}

      {loggedSets.length > 0 && (
        <div className="row-wrap" style={{ marginBottom: '0.6rem' }}>
          {loggedSets.map((s) => (
            <span key={s.timestamp} className={`badge ${s.setType === 'WORKING' ? 'badge-success' : ''}`}>
              {s.setType === 'WARMUP' ? 'WU' : `S${s.setIndex}`}: {s.weightKg}kg &times; {s.reps} ({s.rir} RIR)
            </span>
          ))}
        </div>
      )}

      <div className="row-wrap">
        <input
          type="number"
          aria-label={`${exerciseName} weight kg`}
          value={weight}
          step="2.5"
          min={0}
          style={{ width: 92, minHeight: 42 }}
          onChange={(e) => setWeight(Number(e.target.value))}
        />
        <span className="card-subtitle">kg</span>
        <input
          type="number"
          aria-label={`${exerciseName} reps`}
          value={reps}
          min={1}
          style={{ width: 76, minHeight: 42 }}
          onChange={(e) => setReps(Number(e.target.value))}
        />
        <span className="card-subtitle">reps</span>
        <input
          type="number"
          aria-label={`${exerciseName} RIR`}
          value={rir}
          min={0}
          max={5}
          style={{ width: 68, minHeight: 42 }}
          onChange={(e) => setRir(Number(e.target.value))}
        />
        <span className="card-subtitle">RIR</span>

        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => onLogSet('WARMUP', Math.round(weight * 0.6), reps, 4)}
        >
          + Warm-Up
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => onLogSet('WORKING', weight, reps, rir)}
        >
          <Play size={13} aria-hidden="true" /> Log Working Set
        </button>
      </div>
    </article>
  );
};
