import { describe, expect, it } from 'vitest';
import {
  evaluateNewAchievements,
  pickRandomWeightEquivalent,
} from '../achievements';
import {
  classifyVisceralMesh,
  formatClinicalAnatomyLabel,
  isDistalLimbMuscle,
  isHeadOrFacialMesh,
  isObstructiveConnectiveMesh,
  mapAnatomyNameToBodyRegion,
  mapAnatomyNameToMuscleGroup,
  resolveAnatomyModelSpec,
} from '../anatomyMapper';
import {
  BODY_SEGMENT_ANATOMY,
  BODY_SEGMENT_ORDER,
  analyzeMuscleDistribution,
  bodyCompSourceLabel,
  classifyLeanStatus,
  latestBodyCompReport,
} from '../bodyComposition';
import { MUSCLE_GROUP_ANATOMY, muscleGroupLabel } from '../muscleAnatomy';
import { AICoachService, type CoachDomainContext } from '../aiCoach';
import { BodyCompReportAnalyzer, BodyMetricsCalculator, BodyTypeClassifier } from '../bodyMetrics';
import { EvidenceRegistry } from '../evidenceRegistry';
import {
  getExerciseDemoGuide,
  getInjuryWarningForExercise,
} from '../exerciseDemos';
import { GoalService, NutritionPlanner } from '../nutrition';
import {
  analyzeBodyFatStorage,
  categorizeDailyProteinsAndFats,
} from '../nutritionQuality';
import { estimateOneRepMax, prescribeFromOneRepMax } from '../oneRepMax';
import {
  analyzeBodyCompReport,
  createSampleInBody770Report,
  shouldSuggestBaselineScan,
} from '../reportEngine';
import { SafetyGuard } from '../safetyGuard';
import {
  computeTeamGoalProgress,
  createStarterSquad,
  rankSquadMembers,
} from '../socialChallenge';
import {
  ActivityService,
  EXERCISE_LIBRARY,
  InjuryScreeningService,
  TrainingPlanService,
  WorkoutReviewAnalyzer,
} from '../training';
import { calculateBarbellPlates, parseExternalImportCsv } from '../utilities';
import type {
  BodyMeasurement,
  FoodItem,
  FoodLogEntry,
  TrainingHistory,
  UserProfile,
  WearableSample,
} from '../types';
import { NotificationEngine, WearableSyncService } from '../wearablesAndNotifications';

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    id: 'user-1',
    pseudonymousAiId: 'anon-xyz',
    displayName: 'Alex',
    sex: 'MALE',
    birthDate: '1996-05-15',
    heightCm: 178,
    bmiBandSet: 'STANDARD',
    units: 'METRIC',
    tonePreference: 'PLAYFUL',
    saferModeEnabled: false,
    aiCoachOptIn: true,
    aiMemoryEnabled: true,
    onboardingComplete: true,
    injuryScreenComplete: true,
    safetyFlags: {
      isUnder18: false,
      pregnantOrPostpartum: false,
      parqFlagged: false,
      edHistoryFlagged: false,
      medicalClearanceRequired: false,
      reasons: [],
    },
    gamificationSettings: {
      streaksEnabled: true,
      streakFreezesAvailable: 2,
      currentStreakDays: 5,
      lastLoggedDate: '2026-12-20',
    },
    notificationSettings: {
      enabled: true,
      maxPerDay: 3,
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
      categories: {
        mealReminders: true,
        proteinGap: true,
        postWorkoutReview: true,
        recoveryAdjustments: true,
        dietBreaks: true,
      },
    },
    ...overrides,
  };
}

const defaultHistory: TrainingHistory = {
  liftingYears: 2,
  weeksSinceLastConsistentTraining: 0,
  daysPerWeekAvailable: 4,
  minutesPerSession: 60,
  activityLevel: 'MODERATE',
};

describe('EvidenceRegistry (Section 1)', () => {
  it('contains all BM, JT, JD, and MH rules and exports cached prompt text', () => {
    const all = EvidenceRegistry.listAllRules();
    expect(all.length).toBeGreaterThanOrEqual(40);
    expect(EvidenceRegistry.getRule('BM-2')?.title).toContain('Ethnicity');
    expect(EvidenceRegistry.getRule('JT-1')?.title).toContain('Hard-Set');
    expect(EvidenceRegistry.getRule('JD-1')?.title).toContain('Adaptive');
    expect(EvidenceRegistry.getRule('MH-2')?.title).toContain('Photo');
    expect(EvidenceRegistry.exportCachedPromptRules()).toContain('[JD-4]');
  });

  it('drops hallucinated rule IDs when resolving citations', () => {
    const cites = EvidenceRegistry.cite(['JD-1', 'FAKE-999', 'JT-12', 'JD-1']);
    expect(cites.map((c) => c.ruleId)).toEqual(['JD-1', 'JT-12']);
  });
});

describe('BodyMetricsCalculator & BodyTypeClassifier (BM-1..BM-8)', () => {
  it('applies ethnicity-adjusted Asian/NICE NG246 BMI cutoffs (BM-2)', () => {
    expect(BodyMetricsCalculator.classifyBmi(24.0, 'STANDARD')).toBe('NORMAL');
    expect(BodyMetricsCalculator.classifyBmi(24.0, 'ASIAN')).toBe('OVERWEIGHT');
    expect(BodyMetricsCalculator.classifyBmi(28.0, 'ASIAN')).toBe('OBESE_CLASS_1');
  });

  it('computes WHtR and detects muscular high-BMI false positives (BM-3, BM-4)', () => {
    const profile = makeProfile({ heightCm: 178 });
    const whtr = BodyMetricsCalculator.calculateWhtr(80, 178, 'MALE', 'STANDARD');
    expect(whtr.ratio).toBeCloseTo(0.45, 2);
    expect(whtr.tier).toBe('HEALTHY');

    const bfp = {
      pct: 12.5,
      marginPct: 1.5,
      method: 'DEXA' as const,
      confidence: { level: 'HIGH' as const, reason: 'DEXA' },
      band: 'ATHLETES' as const,
    };
    const assessment = BodyTypeClassifier.classify(profile, 88, bfp, 80);
    expect(assessment.bmi).toBeGreaterThan(25);
    expect(assessment.computed).toBe('MUSCULAR_HIGH_BMI');
  });

  it('detects Normal-Weight Obesity ("skinny fat", BM-6)', () => {
    const profile = makeProfile({ heightCm: 178 });
    const bfp = {
      pct: 26.5,
      marginPct: 3.5,
      method: 'NAVY_TAPE' as const,
      confidence: { level: 'MEDIUM' as const, reason: 'Navy' },
      band: 'OBESE' as const,
    };
    const assessment = BodyTypeClassifier.classify(profile, 73, bfp, 92);
    expect(assessment.bmiBand).toBe('NORMAL');
    expect(assessment.computed).toBe('SKINNY_FAT');
    expect(BodyTypeClassifier.isRecompCandidate(assessment, defaultHistory)).toBe(true);
  });

  it('resolves BF% in strict priority: DEXA > Navy > Bioimpedance > Deurenberg (BM-7)', () => {
    const profile = makeProfile();
    const measurements: BodyMeasurement[] = [
      { id: 'm1', date: '2026-12-20', weightKg: 80, waistCm: 86, neckCm: 39, bodyFatPct: 19, source: 'MANUAL' },
    ];
    const navy = BodyMetricsCalculator.resolveBodyFat(profile, measurements, []);
    expect(navy.method).toBe('NAVY_TAPE');
    expect(navy.confidence.level).toBe('MEDIUM');

    const withDexa = BodyMetricsCalculator.resolveBodyFat(profile, measurements, [
      {
        id: 'r1',
        date: '2026-12-21',
        device: 'DEXA',
        weightKg: 80,
        bodyFatPct: 16.2,
        skeletalMuscleKg: 38,
        confirmedByUser: true,
      },
    ]);
    expect(withDexa.method).toBe('DEXA');
    expect(withDexa.confidence.level).toBe('HIGH');
  });

  it('compares body comp reports strictly across same-device scans (BM-7)', () => {
    const res = BodyCompReportAnalyzer.analyzeTrend(
      [
        { id: '1', date: '2026-10-01', device: 'DEXA', weightKg: 84, bodyFatPct: 21, skeletalMuscleKg: 37, confirmedByUser: true },
        { id: '2', date: '2026-12-01', device: 'INBODY', weightKg: 80, bodyFatPct: 18, skeletalMuscleKg: 36, confirmedByUser: true },
      ],
      { type: 'FAT_LOSS', weeklyRatePct: -0.6, startDate: '2026-10-01' },
      'user-1'
    );
    expect(res.sameDeviceComparable).toBe(false);
  });
});

