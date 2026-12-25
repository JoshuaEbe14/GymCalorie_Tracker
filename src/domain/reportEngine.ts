import { BodyMetricsCalculator } from './bodyMetrics';
import { EvidenceRegistry } from './evidenceRegistry';
import type { TrainingGoalPreset } from './oneRepMax';
import type {
  BodyCompReport,
  BodyMeasurement,
  CompletedWorkout,
  FoodLogEntry,
  GoalType,
  MuscleGroup,
  NutritionTargets,
  ReportPlanSuggestion,
  TrainingHistory,
  UserProfile,
} from './types';

export interface ExpectedStatePoint {
  label: string;
  date: string;
  weightKg: number;
  smmKg: number;
  bodyFatPct: number;
  bodyFatMassKg: number;
}

export interface ReportAnalysisOutput {
  muscleFatShape: 'D_ATHLETIC' | 'I_BALANCED' | 'C_HIGHER_FAT';
  shapeLabel: string;
  shapeExplanation: string;
  expectedNow: ExpectedStatePoint;
  trajectory: ExpectedStatePoint[];
  segmentalInsights: string[];
  healthMarkers: Array<{
    label: string;
    value: string;
    status: 'OPTIMAL' | 'WATCH' | 'INFO';
    detail: string;
  }>;
  suggestion: ReportPlanSuggestion;
  citations: ReturnType<typeof EvidenceRegistry.cite>;
}

/**
 * Sample InBody 770 dataset modeled on a standard Active Health Lab InBody 770 printout
 * so users can test report parsing, graphs, and plan suggestions in 1 tap.
 */
export function createSampleInBody770Report(): Omit<BodyCompReport, 'id'> {
  return {
    date: '2026-08-13',
    device: 'INBODY',
    weightKg: 70.4,
    bodyFatPct: 13.5,
    bodyFatMassKg: 9.5,
    skeletalMuscleKg: 34.9,
    inBodyScore: 83,
    visceralFatAreaCm2: 35.3,
    ecwRatio: 0.365,
    bmrKcal: 1686,
    waistHipRatio: 0.86,
    smi: 8.1,
    boneMineralKg: 3.36,
    segmental: {
      rightArmKg: 3.53,
      rightArmPct: 107.8,
      leftArmKg: 3.55,
      leftArmPct: 108.6,
      trunkKg: 27.6,
      trunkPct: 105.6,
      rightLegKg: 9.01,
      rightLegPct: 99.1,
      leftLegKg: 9.05,
      leftLegPct: 99.6,
    },
    fileName: 'InBody_770_Sample_Report.jpg',
    confirmedByUser: true,
  };
}

/**
 * Detects whether the user is new to structured exercise or hasn't uploaded a baseline scan yet,
 * so the app can gently suggest getting an InBody / DEXA baseline scan.
 */
export function shouldSuggestBaselineScan(
  history: TrainingHistory,
  completedWorkouts: CompletedWorkout[],
  reports: BodyCompReport[]
): {
  showHint: boolean;
  isNonExerciser: boolean;
  title: string;
  message: string;
} {
  const isNonExerciser =
    history.liftingYears < 0.5 ||
    history.activityLevel === 'SEDENTARY' ||
    history.weeksSinceLastConsistentTraining >= 12;

  if (reports.length > 0) {
    return {
      showHint: false,
      isNonExerciser,
      title: 'Baseline Scan Active',
      message: 'Your latest scan is powering your body-composition tracking.',
    };
  }

  if (isNonExerciser || completedWorkouts.length === 0) {
    return {
      showHint: true,
      isNonExerciser,
      title: 'Just Starting Out? Get a 2-Minute Baseline Body Scan',
      message:
        'If you are not exercising yet (or starting properly for the first time), consider doing a quick InBody or DEXA scan at a local gym, Active Health Lab, or clinic. Snap a photo of the sheet and upload it here—we will map your exact muscle vs. fat balance and suggest a beginner-friendly plan you can agree to or customize.',
    };
  }

  return {
    showHint: true,
    isNonExerciser: false,
    title: 'Upgrade Accuracy with a Body Comp Scan',
    message:
      'Upload an InBody or DEXA report photo anytime to track exact skeletal muscle mass, segmental symmetry, and visceral fat.',
  };
}

