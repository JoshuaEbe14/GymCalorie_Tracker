import React from 'react';
import {
  ChevronRight,
  Dumbbell,
  FileBarChart2,
  Flame,
  Footprints,
  HeartPulse,
  HelpCircle,
  Plus,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { shouldSuggestBaselineScan } from '../domain/reportEngine';
import { EXERCISE_LIBRARY } from '../domain/training';
import { useApp } from '../services/appStore';
import { CircularRing, MacroTargetsCard, SmartwatchAutoStrip } from './EnergyRings';

interface DashboardViewProps {
  onNavigate: (
    tab: 'dashboard' | 'nutrition' | 'training' | 'reports' | 'progress' | 'coach' | 'settings'
  ) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ onNavigate }) => {
  const {
    state,
    todayIso,
    recovery,
    dedupedWearables,
    todayTotals,
    openWhyDrawer,
    runWeeklyCheckIn,
  } = useApp();

  const safer = state.profile.saferModeEnabled;
  const targets = state.targets;
  const remKcal = Math.max(0, targets.kcal - todayTotals.kcal);
  const todayWatch = dedupedWearables.filter((s) => s.date === todayIso);
  const activeKcal = todayWatch.find((s) => s.type === 'ACTIVE_KCAL')?.value ?? 0;
  const steps = todayWatch.find((s) => s.type === 'STEPS')?.value ?? 0;
  const estimatedTotalBurn = Math.round(targets.estimatedMaintenanceKcal - 350 + activeKcal);

  // Build 7-day smartwatch active calorie history for clean visual bar chart
  const last7WatchBurn = dedupedWearables
    .filter((s) => s.type === 'ACTIVE_KCAL')
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-7);
  const maxBurn = Math.max(600, ...last7WatchBurn.map((d) => d.value));

  const nextSession = state.trainingPlan.sessions[0];
  const latestWorkout = state.completedWorkouts[0];
  const scanHint = shouldSuggestBaselineScan(
    state.trainingHistory,
    state.completedWorkouts,
    state.bodyCompReports
  );

  return (
    <div className="stack" style={{ gap: '1.1rem' }}>
      {/* Clean Page Header */}
      <div className="row-between" style={{ flexWrap: 'wrap' }}>
        <div>
          <h1 className="page-title">Today</h1>
          <p className="card-subtitle">
            {new Date().toLocaleDateString(undefined, {
              weekday: 'long',
              month: 'short',
              day: 'numeric',
            })}{' '}
            · {state.dietPhase.type.replace(/_/g, ' ')} Phase
          </p>
        </div>
        <div className="row-wrap">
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

      {/* Gentle Baseline Body Scan Hint for New Starters / No Scan Yet */}
      {scanHint.showHint && (
        <div className="notice-box row-between" style={{ flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <strong style={{ fontSize: '0.9rem' }}>
              <FileBarChart2 size={14} style={{ verticalAlign: '-2px', marginRight: 6 }} aria-hidden="true" />
              {scanHint.title}
            </strong>
            <div className="card-subtitle" style={{ marginTop: 2 }}>
              Get a quick InBody / DEXA scan and upload the photo in Reports to get personalized
              plan suggestions.
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onNavigate('reports')}
          >
            Open Reports
          </button>
        </div>
      )}

      {/* Cronometer-Inspired Energy Summary + Macro Targets */}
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
                {Math.max(0, Math.round(targets.proteinG - todayTotals.proteinG))}g protein left
                today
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

      {/* Hevy-Style Next Workout + 7-Day Automatic Smartwatch Progress */}
      <div className="grid-2">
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
                Last session: lifted <strong>{latestWorkout.weightEquivalent.volumeKg.toLocaleString()} kg</strong> — equivalent to{' '}
                <strong>{latestWorkout.weightEquivalent.displayHeadline}</strong>!
              </span>
            </div>
          )}
        </section>

        {/* 7-Day Smartwatch Calorie Burn & Readiness Progress */}
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Smartwatch Burn Progress</h2>
              <p className="card-subtitle">7-day automatic active calories &amp; readiness</p>
            </div>
            <span
              className={`badge ${
                recovery.state === 'GREEN_READY' ? 'badge-success' : 'badge-warm'
              }`}
            >
              <HeartPulse size={12} aria-hidden="true" />
              {recovery.state === 'GREEN_READY' ? 'Ready to Push' : 'Recovery Mode'}
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${Math.max(1, last7WatchBurn.length)}, 1fr)`,
              gap: '0.5rem',
              alignItems: 'end',
              height: 122,
              padding: '0.5rem 0.25rem 0.25rem',
            }}
          >
            {last7WatchBurn.map((day) => {
              const hPct = Math.max(16, Math.round((day.value / maxBurn) * 100));
              const isToday = day.date === todayIso;
              return (
                <div
                  key={day.date}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '0.3rem',
                    height: '100%',
                    justifyContent: 'flex-end',
                  }}
                >
                  <span
                    className="tabular"
                    style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}
                  >
                    {safer ? '•' : day.value}
                  </span>
                  <div
                    style={{
                      width: '100%',
                      maxWidth: 32,
                      height: `${hPct}%`,
                      borderRadius: '8px 8px 4px 4px',
                      background: isToday
                        ? 'var(--brand)'
                        : 'color-mix(in srgb, var(--success) 55%, var(--surface-subtle))',
                      transition: 'height 0.3s ease',
                    }}
                  />
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                    {isToday ? 'Today' : day.date.slice(8)}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="row-between" style={{ marginTop: '0.8rem', paddingTop: '0.7rem', borderTop: '1px solid var(--border)' }}>
            <span className="row" style={{ fontSize: '0.83rem', color: 'var(--text-muted)' }}>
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
    </div>
  );
};