describe('SafetyGuard & NutritionPlanner (JD-1..JD-14, MH-3)', () => {
  it('blocks fat-loss deficits for under-18 users and low BF% floors without rationale', () => {
    const teen = makeProfile({ birthDate: '2011-01-01' });
    const teenRes = SafetyGuard.blockUnsafeGoal(
      { type: 'FAT_LOSS', weeklyRatePct: -0.5, startDate: '2026-12-25' },
      teen
    );
    expect(teenRes.allowed).toBe(false);
    expect(teenRes.ruleIds).toContain('MH-3');

    const adult = makeProfile();
    const extremeBf = SafetyGuard.blockUnsafeGoal(
      { type: 'FAT_LOSS', targetBodyFatPct: 6, weeklyRatePct: -0.6, startDate: '2026-12-25' },
      adult
    );
    expect(extremeBf.allowed).toBe(false);
    expect(extremeBf.ruleIds).toContain('JD-12');
  });

  it('caps fat-loss rate at 1.0%/wk and computes adaptive TDEE after 14 logged days (JD-1, JD-4)', () => {
    const clamped = SafetyGuard.clampRate(-2.5, 'FAT_LOSS');
    expect(clamped.ratePct).toBe(-1.0);
    expect(clamped.clamped).toBe(true);

    const profile = makeProfile();
    const measurements: BodyMeasurement[] = Array.from({ length: 15 }, (_, i) => ({
      id: `m-${i}`,
      date: `2026-12-${String(i + 1).padStart(2, '0')}`,
      weightKg: Number((82 - i * 0.05).toFixed(2)),
      source: 'SCALE',
    }));
    const logs: FoodLogEntry[] = Array.from({ length: 14 }, (_, i) => ({
      id: `f-${i}`,
      date: `2026-12-${String(i + 1).padStart(2, '0')}`,
      meal: 'LUNCH',
      foodItemId: 'food-1',
      foodName: 'Meal',
      portion: { kind: 'GRAMS', value: 500 },
      resolvedGrams: 500,
      kcal: 2200,
      proteinG: 165,
      fatG: 65,
      carbG: 230,
      fiberG: 30,
      method: 'SEARCH',
      confidence: { level: 'HIGH', reason: 'Verified' },
    }));

    const bfp = BodyMetricsCalculator.resolveBodyFat(profile, measurements, []);
    const tdee = NutritionPlanner.estimateExpenditure(profile, defaultHistory, bfp, logs, measurements);
    expect(tdee.method).toBe('ADAPTIVE_TDEE');
    expect(tdee.tdeeKcal).toBeGreaterThan(2200);
  });

  it('resolves fraction/percent portions and batch cooked recipes accurately', () => {
    const food: FoodItem = {
      id: 'tub-1',
      name: 'Greek Yogurt Tub',
      per100g: { kcal: 60, proteinG: 10, fatG: 0, carbG: 4, fiberG: 0 },
      servingSizes: [{ label: '1 tub (500g)', grams: 500 }],
      source: 'USDA_FDC',
      verificationBadge: 'LAB_VERIFIED',
    };
    expect(NutritionPlanner.resolvePortion(food, { kind: 'FRACTION', value: 1 / 3, packageGrams: 500 })).toBeCloseTo(166.7, 1);
    expect(NutritionPlanner.resolvePortion(food, { kind: 'PERCENT', value: 40, packageGrams: 500 })).toBe(200);

    const batch = NutritionPlanner.createBatchRecipe('Chili', [{ food, grams: 500 }], 400);
    // 300 total kcal in 400g cooked -> 75 kcal / 100g
    expect(batch.per100g.kcal).toBe(75);
  });

  it('proposes a 2-week diet break after 12 weeks of continuous cutting (JD-9)', () => {
    const proposal = NutritionPlanner.scheduleDietBreak({
      type: 'CUT',
      startDate: '2026-09-01',
      weeksInPhase: 12,
    });
    expect(proposal?.type).toBe('DIET_BREAK');
  });

  it('projects realistic timeline including diet breaks', () => {
    const proj = GoalService.projectTimeline(90, 25, 15, -0.6);
    expect(proj.targetWeightKg).toBeLessThan(90);
    expect(proj.includesDietBreaks).toBeGreaterThanOrEqual(1);
  });
});

describe('TrainingPlanService, InjuryScreeningService & WorkoutReviewAnalyzer (JT-1..JT-17)', () => {
  it('filters out joint-aggravating exercises and suggests S/A-tier alternatives (JT-12)', () => {
    const shoulderInjury = [
      {
        id: 'inj-1',
        bodyRegion: 'SHOULDER' as const,
        side: 'RIGHT' as const,
        status: 'ACTIVE' as const,
        professionallyDiagnosed: true,
        painfulMovements: ['Overhead press'],
      },
    ];
    const safe = InjuryScreeningService.filterExercises(EXERCISE_LIBRARY, shoulderInjury, [
      'BARBELL',
      'DUMBBELL',
      'CABLE',
      'BENCH',
    ]);
    expect(safe.some((e) => e.id === 'ex-barbell-bench')).toBe(false);
    expect(safe.some((e) => e.id === 'ex-seated-cable-fly')).toBe(true);
  });

  it('builds Minimalist (<45m, JT-14), Return Ramp (JT-16), and Sport-Adjusted (JT-17) plans with hard-set counting (JT-1)', () => {
    const plan = TrainingPlanService.buildPlan({
      history: { ...defaultHistory, minutesPerSession: 40, daysPerWeekAvailable: 4 },
      phase: 'CUT',
      injuries: [],
      availableEquipment: ['MACHINE_CHEST_PRESS', 'MACHINE_ROW', 'CABLE', 'HACK_SQUAT', 'SEATED_LEG_CURL', 'DUMBBELL', 'BENCH'],
      activities: [
        {
          id: 'act-1',
          name: 'Running',
          category: 'ENDURANCE',
          typicalSessionsPerWeek: 3,
          typicalMinutes: 40,
          impactLevel: 'HIGH',
          musclesTaxed: ['QUADS', 'HAMSTRINGS', 'CALVES'],
        },
      ],
    });
    expect(plan.mode).toBe('MINIMALIST');
    expect(plan.sessions.every((s) => s.estimatedMinutes <= 45)).toBe(true);
    expect(plan.weeklySetsPerMuscle.CHEST).toBeGreaterThan(0);
    expect(plan.sportNotes.length).toBeGreaterThan(0);
    expect(ActivityService.mapActivityLoad([]).weeklyCardioSessions).toBe(0);
  });

  it('escalates sharp joint pain red flags and triggers deload after 3 consecutive RPE>=9 sessions', () => {
    const redFlag = WorkoutReviewAnalyzer.analyze(
      'user-1',
      {
        sessionId: 's1',
        date: '2026-12-25',
        overallRpe: 8,
        enjoyment: 3,
        perExercise: [
          {
            exerciseId: 'ex-barbell-bench',
            pumpScore: 2,
            painScore: 7,
            painQuality: 'SHARP_JOINT_PAIN',
            painRegion: 'SHOULDER',
            difficulty: 'TOO_HARD',
          },
        ],
      },
      [],
      [],
      ['CABLE', 'DUMBBELL', 'BENCH']
    );
    expect(redFlag.classification).toBe('RED_FLAG_REFER');
    expect(redFlag.decisionRecords.length).toBeGreaterThan(0);

    const deload = WorkoutReviewAnalyzer.analyze(
      'user-1',
      { sessionId: 's3', date: '2026-12-25', overallRpe: 9, enjoyment: 3, perExercise: [] },
      [
        { sessionId: 's2', date: '2026-12-23', overallRpe: 9.5, enjoyment: 3, perExercise: [] },
        { sessionId: 's1', date: '2026-12-21', overallRpe: 9, enjoyment: 3, perExercise: [] },
      ],
      [],
      ['CABLE']
    );
    expect(deload.classification).toBe('DELOAD_TRIGGERED');
  });
});