/**
 * Core Report Analysis & Expected-State Projection Engine.
 * Evaluates uploaded InBody / DEXA reports (or synthetic generated reports from current user state)
 * and builds an editable, opt-in Plan Update Suggestion (Agree / Edit / No).
 */
export function analyzeBodyCompReport(params: {
  report: BodyCompReport;
  profile: UserProfile;
  history: TrainingHistory;
  currentTargets: NutritionTargets;
  measurements: BodyMeasurement[];
  foodLogs: FoodLogEntry[];
  completedWorkouts: CompletedWorkout[];
  todayIso: string;
}): ReportAnalysisOutput {
  const { report, profile, history, currentTargets, measurements, completedWorkouts, todayIso } =
    params;

  const bodyFatMassKg =
    report.bodyFatMassKg ?? Number(((report.weightKg * report.bodyFatPct) / 100).toFixed(1));
  const smmPctOfWeight = (report.skeletalMuscleKg / Math.max(30, report.weightKg)) * 100;
  const leanCutoff = profile.sex === 'MALE' ? 15 : 23;
  const highBfCutoff = profile.sex === 'MALE' ? 22 : 30;

  // 1. Classify InBody Muscle-Fat Curve Shape (D, I, or C)
  let muscleFatShape: ReportAnalysisOutput['muscleFatShape'] = 'I_BALANCED';
  let shapeLabel = 'I-Shape (Balanced)';
  let shapeExplanation =
    'Weight, skeletal muscle mass, and body fat sit in balanced alignment. Great foundation for body recomposition or a gentle lean bulk.';

  if (report.bodyFatPct <= leanCutoff && smmPctOfWeight >= (profile.sex === 'MALE' ? 46 : 38)) {
    muscleFatShape = 'D_ATHLETIC';
    shapeLabel = 'D-Shape (Athletic & Lean)';
    shapeExplanation =
      'Skeletal muscle extends further than weight and body fat—an athletic profile with low adiposity and strong headroom for lean muscle growth.';
  } else if (report.bodyFatPct >= highBfCutoff || smmPctOfWeight < (profile.sex === 'MALE' ? 40 : 33)) {
    muscleFatShape = 'C_HIGHER_FAT';
    shapeLabel = 'C-Shape (Fat-Loss / Recomp Opportunity)';
    shapeExplanation =
      'Body fat sits higher relative to skeletal muscle mass. Combining progressive resistance training with high protein and a moderate deficit will shift your curve toward an I/D shape.';
  }

  // 2. Segmental Lean Analysis (Symmetry + Upper vs Lower Balance)
  const segmentalInsights: string[] = [];
  const priorityMuscles: MuscleGroup[] = [];
  const seg = report.segmental;
  if (seg) {
    if (seg.leftArmPct && seg.rightArmPct) {
      const armDiff = Math.abs(seg.leftArmPct - seg.rightArmPct);
      if (armDiff >= 5) {
        segmentalInsights.push(
          `Arm asymmetry detected (${seg.leftArmPct}% L vs ${seg.rightArmPct}% R). Add unilateral dumbbell/cable work starting with the weaker side.`
        );
        priorityMuscles.push('BICEPS', 'TRICEPS');
      } else {
        segmentalInsights.push(
          `Upper arms are well-balanced (${seg.leftArmPct}% L / ${seg.rightArmPct}% R).`
        );
      }
    }
    if (seg.leftLegPct && seg.rightLegPct) {
      const legDiff = Math.abs(seg.leftLegPct - seg.rightLegPct);
      if (legDiff >= 5) {
        segmentalInsights.push(
          `Leg asymmetry detected (${seg.leftLegPct}% L vs ${seg.rightLegPct}% R). Prioritize unilateral split squats and single-leg curls.`
        );
      }
    }
    const avgUpper =
      seg.leftArmPct && seg.rightArmPct && seg.trunkPct
        ? (seg.leftArmPct + seg.rightArmPct + seg.trunkPct) / 3
        : undefined;
    const avgLower =
      seg.leftLegPct && seg.rightLegPct ? (seg.leftLegPct + seg.rightLegPct) / 2 : undefined;

    if (avgUpper && avgLower && avgUpper - avgLower >= 5) {
      segmentalInsights.push(
        `Upper-body lean mass (${avgUpper.toFixed(1)}%) leads lower-body lean mass (${avgLower.toFixed(1)}%). Adding 2–4 extra weekly sets for Quads, Hamstrings & Glutes will balance your physique and lift your score.`
      );
      priorityMuscles.push('QUADS', 'HAMSTRINGS', 'GLUTES');
    } else if (avgUpper && avgLower && avgLower - avgUpper >= 5) {
      segmentalInsights.push(
        `Lower-body lean mass (${avgLower.toFixed(1)}%) leads upper body (${avgUpper.toFixed(1)}%). Emphasizing Chest, Back & Side Delts will balance proportions.`
      );
      priorityMuscles.push('CHEST', 'BACK', 'SIDE_DELTS');
    } else if (avgUpper && avgLower) {
      segmentalInsights.push(
        `Upper (${avgUpper.toFixed(1)}%) and lower body (${avgLower.toFixed(1)}%) are well-proportioned.`
      );
    }
  }

  // 3. Health Markers
  const healthMarkers: ReportAnalysisOutput['healthMarkers'] = [];
  if (report.inBodyScore !== undefined) {
    healthMarkers.push({
      label: 'Body Comp Score',
      value: `${report.inBodyScore} / 100`,
      status: report.inBodyScore >= 80 ? 'OPTIMAL' : report.inBodyScore >= 70 ? 'INFO' : 'WATCH',
      detail: report.inBodyScore >= 80 ? 'Strong muscularity-to-fat ratio' : 'Room to build lean mass',
    });
  }
  if (report.visceralFatAreaCm2 !== undefined) {
    healthMarkers.push({
      label: 'Visceral Fat Area',
      value: `${report.visceralFatAreaCm2} cm²`,
      status: report.visceralFatAreaCm2 < 100 ? 'OPTIMAL' : 'WATCH',
      detail: report.visceralFatAreaCm2 < 100 ? 'Healthy (< 100 cm² threshold)' : 'Elevated (> 100 cm²)',
    });
  }
  if (report.ecwRatio !== undefined) {
    const normalEcw = report.ecwRatio >= 0.36 && report.ecwRatio <= 0.39;
    healthMarkers.push({
      label: 'Hydration (ECW Ratio)',
      value: report.ecwRatio.toFixed(3),
      status: normalEcw ? 'OPTIMAL' : 'WATCH',
      detail: normalEcw ? 'Normal cellular fluid balance (0.360–0.390)' : 'Check hydration / recovery',
    });
  }
  if (report.bmrKcal !== undefined) {
    healthMarkers.push({
      label: 'Measured BMR',
      value: `${report.bmrKcal} kcal`,
      status: 'INFO',
      detail: 'Used to anchor your maintenance estimate',
    });
  }
  if (report.smi !== undefined) {
    const smiGood = profile.sex === 'MALE' ? report.smi >= 7.0 : report.smi >= 5.7;
    healthMarkers.push({
      label: 'Skeletal Muscle Index',
      value: `${report.smi} kg/m²`,
      status: smiGood ? 'OPTIMAL' : 'WATCH',
      detail: smiGood ? 'Healthy muscle mass for height' : 'Prioritize strength training & protein',
    });
  }

  // 4. Recommend Nutrition & Training Updates based on Report + Experience
  const isStarter = history.liftingYears < 0.5 || history.weeksSinceLastConsistentTraining >= 12;
  const baseBmr =
    report.bmrKcal ??
    BodyMetricsCalculator.calculateBmr(
      profile.sex,
      report.weightKg,
      profile.heightCm,
      26,
      report.weightKg - bodyFatMassKg,
      true
    ).bmr;
  const actMult =
    history.activityLevel === 'SEDENTARY'
      ? 1.32
      : history.activityLevel === 'LIGHT'
        ? 1.42
        : history.activityLevel === 'MODERATE'
          ? 1.54
          : 1.66;
  const estMaintenance = Math.round(baseBmr * actMult);

  let recommendedGoalType: GoalType = 'RECOMP';
  let recommendedTrainingPreset: TrainingGoalPreset = 'RECOMP';
  let recommendedKcal = estMaintenance;
  let recommendedProteinG = Math.round(report.weightKg * 2.0);
  let recommendedDaysPerWeek = isStarter ? 3 : Math.max(3, Math.min(5, history.daysPerWeekAvailable));
  let headline = '';
  const findings: string[] = [
    `${shapeLabel}: ${report.weightKg} kg total · ${report.skeletalMuscleKg} kg SMM · ${report.bodyFatPct}% body fat (${bodyFatMassKg} kg fat mass).`,
    ...segmentalInsights,
  ];
  const actionItems: string[] = [];
  const ruleIds = ['BM-7', 'JD-1', 'JD-7', 'JT-5'];

  if (muscleFatShape === 'D_ATHLETIC' || report.bodyFatPct <= (profile.sex === 'MALE' ? 14 : 22)) {
    recommendedGoalType = 'MUSCLE_GAIN';
    recommendedTrainingPreset = 'LEAN_BULK';
    recommendedKcal = Math.round(estMaintenance * 1.075); // +7.5% Lean Bulk (JD-5)
    recommendedProteinG = Math.round(Math.max(report.weightKg * 1.85, (report.weightKg - bodyFatMassKg) * 2.1));
    headline = 'Lean Bulk & Targeted Hypertrophy Recommended';
    actionItems.push(
      `Shift into a controlled +7.5% Lean Bulk (~${recommendedKcal} kcal/day, ${recommendedProteinG}g protein) to add muscle with minimal fat gain.`,
      priorityMuscles.length > 0
        ? `Prioritize ${priorityMuscles.map((m) => m.replace(/_/g, ' ')).join(', ')} with 1RM-guided hypertrophy loads (72–76% 1RM, 6–12 reps).`
        : `Run ${recommendedDaysPerWeek}x/week progressive hypertrophy training at 72–76% 1RM.`
    );
    ruleIds.push('JD-2', 'JD-5', 'JT-2');
  } else if (muscleFatShape === 'C_HIGHER_FAT') {
    recommendedGoalType = isStarter ? 'RECOMP' : 'FAT_LOSS';
    recommendedTrainingPreset = isStarter ? 'RECOMP' : 'FAT_LOSS';
    recommendedKcal = Math.round(estMaintenance * (isStarter ? 0.92 : 0.85));
    recommendedProteinG = Math.round(Math.max(report.weightKg * 2.0, (report.weightKg - bodyFatMassKg) * 2.4));
    headline = isStarter
      ? 'Beginner Body Recomposition & Starter Strength Plan'
      : 'Moderate Fat-Loss Cut with Strength Retention';
    actionItems.push(
      isStarter
        ? `Start with a gentle -8% recomposition target (~${recommendedKcal} kcal/day, ${recommendedProteinG}g protein) and 3x/week Full Body training to build muscle while dropping body fat.`
        : `Use a sustainable -15% deficit (~${recommendedKcal} kcal/day, ${recommendedProteinG}g protein) while keeping working sets heavy (75–80% 1RM) to preserve muscle.`
    );
    ruleIds.push('JD-3', 'JD-4', 'JT-15');
  } else {
    recommendedGoalType = 'RECOMP';
    recommendedTrainingPreset = 'RECOMP';
    recommendedKcal = estMaintenance;
    recommendedProteinG = Math.round(report.weightKg * 1.95);
    headline = 'Body Recomposition & Progressive Overload';
    actionItems.push(
      `Eat near maintenance (~${recommendedKcal} kcal/day, ${recommendedProteinG}g protein) while focusing on progressive overload across ${recommendedDaysPerWeek} weekly sessions.`
    );
    ruleIds.push('JD-3', 'JD-6');
  }

  if (isStarter) {
    actionItems.push(
      'Because you are just starting out, start at 2–3 hard sets per exercise with 1–3 RIR to master technique safely, then re-scan in 12 weeks.'
    );
  }

  // 5. Compute Expected State Right Now (bridging scan date -> today) & 12-Week Projection
  const daysSinceScan = Math.max(
    0,
    Math.round((Date.parse(todayIso) - Date.parse(report.date)) / (1000 * 60 * 60 * 24))
  );
  const weeksSinceScan = Math.min(24, daysSinceScan / 7);
  const latestScale = [...measurements].sort((a, b) => b.date.localeCompare(a.date))[0];
  const recentTrainingActive = completedWorkouts.length > 0 || history.liftingYears >= 0.5;

  // Estimate current weight/SMM/BF% from scan date to today
  const weeklyFatChangeSinceScan =
    currentTargets.kcal < estMaintenance - 150
      ? -0.35
      : currentTargets.kcal > estMaintenance + 120
        ? 0.08
        : -0.05;
  const weeklySmmChangeSinceScan = recentTrainingActive
    ? isStarter
      ? 0.14
      : 0.07
    : -0.02;

  const estNowSmm = Number(
    Math.max(
      report.skeletalMuscleKg * 0.92,
      Math.min(report.skeletalMuscleKg + 3.5, report.skeletalMuscleKg + weeklySmmChangeSinceScan * weeksSinceScan)
    ).toFixed(1)
  );
  const estNowFatMass = Number(
    Math.max(
      4.5,
      Math.min(bodyFatMassKg + 4, bodyFatMassKg + weeklyFatChangeSinceScan * weeksSinceScan)
    ).toFixed(1)
  );
  const estNowWeight =
    latestScale && Math.abs(latestScale.weightKg - report.weightKg) <= 8 && daysSinceScan >= 7
      ? Number(latestScale.weightKg.toFixed(1))
      : Number((report.weightKg + (estNowSmm - report.skeletalMuscleKg) * 1.3 + (estNowFatMass - bodyFatMassKg)).toFixed(1));
  const estNowBf = Number(
    Math.max(6, Math.min(48, (estNowFatMass / Math.max(35, estNowWeight)) * 100)).toFixed(1)
  );

  const scanPoint: ExpectedStatePoint = {
    label: `Scan (${report.date.slice(5)})`,
    date: report.date,
    weightKg: report.weightKg,
    smmKg: report.skeletalMuscleKg,
    bodyFatPct: report.bodyFatPct,
    bodyFatMassKg,
  };

  const expectedNow: ExpectedStatePoint = {
    label: daysSinceScan <= 3 ? 'Current State' : 'Expected Now',
    date: todayIso,
    weightKg: estNowWeight,
    smmKg: estNowSmm,
    bodyFatPct: estNowBf,
    bodyFatMassKg: estNowFatMass,
  };

  // Build 4w, 8w, 12w projection if user follows the suggested plan
  const projFatRateWk =
    recommendedGoalType === 'FAT_LOSS'
      ? -0.45
      : recommendedGoalType === 'RECOMP'
        ? -0.18
        : 0.07; // lean bulk minimal fat gain
  const projSmmRateWk =
    recommendedGoalType === 'MUSCLE_GAIN'
      ? isStarter
        ? 0.2
        : 0.12
      : recommendedGoalType === 'RECOMP'
        ? isStarter
          ? 0.16
          : 0.08
        : 0.02;

  const buildFuturePoint = (weeksAhead: number): ExpectedStatePoint => {
    const fSmm = Number((expectedNow.smmKg + projSmmRateWk * weeksAhead).toFixed(1));
    const fFat = Number(Math.max(5, expectedNow.bodyFatMassKg + projFatRateWk * weeksAhead).toFixed(1));
    const fWeight = Number(
      (expectedNow.weightKg + (fSmm - expectedNow.smmKg) * 1.25 + (fFat - expectedNow.bodyFatMassKg)).toFixed(1)
    );
    const fBf = Number(Math.max(7, Math.min(45, (fFat / Math.max(35, fWeight)) * 100)).toFixed(1));
    const d = new Date(Date.parse(todayIso) + weeksAhead * 7 * 24 * 60 * 60 * 1000);
    return {
      label: `+${weeksAhead} wks`,
      date: d.toISOString().slice(0, 10),
      weightKg: fWeight,
      smmKg: fSmm,
      bodyFatPct: fBf,
      bodyFatMassKg: fFat,
    };
  };

  const trajectory: ExpectedStatePoint[] =
    daysSinceScan > 3
      ? [scanPoint, expectedNow, buildFuturePoint(4), buildFuturePoint(8), buildFuturePoint(12)]
      : [expectedNow, buildFuturePoint(4), buildFuturePoint(8), buildFuturePoint(12)];

  const suggestion: ReportPlanSuggestion = {
    id: `sug-${Date.now()}`,
    reportId: report.id,
    createdAt: new Date().toISOString(),
    headline,
    muscleFatShape,
    findings,
    actionItems,
    recommendedGoalType,
    recommendedTrainingPreset,
    recommendedKcal,
    recommendedProteinG,
    recommendedDaysPerWeek,
    priorityMuscles: [...new Set(priorityMuscles)],
    status: 'PENDING',
    ruleIds: [...new Set(ruleIds)],
  };

  return {
    muscleFatShape,
    shapeLabel,
    shapeExplanation,
    expectedNow,
    trajectory,
    segmentalInsights,
    healthMarkers,
    suggestion,
    citations: EvidenceRegistry.cite(ruleIds),
  };
}
