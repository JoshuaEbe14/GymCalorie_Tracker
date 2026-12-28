import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Droplets,
  Dumbbell,
  Eye,
  EyeOff,
  FileBarChart2,
  Flame,
  Footprints,
  HeartPulse,
  HelpCircle,
  ListChecks,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Utensils,
} from 'lucide-react';
import { shouldSuggestBaselineScan } from '../domain/reportEngine';
import { EXERCISE_LIBRARY } from '../domain/training';
import { useApp, type DashboardWidgetId } from '../services/appStore';
import { CircularRing, MacroTargetsCard, SmartwatchAutoStrip } from './EnergyRings';
import { ModalDialog } from './ModalDialog';

interface DashboardViewProps {
  onNavigate: (
    tab: 'dashboard' | 'nutrition' | 'training' | 'reports' | 'progress' | 'coach' | 'settings'
  ) => void;
}

type BurnRange = '7D' | '14D' | '30D';
type LedgerFilter = 'ALL' | 'MEAL' | 'WORKOUT' | 'COACH';

function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 18) return 'Good afternoon';
  return 'Good evening';
}

export const DashboardView: React.FC<DashboardViewProps> = ({ onNavigate }) => {
  const {
    state,
    todayIso,
    recovery,
    dedupedWearables,
    todayLogs,
    todayTotals,
    todayHydrationMl,
    proactiveCheckIns,
    askCoach,
    addHydration,
    toggleDailyTask,
    toggleDashboardWidget,
    moveDashboardWidget,
    resetDashboardWidgets,
    openWhyDrawer,
    runWeeklyCheckIn,
  } = useApp();

  const [burnRange, setBurnRange] = useState<BurnRange>('7D');
  const [ledgerFilter, setLedgerFilter] = useState<LedgerFilter>('ALL');
  const [quickCoachQuery, setQuickCoachQuery] = useState('');
  const [customizeOpen, setCustomizeOpen] = useState(false);

  const safer = state.profile.saferModeEnabled;
  const targets = state.targets;
  const remKcal = Math.max(0, targets.kcal - todayTotals.kcal);
  const remProtein = Math.max(0, Math.round(targets.proteinG - todayTotals.proteinG));
  const todayWatch = dedupedWearables.filter((s) => s.date === todayIso);
  const activeKcal = todayWatch.find((s) => s.type === 'ACTIVE_KCAL')?.value ?? 0;
  const steps = todayWatch.find((s) => s.type === 'STEPS')?.value ?? 0;
  const hrvMs = todayWatch.find((s) => s.type === 'HRV_MS')?.value ?? 62;
  const estimatedTotalBurn = Math.round(targets.estimatedMaintenanceKcal - 350 + activeKcal);
  const hydrationPct = Math.min(100, Math.round((todayHydrationMl / Math.max(1, state.hydrationGoalMl)) * 100));

  // Multi-range burn series (borrowed from Aniq-UI Financial Dashboard multi-range chart)
  const rangeDays = burnRange === '7D' ? 7 : burnRange === '14D' ? 14 : 30;
  const watchBurnSeries = useMemo(() => {
    const raw = dedupedWearables
      .filter((s) => s.type === 'ACTIVE_KCAL')
      .sort((a, b) => a.date.localeCompare(b.date));
    if (raw.length >= rangeDays) return raw.slice(-rangeDays);
    // Backfill older days smoothly when viewing 14D / 30D on a fresh local account
    const out: Array<{ date: string; value: number }> = [];
    const byDate = new Map(raw.map((r) => [r.date, r.value]));
    for (let i = rangeDays - 1; i >= 0; i -= 1) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const existing = byDate.get(iso);
      const synthetic = 340 + ((i * 67) % 210);
      out.push({ date: iso, value: existing ?? synthetic });
    }
    return out;
  }, [dedupedWearables, rangeDays]);
  const maxBurn = Math.max(600, ...watchBurnSeries.map((d) => d.value));

  const nextSession = state.trainingPlan.sessions[0];
  const latestWorkout = state.completedWorkouts[0];
  const scanHint = shouldSuggestBaselineScan(
    state.trainingHistory,
    state.completedWorkouts,
    state.bodyCompReports
  );

  // Hollina / Learnio Inspired 7-Day Visual Schedule Strip
  const weekDays = useMemo(() => {
    const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const now = new Date();
    const jsDay = now.getDay(); // 0=Sun..6=Sat
    const mondayOffset = jsDay === 0 ? -6 : 1 - jsDay;
    const completedDates = new Set(state.completedWorkouts.map((w) => w.date));
    const sessions = state.trainingPlan.sessions;
    const sessionDayMap = new Map<number, string>();
    // Spread planned sessions across the week evenly
    const total = sessions.length;
    const slots =
      total >= 5 ? [0, 1, 2, 4, 5] : total === 4 ? [0, 1, 3, 4] : total === 3 ? [0, 2, 4] : [0, 3];
    sessions.forEach((s, idx) => {
      const slot = slots[idx % slots.length];
      sessionDayMap.set(slot, s.label.split(' ')[0] + ' ' + (s.label.split(' ')[1] ?? ''));
    });

    return labels.map((dayName, idx) => {
      const d = new Date(now);
      d.setDate(now.getDate() + mondayOffset + idx);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const isToday = iso === todayIso;
      const done = completedDates.has(iso);
      const plannedLabel = sessionDayMap.get(idx) ?? 'Recovery';
      return { dayName, dateNum: d.getDate(), iso, isToday, done, plannedLabel, isTraining: sessionDayMap.has(idx) };
    });
  }, [state.completedWorkouts, state.trainingPlan.sessions, todayIso]);

  // Admin Template 2 Quick Daily Habits Checklist
  const completedTasksToday = state.completedDailyTasks[todayIso] ?? [];
  const dailyHabits = [
    {
      id: 'task-protein',
      label: `Hit protein goal (${Math.round(todayTotals.proteinG)}/${targets.proteinG}g)`,
      autoDone: todayTotals.proteinG >= targets.proteinG * 0.9,
      actionTab: 'nutrition' as const,
    },
    {
      id: 'task-hydration',
      label: `Reach daily hydration (${(todayHydrationMl / 1000).toFixed(2)}/${(state.hydrationGoalMl / 1000).toFixed(1)}L)`,
      autoDone: todayHydrationMl >= state.hydrationGoalMl,
      actionTab: null,
    },
    {
      id: 'task-workout',
      label: `Complete ${nextSession?.label ?? 'planned workout'}`,
      autoDone: state.completedWorkouts.some((w) => w.date === todayIso),
      actionTab: 'training' as const,
    },
    {
      id: 'task-steps',
      label: `Hit smartwatch step goal (${steps.toLocaleString()}/${state.smartwatch.dailyStepGoal.toLocaleString()})`,
      autoDone: steps >= state.smartwatch.dailyStepGoal,
      actionTab: null,
    },
  ];

  // Financial Dashboard Inspired Unified Activity Ledger
  const activityLedger = useMemo(() => {
    const items: Array<{
      id: string;
      kind: 'MEAL' | 'WORKOUT' | 'COACH';
      title: string;
      subtitle: string;
      metric: string;
      badge: string;
    }> = [];

    for (const log of [...todayLogs].reverse().slice(0, 5)) {
      items.push({
        id: `meal-${log.id}`,
        kind: 'MEAL',
        title: log.foodName,
        subtitle: `${log.meal.charAt(0) + log.meal.slice(1).toLowerCase()} · ${log.resolvedGrams}g`,
        metric: safer ? `${log.proteinG}g P` : `${log.kcal} kcal · ${log.proteinG}g P`,
        badge: 'Meal',
      });
    }

    for (const wk of state.completedWorkouts.slice(0, 3)) {
      items.push({
        id: `wk-${wk.id}`,
        kind: 'WORKOUT',
        title: wk.sessionLabel,
        subtitle: `${wk.date} · ${wk.durationMinutes} min`,
        metric: `${(wk.totalVolumeKg ?? 0).toLocaleString()} kg`,
        badge: 'Workout',
      });
    }

    for (const act of state.appliedCoachActions.slice(0, 3)) {
      items.push({
        id: `ai-${act.historyId}`,
        kind: 'COACH',
        title: act.title,
        subtitle: `${act.beforeSummary} → ${act.afterSummary}`,
        metric: act.undoneAt ? 'Undone' : 'Confirmed',
        badge: 'AI Coach',
      });
    }

    return ledgerFilter === 'ALL' ? items : items.filter((i) => i.kind === ledgerFilter);
  }, [todayLogs, state.completedWorkouts, state.appliedCoachActions, ledgerFilter, safer]);

  // Weekly planned sessions done (Kinora consistency KPI)
  const plannedCount = Math.max(1, state.trainingPlan.sessions.length);
  const workoutsDoneCount = Math.min(plannedCount, state.completedWorkouts.length);
  const weeklyPlanPct = Math.round((workoutsDoneCount / plannedCount) * 100);

  const handleQuickCoachSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickCoachQuery.trim()) return;
    askCoach(quickCoachQuery.trim());
    setQuickCoachQuery('');
    onNavigate('coach');
  };

  const renderWidget = (id: DashboardWidgetId) => {
    switch (id) {
      /* 1. KINORA 4-TILE ADAPTIVE BENTO KPI STRIP */
      case 'kpi_strip':
        return (
          <section key={id} className="bento-section" aria-label="Daily KPI Summary">
            <div className="kpi-bento-grid">
              {/* KPI 1: Energy / Protein */}
              <article className="kpi-bento-card">
                <div className="row-between">
                  <span className="metric-label">{safer ? 'Protein Today' : 'Calories Left'}</span>
                  <span
                    className="kpi-bento-icon"
                    style={{ background: 'color-mix(in srgb, var(--brand) 13%, transparent)', color: 'var(--brand)' }}
                  >
                    <Utensils size={16} aria-hidden="true" />
                  </span>
                </div>
                <div className="kpi-bento-value">
                  {safer ? `${Math.round(todayTotals.proteinG)}g` : `${remKcal} kcal`}
                </div>
                <div className="row-between kpi-bento-footer" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  <span>{remProtein}g protein left</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ minHeight: 28, padding: '0.15rem 0.45rem', fontSize: '0.74rem' }}
                    onClick={() => onNavigate('nutrition')}
                  >
                    Diary
                  </button>
                </div>
              </article>

              {/* KPI 2: Hydration (Kinora signature widget with 1-tap +/-250ml) */}
              <article className="kpi-bento-card">
                <div className="row-between">
                  <span className="metric-label">Hydration</span>
                  <span
                    className="kpi-bento-icon"
                    style={{ background: 'rgba(14, 165, 233, 0.14)', color: '#0ea5e9' }}
                  >
                    <Droplets size={16} aria-hidden="true" />
                  </span>
                </div>
                <div className="kpi-bento-value">
                  {(todayHydrationMl / 1000).toFixed(2)}L{' '}
                  <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                    / {(state.hydrationGoalMl / 1000).toFixed(1)}L
                  </span>
                </div>
                <div className="row-between kpi-bento-footer" style={{ gap: '0.35rem' }}>
                  <span className="tabular" style={{ fontSize: '0.75rem', color: '#0ea5e9', fontWeight: 700 }}>
                    {hydrationPct}%
                  </span>
                  <div className="row" style={{ gap: '0.25rem' }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label="Subtract 250ml water"
                      style={{ minHeight: 28, padding: '0.15rem 0.4rem' }}
                      onClick={() => addHydration(-250)}
                    >
                      <Minus size={12} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      aria-label="Add 250ml water"
                      style={{ minHeight: 28, padding: '0.15rem 0.5rem', fontSize: '0.74rem' }}
                      onClick={() => addHydration(250)}
                    >
                      +250ml
                    </button>
                  </div>
                </div>
              </article>

              {/* KPI 3: Vitals & Readiness (Kinora vitals block) */}
              <article className="kpi-bento-card">
                <div className="row-between">
                  <span className="metric-label">Vitals &amp; Readiness</span>
                  <span
                    className="kpi-bento-icon"
                    style={{
                      background:
                        recovery.state === 'GREEN_READY'
                          ? 'color-mix(in srgb, var(--success) 15%, transparent)'
                          : 'color-mix(in srgb, var(--warm) 16%, transparent)',
                      color: recovery.state === 'GREEN_READY' ? 'var(--success)' : 'var(--warm)',
                    }}
                  >
                    <HeartPulse size={16} aria-hidden="true" />
                  </span>
                </div>
                <div className="kpi-bento-value">
                  {recovery.sleepHours.toFixed(1)}h{' '}
                  <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                    · HRV {hrvMs}ms
                  </span>
                </div>
                <div className="row-between kpi-bento-footer" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  <span>{recovery.state === 'GREEN_READY' ? 'Ready to train' : 'Lighter recovery day'}</span>
                  <span className="tabular">{steps.toLocaleString()} steps</span>
                </div>
              </article>

              {/* KPI 4: Weekly Plan & Consistency */}
              <article className="kpi-bento-card">
                <div className="row-between">
                  <span className="metric-label">Weekly Effort</span>
                  <span
                    className="kpi-bento-icon"
                    style={{ background: 'color-mix(in srgb, var(--success) 15%, transparent)', color: 'var(--success)' }}
                  >
                    <Flame size={16} aria-hidden="true" />
                  </span>
                </div>
                <div className="kpi-bento-value">
                  {weeklyPlanPct}%{' '}
                  <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                    ({workoutsDoneCount}/{plannedCount} lifts)
                  </span>
                </div>
                <div className="row-between kpi-bento-footer" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  <span>
                    {safer ? 'Consistency tracked' : `${state.profile.gamificationSettings.currentStreakDays}d streak`}
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ minHeight: 28, padding: '0.15rem 0.45rem', fontSize: '0.74rem' }}
                    onClick={() => onNavigate('progress')}
                  >
                    Squad
                  </button>
                </div>
              </article>
            </div>
          </section>
        );

      /* 2. HOLLINA / LEARNIO INSPIRED 7-DAY SCHEDULE & RECOVERY STRIP */
      case 'weekly_calendar':
        return (
          <section key={id} className="card bento-section" aria-label="7-Day Training Schedule">
            <div className="row-between" style={{ marginBottom: '0.7rem', flexWrap: 'wrap', gap: '0.4rem' }}>
              <div className="row" style={{ gap: '0.45rem' }}>
                <CalendarDays size={16} color="var(--brand)" aria-hidden="true" />
                <h2 className="card-title">This Week’s Split &amp; Recovery</h2>
                {state.travelModeEnabled && <span className="badge badge-warm">Travel Mode</span>}
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => onNavigate('training')}
              >
                Open Split <ChevronRight size={14} aria-hidden="true" />
              </button>
            </div>

            <div className="week-calendar-grid">
              {weekDays.map((d) => (
                <button
                  key={d.iso}
                  type="button"
                  className={`week-day-pill ${d.isToday ? 'today' : ''} ${d.done ? 'completed' : ''}`}
                  onClick={() => onNavigate('training')}
                  title={`${d.dayName} ${d.dateNum}: ${d.plannedLabel}`}
                >
                  <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                    {d.dayName}
                  </span>
                  <strong className="tabular" style={{ fontSize: '0.96rem' }}>
                    {d.dateNum}
                  </strong>
                  <span
                    style={{
                      fontSize: '0.67rem',
                      fontWeight: 600,
                      color: d.done ? 'var(--success)' : d.isTraining ? 'var(--brand)' : 'var(--text-muted)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      maxWidth: '100%',
                    }}
                  >
                    {d.done ? '✓ Done' : d.plannedLabel}
                  </span>
                </button>
              ))}
            </div>
          </section>
        );

      /* 3. KINORA + CRONOMETER ENERGY RINGS, MACROS & ADMIN 2 AI QUICK-ASK BAR */
      case 'energy_macros':
        return (
          <div key={id} className="stack bento-section" style={{ gap: '0.85rem' }}>
            {/* Admin Template 2 MCP-Style Inline AI Coach Quick-Ask Bar */}
            <form onSubmit={handleQuickCoachSubmit} className="ai-quickbar">
              <Sparkles size={16} color="var(--brand)" aria-hidden="true" />
              <label htmlFor="dash-ai-quick" className="visually-hidden">
                Ask EvidFit AI Coach
              </label>
              <input
                id="dash-ai-quick"
                type="text"
                placeholder="Ask AI Coach: “Log 150g chicken”, “Swap bench press”, “Lower calories by 150”…"
                value={quickCoachQuery}
                onChange={(e) => setQuickCoachQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && e.nativeEvent.isComposing) e.preventDefault();
                }}
              />
              {proactiveCheckIns.length > 0 && (
                <button
                  type="button"
                  className="badge badge-warm"
                  style={{ border: 'none', cursor: 'pointer', flexShrink: 0 }}
                  onClick={() => onNavigate('coach')}
                  title="Review proactive AI Coach proposals"
                >
                  {proactiveCheckIns.length} Check-In{proactiveCheckIns.length > 1 ? 's' : ''}
                </button>
              )}
              <button type="submit" className="btn btn-primary btn-sm" style={{ flexShrink: 0 }}>
                <Send size={13} aria-hidden="true" /> Ask
              </button>
            </form>

            <div className="grid-2">
              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">Energy Summary</h2>
                    <p className="card-subtitle">
                      {safer
                        ? 'SaferMode active — tracking protein, fiber & movement'
                        : 'Target stays steady; watch burn tracks activity progress'}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => onNavigate('nutrition')}
                  >
                    Diary <ChevronRight size={14} aria-hidden="true" />
                  </button>
                </div>

                {safer ? (
                  <div className="energy-rings-grid">
                    <CircularRing
                      value={todayTotals.proteinG}
                      max={targets.proteinG}
                      label="Protein"
                      sublabel={`Goal ${targets.proteinG}g`}
                      color="var(--protein)"
                      unit="g"
                    />
                    <CircularRing
                      value={steps}
                      max={state.smartwatch.dailyStepGoal}
                      label="Steps"
                      sublabel="Watch auto"
                      color="var(--brand)"
                      unit="steps"
                    />
                    <CircularRing
                      value={recovery.sleepHours}
                      max={8}
                      label="Sleep"
                      sublabel={recovery.state === 'GREEN_READY' ? 'Ready' : 'Recover'}
                      color="var(--fiber)"
                      unit="hrs"
                    />
                  </div>
                ) : (
                  <div className="energy-rings-grid">
                    <CircularRing
                      value={todayTotals.kcal}
                      max={targets.kcal}
                      label="Consumed"
                      sublabel={`of ${targets.kcal}`}
                      color="var(--brand)"
                    />
                    <CircularRing
                      value={estimatedTotalBurn}
                      max={targets.estimatedMaintenanceKcal + 400}
                      label="Watch Burned"
                      sublabel={`+${activeKcal} active`}
                      color="var(--success)"
                    />
                    <CircularRing
                      value={remKcal}
                      max={targets.kcal}
                      label="Remaining"
                      sublabel="Adaptive budget"
                      color="var(--carbs)"
                    />
                  </div>
                )}
              </section>

              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">Macro Targets</h2>
                    <p className="card-subtitle">
                      {remProtein}g protein left · {state.dietaryProfile.pattern.toLowerCase()} diet
                      {state.dietaryProfile.allergies.length > 0
                        ? ` · avoiding ${state.dietaryProfile.allergies.join(', ')}`
                        : ''}
                    </p>
                  </div>
                  {!safer && (
                    <span className="badge badge-brand tabular">
                      <Flame size={12} aria-hidden="true" />{' '}
                      {state.profile.gamificationSettings.currentStreakDays}d streak
                    </span>
                  )}
                </div>
                <MacroTargetsCard
                  protein={todayTotals.proteinG}
                  proteinTarget={targets.proteinG}
                  carbs={todayTotals.carbG}
                  carbsTarget={targets.carbG}
                  fat={todayTotals.fatG}
                  fatTarget={targets.fatG}
                  fiber={todayTotals.fiberG}
                  fiberTarget={targets.fiberG}
                  saferMode={safer}
                />
              </section>
            </div>
          </div>
        );

      /* 4. KINORA NEXT WORKOUT + FINANCIAL DASHBOARD MULTI-RANGE (7D/14D/30D) CHART */
      case 'workout_vitals':
        return (
          <div key={id} className="grid-2 bento-section">
            <section className="card">
              <div className="card-header">
                <div>
                  <div className="row-wrap" style={{ marginBottom: '0.25rem' }}>
                    <span className="badge badge-brand">
                      {state.trainingGoalPreset.replace(/_/g, ' ')}
                    </span>
                    <span className="badge">1RM Loads Ready</span>
                  </div>
                  <h2 className="card-title" style={{ fontSize: '1.15rem' }}>
                    {nextSession?.label ?? 'Upper A'}
                  </h2>
                  <p className="card-subtitle">
                    {state.trainingPlan.splitName} · ~{nextSession?.estimatedMinutes ?? 45} min
                  </p>
                </div>
                <Dumbbell size={20} color="var(--brand)" aria-hidden="true" />
              </div>

              <div className="stack" style={{ gap: '0.45rem', marginBottom: '1rem' }}>
                {nextSession?.exercises.slice(0, 4).map((pe) => {
                  const ex = EXERCISE_LIBRARY.find((e) => e.id === pe.exerciseId);
                  if (!ex) return null;
                  return (
                    <div
                      key={ex.id}
                      className="row-between"
                      style={{
                        padding: '0.5rem 0.7rem',
                        borderRadius: 10,
                        background: 'var(--surface-subtle)',
                        fontSize: '0.86rem',
                      }}
                    >
                      <span style={{ fontWeight: 600 }}>{ex.name}</span>
                      <span className="tabular" style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
                        {pe.prescription.sets}&times;{pe.prescription.repRange[0]}-
                        {pe.prescription.repRange[1]} ·{' '}
                        <strong style={{ color: 'var(--brand)' }}>
                          {pe.prescription.targetWeightKg ?? 50} kg
                        </strong>
                      </span>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                className="btn btn-primary"
                style={{ width: '100%' }}
                onClick={() => onNavigate('training')}
              >
                Start Workout
              </button>

              {latestWorkout?.weightEquivalent && (
                <div
                  className="row"
                  style={{
                    marginTop: '0.75rem',
                    padding: '0.55rem 0.75rem',
                    borderRadius: 11,
                    background: 'color-mix(in srgb, var(--success) 10%, var(--surface-subtle))',
                    fontSize: '0.82rem',
                  }}
                >
                  <span style={{ fontSize: '1.2rem' }} aria-hidden="true">
                    {latestWorkout.weightEquivalent.emoji}
                  </span>
                  <span>
                    Last session: lifted{' '}
                    <strong>{latestWorkout.weightEquivalent.volumeKg.toLocaleString()} kg</strong> —
                    equivalent to <strong>{latestWorkout.weightEquivalent.displayHeadline}</strong>!
                  </span>
                </div>
              )}
            </section>

            {/* Financial Dashboard Multi-Range Burn & Activity Chart */}
            <section className="card">
              <div className="card-header" style={{ flexWrap: 'wrap', gap: '0.45rem' }}>
                <div>
                  <h2 className="card-title">Active Burn Analytics</h2>
                  <p className="card-subtitle">
                    {burnRange} smartwatch active calories &amp; readiness
                  </p>
                </div>
                <div className="row" style={{ gap: '0.25rem' }} role="group" aria-label="Chart range">
                  {(['7D', '14D', '30D'] as BurnRange[]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      className={`btn btn-sm ${burnRange === r ? 'btn-primary' : 'btn-ghost'}`}
                      style={{ minHeight: 30, padding: '0.2rem 0.55rem', fontSize: '0.74rem' }}
                      onClick={() => setBurnRange(r)}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${Math.max(1, watchBurnSeries.length)}, minmax(0, 1fr))`,
                  gap: burnRange === '30D' ? '0.18rem' : '0.4rem',
                  alignItems: 'end',
                  height: 132,
                  padding: '0.5rem 0.2rem 0.2rem',
                }}
              >
                {watchBurnSeries.map((day, idx) => {
                  const hPct = Math.max(14, Math.round((day.value / maxBurn) * 100));
                  const isToday = day.date === todayIso;
                  const showLabel =
                    burnRange === '7D' || (burnRange === '14D' && idx % 2 === 0) || idx % 6 === 0 || isToday;
                  return (
                    <div
                      key={day.date}
                      title={`${day.date}: ${safer ? 'logged' : `${day.value} kcal`}`}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '0.25rem',
                        height: '100%',
                        justifyContent: 'flex-end',
                      }}
                    >
                      {burnRange === '7D' && (
                        <span
                          className="tabular"
                          style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 600 }}
                        >
                          {safer ? '•' : day.value}
                        </span>
                      )}
                      <div
                        style={{
                          width: '100%',
                          maxWidth: burnRange === '30D' ? 12 : 30,
                          height: `${hPct}%`,
                          borderRadius: '6px 6px 3px 3px',
                          background: isToday
                            ? 'var(--brand)'
                            : 'color-mix(in srgb, var(--success) 58%, var(--surface-subtle))',
                          transition: 'height 0.25s ease',
                        }}
                      />
                      <span style={{ fontSize: '0.66rem', color: 'var(--text-muted)', minHeight: 14 }}>
                        {showLabel ? (isToday ? 'Now' : day.date.slice(8)) : ''}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div
                className="row-between"
                style={{
                  marginTop: '0.8rem',
                  paddingTop: '0.7rem',
                  borderTop: '1px solid var(--border)',
                  flexWrap: 'wrap',
                  gap: '0.4rem',
                }}
              >
                <span className="row" style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  <Footprints size={15} color="var(--success)" aria-hidden="true" />
                  {steps.toLocaleString()} steps · {recovery.sleepHours.toFixed(1)}h sleep
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => onNavigate('coach')}
                >
                  <Sparkles size={13} aria-hidden="true" /> Ask Coach
                </button>
              </div>
            </section>
          </div>
        );

      /* 5. KINORA HYDRATION + ADMIN 2 DAILY HABITS CHECKLIST */
      case 'habits_hydration':
        return (
          <div key={id} className="grid-2 bento-section">
            <section className="card stack" style={{ gap: '0.7rem' }}>
              <div className="row-between">
                <div>
                  <h2 className="card-title">
                    <ListChecks size={16} color="var(--brand)" aria-hidden="true" /> Today’s Habits
                  </h2>
                  <p className="card-subtitle">Simple daily anchors that drive consistency</p>
                </div>
                <span className="badge badge-success tabular">
                  {dailyHabits.filter((h) => h.autoDone || completedTasksToday.includes(h.id)).length}/
                  {dailyHabits.length}
                </span>
              </div>

              <div className="stack" style={{ gap: '0.45rem' }}>
                {dailyHabits.map((h) => {
                  const checked = h.autoDone || completedTasksToday.includes(h.id);
                  return (
                    <div
                      key={h.id}
                      className="row-between"
                      style={{
                        padding: '0.5rem 0.7rem',
                        borderRadius: 11,
                        background: checked
                          ? 'color-mix(in srgb, var(--success) 10%, var(--surface-subtle))'
                          : 'var(--surface-subtle)',
                      }}
                    >
                      <label className="checkbox-row" style={{ flex: 1 }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleDailyTask(h.id)}
                        />
                        <span
                          style={{
                            fontSize: '0.86rem',
                            textDecoration: checked ? 'line-through' : 'none',
                            color: checked ? 'var(--text-muted)' : 'var(--text)',
                          }}
                        >
                          {h.label}
                        </span>
                      </label>
                      {h.actionTab && !checked && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ minHeight: 28, padding: '0.15rem 0.5rem', fontSize: '0.74rem' }}
                          onClick={() => onNavigate(h.actionTab!)}
                        >
                          Go
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="card stack" style={{ gap: '0.75rem' }}>
              <div className="row-between">
                <div>
                  <h2 className="card-title">
                    <Droplets size={16} color="#0ea5e9" aria-hidden="true" /> Hydration Tracker
                  </h2>
                  <p className="card-subtitle">
                    {todayHydrationMl} ml of {state.hydrationGoalMl} ml daily goal
                  </p>
                </div>
                <span className="badge badge-brand tabular">{hydrationPct}%</span>
              </div>

              <div className="hydration-bar-track" role="progressbar" aria-valuenow={hydrationPct} aria-valuemin={0} aria-valuemax={100}>
                <div className="hydration-bar-fill" style={{ width: `${hydrationPct}%` }} />
              </div>

              <div className="row-wrap" style={{ gap: '0.45rem' }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => addHydration(250)}>
                  +250 ml Glass
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => addHydration(500)}>
                  +500 ml Bottle
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => addHydration(-250)}>
                  -250 ml
                </button>
              </div>

              {scanHint.showHint && (
                <div className="notice-box row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div style={{ flex: 1, minWidth: 160, fontSize: '0.8rem' }}>
                    <strong>
                      <FileBarChart2 size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} aria-hidden="true" />
                      {scanHint.title}
                    </strong>
                    <div className="card-subtitle" style={{ fontSize: '0.75rem' }}>
                      Upload an InBody / DEXA report for tailored targets.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onNavigate('reports')}
                  >
                    Reports
                  </button>
                </div>
              )}
            </section>
          </div>
        );

      /* 6. FINANCIAL DASHBOARD UNIFIED ACTIVITY LEDGER */
      case 'activity_ledger':
        return (
          <section key={id} className="card stack bento-section" aria-label="Recent Activity Ledger">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <h2 className="card-title">Recent Activity Ledger</h2>
                <p className="card-subtitle">
                  Unified log of today’s meals, completed sessions &amp; confirmed AI Coach updates
                </p>
              </div>
              <div className="row-wrap" style={{ gap: '0.3rem' }} role="group" aria-label="Filter activity">
                {(['ALL', 'MEAL', 'WORKOUT', 'COACH'] as LedgerFilter[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    className={`btn btn-sm ${ledgerFilter === f ? 'btn-primary' : 'btn-ghost'}`}
                    style={{ minHeight: 30, padding: '0.2rem 0.55rem', fontSize: '0.75rem' }}
                    onClick={() => setLedgerFilter(f)}
                  >
                    {f === 'ALL' ? 'All' : f === 'MEAL' ? 'Meals' : f === 'WORKOUT' ? 'Workouts' : 'AI Coach'}
                  </button>
                ))}
              </div>
            </div>

            {activityLedger.length === 0 ? (
              <div className="notice-box" style={{ fontSize: '0.84rem' }}>
                No activity in this category yet today.
              </div>
            ) : (
              <div className="stack" style={{ gap: '0.45rem' }}>
                {activityLedger.map((item) => (
                  <div key={item.id} className="ledger-row">
                    <div style={{ minWidth: 0 }}>
                      <div className="row-wrap" style={{ gap: '0.35rem' }}>
                        <span
                          className={`badge ${
                            item.kind === 'WORKOUT'
                              ? 'badge-success'
                              : item.kind === 'COACH'
                                ? 'badge-warm'
                                : 'badge-brand'
                          }`}
                        >
                          {item.badge}
                        </span>
                        <strong style={{ fontSize: '0.88rem' }}>{item.title}</strong>
                      </div>
                      <div className="card-subtitle" style={{ fontSize: '0.76rem', marginTop: 2 }}>
                        {item.subtitle}
                      </div>
                    </div>
                    <strong className="tabular" style={{ fontSize: '0.84rem', whiteSpace: 'nowrap' }}>
                      {item.metric}
                    </strong>
                  </div>
                ))}
              </div>
            )}
          </section>
        );
    }
  };

  return (
    <div className="stack" style={{ gap: '1.05rem' }}>
      {/* Personalized Greeting Header (Kinora + Admin Template 2) */}
      <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.6rem' }}>
        <div>
          <h1 className="page-title">
            {getGreeting()}, {state.profile.displayName}
          </h1>
          <p className="card-subtitle">
            {new Date().toLocaleDateString(undefined, {
              weekday: 'long',
              month: 'short',
              day: 'numeric',
            })}{' '}
            · {state.dietPhase.type.replace(/_/g, ' ')} Phase
          </p>
        </div>
        <div className="row-wrap" style={{ gap: '0.4rem' }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setCustomizeOpen(true)}
            title="Show, hide, or reorder your dashboard widgets"
          >
            <SlidersHorizontal size={14} aria-hidden="true" /> Customize
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => openWhyDrawer()}>
            <HelpCircle size={15} aria-hidden="true" /> Why?
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={runWeeklyCheckIn}>
            <RefreshCw size={14} aria-hidden="true" /> Check-In
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onNavigate('nutrition')}
          >
            <Plus size={15} aria-hidden="true" /> Log Food
          </button>
        </div>
      </div>

      {/* Automatic Smartwatch Sync Live Strip */}
      <SmartwatchAutoStrip />

      {/* Customizable Bento Widget Stack */}
      {state.dashboardWidgets
        .filter((w) => w.visible)
        .map((w) => renderWidget(w.id))}

      {/* Customize Dashboard Layout Modal (Admin Template 2 Pattern) */}
      <ModalDialog
        open={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        title="Customize Today Dashboard"
      >
        <div className="stack" style={{ gap: '0.6rem' }}>
          <p className="card-subtitle">
            Reorder or toggle widgets to build your ideal daily fitness view. Changes save
            automatically on your device.
          </p>
          {state.dashboardWidgets.map((w, idx) => (
            <div
              key={w.id}
              className="row-between"
              style={{
                padding: '0.6rem 0.75rem',
                borderRadius: 12,
                background: 'var(--surface-subtle)',
                gap: '0.5rem',
              }}
            >
              <div>
                <strong style={{ fontSize: '0.88rem' }}>{w.label}</strong>
                <div className="card-subtitle" style={{ fontSize: '0.73rem' }}>
                  Pattern: {w.sourceTag}
                </div>
              </div>
              <div className="row" style={{ gap: '0.25rem' }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-label={`Move ${w.label} up`}
                  disabled={idx === 0}
                  onClick={() => moveDashboardWidget(w.id, 'UP')}
                >
                  <ArrowUp size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-label={`Move ${w.label} down`}
                  disabled={idx === state.dashboardWidgets.length - 1}
                  onClick={() => moveDashboardWidget(w.id, 'DOWN')}
                >
                  <ArrowDown size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${w.visible ? 'btn-primary' : 'btn-ghost'}`}
                  aria-label={w.visible ? `Hide ${w.label}` : `Show ${w.label}`}
                  onClick={() => toggleDashboardWidget(w.id)}
                >
                  {w.visible ? <Eye size={13} aria-hidden="true" /> : <EyeOff size={13} aria-hidden="true" />}
                </button>
              </div>
            </div>
          ))}

          <div className="row-between" style={{ paddingTop: '0.35rem' }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={resetDashboardWidgets}>
              <RotateCcw size={13} aria-hidden="true" /> Reset Default
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setCustomizeOpen(false)}>
              <CheckCircle2 size={14} aria-hidden="true" /> Done
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
};