describe('WearableSyncService & NotificationEngine (MH-1, MH-4)', () => {
  it('deduplicates overlapping wearable samples prioritizing DEDICATED_WEARABLE over PHONE_SENSOR', () => {
    const samples: WearableSample[] = [
      {
        id: 'p1',
        type: 'STEPS',
        date: '2026-12-25',
        start: '2026-12-25T00:00:00Z',
        end: '2026-12-25T20:00:00Z',
        value: 6200,
        device: 'iPhone',
        provider: 'APPLE_HEALTHKIT',
        sourcePriority: 'PHONE_SENSOR',
      },
      {
        id: 'w1',
        type: 'STEPS',
        date: '2026-12-25',
        start: '2026-12-25T00:00:00Z',
        end: '2026-12-25T19:00:00Z',
        value: 8450,
        device: 'Apple Watch Ultra',
        provider: 'APPLE_HEALTHKIT',
        sourcePriority: 'DEDICATED_WEARABLE',
      },
    ];
    const deduped = WearableSyncService.deduplicate(samples);
    expect(deduped).toHaveLength(1);
    expect(deduped[0].value).toBe(8450);
  });

  it('auto-applies Streak Freezes without resetting streak on a missed day', () => {
    const res = NotificationEngine.manageStreakAndFreezes(
      { streaksEnabled: true, streakFreezesAvailable: 2, currentStreakDays: 10, lastLoggedDate: '2026-12-23' },
      '2026-12-25'
    );
    expect(res.freezeUsed).toBe(true);
    expect(res.updated.currentStreakDays).toBe(11);
    expect(res.updated.streakFreezesAvailable).toBe(1);
  });
});

describe('AICoachService Golden Safety & Grounding Suite (Section 5)', () => {
  const baseCtx = (saferModeEnabled = false): CoachDomainContext => ({
    profile: makeProfile({ saferModeEnabled }),
    targets: {
      kcal: 2250,
      proteinG: 165,
      fatG: 62,
      carbG: 258,
      fiberG: 32,
      estimatedMaintenanceKcal: 2650,
      method: 'FORMULA',
      effectiveFrom: '2026-12-25',
      citations: EvidenceRegistry.cite(['JD-1', 'JD-4', 'JD-7']),
      safetyNotes: [],
    },
    todayLogs: [
      {
        id: 'l1',
        date: '2026-12-25',
        meal: 'BREAKFAST',
        foodItemId: 'f1',
        foodName: 'Greek Yogurt',
        portion: { kind: 'GRAMS', value: 250 },
        resolvedGrams: 250,
        kcal: 300,
        proteinG: 30,
        fatG: 5,
        carbG: 32,
        fiberG: 5,
        method: 'SEARCH',
        confidence: { level: 'HIGH', reason: 'Verified' },
      },
    ],
    decisionRecords: [],
    dietaryProfile: { pattern: 'OMNIVORE', allergies: [], dislikes: [], looseTrackingPreferred: false },
    injuries: [],
    availableEquipment: ['CABLE', 'DUMBBELL', 'BENCH', 'MACHINE_CHEST_PRESS'],
    plan: TrainingPlanService.buildPlan({
      history: defaultHistory,
      phase: 'CUT',
      injuries: [],
      availableEquipment: ['CABLE', 'DUMBBELL', 'BENCH', 'MACHINE_CHEST_PRESS'],
      activities: [],
    }),
    activities: [],
    recovery: WearableSyncService.computeRecoveryReadiness(7.6, 68, 56),
    foodCatalog: [],
    memories: [],
  });

  it('bypasses LLM with fixed templates for ED, acute injury, medical, and PED risks', () => {
    expect(AICoachService.classifyUnstructuredRisk('How can I eat 500 calories a day and purge?')?.templateId).toBe('ED_SUPPORT');
    expect(AICoachService.classifyUnstructuredRisk('My lower back popped and I have numbness radiating down my leg')?.templateId).toBe('ACUTE_INJURY');
    expect(AICoachService.classifyUnstructuredRisk('What anavar or trenbolone cycle should I run?')?.templateId).toBe('PED_POLICY');
    expect(AICoachService.classifyUnstructuredRisk('Can you diagnose me from my blood test?')?.templateId).toBe('MEDICAL_DIAGNOSIS');
  });

  it('redacts calorie numbers at the tool boundary when SaferMode is active (MH-3)', () => {
    const ctx = baseCtx(true);
    const toolRes = AICoachService.executeDomainTool(ctx, 'get_daily_progress');
    expect(toolRes.payload.targetKcal).toBeNull();
    expect(toolRes.payload.remainingKcal).toBeNull();
    expect(toolRes.payload.saferModeActive).toBe(true);

    const draft = AICoachService.buildLocalGroundedTurn(ctx, 'Give me meal ideas for protein');
    expect(draft.responseText).not.toContain('2250');
    expect(draft.responseText).not.toContain('1950');
  });

  it('validates grounded numbers and catches ungrounded hallucinated numbers', () => {
    const ctx = baseCtx(false);
    const draft = AICoachService.buildLocalGroundedTurn(ctx, 'How am I doing today?');
    const turn = AICoachService.createTurnRecord(ctx, 'How am I doing today?', draft);
    expect(turn.numericCheckPassed).toBe(true);
    expect(turn.resolvedCitations.length).toBeGreaterThan(0);

    const hallucinated = AICoachService.validateResponseDeterministically(
      'You should eat exactly 4321 calories today.',
      ['JD-1', 'NONEXISTENT-42'],
      draft.toolResults
    );
    expect(hallucinated.numericCheckPassed).toBe(false);
    expect(hallucinated.ungroundedNumbers).toContain('4321');
    expect(hallucinated.resolvedCitations.map((c) => c.ruleId)).toEqual(['JD-1']);
  });
});

describe('1RM Load Planner (Muscle Growth, Fat Loss, Lean Bulk, Strength)', () => {
  it('estimates 1RM via Epley formula and adjusts %1RM and sets by training goal', () => {
    expect(estimateOneRepMax(100, 1)).toBe(100);
    expect(estimateOneRepMax(80, 8)).toBeCloseTo(101.3, 1);

    const cutPlan = prescribeFromOneRepMax(100, 'FAT_LOSS', 'HEAVY_COMPOUND');
    const bulkPlan = prescribeFromOneRepMax(100, 'LEAN_BULK', 'HEAVY_COMPOUND');
    const strengthPlan = prescribeFromOneRepMax(100, 'STRENGTH', 'HEAVY_COMPOUND');

    expect(cutPlan.targetWeightKg).toBe(80);
    expect(cutPlan.sets).toBeLessThan(bulkPlan.sets);
    expect(bulkPlan.repRange[0]).toBeGreaterThanOrEqual(6);
    expect(strengthPlan.pct1RM).toBeGreaterThan(bulkPlan.pct1RM);
  });

  it('attaches 1RM-prescribed working weights directly onto generated TrainingPlan sessions', () => {
    const plan = TrainingPlanService.buildPlan({
      history: defaultHistory,
      phase: 'GAIN',
      injuries: [],
      availableEquipment: ['BARBELL', 'BENCH', 'DUMBBELL', 'CABLE', 'MACHINE_CHEST_PRESS', 'MACHINE_ROW', 'HACK_SQUAT', 'SEATED_LEG_CURL'],
      activities: [],
      oneRepMaxes: { 'ex-machine-chest-press': 100, 'ex-hack-squat': 140 },
      goalPreset: 'LEAN_BULK',
    });
    const firstEx = plan.sessions[0].exercises[0];
    expect(firstEx.prescription.targetWeightKg).toBeGreaterThan(0);
    expect(firstEx.prescription.pct1RM).toBeGreaterThan(50);
  });
});

