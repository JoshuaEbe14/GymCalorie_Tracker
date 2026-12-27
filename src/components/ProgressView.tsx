import React, { useState } from 'react';
import { FileSpreadsheet, Plus, Scale, ShieldCheck, TrendingDown } from 'lucide-react';
import { BodyCompReportAnalyzer, BodyTypeClassifier } from '../domain/bodyMetrics';
import { GoalService, NutritionPlanner } from '../domain/nutrition';
import type { BodyCompReport, GoalType } from '../domain/types';
import { useApp } from '../services/appStore';
import { SocialChallengeCard } from './SocialChallengeCard';

export const ProgressView: React.FC = () => {
  const {
    state,
    todayIso,
    latestWeightKg,
    bfpEstimate,
    bodyAssessment,
    addMeasurement,
    toggleWaterShift,
    addBodyCompReport,
    updateGoalAndTargets,
  } = useApp();

  // Add Weigh-in form
  const [weightKg, setWeightKg] = useState(latestWeightKg);
  const [waistCm, setWaistCm] = useState('');
  const [neckCm, setNeckCm] = useState('');
  const [hipCm, setHipCm] = useState('');
  const [ignoreWater, setIgnoreWater] = useState(false);

  // Body Comp Report form (InBody / DEXA)
  const [repDevice, setRepDevice] = useState<BodyCompReport['device']>('DEXA');
  const [repWeight, setRepWeight] = useState(latestWeightKg);
  const [repBf, setRepBf] = useState(bfpEstimate.pct);
  const [repSmm, setRepSmm] = useState(37.5);

  // Goal update form
  const [goalType, setGoalType] = useState<GoalType>(state.goal.type);
  const [targetBf, setTargetBf] = useState(state.goal.targetBodyFatPct ?? (state.profile.sex === 'MALE' ? 14 : 23));
  const [weeklyRate, setWeeklyRate] = useState(Math.abs(state.goal.weeklyRatePct) || 0.6);
  const [lowBfRationale, setLowBfRationale] = useState('');
  const [goalFeedback, setGoalFeedback] = useState<string[]>([]);

  const trendPoints = NutritionPlanner.smoothWeight(state.measurements, 14);
  const comparison = BodyTypeClassifier.compareWithSelfReport(
    state.selfReportedBodyType,
    bodyAssessment.computed
  );
  const improvementTip = BodyTypeClassifier.suggestMeasurementToImprove(bodyAssessment);
  const reportTrend = BodyCompReportAnalyzer.analyzeTrend(
    state.bodyCompReports,
    state.goal,
    state.profile.id
  );
  const bfSuggestions = GoalService.suggestBodyFatTargets(bfpEstimate.pct, state.profile.sex);
  const guidelines = NutritionPlanner.forBodyType(bodyAssessment.computed, state.goal.type);

  // Build responsive SVG polyline coordinates for EWMA Trend Chart
  const chartW = 640;
  const chartH = 210;
  const pad = 28;
  const allVals = trendPoints.flatMap((p) => [p.rawWeightKg, p.trendWeightKg]);
  const minW = Math.min(...(allVals.length ? allVals : [70])) - 0.5;
  const maxW = Math.max(...(allVals.length ? allVals : [85])) + 0.5;
  const spanW = Math.max(1, maxW - minW);

  const toX = (idx: number) =>
    trendPoints.length <= 1
      ? chartW / 2
      : pad + (idx / (trendPoints.length - 1)) * (chartW - pad * 2);
  const toY = (val: number) => chartH - pad - ((val - minW) / spanW) * (chartH - pad * 2);

  const trendPolyline = trendPoints.map((p, i) => `${toX(i)},${toY(p.trendWeightKg)}`).join(' ');
  const rawPolyline = trendPoints.map((p, i) => `${toX(i)},${toY(p.rawWeightKg)}`).join(' ');

  return (
    <div className="stack" style={{ gap: '1rem' }}>
      {/* EWMA Smoothed Trend Weight Chart (JD-13) */}
      <section className="card">
        <div className="card-header">
          <div>
            <h1 className="card-title" style={{ fontSize: '1.25rem' }}>
              14-Day EWMA Smoothed Trend Weight (JD-13)
            </h1>
            <p className="card-subtitle">
              Smooths out daily water fluctuations. Mark travel/creatine days as water shifts so
              adaptive TDEE stays rock-solid.
            </p>
          </div>
          <span className="badge badge-brand">
            <TrendingDown size={13} aria-hidden="true" /> Trend:{' '}
            {trendPoints[trendPoints.length - 1]?.trendWeightKg ?? latestWeightKg} kg
          </span>
        </div>

        <div style={{ width: '100%', overflowX: 'auto' }}>
          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            role="img"
            aria-label="14-day smoothed trend weight chart"
            style={{ width: '100%', maxHeight: 220, display: 'block' }}
          >
            <line x1={pad} y1={pad} x2={pad} y2={chartH - pad} stroke="var(--border)" />
            <line x1={pad} y1={chartH - pad} x2={chartW - pad} y2={chartH - pad} stroke="var(--border)" />
            <text x={6} y={pad + 4} fontSize="11" fill="var(--text-muted)">
              {maxW.toFixed(1)}kg
            </text>
            <text x={6} y={chartH - pad} fontSize="11" fill="var(--text-muted)">
              {minW.toFixed(1)}kg
            </text>
            {trendPoints.length > 1 && (
              <>
                <polyline
                  fill="none"
                  stroke="var(--text-muted)"
                  strokeOpacity="0.4"
                  strokeDasharray="4 4"
                  strokeWidth="2"
                  points={rawPolyline}
                />
                <polyline
                  fill="none"
                  stroke="var(--brand)"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={trendPolyline}
                />
              </>
            )}
            {trendPoints.map((p, i) => (
              <circle
                key={p.date}
                cx={toX(i)}
                cy={toY(p.rawWeightKg)}
                r={p.ignoredWaterShift ? 5 : 3.5}
                fill={p.ignoredWaterShift ? 'var(--warm)' : 'var(--accent)'}
              />
            ))}
          </svg>
        </div>

        <div className="row-wrap" style={{ marginTop: '0.5rem' }}>
          {state.measurements.slice(-6).map((m) => (
            <button
              key={m.id}
              type="button"
              className={`btn btn-sm ${m.ignoreWaterShift ? 'badge-warm' : 'btn-ghost'}`}
              onClick={() => toggleWaterShift(m.id)}
              title="Toggle ignore water shift"
            >
              {m.date.slice(5)}: {m.weightKg}kg {m.ignoreWaterShift ? '(water shift)' : ''}
            </button>
          ))}
        </div>
      </section>

      {/* Biometric Assessment & New Weigh-In */}
      <div className="grid-2">
        <section className="card stack">
          <div className="row-between">
            <h2 className="card-title">Body Composition &amp; Phenotype</h2>
            <span className="badge">Confidence: {bfpEstimate.confidence.level}</span>
          </div>
          <div className="grid-2">
            <div style={{ padding: '0.65rem', borderRadius: 10, background: 'var(--surface-subtle)' }}>
              <div className="metric-label">BMI ({state.profile.bmiBandSet}, BM-2)</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800 }}>{bodyAssessment.bmi}</div>
              <div className="card-subtitle">{bodyAssessment.bmiBand.replace(/_/g, ' ')}</div>
            </div>
            <div style={{ padding: '0.65rem', borderRadius: 10, background: 'var(--surface-subtle)' }}>
              <div className="metric-label">Waist-to-Height (BM-4)</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800 }}>
                {bodyAssessment.whtr ? bodyAssessment.whtr.ratio : 'Add waist'}
              </div>
              <div className="card-subtitle">
                {bodyAssessment.whtr ? bodyAssessment.whtr.tier.replace(/_/g, ' ') : 'Healthy < 0.50'}
              </div>
            </div>
          </div>

          <p style={{ margin: 0, fontSize: '0.9rem' }}>
            <strong>{bodyAssessment.computed.replace(/_/g, ' ')}:</strong> {bodyAssessment.explanation}
          </p>
          <p className="card-subtitle" style={{ margin: 0 }}>
            {comparison.message}
          </p>
          {improvementTip && <div className="notice-box">{improvementTip}</div>}

          <div>
            <strong style={{ fontSize: '0.88rem' }}>Dietary Guardrails (JD-11):</strong>
            <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.15rem', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              {guidelines.map((g) => (
                <li key={g}>{g}</li>
              ))}
            </ul>
          </div>
        </section>

        <section className="card">
          <h2 className="card-title" style={{ marginBottom: '0.7rem' }}>
            <Scale size={16} aria-hidden="true" /> Log Weight &amp; Tape Measurements
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addMeasurement({
                date: todayIso,
                weightKg,
                waistCm: Number(waistCm) || undefined,
                neckCm: Number(neckCm) || undefined,
                hipCm: Number(hipCm) || undefined,
                source: 'MANUAL',
                ignoreWaterShift: ignoreWater,
              });
            }}
            className="stack"
          >
            <div className="grid-2">
              <div className="field">
                <label htmlFor="m-weight">Weight (kg)</label>
                <input id="m-weight" type="number" step="0.1" value={weightKg} onChange={(e) => setWeightKg(Number(e.target.value))} required />
              </div>
              <div className="field">
                <label htmlFor="m-waist">Waist (cm, optional)</label>
                <input id="m-waist" type="number" step="0.5" value={waistCm} onChange={(e) => setWaistCm(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="m-neck">Neck (cm, optional)</label>
                <input id="m-neck" type="number" step="0.5" value={neckCm} onChange={(e) => setNeckCm(e.target.value)} />
              </div>
              {state.profile.sex === 'FEMALE' && (
                <div className="field">
                  <label htmlFor="m-hip">Hip (cm, optional)</label>
                  <input id="m-hip" type="number" step="0.5" value={hipCm} onChange={(e) => setHipCm(e.target.value)} />
                </div>
              )}
            </div>
            <label className="checkbox-row">
              <input type="checkbox" checked={ignoreWater} onChange={(e) => setIgnoreWater(e.target.checked)} />
              <span>Ignore water shift (creatine loading / salty meal / flight)</span>
            </label>
            <button type="submit" className="btn btn-primary">
              <Plus size={15} aria-hidden="true" /> Save Measurement
            </button>
          </form>
        </section>
      </div>

      {/* Opt-In 6-Person Weekly Effort Squad Challenge (Module 7) */}
      <SocialChallengeCard />

      {/* InBody / DEXA Report Parser + Goal & BF% Target Editor */}
      <div className="grid-2">
        <section className="card stack">
          <h2 className="card-title">
            <FileSpreadsheet size={16} aria-hidden="true" /> InBody / DEXA Scan Analyzer (BM-7)
          </h2>
          <p className="card-subtitle">
            Confirm extracted values below. Trends are compared strictly across same-device scans.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addBodyCompReport({
                date: todayIso,
                device: repDevice,
                weightKg: repWeight,
                bodyFatPct: repBf,
                skeletalMuscleKg: repSmm,
                confirmedByUser: true,
              });
            }}
            className="stack"
          >
            <div className="grid-2">
              <div className="field">
                <label htmlFor="rep-dev">Scan Device</label>
                <select id="rep-dev" value={repDevice} onChange={(e) => setRepDevice(e.target.value as BodyCompReport['device'])}>
                  <option value="DEXA">DEXA (HIGH confidence)</option>
                  <option value="INBODY">InBody (MEDIUM, same-device trend)</option>
                  <option value="BIOIMPEDANCE_SCALE">Smart Scale (LOW)</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="rep-w">Scan Weight (kg)</label>
                <input id="rep-w" type="number" step="0.1" value={repWeight} onChange={(e) => setRepWeight(Number(e.target.value))} />
              </div>
              <div className="field">
                <label htmlFor="rep-bf">Body Fat (%)</label>
                <input id="rep-bf" type="number" step="0.1" value={repBf} onChange={(e) => setRepBf(Number(e.target.value))} />
              </div>
              <div className="field">
                <label htmlFor="rep-smm">Skeletal Muscle (kg)</label>
                <input id="rep-smm" type="number" step="0.1" value={repSmm} onChange={(e) => setRepSmm(Number(e.target.value))} />
              </div>
            </div>
            <button type="submit" className="btn btn-primary btn-sm">
              Confirm &amp; Save Scan Report
            </button>
          </form>

          {state.bodyCompReports.length > 0 && (
            <div className="notice-box">
              <strong>Saved Scans ({state.bodyCompReports.length}):</strong> {reportTrend.advice[0]}
            </div>
          )}
        </section>

        <section className="card stack">
          <div className="row-between">
            <h2 className="card-title">Goal &amp; Sustainable BF% Targets</h2>
            <span className="badge badge-success">
              <ShieldCheck size={12} aria-hidden="true" /> SafetyGuard
            </span>
          </div>

          <div className="row-wrap">
            {bfSuggestions.map((s) => (
              <button
                key={s.label}
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setTargetBf(s.targetPct)}
              >
                {s.label}: {s.targetPct}%
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const res = updateGoalAndTargets({
                type: goalType,
                targetBodyFatPct: targetBf,
                weeklyRatePct: goalType === 'FAT_LOSS' ? -weeklyRate : goalType === 'MUSCLE_GAIN' ? weeklyRate : 0,
                startDate: todayIso,
                explicitLowBfRationale: lowBfRationale || undefined,
              });
              setGoalFeedback(res.reasons);
            }}
            className="stack"
          >
            <div className="grid-3">
              <div className="field">
                <label htmlFor="g-type">Goal Phase</label>
                <select id="g-type" value={goalType} onChange={(e) => setGoalType(e.target.value as GoalType)}>
                  <option value="FAT_LOSS">Fat Loss (Cut)</option>
                  <option value="RECOMP">Body Recomposition</option>
                  <option value="MUSCLE_GAIN">Lean Muscle Gain</option>
                  <option value="MAINTAIN">Maintenance</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="g-bf">Target BF%</label>
                <input id="g-bf" type="number" step="0.5" min={4} max={45} value={targetBf} onChange={(e) => setTargetBf(Number(e.target.value))} />
              </div>
              <div className="field">
                <label htmlFor="g-rate">Rate (%/wk)</label>
                <input id="g-rate" type="number" step="0.1" min={0} max={2} value={weeklyRate} onChange={(e) => setWeeklyRate(Number(e.target.value))} />
              </div>
            </div>

            {targetBf < (state.profile.sex === 'MALE' ? 8 : 18) && (
              <div className="field">
                <label htmlFor="g-rationale">Explicit Rationale &amp; Post-Diet Exit Plan (Required below hard floor, JD-12)</label>
                <input id="g-rationale" type="text" placeholder="e.g., Supervised contest prep with planned return to 12%" value={lowBfRationale} onChange={(e) => setLowBfRationale(e.target.value)} />
              </div>
            )}

            {goalFeedback.length > 0 && (
              <div className="caution-box">
                {goalFeedback.map((f) => (
                  <div key={f}>{f}</div>
                ))}
              </div>
            )}

            <button type="submit" className="btn btn-primary btn-sm">
              Update Goal &amp; Recalculate Targets
            </button>
          </form>
        </section>
      </div>
    </div>
  );
};
