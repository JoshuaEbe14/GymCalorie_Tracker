import { BodyMetricsCalculator, BodyTypeClassifier } from './bodyMetrics';
import { EvidenceRegistry } from './evidenceRegistry';
import { computeAgeYears, SafetyGuard } from './safetyGuard';
import type {
  BFPEstimate,
  BodyMeasurement,
  BodyTypeAssessment,
  BodyTypePhenotype,
  DecisionRecord,
  DietaryProfile,
  DietPhase,
  FoodItem,
  FoodLogEntry,
  Goal,
  GoalType,
  MacroPer100g,
  NutritionTargets,
  Portion,
  Sex,
  TrainingHistory,
  UserProfile,
} from './types';

export interface TrendPoint {
  date: string;
  rawWeightKg: number;
  trendWeightKg: number;
  ignoredWaterShift: boolean;
}

export interface AdaptiveTDEEResult {
  tdeeKcal: number;
  method: 'FORMULA' | 'ADAPTIVE_TDEE';
  daysUsed: number;
  meanIntakeKcal?: number;
  trendDeltaKg?: number;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  explanation: string;
}

export interface MealIdea {
  id: string;
  title: string;
  kcal: number;
  proteinG: number;
  fatG: number;
  carbG: number;
  fiberG: number;
  prepMinutes: number;
  patterns: DietaryProfile['pattern'][];
  allergens: string[];
  tags: string[];
}

const MEAL_IDEAS_LIBRARY: MealIdea[] = [
  {
    id: 'meal-greek-yogurt-bowl',
    title: 'Greek Yogurt + Berries + Whey / Chia Bowl',
    kcal: 340,
    proteinG: 36,
    fatG: 6,
    carbG: 35,
    fiberG: 7,
    prepMinutes: 3,
    patterns: ['OMNIVORE', 'VEGETARIAN', 'HALAL', 'KOSHER', 'PESCATARIAN'],
    allergens: ['dairy'],
    tags: ['high-protein', 'quick', 'breakfast', 'snack'],
  },
  {
    id: 'meal-chicken-rice-bowl',
    title: 'Grilled Chicken Breast, Jasmine Rice & Broccoli',
    kcal: 540,
    proteinG: 48,
    fatG: 11,
    carbG: 62,
    fiberG: 6,
    prepMinutes: 15,
    patterns: ['OMNIVORE', 'HALAL', 'KOSHER'],
    allergens: [],
    tags: ['high-protein', 'lunch', 'dinner'],
  },
  {
    id: 'meal-tofu-edamame-stirfry',
    title: 'Crispy Tofu, Edamame & Quinoa Stir-Fry',
    kcal: 510,
    proteinG: 34,
    fatG: 16,
    carbG: 56,
    fiberG: 11,
    prepMinutes: 15,
    patterns: ['OMNIVORE', 'VEGETARIAN', 'VEGAN', 'HALAL', 'KOSHER', 'PESCATARIAN'],
    allergens: ['soy'],
    tags: ['plant-based', 'high-fiber', 'lunch', 'dinner'],
  },
  {
    id: 'meal-salmon-potato-greens',
    title: 'Baked Salmon, Baby Potatoes & Asparagus',
    kcal: 590,
    proteinG: 42,
    fatG: 22,
    carbG: 54,
    fiberG: 7,
    prepMinutes: 20,
    patterns: ['OMNIVORE', 'PESCATARIAN', 'HALAL', 'KOSHER'],
    allergens: ['fish'],
    tags: ['omega-3', 'dinner'],
  },
  {
    id: 'meal-egg-white-oats',
    title: 'Savory Egg + Egg-White Scramble & Sourdough Toast',
    kcal: 410,
    proteinG: 32,
    fatG: 12,
    carbG: 42,
    fiberG: 5,
    prepMinutes: 8,
    patterns: ['OMNIVORE', 'VEGETARIAN', 'HALAL', 'KOSHER', 'PESCATARIAN'],
    allergens: ['eggs', 'gluten'],
    tags: ['breakfast', 'high-protein'],
  },
  {
    id: 'meal-lentil-seitan-bowl',
    title: 'Red Lentil & Seitan High-Protein Chili Bowl',
    kcal: 470,
    proteinG: 40,
    fatG: 8,
    carbG: 58,
    fiberG: 14,
    prepMinutes: 12,
    patterns: ['OMNIVORE', 'VEGETARIAN', 'VEGAN', 'HALAL', 'KOSHER', 'PESCATARIAN'],
    allergens: ['gluten'],
    tags: ['plant-based', 'high-fiber', 'satiety'],
  },
  {
    id: 'meal-cottage-cheese-wrap',
    title: 'High-Protein Turkey or Cottage Cheese Whole-Grain Wrap',
    kcal: 380,
    proteinG: 35,
    fatG: 9,
    carbG: 38,
    fiberG: 8,
    prepMinutes: 5,
    patterns: ['OMNIVORE', 'VEGETARIAN', 'HALAL', 'KOSHER', 'PESCATARIAN'],
    allergens: ['dairy', 'gluten'],
    tags: ['quick', 'lunch', 'snack'],
  },
  {
    id: 'meal-pb-banana-shake',
    title: 'Calorie-Dense Oat, Banana, Peanut Butter & Protein Shake',
    kcal: 640,
    proteinG: 42,
    fatG: 19,
    carbG: 76,
    fiberG: 9,
    prepMinutes: 4,
    patterns: ['OMNIVORE', 'VEGETARIAN', 'VEGAN', 'HALAL', 'KOSHER', 'PESCATARIAN'],
    allergens: ['peanuts'],
    tags: ['lean-bulk', 'quick', 'snack'],
  },
];

