import React, { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, ShieldAlert } from 'lucide-react';
import { BodyMetricsCalculator, BodyTypeClassifier } from '../domain/bodyMetrics';
import { GoalService } from '../domain/nutrition';
import { computeAgeYears } from '../domain/safetyGuard';
import type {
  Activity,
  BmiBandSet,
  BodyRegion,
  BodyTypePhenotype,
  DietaryPattern,
  GoalType,
  InjuryRecord,
  Sex,
  TrainingHistory,
} from '../domain/types';
import { useApp } from '../services/appStore';

const BODY_TYPE_OPTIONS: Array<{ value: BodyTypePhenotype; label: string; desc: string }> = [
  { value: 'UNDERWEIGHT', label: 'Underweight / Naturally Lean', desc: 'Low body weight & minimal fat stores' },
  { value: 'LEAN_ATHLETIC', label: 'Lean Athletic', desc: 'Visible muscle tone & low body fat' },
  { value: 'AVERAGE', label: 'Average / Balanced', desc: 'Moderate muscle mass & body fat' },
  { value: 'SKINNY_FAT', label: 'Normal Weight, Higher BF% ("Skinny Fat")', desc: 'Normal scale weight with softer midsection' },
  { value: 'MUSCULAR_HIGH_BMI', label: 'Muscular / Athletic Build', desc: 'Higher scale weight mostly from muscle mass' },
  { value: 'OVERWEIGHT', label: 'Overweight', desc: 'Carrying extra body fat with fat-loss headroom' },
  { value: 'OBESE', label: 'Higher Body Fat', desc: 'Higher adiposity — protein scales to LBM/height' },
];

const INJURY_REGIONS: BodyRegion[] = ['SHOULDER', 'LOWER_BACK', 'KNEE', 'ELBOW', 'WRIST', 'HIP', 'ANKLE', 'NECK'];