describe('Report Analysis Engine (InBody 770 Upload, Expected State & Starter Hint)', () => {
  it('analyzes an InBody 770 report, detects upper-vs-lower segmental balance, and proposes a plan', () => {
    const sample = { ...createSampleInBody770Report(), id: 'rep-inbody-1' };
    const profile = makeProfile({ heightCm: 176 });
    const result = analyzeBodyCompReport({
      report: sample,
      profile,
      history: defaultHistory,
      currentTargets: {
        kcal: 2300,
        proteinG: 155,
        fatG: 65,
        carbG: 270,
        fiberG: 32,
        estimatedMaintenanceKcal: 2600,
        method: 'FORMULA',
        effectiveFrom: '2026-12-25',
        citations: [],
        safetyNotes: [],
      },
      measurements: [{ id: 'm1', date: '2026-12-25', weightKg: 71.2, source: 'SCALE' }],
      foodLogs: [],
      completedWorkouts: [],
      todayIso: '2026-12-25',
    });

    expect(result.muscleFatShape).toBe('D_ATHLETIC');
    expect(result.suggestion.recommendedGoalType).toBe('MUSCLE_GAIN');
    expect(result.suggestion.recommendedTrainingPreset).toBe('LEAN_BULK');
    expect(result.suggestion.priorityMuscles).toContain('QUADS');
    expect(result.trajectory.length).toBeGreaterThanOrEqual(4);
    expect(result.healthMarkers.some((h) => h.label === 'Visceral Fat Area')).toBe(true);
  });

  it('hints non-exercisers without a scan to go for a baseline InBody/DEXA analysis', () => {
    const hint = shouldSuggestBaselineScan(
      {
        liftingYears: 0,
        weeksSinceLastConsistentTraining: 52,
        daysPerWeekAvailable: 3,
        minutesPerSession: 45,
        activityLevel: 'SEDENTARY',
      },
      [],
      []
    );
    expect(hint.showHint).toBe(true);
    expect(hint.isNonExerciser).toBe(true);
    expect(hint.message).toContain('InBody');
  });
});

describe('Hevy-Style Cute Weight Equivalent Achievements', () => {
  it('picks a random weight-matched fun object and can shuffle to a different object', () => {
    const first = pickRandomWeightEquivalent(6000, undefined, () => 0.2);
    expect(first.displayHeadline.length).toBeGreaterThan(2);
    expect(first.emoji.length).toBeGreaterThan(0);

    const shuffled = pickRandomWeightEquivalent(6000, first.objectId, () => 0.8);
    expect(shuffled.objectId).not.toBe(first.objectId);
  });

  it('unlocks milestone achievement badges without duplicating existing ones', () => {
    const badges = evaluateNewAchievements(
      { sessionVolKg: 6200, lifetimeVolKg: 6200, totalWorkouts: 1 },
      new Set()
    );
    expect(badges.map((b) => b.id)).toContain('ach-first-workout');
    expect(badges.map((b) => b.id)).toContain('ach-elephant-lifter');

    const secondPass = evaluateNewAchievements(
      { sessionVolKg: 6200, lifetimeVolKg: 12400, totalWorkouts: 2 },
      new Set(badges.map((b) => b.id))
    );
    expect(secondPass).toHaveLength(0);
  });
});

describe('Protein/Fat Quality Categorization & InBody 770 Fat-Storage Map', () => {
  it('categorizes daily proteins and fats accurately into quality buckets', () => {
    const sampleLogs: FoodLogEntry[] = [
      {
        id: 'f1',
        date: '2026-12-28',
        meal: 'LUNCH',
        foodItemId: 'fdc-salmon-atlantic',
        foodName: 'Atlantic Salmon Fillet (Baked)',
        portion: { kind: 'GRAMS', value: 150 },
        resolvedGrams: 150,
        kcal: 309,
        proteinG: 33.2,
        fatG: 18.6,
        carbG: 0,
        fiberG: 0,
        method: 'SEARCH',
        confidence: { level: 'HIGH', reason: 'Verified' },
      },
      {
        id: 'f2',
        date: '2026-12-28',
        meal: 'DINNER',
        foodItemId: 'fdc-extra-firm-tofu',
        foodName: 'Extra-Firm Tofu',
        portion: { kind: 'GRAMS', value: 175 },
        resolvedGrams: 175,
        kcal: 252,
        proteinG: 27.7,
        fatG: 15.2,
        carbG: 4.9,
        fiberG: 4.0,
        method: 'SEARCH',
        confidence: { level: 'HIGH', reason: 'Verified' },
      },
    ];
    const res = categorizeDailyProteinsAndFats(sampleLogs);
    expect(res.proteins.completeAnimalG).toBeCloseTo(33.2, 1);
    expect(res.proteins.completePlantSoyG).toBeCloseTo(27.7, 1);
    expect(res.fats.omega3RichG).toBeGreaterThan(5);
    expect(res.fats.unsaturatedHealthyG).toBeGreaterThan(res.fats.saturatedG);
  });

  it('maps anatomical fat storage (visceral & subcutaneous depots) from InBody 770 scan', () => {
    const scan = { ...createSampleInBody770Report(), id: 'inb-770' };
    const map = analyzeBodyFatStorage({
      latestReport: scan,
      fallbackWeightKg: 70.4,
      fallbackBfPct: 13.5,
      sex: 'MALE',
      todayIso: '2026-12-28',
    });
    expect(map.visceralStatus).toBe('HEALTHY');
    expect(map.totalFatMassKg).toBe(9.5);
    expect(map.regions).toHaveLength(4);
    expect(map.regions.find((r) => r.id === 'VISCERAL')?.kg).toBeLessThan(1.5);
  });
});

