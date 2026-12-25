import React from 'react';
import {
  Activity,
  Award,
  Flame,
  HeartPulse,
  HelpCircle,
  RefreshCw,
  Shield,
  Sparkles,
  Utensils,
} from 'lucide-react';
import { GoalService, NutritionPlanner } from '../domain/nutrition';
import { SafetyGuard } from '../domain/safetyGuard';
import { useApp } from '../services/appStore';

interface DashboardViewProps {
  onNavigate: (tab: 'dashboard' | 'nutrition' | 'training' | 'progress' | 'coach' | 'settings') => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ onNavigate }) => {
  const {
    state,
    latestWeightKg,
    bfpEstimate,
    bodyAssessment,
    recovery,
    dedupedWearables,
    todayTotals,
    openWhyDrawer,
    runWeeklyCheckIn,
    startDietBreak,
  } = useApp();

  const safer = state.profile.saferModeEnabled;
  const targets = state.targets;
  const remKcal = Math.max(0, targets.kcal - todayTotals.kcal);
  const remProtein = Number(Math.max(0, targets.proteinG - todayTotals.proteinG).toFixed(1));
  const proteinPct = Math.min(100, Math.round((todayTotals.proteinG / Math.max(1, targets.proteinG)) * 100));
  const kcalPct = Math.min(100, Math.round((todayTotals.kcal / Math.max(1, targets.kcal)) * 100));
  const fiberPct = Math.min(100, Math.round((todayTotals.fiberG / Math.max(1, targets.fiberG)) * 100));

  const steps = dedupedWearables.find((s) => s.type === 'STEPS')?.value ?? 0;
  const activeKcal = dedupedWearables.find((s) => s.type === 'ACTIVE_KCAL')?.value ?? 0;
  const dietBreakSuggestion = NutritionPlanner.scheduleDietBreak(state.dietPhase);
  const riskAlerts = SafetyGuard.detectRiskPatterns(state.foodLogs, state.measurements, state.profile.sex);
  const timeline =
    state.goal.targetBodyFatPct !== undefined
      ? GoalService.projectTimeline(
          latestWeightKg,
          bfpEstimate.pct,
          state.goal.targetBodyFatPct,
          state.goal.weeklyRatePct
        )
      : null;

  const recoveryBadgeClass =
    recovery.state === 'GREEN_READY'
      ? 'badge-success'
      : recovery.state === 'YELLOW_MODERATE'
        ? 'badge-warm'
        : 'badge-accent';

  return (
    <div className="stack" style={{ gap: '1rem' }}>
      {/* Hero greeting & quick actions */}
      <section className="card">
        <div className="row-between" style={{ flexWrap: 'wrap' }}>
          <div>
            <div className="row-wrap" style={{ marginBottom: '0.35rem' }}>
              <span className="badge badge-brand">Phase: {state.dietPhase.type.replace(/_/g, ' ')}</span>
              <span className="badge">
                {targets.method === 'ADAPTIVE_TDEE' ? 'Adaptive TDEE Active (JD-1)' : 'Formula Baseline (14d -> Adaptive)'}
              </span>
              {safer && (
                <span className="badge badge-success">
                  <Shield size={12} aria-hidden="true" /> SaferMode Active (MH-3)
                </span>
              )}
            </div>
            <h1 className="card-title" style={{ fontSize: '1.35rem' }}>
              Good day, {state.profile.displayName}
            </h1>
            <p className="card-subtitle">
              Adherence-neutral tracking: consistency over perfection. No red food-shaming alerts.
            </p>
          </div>

          <div className="row-wrap">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => openWhyDrawer()}>
              <HelpCircle size={16} aria-hidden="true" /> Why? ({state.decisionRecords.length})
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={runWeeklyCheckIn}>
              <RefreshCw size={15} aria-hidden="true" /> Weekly Check-In
            </button>
          </div>
        </div>
      </section>

      {/* Safety / Risk Pattern Alerts */}
      {riskAlerts.map((alert) => (
        <div key={alert.code} className="caution-box" role="status">
          <strong>Gentle Check-In:</strong> {alert.message}
        </div>
      ))}

      {/* Diet Break Banner (JD-9) */}
      {dietBreakSuggestion && (
        <div className="notice-box row-between" style={{ flexWrap: 'wrap' }}>
          <div>
            <strong>12-Week Diet Break Unlocked (JD-9)</strong>
            <p className="card-subtitle">
              You have completed {state.dietPhase.weeksInPhase} weeks of cutting. A 2-week maintenance
              break restores performance and adherence.
            </p>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={startDietBreak}>
            Start 2-Week Break
          </button>
        </div>
      )}

      {/* Primary Metrics Grid */}
      <div className="grid-2">
        {/* Protein & Energy Budget */}
        <article className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Today’s Nutrition</h2>
              <p className="card-subtitle">
                {safer
                  ? 'SaferMode hides calorie numbers to keep focus on nourishing protein & fiber habits.'
                  : 'Protein highlighted first; energy budget is adherence-neutral (JD-7, JD-11).'}
              </p>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('nutrition')}>
              <Utensils size={14} aria-hidden="true" /> Log Food
            </button>
          </div>

          <div className="stack">
            <div>
              <div className="row-between">
                <span className="metric-label">Remaining Protein (Priority)</span>
                <strong>
                  {remProtein} g to go ({todayTotals.proteinG} / {targets.proteinG} g)
                </strong>
              </div>
              <div className="progress-track" style={{ marginTop: '0.35rem' }}>
                <div className="progress-fill" style={{ width: `${proteinPct}%` }} />
              </div>
            </div>

            {!safer ? (
              <div>
                <div className="row-between">
                  <span className="metric-label">Energy Budget</span>
                  <strong>
                    {remKcal} kcal left ({todayTotals.kcal} / {targets.kcal} kcal)
                  </strong>
                </div>
                <div className="progress-track" style={{ marginTop: '0.35rem' }}>
                  <div
                    className="progress-fill"
                    style={{ width: `${kcalPct}%`, background: 'var(--accent)' }}
                  />
                </div>
                <div className="row-wrap" style={{ marginTop: '0.55rem' }}>
                  <span className="badge">Carbs: {todayTotals.carbG} / {targets.carbG}g</span>
                  <span className="badge">Fat: {todayTotals.fatG} / {targets.fatG}g</span>
                  <span className="badge">Fiber: {todayTotals.fiberG} / {targets.fiberG}g</span>
                </div>
              </div>
            ) : (
              <div>
                <div className="row-between">
                  <span className="metric-label">Daily Fiber Habit (14g / 1,000 kcal, JD-8)</span>
                  <strong>
                    {todayTotals.fiberG} / {targets.fiberG} g
                  </strong>
                </div>
                <div className="progress-track" style={{ marginTop: '0.35rem' }}>
                  <div className="progress-fill" style={{ width: `${fiberPct}%`, background: 'var(--success)' }} />
                </div>
              </div>
            )}
          </div>
        </article>

        {/* Recovery Readiness & Honest Wearables (MH-1, JD-14) */}
        <article className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Recovery &amp; Activity</h2>
              <p className="card-subtitle">Deduplicated across wearable &amp; phone sensors</p>
            </div>
            <span className={`badge ${recoveryBadgeClass}`}>
              <HeartPulse size={13} aria-hidden="true" />
              {recovery.state.replace(/_/g, ' ')}
            </span>
          </div>

          <p style={{ margin: '0 0 0.7rem', fontSize: '0.9rem' }}>{recovery.explanation}</p>

          <div className="grid-3">
            <div style={{ padding: '0.6rem', borderRadius: 10, background: 'var(--surface-subtle)' }}>
              <div className="metric-label">Steps</div>
              <div style={{ fontSize: '1.2rem', fontWeight: 800 }}>{steps.toLocaleString()}</div>
              <div className="card-subtitle">Goal 8,500</div>
            </div>
            <div style={{ padding: '0.6rem', borderRadius: 10, background: 'var(--surface-subtle)' }}>
              <div className="metric-label">Sleep</div>
              <div style={{ fontSize: '1.2rem', fontWeight: 800 }}>{recovery.sleepHours.toFixed(1)} h</div>
              <div className="card-subtitle">Vol x{recovery.volumeMultiplier}</div>
            </div>
            <div style={{ padding: '0.6rem', borderRadius: 10, background: 'var(--surface-subtle)' }}>
              <div className="metric-label">Active Burn*</div>
              <div style={{ fontSize: '1.2rem', fontWeight: 800 }}>
                {safer ? 'Hidden' : `~${activeKcal}`}
              </div>
              <div className="card-subtitle">Estimate only</div>
            </div>
          </div>

          <p className="card-subtitle" style={{ marginTop: '0.65rem' }}>
            *MH-1 Honesty Rule: Wrist wearables misestimate calorie burn by 15-25%+. Shown as a
            directional activity metric and <strong>never auto-added</strong> to your food budget.
          </p>
        </article>
      </div>

      {/* Bottom Row: Body Fat Progress, Streak Freeze, Next Session */}
      <div className="grid-3">
        <article className="card">
          <div className="row-between" style={{ marginBottom: '0.45rem' }}>
            <h2 className="card-title">Body Comp &amp; BF%</h2>
            <span className="badge">Conf: {bfpEstimate.confidence.level}</span>
          </div>
          <div className="metric-value">
            {bfpEstimate.pct}%{' '}
            <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-muted)' }}>
              &plusmn;{bfpEstimate.marginPct}%
            </span>
          </div>
          <p className="card-subtitle" style={{ marginTop: '0.3rem' }}>
            Phenotype: <strong>{bodyAssessment.computed.replace(/_/g, ' ')}</strong> · BMI {bodyAssessment.bmi}
          </p>
          {timeline && (
            <p className="card-subtitle" style={{ marginTop: '0.35rem' }}>
              Target {state.goal.targetBodyFatPct}% (~{timeline.targetWeightKg} kg) in{' '}
              <strong>
                {timeline.weeksRange[0]}-{timeline.weeksRange[1]} wks
              </strong>
            </p>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ marginTop: '0.65rem', width: '100%' }}
            onClick={() => onNavigate('progress')}
          >
            <Activity size={14} aria-hidden="true" /> View EWMA Trend
          </button>
        </article>

        <article className="card">
          <div className="row-between" style={{ marginBottom: '0.45rem' }}>
            <h2 className="card-title">Habit Continuity</h2>
            <span className="badge badge-brand">
              <Award size={12} aria-hidden="true" /> Freezes: {state.profile.gamificationSettings.streakFreezesAvailable}
            </span>
          </div>
          {safer ? (
            <p className="card-subtitle">
              Streak counters are hidden in SaferMode so missed days never cause guilt (MH-3). Focus
              on showing up gently today.
            </p>
          ) : (
            <>
              <div className="metric-value row">
                <Flame size={24} color="var(--warm)" aria-hidden="true" />
                {state.profile.gamificationSettings.currentStreakDays} days
              </div>
              <p className="card-subtitle" style={{ marginTop: '0.35rem' }}>
                Streak Freezes protect your progress automatically on rest or travel days (MH-4).
              </p>
            </>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ marginTop: '0.65rem', width: '100%' }}
            onClick={() => onNavigate('coach')}
          >
            <Sparkles size={14} aria-hidden="true" /> Ask Domain AI Coach
          </button>
        </article>

        <article className="card">
          <div className="row-between" style={{ marginBottom: '0.45rem' }}>
            <h2 className="card-title">Next Training Session</h2>
            <span className="badge">{state.trainingPlan.mode}</span>
          </div>
          <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>
            {state.trainingPlan.sessions[0]?.label ?? 'Full Body A'}
          </div>
          <p className="card-subtitle" style={{ marginTop: '0.3rem' }}>
            {state.trainingPlan.splitName} · ~{state.trainingPlan.sessions[0]?.estimatedMinutes ?? 45} min
          </p>
          <p className="card-subtitle" style={{ marginTop: '0.25rem' }}>
            {state.trainingPlan.sessions[0]?.exercises.length ?? 0} injury-screened exercises (JT-12)
          </p>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            style={{ marginTop: '0.65rem', width: '100%' }}
            onClick={() => onNavigate('training')}
          >
            Start Workout
          </button>
        </article>
      </div>
    </div>
  );
};