export const GoalService = {
  suggestGoals(
    assessment: BodyTypeAssessment,
    history: TrainingHistory,
    profile: UserProfile
  ): Array<{
    type: GoalType;
    recommended: boolean;
    defaultWeeklyRatePct: number;
    rationale: string;
    ruleIds: string[];
  }> {
    const age = computeAgeYears(profile.birthDate);
    const deficitBlocked =
      age < 18 ||
      profile.safetyFlags.isUnder18 ||
      profile.safetyFlags.pregnantOrPostpartum ||
      assessment.computed === 'UNDERWEIGHT';

    const recompIdeal = BodyTypeClassifier.isRecompCandidate(assessment, history);
    const leanCutThreshold = profile.sex === 'MALE' ? 15 : 25;
    const veryLeanThreshold = profile.sex === 'MALE' ? 12 : 22;

    const options: Array<{
      type: GoalType;
      recommended: boolean;
      defaultWeeklyRatePct: number;
      rationale: string;
      ruleIds: string[];
    }> = [
      {
        type: 'RECOMP',
        recommended: !deficitBlocked && recompIdeal && assessment.computed !== 'OBESE',
        defaultWeeklyRatePct: 0,
        rationale:
          'Build muscle and lose fat simultaneously near maintenance calories — ideal for novices, returning lifters, or Normal-Weight Obesity (JD-3, JD-6).',
        ruleIds: ['JD-3', 'JD-6'],
      },
      {
        type: 'FAT_LOSS',
        recommended:
          !deficitBlocked &&
          (assessment.computed === 'OBESE' ||
            (assessment.bodyFatPct >= leanCutThreshold && !recompIdeal)),
        defaultWeeklyRatePct: -0.6,
        rationale:
          'Moderate -10% to -20% deficit targeting 0.5-0.7%/week loss to protect muscle mass and performance (JD-2, JD-4).',
        ruleIds: ['JD-2', 'JD-4'],
      },
      {
        type: 'MUSCLE_GAIN',
        recommended:
          assessment.computed === 'UNDERWEIGHT' ||
          assessment.computed === 'LEAN_ATHLETIC' ||
          assessment.bodyFatPct <= veryLeanThreshold,
        defaultWeeklyRatePct: history.liftingYears < 1.5 ? 0.35 : 0.2,
        rationale:
          'Controlled +5% to +10% lean-bulk surplus targeting 0.5-2% BW/month to maximize hypertrophy with minimal fat gain (JD-2, JD-5).',
        ruleIds: ['JD-2', 'JD-5'],
      },
      {
        type: 'MAINTAIN',
        recommended: deficitBlocked && assessment.computed !== 'UNDERWEIGHT',
        defaultWeeklyRatePct: 0,
        rationale:
          'Hold weight steady while prioritizing strength progression, recovery, and sustainable nutrition habits (JD-10, MH-3).',
        ruleIds: ['JD-10', 'MH-3'],
      },
    ];

    if (deficitBlocked) {
      return options.filter((o) => o.type !== 'FAT_LOSS');
    }
    return options;
  },

  suggestBodyFatTargets(
    currentPct: number,
    sex: Sex
  ): Array<{
    targetPct: number;
    label: string;
    sustainable: boolean;
    note: string;
  }> {
    const sustainableLow = sex === 'MALE' ? 10 : 20;
    const sustainableHigh = sex === 'MALE' ? 20 : 30;
    const mid = sex === 'MALE' ? 15 : 24;

    const candidates = [
      {
        targetPct: sustainableLow + 2,
        label: 'Lean Athletic',
        sustainable: true,
        note: `Inside sustainable range (${sustainableLow}-${sustainableHigh}% for ${sex.toLowerCase()}s, JD-12).`,
      },
      {
        targetPct: mid,
        label: 'Balanced Strength & Definition',
        sustainable: true,
        note: 'High energy, great lifting performance, and sustainable year-round (JD-12).',
      },
      {
        targetPct: sustainableHigh - 2,
        label: 'Strength-Focused Sustainable',
        sustainable: true,
        note: 'Comfortable upper sustainable range supporting maximum recovery (JD-12).',
      },
    ];

    // If user is currently well above sustainableHigh, add an intermediate milestone (-4% BF)
    if (currentPct > sustainableHigh + 4) {
      candidates.unshift({
        targetPct: Number((currentPct - 4).toFixed(0)),
        label: 'First 12-Week Milestone',
        sustainable: true,
        note: 'Realistic first milestone before a planned 2-week maintenance diet break (JD-9).',
      });
    }
    return candidates;
  },

  projectTimeline(
    currentWeightKg: number,
    currentBfPct: number,
    targetBfPct: number,
    weeklyRatePct: number
  ): {
    targetWeightKg: number;
    weeksRange: [number, number];
    includesDietBreaks: number;
    explanation: string;
  } {
    const lbm = BodyMetricsCalculator.leanBodyMass(currentWeightKg, currentBfPct);
    const safeTargetBf = Math.max(6, Math.min(50, targetBfPct));
    const targetWeightKg = Number((lbm / (1 - safeTargetBf / 100)).toFixed(1));
    const deltaKg = Math.abs(currentWeightKg - targetWeightKg);
    const rate = Math.max(0.25, Math.min(1.0, Math.abs(weeklyRatePct) || 0.6));
    const avgKgPerWeek = currentWeightKg * (rate / 100);
    const activeWeeks = Math.max(1, Math.round(deltaKg / Math.max(0.1, avgKgPerWeek)));
    const dietBreaks = targetWeightKg < currentWeightKg ? Math.floor(activeWeeks / 12) : 0;
    const totalLow = activeWeeks + dietBreaks * 2;
    const totalHigh = Math.ceil(totalLow * 1.25);

    return {
      targetWeightKg,
      weeksRange: [totalLow, totalHigh],
      includesDietBreaks: dietBreaks,
      explanation:
        dietBreaks > 0
          ? `Estimated ${totalLow}-${totalHigh} weeks including ${dietBreaks} planned 2-week maintenance diet break(s) (JD-9, JD-12).`
          : `Estimated ${totalLow}-${totalHigh} weeks at ~${rate.toFixed(1)}% body weight/week (JD-4, JD-13).`,
    };
  },
};