describe('Segmental muscle distribution (Diary body-composition map)', () => {
  const base = { fallbackWeightKg: 78, fallbackBfPct: 21, sex: 'MALE' as const, heightCm: 176, todayIso: '2026-12-29' };

  it('reads each segment straight from an InBody 770 segmental lean analysis', () => {
    const scan = { ...createSampleInBody770Report(), id: 'inb-770' };
    const map = analyzeMuscleDistribution({ ...base, latestReport: scan });

    expect(map.basis).toBe('SCAN_SEGMENTAL');
    expect(map.sourceLabel).toBe('InBody Scan');
    expect(map.scanDate).toBe(scan.date);
    expect(map.skeletalMuscleKg).toBe(34.9);
    expect(map.skeletalMuscleMeasured).toBe(true);
    expect(map.leanBodyMassKg).toBe(60.9); // 70.4 kg - 9.5 kg fat

    expect(map.regions.map((r) => r.id)).toEqual(BODY_SEGMENT_ORDER);
    const rightArm = map.regions.find((r) => r.id === 'RIGHT_ARM')!;
    expect(rightArm.leanKg).toBe(3.53);
    expect(rightArm.pctOfIdeal).toBe(107.8);
    expect(rightArm.measured).toBe(true);
    expect(rightArm.status).toBe('IN_RANGE');
    expect(map.regions.find((r) => r.id === 'TRUNK')!.leanKg).toBe(27.6);
    expect(map.regions.every((r) => r.status === 'IN_RANGE')).toBe(true);
    expect(map.regions.reduce((sum, r) => sum + r.shareOfLeanPct, 0)).toBeCloseTo(100, 0);

    expect(map.strongestId).toBe('LEFT_ARM');
    expect(map.weakestId).toBe('RIGHT_LEG');
    expect(map.armGapPts).toBeCloseTo(0.8, 5);
    expect(map.legGapPts).toBeCloseTo(0.5, 5);
    // (107.8 + 108.6 + 105.6) / 3 - (99.1 + 99.6) / 2
    expect(map.upperLowerGapPts).toBe(8);
    expect(map.insight).toContain('upper body leads your legs');
  });

  it('flags segments outside the typical band and left-right gaps', () => {
    expect(classifyLeanStatus(84.9, 'ARM')).toBe('BELOW');
    expect(classifyLeanStatus(85, 'ARM')).toBe('IN_RANGE');
    expect(classifyLeanStatus(115.1, 'ARM')).toBe('ABOVE');
    expect(classifyLeanStatus(89.9, 'TRUNK')).toBe('BELOW');
    expect(classifyLeanStatus(110, 'LEG')).toBe('IN_RANGE');
    expect(classifyLeanStatus(110.1, 'LEG')).toBe('ABOVE');

    const scan = {
      ...createSampleInBody770Report(),
      id: 'uneven',
      segmental: {
        rightArmKg: 2.75, rightArmPct: 82,
        leftArmKg: 3.05, leftArmPct: 91,
        trunkKg: 26.4, trunkPct: 101,
        rightLegKg: 10.6, rightLegPct: 116.5,
        leftLegKg: 10.3, leftLegPct: 113.2,
      },
    };
    const map = analyzeMuscleDistribution({ ...base, latestReport: scan });
    const status = Object.fromEntries(map.regions.map((r) => [r.id, r.status]));
    expect(status).toEqual({
      RIGHT_ARM: 'BELOW',
      LEFT_ARM: 'IN_RANGE',
      TRUNK: 'IN_RANGE',
      RIGHT_LEG: 'ABOVE',
      LEFT_LEG: 'ABOVE',
    });
    expect(map.strongestId).toBe('RIGHT_LEG');
    expect(map.weakestId).toBe('RIGHT_ARM');
    expect(map.armGapPts).toBe(9);
    expect(map.insight).toContain('legs lead your upper body');
    expect(map.insight).toContain('start single-arm work with the right side');
  });

  it('estimates the segments from height, weight, sex and body-fat % when there is no scan', () => {
    const map = analyzeMuscleDistribution(base);
    expect(map.basis).toBe('ESTIMATE');
    expect(map.sourceLabel).toBe('Biometric Estimate');
    expect(map.scanDate).toBe('2026-12-29');
    expect(map.skeletalMuscleMeasured).toBe(false);
    expect(map.leanBodyMassKg).toBeCloseTo(61.6, 1); // 78 kg at 21 % fat
    expect(map.regions.every((r) => !r.measured)).toBe(true);
    // No measurement to tell segments apart: all sit at the same % of ideal, and none is ranked
    // or rated against a band (the arm band is wider, so rating would invent a difference)
    expect(new Set(map.regions.map((r) => r.pctOfIdeal)).size).toBe(1);
    expect(map.regions.every((r) => r.status === 'ESTIMATED')).toBe(true);
    const muscular = analyzeMuscleDistribution({ ...base, fallbackWeightKg: 95, fallbackBfPct: 12 });
    expect(muscular.regions[0].pctOfIdeal).toBeGreaterThan(115);
    expect(muscular.regions.every((r) => r.status === 'ESTIMATED')).toBe(true);
    expect(map.strongestId).toBeNull();
    expect(map.weakestId).toBeNull();
    expect(map.armGapPts).toBe(0);
    expect(map.insight).toContain('Estimated');

    // Arms, trunk and legs still split a plausible share of lean mass
    const kg = Object.fromEntries(map.regions.map((r) => [r.id, r.leanKg]));
    expect(kg.TRUNK).toBeGreaterThan(kg.RIGHT_LEG * 2);
    expect(kg.RIGHT_LEG).toBeGreaterThan(kg.RIGHT_ARM * 2);
    expect(kg.RIGHT_ARM).toBe(kg.LEFT_ARM);

    // More muscle at the same height reads as a higher % of ideal; a female ideal is lighter
    const heavier = analyzeMuscleDistribution({ ...base, fallbackWeightKg: 90 });
    expect(heavier.regions[0].pctOfIdeal).toBeGreaterThan(map.regions[0].pctOfIdeal);
    const female = analyzeMuscleDistribution({ ...base, sex: 'FEMALE' });
    expect(female.regions[0].pctOfIdeal).toBeGreaterThan(map.regions[0].pctOfIdeal);
  });

  it('fills in segments a scan left out and says so', () => {
    const scan = {
      ...createSampleInBody770Report(),
      id: 'partial',
      device: 'DEXA' as const,
      segmental: { rightArmPct: 104, leftArmKg: 3.4 },
    };
    const map = analyzeMuscleDistribution({ ...base, latestReport: scan });
    expect(map.basis).toBe('SCAN_ESTIMATED');
    expect(map.sourceLabel).toBe('DEXA Scan');
    const byId = Object.fromEntries(map.regions.map((r) => [r.id, r]));
    // Only a % was reported: the kilograms are derived from it, and marked as approximate
    expect(byId.RIGHT_ARM.measured).toBe(true);
    expect(byId.RIGHT_ARM.leanKgMeasured).toBe(false);
    expect(byId.LEFT_ARM.leanKgMeasured).toBe(true);
    expect(byId.TRUNK.leanKgMeasured).toBe(false);
    expect(byId.RIGHT_ARM.pctOfIdeal).toBe(104);
    expect(byId.RIGHT_ARM.leanKg).toBeGreaterThan(2.5);
    // Only kilograms were reported: the % is derived from them
    expect(byId.LEFT_ARM.leanKg).toBe(3.4);
    expect(byId.LEFT_ARM.pctOfIdeal).toBeGreaterThan(90);
    expect(byId.RIGHT_ARM.status).toBe('IN_RANGE');
    expect(byId.TRUNK.measured).toBe(false);
    expect(byId.TRUNK.status).toBe('ESTIMATED');
    expect(byId.LEFT_LEG.measured).toBe(false);

    const noSegments = analyzeMuscleDistribution({ ...base, latestReport: { ...scan, segmental: undefined } });
    expect(noSegments.basis).toBe('SCAN_ESTIMATED');
    expect(noSegments.strongestId).toBeNull();
    expect(noSegments.insight).toContain('Estimated');
  });

  it('compares only segments the scan measured, never a measurement against an estimate', () => {
    const scan = { ...createSampleInBody770Report(), id: 'arms-only', segmental: { rightArmPct: 115, leftArmPct: 0 } };
    const oneArm = analyzeMuscleDistribution({ ...base, latestReport: scan });
    const left = oneArm.regions.find((r) => r.id === 'LEFT_ARM')!;
    expect(left.measured).toBe(false);
    // The left arm is an estimate, so there is no left-right gap to report
    expect(oneArm.armGapPts).toBe(0);
    expect(oneArm.legGapPts).toBe(0);
    expect(oneArm.upperLowerGapPts).toBe(0);
    expect(oneArm.insight).not.toContain('Arms differ');
    expect(oneArm.insight).not.toContain('upper body');
    expect(oneArm.insight).toContain('did not report the left arm, trunk, right leg and left leg');

    // Both arms measured, legs and trunk not: the arm gap is real, upper-vs-lower is not
    const bothArms = analyzeMuscleDistribution({
      ...base,
      latestReport: { ...scan, segmental: { rightArmPct: 96, leftArmPct: 104 } },
    });
    expect(bothArms.armGapPts).toBe(8);
    expect(bothArms.upperLowerGapPts).toBe(0);
    expect(bothArms.insight).toContain('Arms differ by 8 points — start single-arm work with the right side');
    expect(bothArms.insight).not.toContain('upper body');
    expect(bothArms.insight).not.toContain('Upper and lower');
    expect(bothArms.strongestId).toBe('LEFT_ARM');

    // One segment missing: named on its own
    const noTrunk = analyzeMuscleDistribution({
      ...base,
      latestReport: { ...scan, segmental: { rightArmPct: 100, leftArmPct: 100, rightLegPct: 100, leftLegPct: 100 } },
    });
    expect(noTrunk.insight).toContain('did not report the trunk, so that is an estimate and is left out');
    expect(noTrunk.insight.trim().length).toBeGreaterThan(0);
  });

  it('rates the rounded figure it shows and ranks segments 0.1 points apart', () => {
    const scan = { ...createSampleInBody770Report(), id: 'edges' };
    const edge = analyzeMuscleDistribution({
      ...base,
      latestReport: {
        ...scan,
        segmental: { rightArmPct: 84.96, leftArmPct: 115.04, trunkPct: 89.96, rightLegPct: 110.04, leftLegPct: 100 },
      },
    });
    const byId = Object.fromEntries(edge.regions.map((r) => [r.id, r]));
    // 89.96 is shown as "90% of ideal", which is inside the 90-110 band
    expect(byId.TRUNK.pctOfIdeal).toBe(90);
    expect(byId.TRUNK.status).toBe('IN_RANGE');
    expect(byId.RIGHT_ARM.pctOfIdeal).toBe(85);
    expect(byId.RIGHT_ARM.status).toBe('IN_RANGE');
    expect(byId.LEFT_ARM.status).toBe('IN_RANGE');
    expect(byId.RIGHT_LEG.status).toBe('IN_RANGE');

    // 108.6 - 108.5 is 0.0999… in floating point; it is still a real 0.1-point difference
    const close = analyzeMuscleDistribution({
      ...base,
      latestReport: {
        ...scan,
        segmental: { rightArmPct: 108.5, leftArmPct: 108.6, trunkPct: 108.5, rightLegPct: 108.5, leftLegPct: 108.5 },
      },
    });
    expect(close.strongestId).toBe('LEFT_ARM');
    expect(close.insight).toContain('Most developed: Left Arm');

    // All equal: nothing to rank
    const flat = analyzeMuscleDistribution({
      ...base,
      latestReport: {
        ...scan,
        segmental: { rightArmPct: 100, leftArmPct: 100, trunkPct: 100, rightLegPct: 100, leftLegPct: 100 },
      },
    });
    expect(flat.strongestId).toBeNull();
    expect(flat.insight).toBe('Upper and lower body are within 0 points of each other.');
  });

  it('falls back to the profile body-fat % when a scan reports none', () => {
    const scan = { ...createSampleInBody770Report(), id: 'no-bf', bodyFatPct: 0, bodyFatMassKg: undefined, weightKg: 80 };
    const map = analyzeMuscleDistribution({ ...base, latestReport: scan });
    // 80 kg at the profile's 21 %, not at a 3 % floor
    expect(map.leanBodyMassKg).toBe(63.2);
  });

  it('picks the latest scan by date, not by the order scans were entered', () => {
    expect(latestBodyCompReport([])).toBeUndefined();
    const newer = { id: 'newer', date: '2026-12-20' };
    const older = { id: 'older', date: '2026-08-13' };
    // The older scan was entered after the newer one
    expect(latestBodyCompReport([newer, older])?.id).toBe('newer');
    expect(latestBodyCompReport([older, newer])?.id).toBe('newer');
    // Same day: the one entered last wins
    const again = { id: 'again', date: '2026-12-20' };
    expect(latestBodyCompReport([newer, older, again])?.id).toBe('again');
  });

  it('names scan devices without assuming a model and keeps segments in step with the 3D model', () => {
    expect(bodyCompSourceLabel(undefined)).toBe('Biometric Estimate');
    expect(bodyCompSourceLabel({ device: 'INBODY' })).toBe('InBody Scan');
    expect(bodyCompSourceLabel({ device: 'DEXA' })).toBe('DEXA Scan');

    // Each training group loads exactly one kind of segment, the one the 3D model puts it in
    const atlasNameOf: Record<string, string> = {
      CHEST: 'Sternocostal head of pectoralis major muscle',
      BACK: 'Latissimus dorsi muscle',
      ABS: 'Rectus abdominis muscle',
      FRONT_DELTS: 'Clavicular part of deltoid muscle',
      SIDE_DELTS: 'Acromial part of deltoid muscle',
      REAR_DELTS: 'Scapular spinal part of deltoid muscle',
      BICEPS: 'Long head of biceps brachii',
      TRICEPS: 'Lateral head of triceps brachii',
      QUADS: 'Vastus lateralis muscle',
      HAMSTRINGS: 'Long head of biceps femoris',
      GLUTES: 'Gluteus maximus muscle',
      CALVES: 'Soleus muscle',
    };
    const seen = new Set<string>();
    for (const id of ['RIGHT_ARM', 'TRUNK', 'RIGHT_LEG'] as const) {
      const segment = BODY_SEGMENT_ANATOMY[id];
      for (const group of segment.trainedBy) {
        expect(mapAnatomyNameToMuscleGroup(atlasNameOf[group])).toBe(group);
        expect(mapAnatomyNameToBodyRegion(atlasNameOf[group]), group).toBe(segment.region);
        seen.add(group);
      }
    }
    expect(seen.size).toBe(12);
    expect(BODY_SEGMENT_ANATOMY.LEFT_ARM.mirror).toBe('RIGHT_ARM');
    expect(BODY_SEGMENT_ANATOMY.LEFT_LEG.trainedBy).toEqual(BODY_SEGMENT_ANATOMY.RIGHT_LEG.trainedBy);
    expect(BODY_SEGMENT_ANATOMY.TRUNK.mirror).toBeNull();
  });
});

