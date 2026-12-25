import React, { useMemo, useState } from 'react';
import {
  Check,
  Download,
  Edit3,
  FileBarChart2,
  FileUp,
  Info,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { triggerFileDownload } from '../adapters/storageAdapter';
import type { TrainingGoalPreset } from '../domain/oneRepMax';
import {
  analyzeBodyCompReport,
  createSampleInBody770Report,
  shouldSuggestBaselineScan,
  type ReportAnalysisOutput,
} from '../domain/reportEngine';
import type { BodyCompReport, GoalType } from '../domain/types';
import { useApp } from '../services/appStore';

export const ReportsView: React.FC = () => {
  const {
    state,
    todayIso,
    latestWeightKg,
    bfpEstimate,
    addBodyCompReport,
    applyReportSuggestion,
    declineReportSuggestion,
    notify,
  } = useApp();

  const [mode, setMode] = useState<'UPLOAD' | 'GENERATE'>('UPLOAD');
  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState<string | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string>('');

  // Editable scan form (pre-filled with sensible defaults or sample InBody 770)
  const [scanDate, setScanDate] = useState(todayIso);
  const [device, setDevice] = useState<BodyCompReport['device']>('INBODY');
  const [weightKg, setWeightKg] = useState(latestWeightKg);
  const [smmKg, setSmmKg] = useState(Number((latestWeightKg * 0.48).toFixed(1)));
  const [pbfPct, setPbfPct] = useState(bfpEstimate.pct);
  const [inBodyScore, setInBodyScore] = useState<number>(80);
  const [vfaCm2, setVfaCm2] = useState<number>(48);
  const [ecwRatio, setEcwRatio] = useState<number>(0.372);
  const [bmrKcal, setBmrKcal] = useState<number>(1710);
  const [smi, setSmi] = useState<number>(8.0);
  const [showSegmental, setShowSegmental] = useState(true);
  const [rightArmPct, setRightArmPct] = useState(104);
  const [leftArmPct, setLeftArmPct] = useState(104);
  const [trunkPct, setTrunkPct] = useState(102);
  const [rightLegPct, setRightLegPct] = useState(100);
  const [leftLegPct, setLeftLegPct] = useState(100);

  // Active report being analyzed
  const [activeReport, setActiveReport] = useState<BodyCompReport | null>(
    () => state.bodyCompReports[state.bodyCompReports.length - 1] ?? null
  );

  // Interactive Suggestion state (Agree / Edit / No)
  const [editingSuggestion, setEditingSuggestion] = useState(false);
  const [customGoal, setCustomGoal] = useState<GoalType>('RECOMP');
  const [customPreset, setCustomPreset] = useState<TrainingGoalPreset>('RECOMP');
  const [customKcal, setCustomKcal] = useState(state.targets.kcal);
  const [customProtein, setCustomProtein] = useState(state.targets.proteinG);
  const [customDays, setCustomDays] = useState(state.trainingHistory.daysPerWeekAvailable);
  const [decisionStatus, setDecisionStatus] = useState<'PENDING' | 'AGREED' | 'CUSTOMIZED' | 'DECLINED'>('PENDING');

  const safer = state.profile.saferModeEnabled;

  const starterHint = useMemo(
    () =>
      shouldSuggestBaselineScan(
        state.trainingHistory,
        state.completedWorkouts,
        state.bodyCompReports
      ),
    [state.trainingHistory, state.completedWorkouts, state.bodyCompReports]
  );

  // Run analysis on activeReport (or synthetic generated report in GENERATE mode)
  const analysis: ReportAnalysisOutput | null = useMemo(() => {
    if (!activeReport) return null;
    return analyzeBodyCompReport({
      report: activeReport,
      profile: state.profile,
      history: state.trainingHistory,
      currentTargets: state.targets,
      measurements: state.measurements,
      foodLogs: state.foodLogs,
      completedWorkouts: state.completedWorkouts,
      todayIso,
    });
  }, [
    activeReport,
    state.profile,
    state.trainingHistory,
    state.targets,
    state.measurements,
    state.foodLogs,
    state.completedWorkouts,
    todayIso,
  ]);

  const syncCustomFormFromAnalysis = (out: ReportAnalysisOutput) => {
    setCustomGoal(out.suggestion.recommendedGoalType);
    setCustomPreset(out.suggestion.recommendedTrainingPreset);
    setCustomKcal(out.suggestion.recommendedKcal);
    setCustomProtein(out.suggestion.recommendedProteinG);
    setCustomDays(out.suggestion.recommendedDaysPerWeek);
    setEditingSuggestion(false);
    setDecisionStatus('PENDING');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedFileName(file.name);
    if (file.type.startsWith('image/')) {
      const url = URL.createObjectURL(file);
      setUploadedPreviewUrl(url);
    } else {
      setUploadedPreviewUrl(null);
    }
    notify(`Loaded "${file.name}". Verify your extracted scan numbers below and tap Analyze.`);
  };

  const loadSampleInBody770 = () => {
    const sample = createSampleInBody770Report();
    setScanDate(sample.date);
    setDevice(sample.device);
    setWeightKg(sample.weightKg);
    setSmmKg(sample.skeletalMuscleKg);
    setPbfPct(sample.bodyFatPct);
    setInBodyScore(sample.inBodyScore ?? 83);
    setVfaCm2(sample.visceralFatAreaCm2 ?? 35.3);
    setEcwRatio(sample.ecwRatio ?? 0.365);
    setBmrKcal(sample.bmrKcal ?? 1686);
    setSmi(sample.smi ?? 8.1);
    setShowSegmental(true);
    setRightArmPct(sample.segmental?.rightArmPct ?? 107.8);
    setLeftArmPct(sample.segmental?.leftArmPct ?? 108.6);
    setTrunkPct(sample.segmental?.trunkPct ?? 105.6);
    setRightLegPct(sample.segmental?.rightLegPct ?? 99.1);
    setLeftLegPct(sample.segmental?.leftLegPct ?? 99.6);
    setUploadedFileName('InBody_770_ActiveHealthLab.jpg');

    const saved = addBodyCompReport(sample);
    setActiveReport(saved);
    const out = analyzeBodyCompReport({
      report: saved,
      profile: state.profile,
      history: state.trainingHistory,
      currentTargets: state.targets,
      measurements: state.measurements,
      foodLogs: state.foodLogs,
      completedWorkouts: state.completedWorkouts,
      todayIso,
    });
    syncCustomFormFromAnalysis(out);
  };

  const handleAnalyzeUploaded = (e: React.FormEvent) => {
    e.preventDefault();
    const fatMass = Number(((weightKg * pbfPct) / 100).toFixed(1));
    const reportInput: Omit<BodyCompReport, 'id'> = {
      date: scanDate,
      device,
      weightKg,
      bodyFatPct: pbfPct,
      bodyFatMassKg: fatMass,
      skeletalMuscleKg: smmKg,
      inBodyScore: inBodyScore || undefined,
      visceralFatAreaCm2: vfaCm2 || undefined,
      ecwRatio: ecwRatio || undefined,
      bmrKcal: bmrKcal || undefined,
      smi: smi || undefined,
      segmental: showSegmental
        ? {
            rightArmPct,
            leftArmPct,
            trunkPct,
            rightLegPct,
            leftLegPct,
          }
        : undefined,
      fileName: uploadedFileName || undefined,
      confirmedByUser: true,
    };

    const saved = addBodyCompReport(reportInput);
    setActiveReport(saved);
    const out = analyzeBodyCompReport({
      report: saved,
      profile: state.profile,
      history: state.trainingHistory,
      currentTargets: state.targets,
      measurements: state.measurements,
      foodLogs: state.foodLogs,
      completedWorkouts: state.completedWorkouts,
      todayIso,
    });
    syncCustomFormFromAnalysis(out);
  };

  const handleGeneratePersonalReport = () => {
    const estSmm = Number((latestWeightKg * (1 - bfpEstimate.pct / 100) * 0.56).toFixed(1));
    const estFatMass = Number(((latestWeightKg * bfpEstimate.pct) / 100).toFixed(1));
    const generated: BodyCompReport = {
      id: `gen-${Date.now()}`,
      date: todayIso,
      device: bfpEstimate.method === 'DEXA' ? 'DEXA' : 'OTHER',
      weightKg: latestWeightKg,
      bodyFatPct: bfpEstimate.pct,
      bodyFatMassKg: estFatMass,
      skeletalMuscleKg: estSmm,
      bmrKcal: Math.round(state.targets.estimatedMaintenanceKcal * 0.7),
      confirmedByUser: true,
      fileName: `EvidFit_Generated_Report_${todayIso}`,
    };
    setActiveReport(generated);
    const out = analyzeBodyCompReport({
      report: generated,
      profile: state.profile,
      history: state.trainingHistory,
      currentTargets: state.targets,
      measurements: state.measurements,
      foodLogs: state.foodLogs,
      completedWorkouts: state.completedWorkouts,
      todayIso,
    });
    syncCustomFormFromAnalysis(out);
    notify('Generated your personal EvidFit Body & Plan Report.');
  };

  const handleDownloadReport = () => {
    if (!activeReport || !analysis) return;
    const summary = {
      generatedBy: 'EvidFit Report Engine',
      user: state.profile.displayName,
      generatedAt: new Date().toISOString(),
      scanReport: activeReport,
      muscleFatShape: analysis.shapeLabel,
      expectedStateRightNow: analysis.expectedNow,
      projected12WeekTrajectory: analysis.trajectory,
      healthMarkers: analysis.healthMarkers,
      planSuggestion: analysis.suggestion,
    };
    triggerFileDownload(
      `evidfit-body-report-${todayIso}.json`,
      JSON.stringify(summary, null, 2),
      'application/json'
    );
    notify('Downloaded your EvidFit report.');
  };

  // Projection SVG chart builder
  const chartW = 620;
  const chartH = 210;
  const padX = 44;
  const padY = 28;
  const traj = analysis?.trajectory ?? [];
  const bfValues = traj.map((p) => p.bodyFatPct);
  const smmValues = traj.map((p) => p.smmKg);
  const minBf = Math.min(...(bfValues.length ? bfValues : [10])) - 2;
  const maxBf = Math.max(...(bfValues.length ? bfValues : [25])) + 2;
  const minSmm = Math.min(...(smmValues.length ? smmValues : [28])) - 1.5;
  const maxSmm = Math.max(...(smmValues.length ? smmValues : [40])) + 1.5;

  const xPos = (i: number) =>
    traj.length <= 1 ? chartW / 2 : padX + (i / (traj.length - 1)) * (chartW - padX * 2);
  const yBf = (v: number) =>
    chartH - padY - ((v - minBf) / Math.max(1, maxBf - minBf)) * (chartH - padY * 2);
  const ySmm = (v: number) =>
    chartH - padY - ((v - minSmm) / Math.max(1, maxSmm - minSmm)) * (chartH - padY * 2);

  return (
    <div className="stack" style={{ gap: '1.1rem' }}>
      {/* Page Header */}
      <div className="row-between" style={{ flexWrap: 'wrap' }}>
        <div>
          <h1 className="page-title">Body Reports</h1>
          <p className="card-subtitle">
            Generate your report or upload an InBody / DEXA scan for updated projections &amp; plan
            suggestions
          </p>
        </div>
        {activeReport && analysis && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={handleDownloadReport}>
            <Download size={14} aria-hidden="true" /> Export Report
          </button>
        )}
      </div>

      {/* Friendly Hint for Non-Exercisers / Users Without a Scan Yet */}
      {starterHint.showHint && (
        <section
          className="card"
          style={{
            background:
              'linear-gradient(135deg, color-mix(in srgb, var(--brand) 10%, var(--surface)), color-mix(in srgb, var(--success) 7%, var(--surface)))',
            borderColor: 'color-mix(in srgb, var(--brand) 30%, var(--border))',
          }}
        >
          <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.8rem' }}>
            <div style={{ flex: 1, minWidth: 240 }}>
              <div className="row" style={{ marginBottom: '0.3rem' }}>
                <Sparkles size={17} color="var(--brand)" aria-hidden="true" />
                <strong style={{ fontSize: '0.98rem' }}>{starterHint.title}</strong>
              </div>
              <p className="card-subtitle" style={{ margin: 0, lineHeight: 1.55 }}>
                {starterHint.message}
              </p>
              <div className="row-wrap" style={{ marginTop: '0.7rem' }}>
                <span className="badge badge-brand">1. Do a 2-min InBody / DEXA scan</span>
                <span className="badge">2. Snap &amp; upload the sheet below</span>
                <span className="badge badge-success">3. Review: Agree, Edit, or No</span>
              </div>
            </div>
            <div className="stack" style={{ gap: '0.45rem' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={loadSampleInBody770}
              >
                Try Sample InBody 770 Scan
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleGeneratePersonalReport}
              >
                No Scan Yet? Generate Starter Report
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Mode Switcher */}
      <div className="segmented" role="group" aria-label="Report mode">
        <button type="button" aria-pressed={mode === 'UPLOAD'} onClick={() => setMode('UPLOAD')}>
          <FileUp size={14} aria-hidden="true" /> Upload Scan (InBody / DEXA)
        </button>
        <button type="button" aria-pressed={mode === 'GENERATE'} onClick={() => setMode('GENERATE')}>
          <FileBarChart2 size={14} aria-hidden="true" /> Generate My EvidFit Report
        </button>
      </div>

      {/* MODE 1: UPLOAD INBODY / DEXA REPORT DOCUMENT */}
      {mode === 'UPLOAD' && (
        <section className="card stack">
          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <div>
              <h2 className="card-title">Upload Body Composition Document</h2>
              <p className="card-subtitle">
                Upload a photo or PDF of your InBody 770 / 570 or DEXA printout, verify the key
                values, and review suggested plan updates.
              </p>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={loadSampleInBody770}>
              Load Sample InBody 770
            </button>
          </div>

          <div
            style={{
              border: '1.5px dashed var(--border)',
              borderRadius: 14,
              padding: '1rem',
              background: 'var(--surface-subtle)',
            }}
          >
            <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
              <div style={{ flex: 1, minWidth: 220 }}>
                <label htmlFor="report-file-upload" style={{ fontWeight: 700, fontSize: '0.9rem', display: 'block', marginBottom: '0.35rem' }}>
                  Snap Photo or Upload Report Sheet (JPG, PNG, PDF)
                </label>
                <input
                  id="report-file-upload"
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={handleFileUpload}
                />
                {uploadedFileName && (
                  <p className="card-subtitle" style={{ marginTop: '0.35rem' }}>
                    Attached: <strong>{uploadedFileName}</strong>
                  </p>
                )}
              </div>
              {uploadedPreviewUrl && (
                <img
                  src={uploadedPreviewUrl}
                  alt="Uploaded body composition scan preview"
                  style={{
                    width: 84,
                    height: 108,
                    objectFit: 'cover',
                    borderRadius: 10,
                    border: '1px solid var(--border)',
                  }}
                />
              )}
            </div>
          </div>

          <form onSubmit={handleAnalyzeUploaded} className="stack">
            <div className="grid-3">
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="rep-scan-date">Test Date</label>
                <input id="rep-scan-date" type="date" value={scanDate} onChange={(e) => setScanDate(e.target.value)} required />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="rep-scan-dev">Device</label>
                <select id="rep-scan-dev" value={device} onChange={(e) => setDevice(e.target.value as BodyCompReport['device'])}>
                  <option value="INBODY">InBody (770 / 570 / 270)</option>
                  <option value="DEXA">DEXA Scan</option>
                  <option value="BIOIMPEDANCE_SCALE">Smart Scale</option>
                  <option value="OTHER">Other Lab Report</option>
                </select>
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="rep-score">InBody Score (/100)</label>
                <input id="rep-score" type="number" min={1} max={120} value={inBodyScore} onChange={(e) => setInBodyScore(Number(e.target.value))} />
              </div>
            </div>

            <div className="grid-3">
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="rep-wt">Weight (kg)</label>
                <input id="rep-wt" type="number" step="0.1" value={weightKg} onChange={(e) => setWeightKg(Number(e.target.value))} required />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="rep-smm">Skeletal Muscle Mass — SMM (kg)</label>
                <input id="rep-smm" type="number" step="0.1" value={smmKg} onChange={(e) => setSmmKg(Number(e.target.value))} required />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="rep-pbf">Percent Body Fat — PBF (%)</label>
                <input id="rep-pbf" type="number" step="0.1" value={pbfPct} onChange={(e) => setPbfPct(Number(e.target.value))} required />
              </div>
            </div>

            <div className="grid-3">
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="rep-vfa">Visceral Fat Area (cm²)</label>
                <input id="rep-vfa" type="number" step="0.1" value={vfaCm2} onChange={(e) => setVfaCm2(Number(e.target.value))} />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="rep-ecw">ECW Ratio (Hydration)</label>
                <input id="rep-ecw" type="number" step="0.001" value={ecwRatio} onChange={(e) => setEcwRatio(Number(e.target.value))} />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="rep-bmr">BMR (kcal)</label>
                <input id="rep-bmr" type="number" value={bmrKcal} onChange={(e) => setBmrKcal(Number(e.target.value))} />
              </div>
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={showSegmental}
                onChange={(e) => setShowSegmental(e.target.checked)}
              />
              <span>Include Segmental Lean Analysis (% Right/Left Arm, Trunk, Right/Left Leg)</span>
            </label>

            {showSegmental && (
              <div className="grid-3">
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="seg-ra">Right Arm (%)</label>
                  <input id="seg-ra" type="number" step="0.1" value={rightArmPct} onChange={(e) => setRightArmPct(Number(e.target.value))} />
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="seg-la">Left Arm (%)</label>
                  <input id="seg-la" type="number" step="0.1" value={leftArmPct} onChange={(e) => setLeftArmPct(Number(e.target.value))} />
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="seg-tr">Trunk (%)</label>
                  <input id="seg-tr" type="number" step="0.1" value={trunkPct} onChange={(e) => setTrunkPct(Number(e.target.value))} />
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="seg-rl">Right Leg (%)</label>
                  <input id="seg-rl" type="number" step="0.1" value={rightLegPct} onChange={(e) => setRightLegPct(Number(e.target.value))} />
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="seg-ll">Left Leg (%)</label>
                  <input id="seg-ll" type="number" step="0.1" value={leftLegPct} onChange={(e) => setLeftLegPct(Number(e.target.value))} />
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="rep-smi">SMI (kg/m²)</label>
                  <input id="rep-smi" type="number" step="0.1" value={smi} onChange={(e) => setSmi(Number(e.target.value))} />
                </div>
              </div>
            )}

            <button type="submit" className="btn btn-primary">
              <TrendingUp size={16} aria-hidden="true" /> Analyze Report &amp; Show Expected State
            </button>
          </form>
        </section>
      )}

      {/* MODE 2: GENERATE MY EVIDFIT REPORT */}
      {mode === 'GENERATE' && (
        <section className="card stack">
          <h2 className="card-title">Generate Your Personal Body &amp; Fitness Report</h2>
          <p className="card-subtitle">
            Synthesizes your current weight ({latestWeightKg} kg), estimated BF% ({bfpEstimate.pct}
            %), adaptive energy targets, smartwatch activity, and workout history into a clean
            report card with expected projections.
          </p>
          <div className="row-wrap">
            <button type="button" className="btn btn-primary" onClick={handleGeneratePersonalReport}>
              <FileBarChart2 size={16} aria-hidden="true" /> Generate Report Right Now
            </button>
            <button type="button" className="btn btn-ghost" onClick={loadSampleInBody770}>
              Compare Against Sample InBody 770
            </button>
          </div>
        </section>
      )}

      {/* ANALYSIS RESULTS: GRAPHS, FIGURES & INTERACTIVE AGREE / EDIT / NO SUGGESTION */}
      {activeReport && analysis && (
        <div className="stack" style={{ gap: '1.1rem' }}>
          {/* 1. SUGGESTION CARD FIRST: AGREE / EDIT / NO */}
          <section
            className="card"
            style={{
              borderColor: 'color-mix(in srgb, var(--brand) 42%, var(--border))',
              borderWidth: '1.5px',
            }}
          >
            <div className="row-between" style={{ flexWrap: 'wrap', marginBottom: '0.6rem' }}>
              <div>
                <div className="row-wrap" style={{ marginBottom: '0.25rem' }}>
                  <span className="badge badge-brand">Suggested Plan Update</span>
                  <span className="badge">{analysis.shapeLabel}</span>
                  {decisionStatus !== 'PENDING' && (
                    <span
                      className={`badge ${
                        decisionStatus === 'DECLINED' ? 'badge-warm' : 'badge-success'
                      }`}
                    >
                      {decisionStatus === 'AGREED'
                        ? 'Agreed & Applied'
                        : decisionStatus === 'CUSTOMIZED'
                          ? 'Customized & Applied'
                          : 'Kept Current Plan'}
                    </span>
                  )}
                </div>
                <h2 className="card-title" style={{ fontSize: '1.18rem' }}>
                  {analysis.suggestion.headline}
                </h2>
              </div>
            </div>

            <div className="stack" style={{ gap: '0.45rem', marginBottom: '0.85rem' }}>
              {analysis.suggestion.findings.map((f) => (
                <div key={f} style={{ fontSize: '0.89rem' }}>
                  • {f}
                </div>
              ))}
            </div>

            <div className="notice-box" style={{ marginBottom: '0.9rem' }}>
              <strong style={{ display: 'block', marginBottom: '0.35rem' }}>
                What we suggest updating in your app:
              </strong>
              <ul style={{ margin: 0, paddingLeft: '1.15rem', fontSize: '0.87rem' }}>
                {analysis.suggestion.actionItems.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <div className="row-wrap tabular" style={{ marginTop: '0.65rem' }}>
                <span className="badge badge-brand">
                  Goal: {analysis.suggestion.recommendedGoalType.replace(/_/g, ' ')}
                </span>
                <span className="badge">
                  1RM Mode: {analysis.suggestion.recommendedTrainingPreset.replace(/_/g, ' ')}
                </span>
                {!safer && (
                  <span className="badge">
                    Target: {analysis.suggestion.recommendedKcal} kcal/day
                  </span>
                )}
                <span className="badge badge-success">
                  Protein: {analysis.suggestion.recommendedProteinG}g/day
                </span>
                <span className="badge">
                  Training: {analysis.suggestion.recommendedDaysPerWeek} days/wk
                </span>
              </div>
            </div>

            {/* Inline Manual Edit Drawer if user chooses Customize */}
            {editingSuggestion && (
              <div
                className="card card-compact stack"
                style={{ background: 'var(--surface-subtle)', marginBottom: '0.9rem' }}
              >
                <strong style={{ fontSize: '0.9rem' }}>Customize Your Plan Before Applying</strong>
                <div className="grid-3">
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label htmlFor="ed-goal">Nutrition Goal</label>
                    <select
                      id="ed-goal"
                      value={customGoal}
                      onChange={(e) => setCustomGoal(e.target.value as GoalType)}
                    >
                      <option value="MUSCLE_GAIN">Muscle Gain / Lean Bulk</option>
                      <option value="RECOMP">Body Recomposition</option>
                      <option value="FAT_LOSS">Fat Loss</option>
                      <option value="MAINTAIN">Maintenance</option>
                    </select>
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label htmlFor="ed-preset">1RM Training Style</label>
                    <select
                      id="ed-preset"
                      value={customPreset}
                      onChange={(e) => setCustomPreset(e.target.value as TrainingGoalPreset)}
                    >
                      <option value="LEAN_BULK">Lean Bulk</option>
                      <option value="MUSCLE_GAIN">Muscle Growth</option>
                      <option value="FAT_LOSS">Fat Loss</option>
                      <option value="RECOMP">Recomp</option>
                      <option value="STRENGTH">Strength</option>
                      <option value="MAINTAIN">Maintain</option>
                    </select>
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label htmlFor="ed-days">Days / Week</label>
                    <input
                      id="ed-days"
                      type="number"
                      min={2}
                      max={6}
                      value={customDays}
                      onChange={(e) => setCustomDays(Number(e.target.value))}
                    />
                  </div>
                </div>
                <div className="grid-2">
                  {!safer && (
                    <div className="field" style={{ marginBottom: 0 }}>
                      <label htmlFor="ed-kcal">Daily Calories (kcal)</label>
                      <input
                        id="ed-kcal"
                        type="number"
                        step="25"
                        value={customKcal}
                        onChange={(e) => setCustomKcal(Number(e.target.value))}
                      />
                    </div>
                  )}
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label htmlFor="ed-prot">Daily Protein (g)</label>
                    <input
                      id="ed-prot"
                      type="number"
                      step="5"
                      value={customProtein}
                      onChange={(e) => setCustomProtein(Number(e.target.value))}
                    />
                  </div>
                </div>
                <div className="row-wrap">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      applyReportSuggestion(analysis.suggestion, {
                        goalType: customGoal,
                        trainingPreset: customPreset,
                        kcal: customKcal,
                        proteinG: customProtein,
                        daysPerWeek: customDays,
                      });
                      setEditingSuggestion(false);
                      setDecisionStatus('CUSTOMIZED');
                    }}
                  >
                    <Check size={14} aria-hidden="true" /> Apply Custom Plan
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setEditingSuggestion(false)}
                  >
                    Cancel Edit
                  </button>
                </div>
              </div>
            )}

            {/* Explicit 3-Choice Action Row: AGREE / EDIT / NO */}
            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-success"
                onClick={() => {
                  applyReportSuggestion(analysis.suggestion);
                  setEditingSuggestion(false);
                  setDecisionStatus('AGREED');
                }}
              >
                <Check size={16} aria-hidden="true" /> Agree &amp; Update My Plan
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setEditingSuggestion((v) => !v)}
              >
                <Edit3 size={15} aria-hidden="true" /> Edit Some Details
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  declineReportSuggestion(analysis.suggestion);
                  setEditingSuggestion(false);
                  setDecisionStatus('DECLINED');
                }}
              >
                <X size={15} aria-hidden="true" /> No, Keep Current Plan
              </button>
            </div>
          </section>

          {/* 2. EXPECTED STATE RIGHT NOW & 12-WEEK TRAJECTORY GRAPH */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Expected State Right Now &amp; 12-Week Projection</h2>
                <p className="card-subtitle">
                  Bridges from scan date ({activeReport.date}) to today ({todayIso}) and projects 12
                  weeks ahead
                </p>
              </div>
              <span className="badge badge-brand tabular">
                Expected Now: {analysis.expectedNow.weightKg} kg · {analysis.expectedNow.bodyFatPct}% BF
              </span>
            </div>

            <div className="grid-3" style={{ marginBottom: '0.9rem' }}>
              <div style={{ padding: '0.75rem', borderRadius: 12, background: 'var(--surface-subtle)' }}>
                <div className="metric-label">Expected Weight Now</div>
                <div className="metric-value" style={{ fontSize: '1.35rem' }}>
                  {analysis.expectedNow.weightKg} kg
                </div>
                <div className="card-subtitle tabular">Scan: {activeReport.weightKg} kg</div>
              </div>
              <div style={{ padding: '0.75rem', borderRadius: 12, background: 'var(--surface-subtle)' }}>
                <div className="metric-label">Expected Muscle (SMM)</div>
                <div className="metric-value" style={{ fontSize: '1.35rem', color: 'var(--protein)' }}>
                  {analysis.expectedNow.smmKg} kg
                </div>
                <div className="card-subtitle tabular">
                  12w Target: {traj[traj.length - 1]?.smmKg} kg
                </div>
              </div>
              <div style={{ padding: '0.75rem', borderRadius: 12, background: 'var(--surface-subtle)' }}>
                <div className="metric-label">Expected Body Fat %</div>
                <div className="metric-value" style={{ fontSize: '1.35rem', color: 'var(--brand)' }}>
                  {analysis.expectedNow.bodyFatPct}%
                </div>
                <div className="card-subtitle tabular">
                  12w Target: {traj[traj.length - 1]?.bodyFatPct}%
                </div>
              </div>
            </div>

            {/* Dual-Series SVG Chart (SMM kg & Body Fat %) */}
            <div style={{ width: '100%', overflowX: 'auto' }}>
              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                role="img"
                aria-label="Expected state now and 12 week body composition projection"
                style={{ width: '100%', maxHeight: 225, display: 'block' }}
              >
                <line x1={padX} y1={chartH - padY} x2={chartW - padX} y2={chartH - padY} stroke="var(--border)" />
                {/* SMM line (Emerald) */}
                {traj.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="var(--protein)"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={traj.map((p, i) => `${xPos(i)},${ySmm(p.smmKg)}`).join(' ')}
                  />
                )}
                {/* Body Fat % line (Electric Blue) */}
                {traj.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="var(--brand)"
                    strokeWidth="3.2"
                    strokeDasharray="6 4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={traj.map((p, i) => `${xPos(i)},${yBf(p.bodyFatPct)}`).join(' ')}
                  />
                )}
                {traj.map((p, i) => (
                  <g key={p.label}>
                    <circle cx={xPos(i)} cy={ySmm(p.smmKg)} r="5" fill="var(--protein)" />
                    <text
                      x={xPos(i)}
                      y={ySmm(p.smmKg) - 10}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="700"
                      fill="var(--protein)"
                    >
                      {p.smmKg}kg
                    </text>
                    <circle cx={xPos(i)} cy={yBf(p.bodyFatPct)} r="5" fill="var(--brand)" />
                    <text
                      x={xPos(i)}
                      y={yBf(p.bodyFatPct) + 16}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="700"
                      fill="var(--brand)"
                    >
                      {p.bodyFatPct}%
                    </text>
                    <text
                      x={xPos(i)}
                      y={chartH - 7}
                      textAnchor="middle"
                      fontSize="11"
                      fill="var(--text-muted)"
                    >
                      {p.label}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
            <div className="row-wrap" style={{ justifyContent: 'center', marginTop: '0.3rem', fontSize: '0.8rem' }}>
              <span className="badge badge-success">Solid Green: Skeletal Muscle Mass (kg)</span>
              <span className="badge badge-brand">Dashed Blue: Body Fat (%)</span>
            </div>
          </section>

          {/* 3. MUSCLE-FAT FIGURE (C/I/D SHAPE) + SEGMENTAL LEAN BALANCE */}
          <div className="grid-2">
            <section className="card stack">
              <div className="row-between">
                <h2 className="card-title">Muscle-Fat Analysis</h2>
                <span className="badge badge-brand">{analysis.shapeLabel}</span>
              </div>
              <p className="card-subtitle" style={{ marginTop: '-0.3rem' }}>
                {analysis.shapeExplanation}
              </p>

              {[
                {
                  label: 'Weight',
                  val: `${activeReport.weightKg} kg`,
                  pct: Math.min(100, Math.round((activeReport.weightKg / 110) * 100)),
                  color: 'var(--text-muted)',
                },
                {
                  label: 'Skeletal Muscle (SMM)',
                  val: `${activeReport.skeletalMuscleKg} kg`,
                  pct: Math.min(100, Math.round((activeReport.skeletalMuscleKg / 45) * 100)),
                  color: 'var(--protein)',
                },
                {
                  label: 'Body Fat Mass',
                  val: `${activeReport.bodyFatMassKg ?? ((activeReport.weightKg * activeReport.bodyFatPct) / 100).toFixed(1)} kg (${activeReport.bodyFatPct}%)`,
                  pct: Math.min(100, Math.round((activeReport.bodyFatPct / 38) * 100)),
                  color: 'var(--fat)',
                },
              ].map((bar) => (
                <div key={bar.label} className="macro-bar-row">
                  <div className="macro-bar-header">
                    <span style={{ fontWeight: 600 }}>{bar.label}</span>
                    <span className="tabular" style={{ fontWeight: 700 }}>
                      {bar.val}
                    </span>
                  </div>
                  <div className="macro-bar-track" style={{ height: 11 }}>
                    <div
                      className="macro-bar-fill"
                      style={{ width: `${bar.pct}%`, background: bar.color }}
                    />
                  </div>
                </div>
              ))}
            </section>

            <section className="card stack">
              <h2 className="card-title">Segmental Balance &amp; Health Markers</h2>
              {activeReport.segmental ? (
                <div className="stack" style={{ gap: '0.5rem' }}>
                  {[
                    { name: 'Right Arm', pct: activeReport.segmental.rightArmPct },
                    { name: 'Left Arm', pct: activeReport.segmental.leftArmPct },
                    { name: 'Trunk', pct: activeReport.segmental.trunkPct },
                    { name: 'Right Leg', pct: activeReport.segmental.rightLegPct },
                    { name: 'Left Leg', pct: activeReport.segmental.leftLegPct },
                  ]
                    .filter((s) => s.pct !== undefined)
                    .map((seg) => (
                      <div key={seg.name} className="macro-bar-row">
                        <div className="macro-bar-header">
                          <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>{seg.name}</span>
                          <span className="tabular" style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                            {seg.pct}%
                          </span>
                        </div>
                        <div className="macro-bar-track">
                          <div
                            className="macro-bar-fill"
                            style={{
                              width: `${Math.min(100, Math.round(((seg.pct ?? 100) / 130) * 100))}%`,
                              background: (seg.pct ?? 100) >= 100 ? 'var(--protein)' : 'var(--brand)',
                            }}
                          />
                        </div>
                      </div>
                    ))}
                </div>
              ) : (
                <p className="card-subtitle">
                  <Info size={13} style={{ verticalAlign: '-2px' }} aria-hidden="true" /> Upload an
                  InBody / DEXA scan with segmental values to see arm, trunk &amp; leg balance.
                </p>
              )}

              {analysis.healthMarkers.length > 0 && (
                <div className="grid-2" style={{ gap: '0.55rem', marginTop: '0.25rem' }}>
                  {analysis.healthMarkers.map((hm) => (
                    <div
                      key={hm.label}
                      style={{
                        padding: '0.6rem 0.75rem',
                        borderRadius: 10,
                        background: 'var(--surface-subtle)',
                      }}
                    >
                      <div className="metric-label">{hm.label}</div>
                      <div className="tabular" style={{ fontWeight: 800, fontSize: '1rem' }}>
                        {hm.value}
                      </div>
                      <div className="card-subtitle" style={{ fontSize: '0.74rem' }}>
                        {hm.detail}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