export const NutritionPlanner = {
  /** JD-13: 14-day rolling EWMA smoothed trend weight with ignoreWaterShift support */
  smoothWeight(measurements: BodyMeasurement[], windowDays = 14): TrendPoint[] {
    const sorted = [...measurements].sort((a, b) => a.date.localeCompare(b.date));
    if (sorted.length === 0) return [];
    const alpha = 2 / (windowDays + 1);
    const points: TrendPoint[] = [];
    let prevTrend = sorted[0].weightKg;

    for (let i = 0; i < sorted.length; i += 1) {
      const m = sorted[i];
      if (i === 0) {
        prevTrend = m.weightKg;
      } else if (!m.ignoreWaterShift) {
        prevTrend = alpha * m.weightKg + (1 - alpha) * prevTrend;
      }
      points.push({
        date: m.date,
        rawWeightKg: m.weightKg,
        trendWeightKg: Number(prevTrend.toFixed(2)),
        ignoredWaterShift: Boolean(m.ignoreWaterShift),
      });
    }
    return points;
  },

  /**
   * JD-1 & MH-1: Back-solves adaptive maintenance expenditure from intake + smoothed weight trend.
   * Uses formula estimate until >= 14 days of logs & trend data exist.
   */
  estimateExpenditure(
    profile: UserProfile,
    history: TrainingHistory,
    bfp: BFPEstimate,
    intakeLogs: FoodLogEntry[],
    measurements: BodyMeasurement[]
  ): AdaptiveTDEEResult {
    const sortedMeas = [...measurements].sort((a, b) => a.date.localeCompare(b.date));
    const latestWeight = sortedMeas[sortedMeas.length - 1]?.weightKg ?? 75;
    const age = computeAgeYears(profile.birthDate);
    const lbm = BodyMetricsCalculator.leanBodyMass(latestWeight, bfp.pct);
    const lbmReliable = bfp.confidence.level !== 'LOW';
    const { bmr, equation } = BodyMetricsCalculator.calculateBmr(
      profile.sex,
      latestWeight,
      profile.heightCm,
      age,
      lbm,
      lbmReliable
    );

    const activityFactor: Record<TrainingHistory['activityLevel'], number> = {
      SEDENTARY: 1.25,
      LIGHT: 1.38,
      MODERATE: 1.52,
      ACTIVE: 1.66,
      VERY_ACTIVE: 1.8,
    };
    const formulaTdee = Math.round(bmr * activityFactor[history.activityLevel]);

    const trend = this.smoothWeight(measurements, 14);
    const dailyIntakeMap = new Map<string, number>();
    for (const log of intakeLogs) {
      dailyIntakeMap.set(log.date, (dailyIntakeMap.get(log.date) ?? 0) + log.kcal);
    }
    const loggedDates = [...dailyIntakeMap.keys()].sort();

    if (trend.length >= 2 && loggedDates.length >= 14) {
      const recentDates = loggedDates.slice(-14);
      const meanIntake =
        recentDates.reduce((acc, d) => acc + (dailyIntakeMap.get(d) ?? 0), 0) / recentDates.length;

      const startDate = recentDates[0];
      const endDate = recentDates[recentDates.length - 1];
      const startTrend =
        trend.find((t) => t.date >= startDate)?.trendWeightKg ?? trend[0].trendWeightKg;
      const endTrend =
        [...trend].reverse().find((t) => t.date <= endDate)?.trendWeightKg ??
        trend[trend.length - 1].trendWeightKg;

      const daysSpan = Math.max(
        7,
        Math.round((Date.parse(endDate) - Date.parse(startDate)) / (1000 * 60 * 60 * 24)) || 14
      );
      const trendDeltaKg = Number((endTrend - startTrend).toFixed(2));
      const rawAdaptive = Math.round(meanIntake - (trendDeltaKg * 7700) / daysSpan);
      // Guard against implausible swings (> +/- 35% of formula)
      const clampedAdaptive = Math.round(
        Math.max(formulaTdee * 0.65, Math.min(formulaTdee * 1.35, rawAdaptive))
      );

      return {
        tdeeKcal: clampedAdaptive,
        method: 'ADAPTIVE_TDEE',
        daysUsed: recentDates.length,
        meanIntakeKcal: Math.round(meanIntake),
        trendDeltaKg,
        confidence: 'HIGH',
        explanation: `Adaptive TDEE from ${recentDates.length} logged days (mean ${Math.round(meanIntake)} kcal/day, trend change ${trendDeltaKg >= 0 ? '+' : ''}${trendDeltaKg} kg) per JD-1. Smartwatch calories are intentionally excluded (MH-1).`,
      };
    }

    return {
      tdeeKcal: formulaTdee,
      method: 'FORMULA',
      daysUsed: loggedDates.length,
      confidence: lbmReliable ? 'MEDIUM' : 'LOW',
      explanation: `Initial estimate using ${equation === 'KATCH_MCARDLE' ? 'Katch-McArdle (LBM)' : 'Mifflin-St Jeor'} (BM-8). Adaptive TDEE activates automatically after 14 logged days (JD-1).`,
    };
  },

  /** JD-4, JD-5, JD-6, JD-7, JD-8 + SafetyGuard */
  buildTargets(
    tdeeResult: AdaptiveTDEEResult,
    goal: Goal,
    phase: DietPhase,
    profile: UserProfile,
    weightKg: number,
    bfp: BFPEstimate,
    assessment: BodyTypeAssessment
  ): NutritionTargets {
    const safetyNotes: string[] = [];
    const ruleIds: string[] = ['JD-1', 'JD-7', 'JD-8', 'BM-8'];
    const maintenance = tdeeResult.tdeeKcal;

    // Enforce SafetyGuard on goal type
    const age = computeAgeYears(profile.birthDate);
    const effectivePhase: DietPhase['type'] =
      (age < 18 || profile.safetyFlags.pregnantOrPostpartum || assessment.computed === 'UNDERWEIGHT') &&
      (phase.type === 'CUT' || goal.type === 'FAT_LOSS')
        ? 'MAINTENANCE'
        : phase.type;

    if (effectivePhase !== phase.type) {
      safetyNotes.push('Deficit disabled by SafetyGuard (under-18, pregnancy, or underweight); set to maintenance (MH-3).');
      ruleIds.push('MH-3');
    }

    let rawKcal = maintenance;
    if (effectivePhase === 'CUT') {
      const rateCheck = SafetyGuard.clampRate(goal.weeklyRatePct || -0.6, 'FAT_LOSS');
      if (rateCheck.note) safetyNotes.push(rateCheck.note);
      // Daily deficit from ratePct: (weightKg * |ratePct|/100 * 7700) / 7, bounded to 10%-20% of TDEE
      const rateDeficit = (weightKg * (Math.abs(rateCheck.ratePct) / 100) * 7700) / 7;
      const boundedDeficit = Math.min(maintenance * 0.2, Math.max(maintenance * 0.1, rateDeficit));
      rawKcal = maintenance - boundedDeficit;
      ruleIds.push('JD-4');
    } else if (effectivePhase === 'GAIN') {
      // +5% to +10% surplus (JD-5)
      const surplusPct = Math.abs(goal.weeklyRatePct) >= 0.3 ? 0.1 : 0.075;
      rawKcal = maintenance * (1 + surplusPct);
      ruleIds.push('JD-5');
    } else if (effectivePhase === 'RECOMP') {
      // Center around maintenance, slight -5% tilt if overweight/skinny-fat
      const tilt = assessment.computed === 'OVERWEIGHT' || assessment.computed === 'OBESE' ? -0.1 : 0;
      rawKcal = maintenance * (1 + tilt);
      ruleIds.push('JD-3', 'JD-6');
    } else if (effectivePhase === 'DIET_BREAK') {
      rawKcal = maintenance;
      ruleIds.push('JD-9');
    } else {
      rawKcal = maintenance;
      ruleIds.push('JD-10');
    }

    const clamped = SafetyGuard.clampCalories(rawKcal, profile.sex, maintenance);
    if (clamped.clamped && clamped.note) {
      safetyNotes.push(clamped.note);
      ruleIds.push('MH-3');
    }
    const targetKcal = clamped.kcal;

    // Protein (JD-7)
    const lbm = BodyMetricsCalculator.leanBodyMass(weightKg, bfp.pct);
    let proteinG: number;
    if (assessment.computed === 'OBESE') {
      // Scale to LBM or ~1 g per cm of height
      proteinG = Math.round(Math.max(profile.heightCm * 1.0, lbm * 2.3));
    } else if (effectivePhase === 'CUT') {
      proteinG = Math.round(Math.max(weightKg * 2.0, lbm * 2.5));
    } else {
      proteinG = Math.round(weightKg * 1.9);
    }
    // Cap protein at 40% of calories to keep balanced macros
    proteinG = Math.min(proteinG, Math.round((targetKcal * 0.4) / 4));

    // Fat (JD-8): >= 20% kcal (25% gaining), floor 50g/day or 15% on deep cuts
    const desiredFatPct = effectivePhase === 'GAIN' ? 0.25 : 0.23;
    const minFatG = Math.max(50, Math.round((targetKcal * 0.2) / 9));
    const fatG = Math.max(minFatG, Math.round((targetKcal * desiredFatPct) / 9));

    // Carbs fill remainder
    const remainingKcal = Math.max(0, targetKcal - proteinG * 4 - fatG * 9);
    const carbG = Math.round(remainingKcal / 4);

    // Fiber (JD-8): 14 g per 1,000 kcal
    const fiberG = Math.round((targetKcal / 1000) * 14);

    return {
      kcal: targetKcal,
      proteinG,
      fatG,
      carbG,
      fiberG,
      estimatedMaintenanceKcal: maintenance,
      method: tdeeResult.method,
      effectiveFrom: new Date().toISOString().slice(0, 10),
      citations: EvidenceRegistry.cite(ruleIds),
      safetyNotes,
    };
  },

  /** Weekly adherence-neutral check-in that persists a DecisionRecord (Section 4 & 5.1) */
  weeklyCheckIn(
    userId: string,
    previousTargets: NutritionTargets,
    profile: UserProfile,
    history: TrainingHistory,
    bfp: BFPEstimate,
    assessment: BodyTypeAssessment,
    goal: Goal,
    phase: DietPhase,
    intakeLogs: FoodLogEntry[],
    measurements: BodyMeasurement[]
  ): {
    newTargets: NutritionTargets;
    decisionRecord: DecisionRecord;
    dietBreakProposal?: DietPhase;
  } {
    const tdee = this.estimateExpenditure(profile, history, bfp, intakeLogs, measurements);
    const latestWeight =
      [...measurements].sort((a, b) => b.date.localeCompare(a.date))[0]?.weightKg ?? 75;
    const newTargets = this.buildTargets(tdee, goal, phase, profile, latestWeight, bfp, assessment);
    const kcalDiff = newTargets.kcal - previousTargets.kcal;

    const dietBreakProposal = this.scheduleDietBreak(phase);
    const summary =
      kcalDiff === 0
        ? `Weekly check-in held targets steady at ${newTargets.kcal} kcal and ${newTargets.proteinG}g protein (${tdee.explanation})`
        : `Weekly check-in adjusted daily energy by ${kcalDiff > 0 ? '+' : ''}${kcalDiff} kcal (to ${newTargets.kcal} kcal, ${newTargets.proteinG}g protein) based on ${tdee.method === 'ADAPTIVE_TDEE' ? '14-day adaptive trend weight & intake' : 'current biometric estimate'}.`;

    const decisionRecord: DecisionRecord = {
      decisionId: `dec-nutr-${Date.now()}`,
      userId,
      domain: 'NUTRITION_CHECKIN',
      timestamp: new Date().toISOString(),
      inputs: {
        method: tdee.method,
        daysUsed: tdee.daysUsed,
        meanIntakeKcal: tdee.meanIntakeKcal,
        trendDeltaKg: tdee.trendDeltaKg,
        estimatedMaintenanceKcal: tdee.tdeeKcal,
        phase: phase.type,
      },
      ruleIdsApplied: newTargets.citations.map((c) => c.ruleId),
      oldValue: `${previousTargets.kcal} kcal / ${previousTargets.proteinG}g P`,
      newValue: `${newTargets.kcal} kcal / ${newTargets.proteinG}g P`,
      plainLanguageSummary: summary,
      confidence: {
        level: tdee.confidence,
        reason: tdee.explanation,
      },
    };

    return { newTargets, decisionRecord, dietBreakProposal };
  },

  /** JD-9: Propose a 2-week maintenance diet break after ~12 weeks of continuous cutting */
  scheduleDietBreak(phase: DietPhase): DietPhase | undefined {
    if (phase.type === 'CUT' && phase.weeksInPhase >= 12) {
      const start = new Date();
      const end = new Date(start.getTime() + 14 * 24 * 60 * 60 * 1000);
      return {
        type: 'DIET_BREAK',
        startDate: start.toISOString().slice(0, 10),
        plannedEndDate: end.toISOString().slice(0, 10),
        weeksInPhase: 0,
      };
    }
    return undefined;
  },

  /** JD-10: Post-diet transition straight back to estimated maintenance */
  endDiet(
    userId: string,
    previousTargets: NutritionTargets,
    profile: UserProfile,
    weightKg: number,
    bfp: BFPEstimate,
    assessment: BodyTypeAssessment
  ): { newPhase: DietPhase; newTargets: NutritionTargets; decisionRecord: DecisionRecord } {
    const newPhase: DietPhase = {
      type: 'MAINTENANCE',
      startDate: new Date().toISOString().slice(0, 10),
      weeksInPhase: 0,
    };
    const tdeeResult: AdaptiveTDEEResult = {
      tdeeKcal: previousTargets.estimatedMaintenanceKcal,
      method: previousTargets.method,
      daysUsed: 14,
      confidence: 'MEDIUM',
      explanation: 'Returned straight to estimated maintenance calories post-diet (JD-10).',
    };
    const newTargets = this.buildTargets(
      tdeeResult,
      { type: 'MAINTAIN', weeklyRatePct: 0, startDate: newPhase.startDate },
      newPhase,
      profile,
      weightKg,
      bfp,
      assessment
    );

    const decisionRecord: DecisionRecord = {
      decisionId: `dec-phase-${Date.now()}`,
      userId,
      domain: 'PHASE_CHANGE',
      timestamp: new Date().toISOString(),
      inputs: { previousKcal: previousTargets.kcal, estimatedMaintenance: previousTargets.estimatedMaintenanceKcal },
      ruleIdsApplied: ['JD-10', 'JD-7', 'JD-8'],
      oldValue: `Cut (${previousTargets.kcal} kcal)`,
      newValue: `Maintenance (${newTargets.kcal} kcal)`,
      plainLanguageSummary: `Transitioned directly to estimated maintenance (${newTargets.kcal} kcal). Future weekly check-ins will nudge intake up gradually while trend weight holds steady (JD-10).`,
      confidence: {
        level: 'HIGH',
        reason: 'Follows Jeff Nippard post-diet maintenance transition protocol (JD-10).',
      },
    };

    return { newPhase, newTargets, decisionRecord };
  },

  /** JD-11: Inclusive body-type & goal guardrails with zero food shaming */
  forBodyType(bodyType: BodyTypePhenotype, goalType: GoalType): string[] {
    const base = [
      'Flexible 80/20 approach: mostly minimally processed foods with room for foods you enjoy — no banned-food lists (JD-11).',
      'Distribute protein across 3-5 meals, prioritizing your daily total first (JD-7).',
    ];
    if (goalType === 'FAT_LOSS' || bodyType === 'OVERWEIGHT' || bodyType === 'OBESE') {
      base.push(
        'Favor high-volume, high-protein, high-fiber foods (berries, Greek yogurt, lean meats/tofu, potatoes, legumes) to keep hunger manageable (JD-8).'
      );
    } else if (goalType === 'MUSCLE_GAIN' || bodyType === 'UNDERWEIGHT') {
      base.push(
        'Include calorie-dense whole foods (oats, olive oil, nut butters, smoothies, rice) so hitting your +5-10% surplus feels effortless (JD-5).'
      );
    } else {
      base.push(
        'Keep energy steady around maintenance while chasing double-progression lifts and 7-9 hours of sleep for optimal recomposition (JD-3, JD-14).'
      );
    }
    return base;
  },

  suggestMeals(
    remainingKcal: number,
    remainingProteinG: number,
    dietaryProfile: DietaryProfile,
    saferModeEnabled = false
  ): MealIdea[] {
    const allergiesLower = dietaryProfile.allergies.map((a) => a.toLowerCase());
    const dislikesLower = dietaryProfile.dislikes.map((d) => d.toLowerCase());

    const eligible = MEAL_IDEAS_LIBRARY.filter((m) => {
      if (!m.patterns.includes(dietaryProfile.pattern)) return false;
      if (m.allergens.some((a) => allergiesLower.includes(a.toLowerCase()))) return false;
      if (dislikesLower.some((d) => d && m.title.toLowerCase().includes(d))) return false;
      return true;
    });

    if (saferModeEnabled) {
      return eligible.slice(0, 4);
    }

    return [...eligible]
      .sort((a, b) => {
        const aScore =
          Math.abs(a.proteinG - Math.min(remainingProteinG, 45)) +
          Math.abs(a.kcal - Math.max(250, remainingKcal)) / 25;
        const bScore =
          Math.abs(b.proteinG - Math.min(remainingProteinG, 45)) +
          Math.abs(b.kcal - Math.max(250, remainingKcal)) / 25;
        return aScore - bScore;
      })
      .slice(0, 4);
  },

  /** Resolves FRACTION (1/3), PERCENT (40%), SERVINGS, or GRAMS into exact grams */
  resolvePortion(foodItem: FoodItem, portion: Portion): number {
    if (portion.kind === 'GRAMS') {
      return Math.max(1, Number(portion.value.toFixed(1)));
    }
    if (portion.kind === 'SERVINGS') {
      const serving =
        foodItem.servingSizes.find((s) => s.label === portion.servingLabel) ??
        foodItem.servingSizes[0] ?? { label: '100g', grams: 100 };
      return Math.max(1, Number((serving.grams * portion.value).toFixed(1)));
    }
    const basePkg =
      portion.packageGrams ??
      foodItem.servingSizes[foodItem.servingSizes.length - 1]?.grams ??
      100;
    if (portion.kind === 'FRACTION') {
      return Math.max(1, Number((basePkg * portion.value).toFixed(1)));
    }
    // PERCENT
    return Math.max(1, Number((basePkg * (portion.value / 100)).toFixed(1)));
  },

  computeEntryMacros(foodItem: FoodItem, grams: number): MacroPer100g {
    const factor = grams / 100;
    return {
      kcal: Math.round(foodItem.per100g.kcal * factor),
      proteinG: Number((foodItem.per100g.proteinG * factor).toFixed(1)),
      fatG: Number((foodItem.per100g.fatG * factor).toFixed(1)),
      carbG: Number((foodItem.per100g.carbG * factor).toFixed(1)),
      fiberG: Number((foodItem.per100g.fiberG * factor).toFixed(1)),
    };
  },

  /** Creates a homemade batch recipe indexed by total cooked gram weight */
  createBatchRecipe(
    name: string,
    ingredients: Array<{ food: FoodItem; grams: number }>,
    cookedTotalWeightG: number
  ): FoodItem {
    const safeTotal = Math.max(1, cookedTotalWeightG);
    const totals = ingredients.reduce(
      (acc, item) => {
        const m = this.computeEntryMacros(item.food, item.grams);
        acc.kcal += m.kcal;
        acc.proteinG += m.proteinG;
        acc.fatG += m.fatG;
        acc.carbG += m.carbG;
        acc.fiberG += m.fiberG;
        return acc;
      },
      { kcal: 0, proteinG: 0, fatG: 0, carbG: 0, fiberG: 0 }
    );

    const per100Factor = 100 / safeTotal;
    return {
      id: `recipe-${Date.now()}`,
      name,
      source: 'BATCH_RECIPE',
      verificationBadge: 'LABEL_SCANNED',
      per100g: {
        kcal: Math.round(totals.kcal * per100Factor),
        proteinG: Number((totals.proteinG * per100Factor).toFixed(1)),
        fatG: Number((totals.fatG * per100Factor).toFixed(1)),
        carbG: Number((totals.carbG * per100Factor).toFixed(1)),
        fiberG: Number((totals.fiberG * per100Factor).toFixed(1)),
      },
      servingSizes: [
        { label: '1 bowl (250g)', grams: 250 },
        { label: '1/4 of batch', grams: Math.round(safeTotal / 4) },
        { label: `Full cooked batch (${safeTotal}g)`, grams: safeTotal },
      ],
    };
  },
};