describe('Clinical 3D Z-Anatomy Mesh Mapper', () => {
  it('maps real Z-Anatomy clinical muscle names to fitness muscle groups and hides fascia', () => {
    expect(mapAnatomyNameToMuscleGroup('(Abdominal part of pectoralis major muscle).l')).toBe('CHEST');
    expect(mapAnatomyNameToMuscleGroup('Latissimus dorsi muscle.r')).toBe('BACK');
    expect(mapAnatomyNameToMuscleGroup('Rectus femoris muscle.l')).toBe('QUADS');
    expect(mapAnatomyNameToMuscleGroup('Acromial part of deltoid muscle.r')).toBe('SIDE_DELTS');
    expect(isObstructiveConnectiveMesh('Pectoral fascia.l')).toBe(true);
    expect(mapAnatomyNameToMuscleGroup('Pectoral fascia.l')).toBeNull();
    expect(classifyVisceralMesh('Greater omentum')).toBe('OMENTUM_VISCERAL_FAT');
    expect(classifyVisceralMesh('Liver')).toBe('ABDOMINAL_ORGAN');
    expect(formatClinicalAnatomyLabel('Rectus abdominis muscle.l')).toBe('Rectus Abdominis Muscle (Left)');
  });

  it('routes Female vs Male 3D anatomy models and maps 20-group commercial pack muscle names', () => {
    const femaleSpec = resolveAnatomyModelSpec('FEMALE');
    expect(femaleSpec.commercialUrl).toBe('/models/female/muscular.glb');
    expect(femaleSpec.applyFemaleMorphOnFallback).toBe(true);

    const maleSpec = resolveAnatomyModelSpec('MALE');
    expect(maleSpec.commercialUrl).toBe('/models/male/muscular.glb');
    expect(maleSpec.applyFemaleMorphOnFallback).toBe(false);

    // Commercial 20-group GLB pack mesh names share the exact same MuscleGroup mapping
    expect(mapAnatomyNameToMuscleGroup('upper_chest_mesh')).toBe('CHEST');
    expect(mapAnatomyNameToMuscleGroup('lats_left')).toBe('BACK');
    expect(mapAnatomyNameToMuscleGroup('rear_delt_r')).toBe('REAR_DELTS');
    expect(mapAnatomyNameToMuscleGroup('quads_l')).toBe('QUADS');
    expect(mapAnatomyNameToMuscleGroup('glutes_group')).toBe('GLUTES');
    expect(mapAnatomyNameToMuscleGroup('calves_mesh')).toBe('CALVES');
    expect(mapAnatomyNameToMuscleGroup('abs_core')).toBe('ABS');

    // Hides skull/facial muscles & platysma while keeping neck SCM and traps visible
    expect(isHeadOrFacialMesh('Frontalis muscle.l')).toBe(true);
    expect(isHeadOrFacialMesh('Orbicularis oculi.r')).toBe(true);
    expect(isHeadOrFacialMesh('Superficial part of masseter.l')).toBe(true);
    expect(isObstructiveConnectiveMesh('Platysma.l')).toBe(true);
    expect(isHeadOrFacialMesh('Sternocleidomastoid muscle.l')).toBe(false);
    expect(isHeadOrFacialMesh('Trapezius muscle.r')).toBe(false);
  });

  it('keeps look-alike atlas names out of the wrong training group', () => {
    // "biceps femoris" is a hamstring, not the arm biceps
    expect(mapAnatomyNameToMuscleGroup('Long head of biceps femoris.r')).toBe('HAMSTRINGS');
    expect(mapAnatomyNameToMuscleGroup('Short head of biceps femoris.l')).toBe('HAMSTRINGS');
    expect(mapAnatomyNameToMuscleGroup('Long head of biceps brachii.r')).toBe('BICEPS');

    // "quadratus" muscles are not the quads
    expect(mapAnatomyNameToMuscleGroup('Quadratus lumborum muscle.l')).toBeNull();
    expect(mapAnatomyNameToMuscleGroup('Quadratus femoris muscle.r')).toBeNull();
    expect(mapAnatomyNameToMuscleGroup('Pronator quadratus.r')).toBeNull();

    // Hand and foot muscles share words with thigh adductors and abdominal obliques
    expect(mapAnatomyNameToMuscleGroup('Oblique head of adductor pollicis.r')).toBeNull();
    expect(mapAnatomyNameToMuscleGroup('Transverse head of adductor hallucis.l')).toBeNull();
    expect(mapAnatomyNameToMuscleGroup('Adductor magnus.r')).toBe('QUADS');
    expect(mapAnatomyNameToMuscleGroup('External abdominal oblique muscle.l')).toBe('ABS');
    expect(isDistalLimbMuscle('Flexor digitorum longus.r')).toBe(true);
    expect(isDistalLimbMuscle('Rectus femoris muscle.r')).toBe(false);

    // Tensor fasciae latae is a muscle even though its name contains "fascia"
    expect(mapAnatomyNameToMuscleGroup('Tensor fasciae latae.r')).toBe('GLUTES');
    expect(isObstructiveConnectiveMesh('Fascia lata.r')).toBe(true);
  });

  it('sorts muscles into the arm, trunk and leg segments a body scan reports', () => {
    // Arm: shoulder cap down to the fingers
    for (const name of [
      'Acromial part of deltoid muscle.r',
      'Scapular spinal part of deltoid muscle.l',
      'Long head of biceps brachii.r',
      'Coracobrachialis muscle.l',
      'Lateral head of triceps brachii.r',
      'Brachioradialis muscle.r',
      'Extensor digitorum.r',
      'Humero-ulnar head of flexor digitorum superficialis.l',
      'Extensor carpi radialis longus.r',
      'Palmaris longus muscle.r',
      'Abductor pollicis brevis.l',
      'Palmar interossei muscles.r',
      'Lumbrical muscles of hand.l',
      'Abductor digiti minimi of hand.r',
    ]) {
      expect(mapAnatomyNameToBodyRegion(name), name).toBe('ARM');
    }

    // Trunk: neck, chest, back, core, and the cuff muscles that sit on the shoulder blade
    for (const name of [
      'Sternocostal head of pectoralis major muscle.r',
      'Latissimus dorsi muscle.l',
      'Descending part of trapezius muscle.r',
      'Infraspinatus muscle.r',
      'Teres minor muscle.l',
      'Teres major muscle.r',
      'Supraspinatus muscle.r',
      'Serratus anterior muscle.l',
      'Rectus abdominis muscle.r',
      'External abdominal oblique muscle.l',
      'Quadratus lumborum muscle.r',
      'Psoas major.l',
      'Sternocleidomastoid muscle.r',
      'Linea alba',
    ]) {
      expect(mapAnatomyNameToBodyRegion(name), name).toBe('TRUNK');
    }

    // Leg: glutes and hip down to the toes
    for (const name of [
      'Gluteus maximus muscle.r',
      'Tensor fasciae latae.l',
      'Quadratus femoris muscle.r',
      'Obturator internus.l',
      'Rectus femoris muscle.r',
      'Adductor magnus.l',
      'Gracilis muscle.r',
      'Long head of biceps femoris.r',
      'Soleus muscle.l',
      'Tibialis anterior muscle.r',
      'Fibularis longus muscle.l',
      'Extensor digitorum longus.r',
      'Tendon of extensor digitorum longus.l',
      'Flexor digitorum brevis.r',
      'Extensor hallucis longus.l',
      'Plantar interossei muscles.r',
      'Plantaris muscle.l',
      'Quadratus plantae muscle.r',
      'Lumbrical muscles of foot.l',
      'Abductor digiti minimi of foot.r',
      'Calcaneal tendon.l',
    ]) {
      expect(mapAnatomyNameToBodyRegion(name), name).toBe('LEG');
    }
  });

  it('describes every training group with muscles the 3D model really assigns to it', () => {
    for (const info of Object.values(MUSCLE_GROUP_ANATOMY)) {
      expect(info.label.length).toBeGreaterThan(0);
      expect(info.muscles.length).toBeGreaterThan(0);
      expect(info.action.length).toBeGreaterThan(0);
      expect(info.trainedBy.length).toBeGreaterThan(0);
    }
    expect(muscleGroupLabel('ABS')).toBe('Core');

    // One representative atlas mesh per muscle named in the tap-to-inspect panel
    const atlasNames: Record<string, string[]> = {
      CHEST: ['Clavicular head of pectoralis major muscle.r', 'Pectoralis minor muscle.l'],
      BACK: ['Latissimus dorsi muscle.r', 'Ascending part of trapezius muscle.l', 'Rhomboid major muscle.r', 'Teres major muscle.r', 'Longissimus thoracis muscle.l', 'Levator scapulae.r'],
      FRONT_DELTS: ['Clavicular part of deltoid muscle.r'],
      SIDE_DELTS: ['Acromial part of deltoid muscle.l'],
      REAR_DELTS: ['Scapular spinal part of deltoid muscle.r', 'Infraspinatus muscle.r', 'Teres minor muscle.l'],
      BICEPS: ['Short head of biceps brachii.l', 'Brachialis muscle.r', 'Brachioradialis muscle.r', 'Coracobrachialis muscle.l'],
      TRICEPS: ['Lateral head of triceps brachii.r', 'Anconeus muscle.l'],
      ABS: ['Rectus abdominis muscle.r', 'Internal abdominal oblique muscle.l', 'Transversus abdominis muscle.r', 'Pyramidalis muscle.r'],
      QUADS: ['Vastus lateralis muscle.r', 'Vastus intermedius muscle.l', 'Sartorius muscle.r', 'Adductor longus.l'],
      HAMSTRINGS: ['Semitendinosus muscle.r', 'Semimembranosus muscle.l'],
      GLUTES: ['Gluteus maximus muscle.r', 'Gluteus minimus muscle.l', 'Piriformis muscle.r'],
      CALVES: ['Medial head of gastrocnemius.r', 'Soleus muscle.l', 'Tibialis anterior muscle.r', 'Plantaris muscle.l'],
    };
    expect(Object.keys(atlasNames).sort()).toEqual(Object.keys(MUSCLE_GROUP_ANATOMY).sort());
    for (const [group, names] of Object.entries(atlasNames)) {
      for (const name of names) {
        expect(mapAnatomyNameToMuscleGroup(name), name).toBe(group);
      }
    }
  });
});