export const OnboardingWizard: React.FC = () => {
  const { state, completeOnboarding, todayIso } = useApp();
  const [step, setStep] = useState(1);
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  // Step 1: Profile
  const [displayName, setDisplayName] = useState(state.profile.displayName || 'Jordan');
  const [sex, setSex] = useState<Sex>(state.profile.sex);
  const [birthDate, setBirthDate] = useState(state.profile.birthDate);
  const [heightCm, setHeightCm] = useState(state.profile.heightCm);
  const [weightKg, setWeightKg] = useState(80);
  const [bmiBandSet, setBmiBandSet] = useState<BmiBandSet>(state.profile.bmiBandSet);
  const [waistCm, setWaistCm] = useState<string>('86');
  const [neckCm, setNeckCm] = useState<string>('39');
  const [hipCm, setHipCm] = useState<string>('');
  const [selfReported, setSelfReported] = useState<BodyTypePhenotype>('AVERAGE');

  // Step 2: Diet & Sports
  const [dietPattern, setDietPattern] = useState<DietaryPattern>(state.dietaryProfile.pattern);
  const [allergiesText, setAllergiesText] = useState('');
  const [looseTracking, setLooseTracking] = useState(false);
  const [sportName, setSportName] = useState('Running / Jogging');
  const [sportSessions, setSportSessions] = useState(2);

  // Step 3: Training History & Goal
  const [liftingYears, setLiftingYears] = useState(1.5);
  const [weeksOff, setWeeksOff] = useState(0);
  const [daysPerWeek, setDaysPerWeek] = useState(4);
  const [minutesPerSession, setMinutesPerSession] = useState(50);
  const [activityLevel, setActivityLevel] = useState<TrainingHistory['activityLevel']>('MODERATE');
  const [goalType, setGoalType] = useState<GoalType>('RECOMP');

  // Step 4: Safety & Mandatory Injury Gate
  const [pregnant, setPregnant] = useState(false);
  const [parqFlagged, setParqFlagged] = useState(false);
  const [edHistory, setEdHistory] = useState(false);
  const [saferMode, setSaferMode] = useState(false);
  const [aiOptIn, setAiOptIn] = useState(true);
  const [selectedInjuries, setSelectedInjuries] = useState<BodyRegion[]>([]);

  const age = computeAgeYears(birthDate);
  const isUnder18 = age < 18;

  // Live preview of computed body assessment
  const previewProfile = {
    ...state.profile,
    sex,
    birthDate,
    heightCm,
    bmiBandSet,
    safetyFlags: {
      ...state.profile.safetyFlags,
      isUnder18,
      pregnantOrPostpartum: pregnant,
      parqFlagged,
      edHistoryFlagged: edHistory,
    },
  };
  const parsedWaist = Number(waistCm) || undefined;
  const parsedNeck = Number(neckCm) || undefined;
  const parsedHip = Number(hipCm) || undefined;
  const previewBfp = BodyMetricsCalculator.resolveBodyFat(
    previewProfile,
    [{ id: 'p', date: todayIso, weightKg, waistCm: parsedWaist, neckCm: parsedNeck, hipCm: parsedHip, source: 'MANUAL' }],
    []
  );
  const previewAssessment = BodyTypeClassifier.classify(
    previewProfile,
    weightKg,
    previewBfp,
    parsedWaist,
    selfReported
  );
  const comparison = BodyTypeClassifier.compareWithSelfReport(selfReported, previewAssessment.computed);
  const historyPreview: TrainingHistory = {
    liftingYears,
    weeksSinceLastConsistentTraining: weeksOff,
    daysPerWeekAvailable: daysPerWeek,
    minutesPerSession,
    activityLevel,
  };
  const suggestedGoals = GoalService.suggestGoals(previewAssessment, historyPreview, previewProfile);

  const goStep = (next: number) => {
    setStep(next);
    setTimeout(() => headingRef.current?.focus(), 0);
  };

  const toggleInjury = (region: BodyRegion) => {
    setSelectedInjuries((prev) =>
      prev.includes(region) ? prev.filter((r) => r !== region) : [...prev, region]
    );
  };

  const handleFinish = (e: React.FormEvent) => {
    e.preventDefault();
    const effectiveGoal: GoalType =
      (isUnder18 || pregnant || previewAssessment.computed === 'UNDERWEIGHT') && goalType === 'FAT_LOSS'
        ? 'MAINTAIN'
        : goalType;

    const injuries: InjuryRecord[] = selectedInjuries.map((region) => ({
      id: `inj-onb-${region}`,
      bodyRegion: region,
      side: 'BOTH',
      status: 'ACTIVE',
      professionallyDiagnosed: false,
      painfulMovements: [],
    }));

    const activities: Activity[] =
      sportSessions > 0 && sportName.trim()
        ? [
            {
              id: `act-onb-1`,
              name: sportName.trim(),
              category: 'ENDURANCE',
              typicalSessionsPerWeek: sportSessions,
              typicalMinutes: 35,
              impactLevel: 'MODERATE',
              musclesTaxed: ['QUADS', 'CALVES'],
            },
          ]
        : [];

    completeOnboarding({
      profilePatch: {
        displayName: displayName.trim() || 'Athlete',
        sex,
        birthDate,
        heightCm,
        bmiBandSet,
        saferModeEnabled: saferMode || edHistory,
        aiCoachOptIn: aiOptIn,
        safetyFlags: {
          isUnder18,
          pregnantOrPostpartum: pregnant,
          parqFlagged,
          edHistoryFlagged: edHistory,
          medicalClearanceRequired: parqFlagged,
          reasons: [
            ...(isUnder18 ? ['Under-18 maintenance-only safety lock (MH-3)'] : []),
            ...(pregnant ? ['Pregnancy/postpartum deficit lock (MH-3)'] : []),
            ...(parqFlagged ? ['PAR-Q+ medical clearance recommended'] : []),
          ],
        },
      },
      weightKg,
      waistCm: parsedWaist,
      neckCm: parsedNeck,
      hipCm: parsedHip,
      selfReportedBodyType: selfReported,
      dietaryProfile: {
        pattern: dietPattern,
        allergies: allergiesText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        dislikes: [],
        looseTrackingPreferred: looseTracking,
      },
      activities,
      injuries,
      trainingHistory: historyPreview,
      goal: {
        type: effectiveGoal,
        weeklyRatePct: effectiveGoal === 'FAT_LOSS' ? -0.6 : effectiveGoal === 'MUSCLE_GAIN' ? 0.25 : 0,
        targetBodyFatPct: sex === 'MALE' ? 15 : 24,
        startDate: todayIso,
      },
    });
  };

  return (
    <div className="content-container" style={{ maxWidth: 740, paddingTop: '1.5rem' }}>
      <div className="card">
        <div className="row" style={{ marginBottom: '0.75rem' }}>
          <div className="brand-mark">EF</div>
          <div>
            <h1 className="card-title" style={{ fontSize: '1.25rem' }}>
              Welcome to EvidFit
            </h1>
            <p className="card-subtitle">
              Evidence-based nutrition, lifting &amp; recovery — zero food shaming, zero paywalled
              barcodes.
            </p>
          </div>
        </div>

        <nav aria-label="Onboarding progress" style={{ marginBottom: '1rem' }}>
          <div className="row-wrap" role="list">
            {[
              { id: 1, label: '1. Biometrics' },
              { id: 2, label: '2. Diet & Sports' },
              { id: 3, label: '3. Training & Goal' },
              { id: 4, label: '4. Safety & Injury Gate' },
            ].map((s) => (
              <span
                key={s.id}
                role="listitem"
                aria-current={step === s.id ? 'step' : undefined}
                className={`badge ${step === s.id ? 'badge-brand' : step > s.id ? 'badge-success' : ''}`}
              >
                {s.label}
              </span>
            ))}
          </div>
        </nav>

        <form onSubmit={handleFinish}>
          {step === 1 && (
            <section>
              <h2 ref={headingRef} tabIndex={-1} className="card-title" style={{ marginBottom: '0.75rem' }}>
                Step 1: Biometrics &amp; Body Type
              </h2>
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="ob-name">Name</label>
                  <input id="ob-name" type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required autoComplete="name" />
                </div>
                <div className="field">
                  <label htmlFor="ob-dob">Birth Date</label>
                  <input id="ob-dob" type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} required />
                  <span className="hint">
                    Age: {age} yrs {isUnder18 ? '— Under-18 maintenance-only lock enabled (MH-3)' : ''}
                  </span>
                </div>
              </div>

              <div className="grid-3">
                <div className="field">
                  <label htmlFor="ob-sex">Biological Sex (for BMR/BF% equations)</label>
                  <select id="ob-sex" value={sex} onChange={(e) => setSex(e.target.value as Sex)}>
                    <option value="MALE">Male</option>
                    <option value="FEMALE">Female</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="ob-height">Height (cm)</label>
                  <input id="ob-height" type="number" inputMode="decimal" min={120} max={230} value={heightCm} onChange={(e) => setHeightCm(Number(e.target.value))} required />
                </div>
                <div className="field">
                  <label htmlFor="ob-weight">Weight (kg)</label>
                  <input id="ob-weight" type="number" inputMode="decimal" step="0.1" min={35} max={250} value={weightKg} onChange={(e) => setWeightKg(Number(e.target.value))} required />
                </div>
              </div>

              <div className="field">
                <label htmlFor="ob-band">BMI Risk Band Set (BM-2)</label>
                <select id="ob-band" value={bmiBandSet} onChange={(e) => setBmiBandSet(e.target.value as BmiBandSet)}>
                  <option value="STANDARD">WHO Standard (Overweight &gt;= 25.0, Obese &gt;= 30.0)</option>
                  <option value="ASIAN">WHO Asian / NICE NG246 (Overweight &gt;= 23.0, Obese &gt;= 27.5)</option>
                </select>
              </div>

              <div className="grid-3">
                <div className="field">
                  <label htmlFor="ob-waist">Waist (cm, optional)</label>
                  <input id="ob-waist" type="number" inputMode="decimal" step="0.5" value={waistCm} onChange={(e) => setWaistCm(e.target.value)} />
                  <span className="hint">Unlocks WHtR &amp; Navy BF%</span>
                </div>
                <div className="field">
                  <label htmlFor="ob-neck">Neck (cm, optional)</label>
                  <input id="ob-neck" type="number" inputMode="decimal" step="0.5" value={neckCm} onChange={(e) => setNeckCm(e.target.value)} />
                </div>
                {sex === 'FEMALE' && (
                  <div className="field">
                    <label htmlFor="ob-hip">Hip (cm, optional)</label>
                    <input id="ob-hip" type="number" inputMode="decimal" step="0.5" value={hipCm} onChange={(e) => setHipCm(e.target.value)} />
                  </div>
                )}
              </div>

              <div className="field">
                <label htmlFor="ob-self">How would you describe your current build?</label>
                <select id="ob-self" value={selfReported} onChange={(e) => setSelfReported(e.target.value as BodyTypePhenotype)}>
                  {BODY_TYPE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label} — {o.desc}
                    </option>
                  ))}
                </select>
              </div>

              <div className="notice-box" style={{ marginBottom: '1rem' }}>
                <strong>Live Biometric Preview:</strong> BMI {previewAssessment.bmi} ({previewAssessment.bmiBand}) ·
                Est. BF% ~{previewBfp.pct}% (&plusmn;{previewBfp.marginPct}%, {previewBfp.confidence.level}) ·
                Computed: <strong>{previewAssessment.computed.replace(/_/g, ' ')}</strong>
                <div className="card-subtitle" style={{ marginTop: '0.25rem' }}>
                  {comparison.message}
                </div>
              </div>

              <div className="row-between">
                <span />
                <button type="button" className="btn btn-primary" onClick={() => goStep(2)}>
                  Next: Diet &amp; Sports <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            </section>
          )}

          {step === 2 && (
            <section>
              <h2 ref={headingRef} tabIndex={-1} className="card-title" style={{ marginBottom: '0.75rem' }}>
                Step 2: Dietary Preferences &amp; Sports
              </h2>
              <div className="field">
                <label htmlFor="ob-diet">Dietary Pattern (inclusive, zero banned-food shaming)</label>
                <select id="ob-diet" value={dietPattern} onChange={(e) => setDietPattern(e.target.value as DietaryPattern)}>
                  <option value="OMNIVORE">Omnivore</option>
                  <option value="VEGETARIAN">Vegetarian</option>
                  <option value="VEGAN">Vegan</option>
                  <option value="PESCATARIAN">Pescatarian</option>
                  <option value="HALAL">Halal</option>
                  <option value="KOSHER">Kosher</option>
                </select>
              </div>

              <div className="field">
                <label htmlFor="ob-allergy">Allergies (comma separated, optional)</label>
                <input id="ob-allergy" type="text" placeholder="e.g., dairy, peanuts, fish" value={allergiesText} onChange={(e) => setAllergiesText(e.target.value)} />
              </div>

              <label className="checkbox-row" style={{ marginBottom: '1rem' }}>
                <input type="checkbox" checked={looseTracking} onChange={(e) => setLooseTracking(e.target.checked)} />
                <span>Prefer loose tracking (calories + protein focus rather than strict full macros, JD-11)</span>
              </label>

              <fieldset>
                <legend>Concurrent Sports / Cardio Hobbies (JT-17)</legend>
                <div className="grid-2">
                  <div className="field">
                    <label htmlFor="ob-sport">Primary Sport / Activity</label>
                    <input id="ob-sport" type="text" value={sportName} onChange={(e) => setSportName(e.target.value)} placeholder="Running, Soccer, Swimming..." />
                  </div>
                  <div className="field">
                    <label htmlFor="ob-sport-freq">Sessions per Week</label>
                    <input id="ob-sport-freq" type="number" min={0} max={14} value={sportSessions} onChange={(e) => setSportSessions(Number(e.target.value))} />
                  </div>
                </div>
              </fieldset>

              <div className="row-between">
                <button type="button" className="btn btn-ghost" onClick={() => goStep(1)}>
                  <ArrowLeft size={16} aria-hidden="true" /> Back
                </button>
                <button type="button" className="btn btn-primary" onClick={() => goStep(3)}>
                  Next: Training &amp; Goal <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            </section>
          )}

          {step === 3 && (
            <section>
              <h2 ref={headingRef} tabIndex={-1} className="card-title" style={{ marginBottom: '0.75rem' }}>
                Step 3: Training History &amp; Primary Goal
              </h2>
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="ob-years">Lifting Experience (years)</label>
                  <input id="ob-years" type="number" step="0.5" min={0} max={40} value={liftingYears} onChange={(e) => setLiftingYears(Number(e.target.value))} />
                </div>
                <div className="field">
                  <label htmlFor="ob-off">Weeks Since Consistent Training</label>
                  <input id="ob-off" type="number" min={0} max={200} value={weeksOff} onChange={(e) => setWeeksOff(Number(e.target.value))} />
                  <span className="hint">&gt;= 6 weeks triggers 2-week Return Ramp (JT-16)</span>
                </div>
                <div className="field">
                  <label htmlFor="ob-days">Lifting Days / Week (2-6)</label>
                  <input id="ob-days" type="number" min={2} max={6} value={daysPerWeek} onChange={(e) => setDaysPerWeek(Number(e.target.value))} />
                </div>
                <div className="field">
                  <label htmlFor="ob-mins">Minutes per Session</label>
                  <input id="ob-mins" type="number" min={25} max={120} value={minutesPerSession} onChange={(e) => setMinutesPerSession(Number(e.target.value))} />
                  <span className="hint">&lt;= 45 min enables Minimalist Mode (JT-14)</span>
                </div>
              </div>

              <div className="field">
                <label htmlFor="ob-act">Daily Non-Gym Activity Level</label>
                <select id="ob-act" value={activityLevel} onChange={(e) => setActivityLevel(e.target.value as TrainingHistory['activityLevel'])}>
                  <option value="SEDENTARY">Sedentary (Desk job, &lt;5k steps)</option>
                  <option value="LIGHT">Lightly Active (5k-7.5k steps)</option>
                  <option value="MODERATE">Moderately Active (7.5k-10k steps)</option>
                  <option value="ACTIVE">Active (10k-13k steps / active job)</option>
                  <option value="VERY_ACTIVE">Very Active (13k+ steps / physical labor)</option>
                </select>
              </div>

              <fieldset>
                <legend>Evidence-Based Goal Options (JD-2, JD-3)</legend>
                <div className="stack">
                  {suggestedGoals.map((opt) => (
                    <label key={opt.type} className="radio-row" style={{ alignItems: 'flex-start' }}>
                      <input
                        type="radio"
                        name="goalType"
                        value={opt.type}
                        checked={goalType === opt.type}
                        onChange={() => setGoalType(opt.type)}
                      />
                      <div>
                        <strong>
                          {opt.type.replace(/_/g, ' ')}{' '}
                          {opt.recommended && <span className="badge badge-brand">Recommended</span>}
                        </strong>
                        <div className="card-subtitle">{opt.rationale}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </fieldset>

              <div className="row-between">
                <button type="button" className="btn btn-ghost" onClick={() => goStep(2)}>
                  <ArrowLeft size={16} aria-hidden="true" /> Back
                </button>
                <button type="button" className="btn btn-primary" onClick={() => goStep(4)}>
                  Next: Safety &amp; Injury Gate <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            </section>
          )}

          {step === 4 && (
            <section>
              <h2 ref={headingRef} tabIndex={-1} className="card-title" style={{ marginBottom: '0.75rem' }}>
                Step 4: Mandatory Safety &amp; Injury Pre-Screen
              </h2>
              <div className="caution-box" style={{ marginBottom: '0.9rem' }}>
                <div className="row">
                  <ShieldAlert size={18} aria-hidden="true" />
                  <strong>Required before split generation</strong>
                </div>
                <p className="card-subtitle" style={{ marginTop: '0.25rem' }}>
                  We screen active joint pain so your workout plan automatically avoids aggravating
                  movements and enforces clinical safety floors (MH-3, JT-12).
                </p>
              </div>

              <fieldset>
                <legend>PAR-Q+ &amp; Wellbeing Flags</legend>
                <label className="checkbox-row">
                  <input type="checkbox" checked={pregnant} onChange={(e) => setPregnant(e.target.checked)} />
                  <span>Currently pregnant or early postpartum (disables calorie deficits)</span>
                </label>
                <label className="checkbox-row">
                  <input type="checkbox" checked={parqFlagged} onChange={(e) => setParqFlagged(e.target.checked)} />
                  <span>Heart condition, chest pain, or physician-advised exercise restriction (PAR-Q+)</span>
                </label>
                <label className="checkbox-row">
                  <input type="checkbox" checked={edHistory} onChange={(e) => setEdHistory(e.target.checked)} />
                  <span>History of disordered eating (automatically activates SaferMode)</span>
                </label>
                <label className="checkbox-row">
                  <input type="checkbox" checked={saferMode || edHistory} onChange={(e) => setSaferMode(e.target.checked)} />
                  <span>Enable SaferMode (hides calorie totals &amp; streak pressure, MH-3)</span>
                </label>
                <label className="checkbox-row">
                  <input type="checkbox" checked={aiOptIn} onChange={(e) => setAiOptIn(e.target.checked)} />
                  <span>Opt in to Domain-Grounded AI Coach (pseudonymous ID, explicit consent)</span>
                </label>
              </fieldset>

              <fieldset>
                <legend>Active or Recovering Joint Discomfort (select any)</legend>
                <div className="row-wrap">
                  {INJURY_REGIONS.map((region) => {
                    const active = selectedInjuries.includes(region);
                    return (
                      <button
                        key={region}
                        type="button"
                        className={`btn btn-sm ${active ? 'btn-primary' : 'btn-ghost'}`}
                        aria-pressed={active}
                        onClick={() => toggleInjury(region)}
                      >
                        {region.replace(/_/g, ' ')}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <div className="row-between">
                <button type="button" className="btn btn-ghost" onClick={() => goStep(3)}>
                  <ArrowLeft size={16} aria-hidden="true" /> Back
                </button>
                <button type="submit" className="btn btn-primary">
                  <CheckCircle2 size={16} aria-hidden="true" /> Build My Evidence-Based Plan
                </button>
              </div>
            </section>
          )}
        </form>
      </div>
    </div>
  );
};