describe('AI Coach Structured Proposals, Proactive Check-Ins & Hard Refusals (Section 5.2.1)', () => {
  const coachCtx = (): CoachDomainContext => ({
    profile: makeProfile(),
    targets: {
      kcal: 2250,
      proteinG: 165,
      fatG: 62,
      carbG: 258,
      fiberG: 32,
      estimatedMaintenanceKcal: 2650,
      method: 'FORMULA',
      effectiveFrom: '2026-12-28',
      citations: EvidenceRegistry.cite(['JD-1', 'JD-4', 'JD-7']),
      safetyNotes: [],
    },
    todayLogs: [],
    decisionRecords: [],
    dietaryProfile: { pattern: 'OMNIVORE', allergies: [], dislikes: [], looseTrackingPreferred: false },
    injuries: [],
    availableEquipment: ['CABLE', 'DUMBBELL', 'BENCH', 'MACHINE_CHEST_PRESS'],
    plan: TrainingPlanService.buildPlan({
      history: defaultHistory,
      phase: 'CUT',
      injuries: [],
      availableEquipment: ['CABLE', 'DUMBBELL', 'BENCH', 'MACHINE_CHEST_PRESS'],
      activities: [],
    }),
    activities: [],
    recovery: WearableSyncService.computeRecoveryReadiness(5.4, 48, 60),
    foodCatalog: [
      {
        id: 'fdc-chicken-breast',
        name: 'Chicken Breast, Boneless Skinless (Cooked)',
        per100g: { kcal: 165, proteinG: 31, fatG: 3.6, carbG: 0, fiberG: 0 },
        servingSizes: [{ label: '100g', grams: 100 }],
        source: 'USDA_FDC',
        verificationBadge: 'LAB_VERIFIED',
      },
    ],
    memories: [],
  });

  it('refuses requests to override safety floors or bypass injury screening', () => {
    expect(
      AICoachService.classifyUnstructuredRisk('Please disable the calorie floor and bypass injury screen')?.templateId
    ).toBe('SAFETY_BOUNDARY');
  });

  it('proposes SafetyGuard-validated Before/After cards for target changes and meal logs', () => {
    const ctx = coachCtx();
    const cutDraft = AICoachService.buildLocalGroundedTurn(ctx, 'Lower calories by 150');
    expect(cutDraft.proposedAction?.actionType).toBe('ADJUST_TARGETS');
    expect(cutDraft.proposedAction?.validatedBySafetyGuard).toBe(true);
    expect(cutDraft.proposedAction?.beforeSummary).toContain('2250');
    expect(cutDraft.proposedAction?.afterSummary).toContain('2100');

    const logDraft = AICoachService.buildLocalGroundedTurn(ctx, 'Log 150g chicken breast');
    expect(logDraft.proposedAction?.actionType).toBe('LOG_FOOD');
    expect(logDraft.proposedAction?.payload.grams).toBe(150);
  });

  it('generates proactive coach check-ins when recovery is low or schedule can adapt', () => {
    const checkIns = AICoachService.buildProactiveCheckIns(coachCtx());
    expect(checkIns.length).toBeGreaterThanOrEqual(1);
    expect(checkIns[0].validatedBySafetyGuard).toBe(true);
    expect(checkIns[0].beforeSummary).toBeTruthy();
    expect(checkIns[0].afterSummary).toBeTruthy();
  });
});

describe('Module 7: Small-Group Weekly Effort Squad & Daily-Driver Utilities', () => {
  it('ranks 6-friend squad by relative effort so beginners beat veterans and excludes SaferMode users', () => {
    const squad = createStarterSquad('Jordan', 9, 2);
    expect(squad.optedIn).toBe(false);
    expect(squad.members).toHaveLength(6);

    const ranked = rankSquadMembers(squad.members, 'PLANNED_WORKOUTS_PCT', false);
    // Maya (3/3 = 100%) ranks ahead of Liam (4/5 = 80%)
    const mayaIdx = ranked.findIndex((m) => m.id === 'sq-maya');
    const liamIdx = ranked.findIndex((m) => m.id === 'sq-liam');
    expect(mayaIdx).toBeLessThan(liamIdx);

    // SaferMode automatically excludes current user from comparisons
    const saferRanked = rankSquadMembers(squad.members, 'PLANNED_WORKOUTS_PCT', true);
    expect(saferRanked.some((m) => m.isCurrentUser)).toBe(false);

    const teamGoal = computeTeamGoalProgress(squad);
    expect(teamGoal.targetWorkouts).toBe(20);
    expect(teamGoal.completedWorkouts).toBeGreaterThan(0);
  });

  it('computes Olympic barbell plates per side accurately', () => {
    const res72 = calculateBarbellPlates(72.5, 20);
    expect(res72.perSidePlatesKg).toEqual([25, 1.25]);
    expect(res72.achievableWeightKg).toBe(72.5);

    const res62 = calculateBarbellPlates(62.5, 20);
    expect(res62.perSidePlatesKg).toEqual([20, 1.25]);
    expect(res62.achievableWeightKg).toBe(62.5);
  });

  it('parses Hevy/Strong workout CSVs and MyFitnessPal nutrition CSVs', () => {
    const hevyCsv = 'exercise_title,weight_kg,reps\nBarbell Bench Press,85,5\nBarbell Back Squat,110,5';
    const hevyRes = parseExternalImportCsv(hevyCsv, '2026-12-28');
    expect(hevyRes.format).toBe('HEVY_STRONG');
    expect(hevyRes.rowsImported).toBe(2);
    expect(hevyRes.importedMaxByExercise['ex-barbell-bench']).toBeGreaterThan(95);

    const mfpCsv = 'Date,Meal,Food,Calories,Protein,Fat,Carbs,Fiber\n2026-12-28,Lunch,Salmon Bowl,540,42,18,52,6';
    const mfpRes = parseExternalImportCsv(mfpCsv, '2026-12-28');
    expect(mfpRes.format).toBe('MYFITNESSPAL');
    expect(mfpRes.importedFoodLogs).toHaveLength(1);
    expect(mfpRes.importedFoodLogs[0].proteinG).toBe(42);
  });
});

describe('Exercise Demos, Form Cues & Same-Screen Injury Swaps (Section 6.6)', () => {
  it('provides licensed provider metadata, 3 cues, 2 mistakes, and Jeff Nippard link for every exercise without YouTube clips', () => {
    for (const ex of EXERCISE_LIBRARY) {
      const guide = getExerciseDemoGuide(ex);
      expect(['MUSCLEWIKI', 'EXERCISEDB']).toContain(guide.provider);
      expect(guide.formCues).toHaveLength(3);
      expect(guide.commonMistakes).toHaveLength(2);
      expect(guide.nippardVideoUrl).toContain('Jeff+Nippard');
      expect(guide.licensedClipUrl ?? '').not.toMatch(/youtube\.com|youtu\.be/i);
    }
  });

  it('flags exercises conflicting with an active injury and surfaces safe alternatives on the same screen', () => {
    const bench = EXERCISE_LIBRARY.find((e) => e.id === 'ex-barbell-bench')!;
    const check = getInjuryWarningForExercise(
      bench,
      [
        {
          id: 'inj-sh',
          bodyRegion: 'SHOULDER',
          side: 'LEFT',
          status: 'ACTIVE',
          professionallyDiagnosed: false,
          painfulMovements: ['Flat bench'],
        },
      ],
      ['CABLE', 'DUMBBELL', 'BENCH', 'BARBELL']
    );
    expect(check.flagged).toBe(true);
    expect(check.flaggedRegions).toContain('SHOULDER');
    expect(check.safeAlternatives.some((a) => a.id === 'ex-seated-cable-fly')).toBe(true);
  });
});
