import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { OfflineStorageAdapter, triggerFileDownload } from '../adapters/storageAdapter';
import { VERIFIED_FOOD_CATALOG } from '../adapters/foodDataAdapter';
import {
  evaluateNewAchievements,
  pickRandomWeightEquivalent,
  type UnlockedAchievement,
  type WeightEquivalentMatch,
} from '../domain/achievements';
import { AICoachService, type CoachDomainContext } from '../domain/aiCoach';
import { BodyCompReportAnalyzer, BodyMetricsCalculator, BodyTypeClassifier } from '../domain/bodyMetrics';
import { EvidenceRegistry } from '../domain/evidenceRegistry';
import { NutritionPlanner } from '../domain/nutrition';
import { mapGoalToPreset, type TrainingGoalPreset } from '../domain/oneRepMax';
import { computeAgeYears, SafetyGuard } from '../domain/safetyGuard';
import {
  createStarterSquad,
  type EffortMetricKey,
  type WeeklySquadState,
} from '../domain/socialChallenge';
import { TrainingPlanService, WorkoutReviewAnalyzer } from '../domain/training';
import { parseExternalImportCsv } from '../domain/utilities';
import type {
  Activity,
  AIConversationTurn,
  AIQuotaState,
  AppliedActionHistoryEntry,
  AuthIdentity,
  BFPEstimate,
  BodyCompReport,
  BodyMeasurement,
  BodyTypeAssessment,
  BodyTypePhenotype,
  CoachMemoryEntry,
  CompletedWorkout,
  DecisionRecord,
  DietaryProfile,
  DietPhase,
  Equipment,
  EquipmentType,
  FoodItem,
  FoodLogEntry,
  Goal,
  GymProfile,
  InjuryRecord,
  MealSlot,
  MemoryCategory,
  NutritionTargets,
  Portion,
  ProposedActionCard,
  RecoveryReadiness,
  ReportPlanSuggestion,
  SavedMealTemplate,
  TrainingHistory,
  TrainingMode,
  TrainingPlan,
  UserProfile,
  WearableSample,
  WorkoutReview,
} from '../domain/types';
import { NotificationEngine, WearableSyncService } from '../domain/wearablesAndNotifications';

export interface SmartwatchConnection {
  connected: boolean;
  provider: WearableSample['provider'];
  deviceName: string;
  autoSyncEnabled: boolean;
  lastSyncedAt: string;
  includeActiveBurnInDisplay: boolean;
  dailyStepGoal: number;
}

export type DashboardWidgetId =
  | 'kpi_strip'
  | 'weekly_calendar'
  | 'energy_macros'
  | 'workout_vitals'
  | 'habits_hydration'
  | 'activity_ledger';

export interface DashboardWidgetPref {
  id: DashboardWidgetId;
  label: string;
  sourceTag: string;
  visible: boolean;
}

export const DEFAULT_DASHBOARD_WIDGETS: DashboardWidgetPref[] = [
  { id: 'kpi_strip', label: 'Daily KPI Bento Strip', sourceTag: 'Kinora', visible: true },
  { id: 'weekly_calendar', label: '7-Day Schedule & Recovery', sourceTag: 'Hollina / Learnio', visible: true },
  { id: 'energy_macros', label: 'Energy, Macros & AI Quick-Ask', sourceTag: 'Kinora + Admin 2', visible: true },
  { id: 'workout_vitals', label: 'Next Workout & Multi-Range Chart', sourceTag: 'Kinora + Financial', visible: true },
  { id: 'habits_hydration', label: 'Hydration & Daily Habits', sourceTag: 'Kinora + Admin 2', visible: true },
  { id: 'activity_ledger', label: 'Unified Activity Ledger', sourceTag: 'Financial', visible: true },
];

export interface PersistedAppState {
  profile: UserProfile;
  selfReportedBodyType?: BodyTypePhenotype;
  measurements: BodyMeasurement[];
  bodyCompReports: BodyCompReport[];
  goal: Goal;
  dietPhase: DietPhase;
  targets: NutritionTargets;
  dietaryProfile: DietaryProfile;
  foodLogs: FoodLogEntry[];
  customFoods: FoodItem[];
  savedMeals: SavedMealTemplate[];
  activities: Activity[];
  injuries: InjuryRecord[];
  gyms: GymProfile[];
  travelModeEnabled: boolean;
  skippedSessionIds: string[];
  trainingHistory: TrainingHistory;
  trainingPlan: TrainingPlan;
  oneRepMaxes: Record<string, number>;
  trainingGoalPreset: TrainingGoalPreset;
  completedWorkouts: CompletedWorkout[];
  unlockedAchievements: UnlockedAchievement[];
  wearableSamples: WearableSample[];
  smartwatch: SmartwatchConnection;
  reportSuggestions: ReportPlanSuggestion[];
  decisionRecords: DecisionRecord[];
  authIdentities: AuthIdentity[];
  coachMemories: CoachMemoryEntry[];
  coachTurns: AIConversationTurn[];
  appliedCoachActions: AppliedActionHistoryEntry[];
  dismissedProactiveIds: string[];
  aiQuota: AIQuotaState;
  socialSquad: WeeklySquadState;
  hydrationByDate: Record<string, number>;
  hydrationGoalMl: number;
  completedDailyTasks: Record<string, string[]>;
  dashboardWidgets: DashboardWidgetPref[];
  themeOverride: 'system' | 'light' | 'dark';
  accentPreset: 'lime' | 'emerald' | 'blue' | 'amber';
  syncServerUrl: string;
  lastSyncedAt?: string;
}

const STORAGE_KEY = 'app-state-v1';

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isoDaysAgo(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function buildStarterState(): PersistedAppState {
  const today = getTodayIso();
  const profile: UserProfile = {
    id: 'user-local-1',
    pseudonymousAiId: 'anon-evidfit-7b2e',
    displayName: 'Jordan',
    sex: 'MALE',
    birthDate: '1995-06-14',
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
      currentStreakDays: 9,
      lastLoggedDate: today,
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
  };

  // 14-day realistic weight trend so EWMA smoothing & adaptive TDEE work immediately
  const measurements: BodyMeasurement[] = [
    { id: 'm-14', date: isoDaysAgo(13), weightKg: 82.6, waistCm: 87.5, neckCm: 39.0, source: 'SCALE' },
    { id: 'm-12', date: isoDaysAgo(11), weightKg: 82.4, source: 'SCALE' },
    { id: 'm-10', date: isoDaysAgo(9), weightKg: 82.9, source: 'SCALE', ignoreWaterShift: true },
    { id: 'm-8', date: isoDaysAgo(7), weightKg: 82.1, source: 'SCALE' },
    { id: 'm-6', date: isoDaysAgo(5), weightKg: 81.9, source: 'SCALE' },
    { id: 'm-4', date: isoDaysAgo(3), weightKg: 81.7, source: 'SCALE' },
    { id: 'm-2', date: isoDaysAgo(1), weightKg: 81.5, source: 'SCALE' },
    { id: 'm-0', date: today, weightKg: 81.4, waistCm: 86.2, neckCm: 39.0, source: 'SCALE' },
  ];

  const trainingHistory: TrainingHistory = {
    liftingYears: 2.5,
    weeksSinceLastConsistentTraining: 0,
    daysPerWeekAvailable: 4,
    minutesPerSession: 55,
    activityLevel: 'MODERATE',
  };

  const bfp = BodyMetricsCalculator.resolveBodyFat(profile, measurements, []);
  const assessment = BodyTypeClassifier.classify(profile, 81.4, bfp, 86.2, 'AVERAGE');
  const goal: Goal = {
    type: 'FAT_LOSS',
    targetBodyFatPct: 14,
    weeklyRatePct: -0.6,
    startDate: isoDaysAgo(28),
  };
  const dietPhase: DietPhase = {
    type: 'CUT',
    startDate: isoDaysAgo(28),
    weeksInPhase: 4,
  };

  const tdee = NutritionPlanner.estimateExpenditure(profile, trainingHistory, bfp, [], measurements);
  const targets = NutritionPlanner.buildTargets(tdee, goal, dietPhase, profile, 81.4, bfp, assessment);

  const commercialEquipment: Equipment[] = [
    { id: 'eq-1', type: 'MACHINE_CHEST_PRESS', name: 'Converging Machine Chest Press' },
    { id: 'eq-2', type: 'MACHINE_ROW', name: 'Chest-Supported T-Bar / Machine Row' },
    { id: 'eq-3', type: 'LAT_PULLDOWN', name: 'Dual-Pulley Lat Pulldown' },
    { id: 'eq-4', type: 'CABLE', name: 'Adjustable Cable Tower' },
    { id: 'eq-5', type: 'DUMBBELL', name: 'Dumbbells (2-50 kg)' },
    { id: 'eq-6', type: 'BARBELL', name: 'Olympic Barbell & Power Rack' },
    { id: 'eq-7', type: 'BENCH', name: 'Adjustable Incline Bench' },
    { id: 'eq-8', type: 'HACK_SQUAT', name: 'Linear Hack Squat' },
    { id: 'eq-9', type: 'LEG_PRESS', name: '45-Degree Leg Press' },
    { id: 'eq-10', type: 'SEATED_LEG_CURL', name: 'Seated Leg Curl Machine' },
    { id: 'eq-11', type: 'LEG_EXTENSION', name: 'Seated Leg Extension' },
    { id: 'eq-12', type: 'PREACHER_BENCH', name: 'Preacher Curl Bench' },
    { id: 'eq-13', type: 'PULLUP_BAR', name: 'Pull-Up Bar' },
  ];

  const homeEquipment: Equipment[] = [
    { id: 'heq-1', type: 'DUMBBELL', name: 'Adjustable Dumbbells' },
    { id: 'heq-2', type: 'BENCH', name: 'Folding Incline Bench' },
    { id: 'heq-3', type: 'PULLUP_BAR', name: 'Doorway Pull-Up Bar' },
    { id: 'heq-4', type: 'BODYWEIGHT', name: 'Bodyweight / Push-Up Handles' },
  ];

  const gyms: GymProfile[] = [
    { id: 'gym-commercial', name: 'Commercial Gym', equipment: commercialEquipment, isActive: true },
    { id: 'gym-home', name: 'Home Gym', equipment: homeEquipment, isActive: false },
  ];

  const activities: Activity[] = [
    {
      id: 'act-run',
      name: 'Zone 2 Jogging',
      category: 'ENDURANCE',
      typicalSessionsPerWeek: 2,
      typicalMinutes: 30,
      impactLevel: 'MODERATE',
      musclesTaxed: ['QUADS', 'CALVES'],
    },
  ];

  const wearableSamples: WearableSample[] = [
    // 7-day automatic smartwatch calorie & step history for clean progress charts
    ...[6, 5, 4, 3, 2, 1].flatMap((daysBack) => {
      const d = isoDaysAgo(daysBack);
      const kcalPattern = [480, 390, 560, 420, 610, 445][6 - daysBack];
      const stepsPattern = [9400, 7850, 10820, 8300, 11400, 8920][6 - daysBack];
      const sleepPattern = [7.6, 7.1, 7.8, 6.9, 7.5, 7.3][6 - daysBack];
      return [
        {
          id: `ws-kcal-hist-${daysBack}`,
          type: 'ACTIVE_KCAL' as const,
          date: d,
          start: `${d}T07:00:00Z`,
          end: `${d}T22:00:00Z`,
          value: kcalPattern,
          device: 'Apple Watch Series 10',
          provider: 'APPLE_HEALTHKIT' as const,
          sourcePriority: 'DEDICATED_WEARABLE' as const,
        },
        {
          id: `ws-steps-hist-${daysBack}`,
          type: 'STEPS' as const,
          date: d,
          start: `${d}T07:00:00Z`,
          end: `${d}T22:00:00Z`,
          value: stepsPattern,
          device: 'Apple Watch Series 10',
          provider: 'APPLE_HEALTHKIT' as const,
          sourcePriority: 'DEDICATED_WEARABLE' as const,
        },
        {
          id: `ws-sleep-hist-${daysBack}`,
          type: 'SLEEP_HOURS' as const,
          date: d,
          start: `${d}T00:00:00Z`,
          end: `${d}T07:30:00Z`,
          value: sleepPattern,
          device: 'Apple Watch Series 10',
          provider: 'APPLE_HEALTHKIT' as const,
          sourcePriority: 'DEDICATED_WEARABLE' as const,
        },
      ];
    }),
    {
      id: 'ws-sleep-1',
      type: 'SLEEP_HOURS',
      date: today,
      start: `${today}T00:00:00Z`,
      end: `${today}T07:24:00Z`,
      value: 7.4,
      device: 'Apple Watch Series 10',
      provider: 'APPLE_HEALTHKIT',
      sourcePriority: 'DEDICATED_WEARABLE',
    },
    {
      id: 'ws-steps-watch',
      type: 'STEPS',
      date: today,
      start: `${today}T07:30:00Z`,
      end: `${today}T18:00:00Z`,
      value: 8420,
      device: 'Apple Watch Series 10',
      provider: 'APPLE_HEALTHKIT',
      sourcePriority: 'DEDICATED_WEARABLE',
    },
    {
      id: 'ws-steps-phone',
      type: 'STEPS',
      date: today,
      start: `${today}T07:30:00Z`,
      end: `${today}T18:00:00Z`,
      value: 5890,
      device: 'iPhone Motion Sensor',
      provider: 'APPLE_HEALTHKIT',
      sourcePriority: 'PHONE_SENSOR',
    },
    {
      id: 'ws-kcal-1',
      type: 'ACTIVE_KCAL',
      date: today,
      start: `${today}T07:30:00Z`,
      end: `${today}T18:00:00Z`,
      value: 465,
      device: 'Apple Watch Series 10',
      provider: 'APPLE_HEALTHKIT',
      sourcePriority: 'DEDICATED_WEARABLE',
    },
    {
      id: 'ws-hrv-1',
      type: 'HRV_MS',
      date: today,
      start: `${today}T06:00:00Z`,
      end: `${today}T06:30:00Z`,
      value: 66,
      device: 'Apple Watch Series 10',
      provider: 'APPLE_HEALTHKIT',
      sourcePriority: 'DEDICATED_WEARABLE',
    },
    {
      id: 'ws-rhr-1',
      type: 'RESTING_HR',
      date: today,
      start: `${today}T06:00:00Z`,
      end: `${today}T06:30:00Z`,
      value: 57,
      device: 'Apple Watch Series 10',
      provider: 'APPLE_HEALTHKIT',
      sourcePriority: 'DEDICATED_WEARABLE',
    },
  ];

  const oneRepMaxes: Record<string, number> = {
    'ex-barbell-bench': 90,
    'ex-machine-chest-press': 95,
    'ex-barbell-back-squat': 125,
    'ex-hack-squat': 130,
    'ex-rdl': 120,
    'ex-chest-supported-row': 80,
    'ex-lat-pulldown': 80,
    'ex-seated-db-ohp': 55,
  };
  const trainingGoalPreset: TrainingGoalPreset = mapGoalToPreset(goal.type);

  const recovery = WearableSyncService.computeRecoveryReadiness(7.4, 66, 57);
  const trainingPlan = TrainingPlanService.buildPlan({
    history: trainingHistory,
    phase: dietPhase.type,
    injuries: [],
    availableEquipment: commercialEquipment.map((e) => e.type),
    activities,
    recovery,
    oneRepMaxes,
    goalPreset: trainingGoalPreset,
  });

  const smartwatch: SmartwatchConnection = {
    connected: true,
    provider: 'APPLE_HEALTHKIT',
    deviceName: 'Apple Watch Series 10',
    autoSyncEnabled: true,
    lastSyncedAt: new Date().toISOString(),
    includeActiveBurnInDisplay: true,
    dailyStepGoal: 9000,
  };

  const starterLogs: FoodLogEntry[] = [
    {
      id: 'log-1',
      date: today,
      meal: 'BREAKFAST',
      foodItemId: 'fdc-greek-yogurt-0',
      foodName: 'Greek Yogurt, Plain Nonfat (0%)',
      portion: { kind: 'GRAMS', value: 250 },
      resolvedGrams: 250,
      kcal: 148,
      proteinG: 25.5,
      fatG: 1.0,
      carbG: 9.0,
      fiberG: 0,
      method: 'BARCODE',
      confidence: { level: 'HIGH', reason: 'LAB_VERIFIED USDA FDC entry' },
    },
    {
      id: 'log-2',
      date: today,
      meal: 'BREAKFAST',
      foodItemId: 'fdc-rolled-oats',
      foodName: 'Rolled Oats (Dry)',
      portion: { kind: 'GRAMS', value: 60 },
      resolvedGrams: 60,
      kcal: 227,
      proteinG: 7.9,
      fatG: 3.9,
      carbG: 40.6,
      fiberG: 6.1,
      method: 'SEARCH',
      confidence: { level: 'HIGH', reason: 'LAB_VERIFIED USDA FDC entry' },
    },
    {
      id: 'log-3',
      date: today,
      meal: 'LUNCH',
      foodItemId: 'fdc-chicken-breast',
      foodName: 'Chicken Breast, Boneless Skinless (Cooked)',
      portion: { kind: 'GRAMS', value: 180 },
      resolvedGrams: 180,
      kcal: 297,
      proteinG: 55.8,
      fatG: 6.5,
      carbG: 0,
      fiberG: 0,
      method: 'SEARCH',
      confidence: { level: 'HIGH', reason: 'LAB_VERIFIED USDA FDC entry' },
    },
    {
      id: 'log-4',
      date: today,
      meal: 'LUNCH',
      foodItemId: 'fdc-jasmine-rice-cooked',
      foodName: 'Jasmine / White Rice (Cooked)',
      portion: { kind: 'GRAMS', value: 220 },
      resolvedGrams: 220,
      kcal: 286,
      proteinG: 5.9,
      fatG: 0.7,
      carbG: 62.0,
      fiberG: 0.9,
      method: 'SEARCH',
      confidence: { level: 'HIGH', reason: 'LAB_VERIFIED USDA FDC entry' },
    },
    {
      id: 'log-5',
      date: today,
      meal: 'LUNCH',
      foodItemId: 'fdc-broccoli',
      foodName: 'Broccoli Florets (Steamed)',
      portion: { kind: 'GRAMS', value: 150 },
      resolvedGrams: 150,
      kcal: 53,
      proteinG: 3.6,
      fatG: 0.6,
      carbG: 10.8,
      fiberG: 5.0,
      method: 'SEARCH',
      confidence: { level: 'HIGH', reason: 'LAB_VERIFIED USDA FDC entry' },
    },
  ];

  const initialDecision: DecisionRecord = {
    decisionId: 'dec-init-1',
    userId: profile.id,
    domain: 'NUTRITION_CHECKIN',
    timestamp: new Date().toISOString(),
    inputs: {
      weightKg: 81.4,
      bfPct: bfp.pct,
      bfMethod: bfp.method,
      estimatedMaintenanceKcal: targets.estimatedMaintenanceKcal,
      goal: goal.type,
    },
    ruleIdsApplied: ['JD-1', 'JD-4', 'JD-7', 'JD-8', 'BM-7', 'BM-8'],
    oldValue: 'Initial Onboarding',
    newValue: `${targets.kcal} kcal / ${targets.proteinG}g P`,
    plainLanguageSummary: `Set initial fat-loss targets to ${targets.kcal} kcal (-15% moderate deficit) and ${targets.proteinG}g protein using U.S. Navy tape LBM (Katch-McArdle). Adaptive TDEE activates automatically after 14 logged days.`,
    confidence: {
      level: 'MEDIUM',
      reason: 'Based on U.S. Navy tape circumference LBM (~ +/-3.5%, BM-7).',
    },
  };

  const starterMemories: CoachMemoryEntry[] = [
    {
      memoryId: 'mem-1',
      userId: profile.id,
      category: 'TRAINING_NOTE',
      factText: 'Prefers training in the morning (~55 min sessions) at Commercial Gym.',
      userConfirmed: true,
      createdAt: isoDaysAgo(10),
      updatedAt: isoDaysAgo(10),
    },
    {
      memoryId: 'mem-2',
      userId: profile.id,
      category: 'DIET_HABIT',
      factText: 'Likes Greek yogurt bowls for quick protein and prefers flexible 80/20 eating on weekends.',
      userConfirmed: true,
      createdAt: isoDaysAgo(7),
      updatedAt: isoDaysAgo(7),
    },
  ];

  return {
    profile,
    selfReportedBodyType: 'AVERAGE',
    measurements,
    bodyCompReports: [],
    goal,
    dietPhase,
    targets,
    dietaryProfile: {
      pattern: 'OMNIVORE',
      allergies: [],
      dislikes: [],
      looseTrackingPreferred: false,
    },
    foodLogs: starterLogs,
    customFoods: [],
    savedMeals: [
      {
        id: 'sm-breakfast-bowl',
        name: 'Go-To Protein Yogurt & Oats',
        mealSlot: 'BREAKFAST',
        items: [
          { foodItemId: 'fdc-greek-yogurt-0', foodName: 'Greek Yogurt, Plain Nonfat (0%)', grams: 250, kcal: 148, proteinG: 25.5, fatG: 1.0, carbG: 9.0, fiberG: 0 },
          { foodItemId: 'fdc-rolled-oats', foodName: 'Rolled Oats (Dry)', grams: 60, kcal: 227, proteinG: 7.9, fatG: 3.9, carbG: 40.6, fiberG: 6.1 },
        ],
        totalKcal: 375,
        totalProteinG: 33.4,
      },
      {
        id: 'sm-chicken-rice',
        name: 'Chicken, Rice & Broccoli Bowl',
        mealSlot: 'LUNCH',
        items: [
          { foodItemId: 'fdc-chicken-breast', foodName: 'Chicken Breast, Boneless Skinless (Cooked)', grams: 180, kcal: 297, proteinG: 55.8, fatG: 6.5, carbG: 0, fiberG: 0 },
          { foodItemId: 'fdc-jasmine-rice-cooked', foodName: 'Jasmine / White Rice (Cooked)', grams: 220, kcal: 286, proteinG: 5.9, fatG: 0.7, carbG: 62.0, fiberG: 0.9 },
        ],
        totalKcal: 583,
        totalProteinG: 61.7,
      },
    ],
    activities,
    injuries: [],
    gyms,
    travelModeEnabled: false,
    skippedSessionIds: [],
    trainingHistory,
    trainingPlan,
    oneRepMaxes,
    trainingGoalPreset,
    completedWorkouts: [
      {
        id: 'wk-starter-1',
        sessionId: 'session-1',
        sessionLabel: 'Upper A (Strength Focus)',
        date: isoDaysAgo(2),
        gymId: 'gym-commercial',
        sets: [],
        durationMinutes: 48,
        totalVolumeKg: 4680,
        weightEquivalent: pickRandomWeightEquivalent(4680, undefined, () => 0.45),
      },
    ],
    unlockedAchievements: [
      {
        id: 'ach-first-workout',
        title: 'First Session Logged',
        emoji: '🎉',
        description: 'Completed your first tracked workout session.',
        unlockedAt: isoDaysAgo(2),
      },
      {
        id: 'ach-grand-piano',
        title: 'Piano Mover',
        emoji: '🎹',
        description: 'Lifted at least 1,000 kg in a single workout.',
        unlockedAt: isoDaysAgo(2),
      },
      {
        id: 'ach-hippo-club',
        title: 'Hippo Club',
        emoji: '🦛',
        description: 'Moved 3,000+ kg in a single session.',
        unlockedAt: isoDaysAgo(2),
      },
    ],
    wearableSamples,
    smartwatch,
    reportSuggestions: [],
    decisionRecords: [initialDecision],
    authIdentities: [
      {
        identityId: 'id-local-1',
        userId: profile.id,
        provider: 'LOCAL_GUEST',
        providerSubject: 'local-device',
        linkedAt: isoDaysAgo(14),
      },
    ],
    coachMemories: starterMemories,
    coachTurns: [],
    appliedCoachActions: [],
    dismissedProactiveIds: [],
    aiQuota: {
      date: today,
      chatCallsUsed: 0,
      chatCallsLimit: 30,
      photoCallsUsed: 0,
      photoCallsLimit: 15,
    },
    socialSquad: createStarterSquad(profile.displayName, profile.gamificationSettings.currentStreakDays, 2),
    hydrationByDate: { [today]: 1500 },
    hydrationGoalMl: 2500,
    completedDailyTasks: { [today]: ['task-breakfast'] },
    dashboardWidgets: DEFAULT_DASHBOARD_WIDGETS.map((w) => ({ ...w })),
    themeOverride: 'dark',
    accentPreset: 'lime',
    syncServerUrl: 'http://localhost:8787',
  };
}

export interface AppContextValue {
  state: PersistedAppState;
  loaded: boolean;
  todayIso: string;
  latestWeightKg: number;
  bfpEstimate: BFPEstimate;
  bodyAssessment: BodyTypeAssessment;
  recovery: RecoveryReadiness;
  dedupedWearables: WearableSample[];
  activeGym: GymProfile;
  todayLogs: FoodLogEntry[];
  todayTotals: { kcal: number; proteinG: number; fatG: number; carbG: number; fiberG: number };
  todayHydrationMl: number;
  allFoods: FoodItem[];
  whyDrawerOpen: boolean;
  openWhyDrawer: (decisionId?: string) => void;
  closeWhyDrawer: () => void;
  selectedDecisionId?: string;
  toastMessage: string | null;
  notify: (msg: string) => void;

  // Actions
  updateProfile: (patch: Partial<UserProfile>) => void;
  completeOnboarding: (payload: {
    profilePatch: Partial<UserProfile>;
    weightKg: number;
    waistCm?: number;
    neckCm?: number;
    hipCm?: number;
    selfReportedBodyType?: BodyTypePhenotype;
    dietaryProfile: DietaryProfile;
    activities: Activity[];
    injuries: InjuryRecord[];
    trainingHistory: TrainingHistory;
    goal: Goal;
  }) => void;
  restartOnboarding: () => void;
  logFood: (food: FoodItem, portion: Portion, meal: MealSlot, method: FoodLogEntry['method'], date?: string) => void;
  quickAddFood: (kcal: number, proteinG: number, label: string, meal: MealSlot) => void;
  deleteFoodLog: (id: string) => void;
  copyYesterdayLogs: () => void;
  addCustomFood: (food: FoodItem) => void;
  addMeasurement: (m: Omit<BodyMeasurement, 'id'>) => void;
  toggleWaterShift: (measurementId: string) => void;
  addBodyCompReport: (report: Omit<BodyCompReport, 'id'>) => BodyCompReport;
  applyReportSuggestion: (
    suggestion: ReportPlanSuggestion,
    customEdits?: {
      goalType?: Goal['type'];
      trainingPreset?: TrainingGoalPreset;
      kcal?: number;
      proteinG?: number;
      daysPerWeek?: number;
    }
  ) => void;
  declineReportSuggestion: (suggestion: ReportPlanSuggestion) => void;
  updateGoalAndTargets: (goal: Goal, phaseType?: DietPhase['type']) => { allowed: boolean; reasons: string[] };
  runWeeklyCheckIn: () => void;
  startDietBreak: () => void;
  endDietToMaintenance: () => void;
  regenerateTrainingPlan: (opts?: { modeOverride?: TrainingMode; startDayOffset?: number; daysPerWeek?: number; minutesPerSession?: number }) => void;
  swapExerciseInPlan: (oldExerciseId: string, newExerciseId: string, scope: 'THIS_SESSION_ONLY' | 'PERMANENT') => void;
  setActiveGym: (gymId: string) => void;
  addGymProfile: (name: string, equipmentTypes: EquipmentType[]) => void;
  addEquipmentToActiveGym: (type: EquipmentType, name: string, customLabel?: string) => void;
  addActivity: (act: Omit<Activity, 'id'>) => void;
  removeActivity: (id: string) => void;
  addInjury: (inj: Omit<InjuryRecord, 'id'>) => void;
  removeInjury: (id: string) => void;
  saveCompletedWorkout: (
    workout: Omit<CompletedWorkout, 'id'>,
    review: WorkoutReview
  ) => {
    outcome: ReturnType<typeof WorkoutReviewAnalyzer.analyze>;
    totalVolumeKg: number;
    weightEquivalent: WeightEquivalentMatch;
    newlyUnlockedBadges: UnlockedAchievement[];
  };
  setOneRepMax: (exerciseId: string, oneRepMaxKg: number) => void;
  setTrainingGoalPreset: (preset: TrainingGoalPreset) => void;
  updateSmartwatchSettings: (patch: Partial<SmartwatchConnection>) => void;
  autoSyncSmartwatchNow: (providerOverride?: WearableSample['provider']) => void;
  syncWearableDemo: (provider: WearableSample['provider'], sleepHours: number, steps: number, activeKcal: number, hrvMs: number) => void;
  askCoach: (query: string) => AIConversationTurn | null;
  proactiveCheckIns: ProposedActionCard[];
  confirmCoachAction: (turnId: string | null, action: ProposedActionCard) => void;
  dismissCoachAction: (turnId: string | null, actionId?: string) => void;
  undoCoachAction: (historyId: string) => void;
  consumePhotoQuota: () => boolean;
  logSavedMeal: (templateId: string, mealSlotOverride?: MealSlot) => void;
  saveMealAsTemplate: (name: string, mealSlot: MealSlot) => void;
  toggleTravelMode: (enable?: boolean) => void;
  shiftWorkoutSchedule: (days?: number) => void;
  skipWorkoutSession: (sessionId: string) => void;
  importExternalCsv: (csvText: string) => { format: string; rowsImported: number };
  updateSocialSquad: (patch: Partial<WeeklySquadState>) => void;
  setSquadMetric: (metric: EffortMetricKey) => void;
  sendSquadReaction: (memberId: string, reaction: string) => void;
  addHydration: (deltaMl: number) => void;
  setHydrationGoal: (goalMl: number) => void;
  toggleDailyTask: (taskId: string) => void;
  toggleDashboardWidget: (id: DashboardWidgetId) => void;
  moveDashboardWidget: (id: DashboardWidgetId, direction: 'UP' | 'DOWN') => void;
  resetDashboardWidgets: () => void;
  addCoachMemory: (category: MemoryCategory, factText: string) => void;
  updateCoachMemory: (memoryId: string, factText: string) => void;
  deleteCoachMemory: (memoryId: string) => void;
  linkAccount: (provider: AuthIdentity['provider'], email: string) => void;
  syncWithCloudServer: () => Promise<boolean>;
  exportAccountJson: () => void;
  exportFoodLogsCsv: () => void;
  deleteAccountPermanently: () => Promise<void>;
  setThemeOverride: (theme: 'system' | 'light' | 'dark') => void;
  setAccentPreset: (accent: 'lime' | 'emerald' | 'blue' | 'amber') => void;
  updateDietaryProfile: (patch: Partial<DietaryProfile>) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<PersistedAppState>(() => buildStarterState());
  const [loaded, setLoaded] = useState(false);
  const [whyDrawerOpen, setWhyDrawerOpen] = useState(false);
  const [selectedDecisionId, setSelectedDecisionId] = useState<string | undefined>();
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const todayIso = getTodayIso();

  const notify = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(null), 3600);
    return () => clearTimeout(t);
  }, [toastMessage]);

  useEffect(() => {
    let active = true;
    OfflineStorageAdapter.load<PersistedAppState>(STORAGE_KEY).then((saved) => {
      if (active && saved && saved.profile) {
        const starter = buildStarterState();
        setState({
          ...starter,
          ...saved,
          profile: {
            ...starter.profile,
            ...saved.profile,
            safetyFlags: { ...starter.profile.safetyFlags, ...(saved.profile.safetyFlags ?? {}) },
            gamificationSettings: {
              ...starter.profile.gamificationSettings,
              ...(saved.profile.gamificationSettings ?? {}),
            },
            notificationSettings: {
              ...starter.profile.notificationSettings,
              ...(saved.profile.notificationSettings ?? {}),
            },
          },
          dietaryProfile: { ...starter.dietaryProfile, ...(saved.dietaryProfile ?? {}) },
          oneRepMaxes: saved.oneRepMaxes ?? starter.oneRepMaxes,
          trainingGoalPreset: saved.trainingGoalPreset ?? starter.trainingGoalPreset,
          smartwatch: saved.smartwatch ?? starter.smartwatch,
          reportSuggestions: saved.reportSuggestions ?? [],
          unlockedAchievements: saved.unlockedAchievements ?? starter.unlockedAchievements,
          savedMeals: saved.savedMeals ?? starter.savedMeals,
          travelModeEnabled: saved.travelModeEnabled ?? false,
          skippedSessionIds: saved.skippedSessionIds ?? [],
          appliedCoachActions: saved.appliedCoachActions ?? [],
          dismissedProactiveIds: saved.dismissedProactiveIds ?? [],
          aiQuota:
            saved.aiQuota && saved.aiQuota.date === todayIso
              ? saved.aiQuota
              : starter.aiQuota,
          socialSquad: saved.socialSquad ?? starter.socialSquad,
          hydrationByDate: saved.hydrationByDate ?? starter.hydrationByDate,
          hydrationGoalMl: saved.hydrationGoalMl ?? starter.hydrationGoalMl,
          completedDailyTasks: saved.completedDailyTasks ?? starter.completedDailyTasks,
          dashboardWidgets:
            saved.dashboardWidgets && saved.dashboardWidgets.length > 0
              ? saved.dashboardWidgets
              : starter.dashboardWidgets,
          accentPreset: saved.accentPreset ?? 'lime',
        });
      }
      if (active) setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!loaded) return;
    OfflineStorageAdapter.save(STORAGE_KEY, state).catch(() => undefined);
  }, [state, loaded]);

  // Apply color-scheme theme override & Kinora accent preset on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (state.themeOverride === 'system') {
      root.removeAttribute('data-theme');
      root.style.colorScheme = 'dark light';
    } else {
      root.setAttribute('data-theme', state.themeOverride);
      root.style.colorScheme = state.themeOverride;
    }
    root.setAttribute('data-accent', state.accentPreset ?? 'lime');
  }, [state.themeOverride, state.accentPreset]);

  const latestWeightKg = useMemo(() => {
    const sorted = [...state.measurements].sort((a, b) => b.date.localeCompare(a.date));
    return sorted[0]?.weightKg ?? 75;
  }, [state.measurements]);

  const latestWaistCm = useMemo(() => {
    const sorted = [...state.measurements].sort((a, b) => b.date.localeCompare(a.date));
    return sorted.find((m) => m.waistCm !== undefined)?.waistCm;
  }, [state.measurements]);

  const bfpEstimate = useMemo(
    () => BodyMetricsCalculator.resolveBodyFat(state.profile, state.measurements, state.bodyCompReports),
    [state.profile, state.measurements, state.bodyCompReports]
  );

  const bodyAssessment = useMemo(
    () =>
      BodyTypeClassifier.classify(
        state.profile,
        latestWeightKg,
        bfpEstimate,
        latestWaistCm,
        state.selfReportedBodyType
      ),
    [state.profile, latestWeightKg, bfpEstimate, latestWaistCm, state.selfReportedBodyType]
  );

  const dedupedWearables = useMemo(
    () => WearableSyncService.deduplicate(state.wearableSamples),
    [state.wearableSamples]
  );

  const recovery = useMemo(() => {
    const todayWearables = dedupedWearables.filter((s) => s.date === todayIso);
    const pool = todayWearables.length > 0 ? todayWearables : dedupedWearables;
    const sleep = pool.find((s) => s.type === 'SLEEP_HOURS')?.value ?? 7.4;
    const hrv = pool.find((s) => s.type === 'HRV_MS')?.value;
    const rhr = pool.find((s) => s.type === 'RESTING_HR')?.value;
    return WearableSyncService.computeRecoveryReadiness(sleep, hrv, rhr);
  }, [dedupedWearables, todayIso]);

  const activeGym = useMemo(
    () => state.gyms.find((g) => g.isActive) ?? state.gyms[0],
    [state.gyms]
  );

  const todayLogs = useMemo(
    () => state.foodLogs.filter((l) => l.date === todayIso),
    [state.foodLogs, todayIso]
  );

  const todayTotals = useMemo(
    () =>
      todayLogs.reduce(
        (acc, l) => ({
          kcal: acc.kcal + l.kcal,
          proteinG: Number((acc.proteinG + l.proteinG).toFixed(1)),
          fatG: Number((acc.fatG + l.fatG).toFixed(1)),
          carbG: Number((acc.carbG + l.carbG).toFixed(1)),
          fiberG: Number((acc.fiberG + l.fiberG).toFixed(1)),
        }),
        { kcal: 0, proteinG: 0, fatG: 0, carbG: 0, fiberG: 0 }
      ),
    [todayLogs]
  );

  const allFoods = useMemo(
    () => [...state.customFoods, ...VERIFIED_FOOD_CATALOG],
    [state.customFoods]
  );

  const openWhyDrawer = useCallback((decisionId?: string) => {
    setSelectedDecisionId(decisionId);
    setWhyDrawerOpen(true);
  }, []);

  const closeWhyDrawer = useCallback(() => setWhyDrawerOpen(false), []);

  const updateProfile = useCallback((patch: Partial<UserProfile>) => {
    setState((prev) => {
      const merged = { ...prev.profile, ...patch };
      const age = computeAgeYears(merged.birthDate);
      merged.safetyFlags = {
        ...merged.safetyFlags,
        isUnder18: age < 18,
      };
      return { ...prev, profile: merged };
    });
  }, []);

  const completeOnboarding: AppContextValue['completeOnboarding'] = useCallback(
    (payload) => {
      setState((prev) => {
        const mergedProfile: UserProfile = {
          ...prev.profile,
          ...payload.profilePatch,
          onboardingComplete: true,
          injuryScreenComplete: true,
        };
        const age = computeAgeYears(mergedProfile.birthDate);
        mergedProfile.safetyFlags = {
          ...mergedProfile.safetyFlags,
          isUnder18: age < 18,
        };

        const newMeas: BodyMeasurement = {
          id: `m-onb-${Date.now()}`,
          date: todayIso,
          weightKg: payload.weightKg,
          waistCm: payload.waistCm,
          neckCm: payload.neckCm,
          hipCm: payload.hipCm,
          source: 'MANUAL',
        };
        const measurements = [newMeas];
        const bfp = BodyMetricsCalculator.resolveBodyFat(mergedProfile, measurements, prev.bodyCompReports);
        const assessment = BodyTypeClassifier.classify(
          mergedProfile,
          payload.weightKg,
          bfp,
          payload.waistCm,
          payload.selfReportedBodyType
        );
        const phaseType: DietPhase['type'] =
          payload.goal.type === 'FAT_LOSS'
            ? 'CUT'
            : payload.goal.type === 'MUSCLE_GAIN'
              ? 'GAIN'
              : payload.goal.type === 'RECOMP'
                ? 'RECOMP'
                : 'MAINTENANCE';
        const dietPhase: DietPhase = {
          type: phaseType,
          startDate: todayIso,
          weeksInPhase: 0,
        };
        const tdee = NutritionPlanner.estimateExpenditure(
          mergedProfile,
          payload.trainingHistory,
          bfp,
          [],
          measurements
        );
        const targets = NutritionPlanner.buildTargets(
          tdee,
          payload.goal,
          dietPhase,
          mergedProfile,
          payload.weightKg,
          bfp,
          assessment
        );
        const gym = prev.gyms.find((g) => g.isActive) ?? prev.gyms[0];
        const trainingPlan = TrainingPlanService.buildPlan({
          history: payload.trainingHistory,
          phase: dietPhase.type,
          injuries: payload.injuries,
          availableEquipment: gym.equipment.map((e) => e.type),
          activities: payload.activities,
        });

        const decision: DecisionRecord = {
          decisionId: `dec-onb-${Date.now()}`,
          userId: mergedProfile.id,
          domain: 'NUTRITION_CHECKIN',
          timestamp: new Date().toISOString(),
          inputs: {
            bmi: assessment.bmi,
            phenotype: assessment.computed,
            bfPct: bfp.pct,
            goal: payload.goal.type,
          },
          ruleIdsApplied: targets.citations.map((c) => c.ruleId),
          oldValue: 'Onboarding',
          newValue: `${targets.kcal} kcal / ${targets.proteinG}g P`,
          plainLanguageSummary: `Built initial ${phaseType.toLowerCase()} plan (${targets.kcal} kcal, ${targets.proteinG}g protein) and ${trainingPlan.splitName} (${trainingPlan.mode} mode) from your onboarding biometrics & injury screen.`,
          confidence: bfp.confidence,
        };

        return {
          ...prev,
          profile: mergedProfile,
          selfReportedBodyType: payload.selfReportedBodyType,
          measurements,
          goal: payload.goal,
          dietPhase,
          targets,
          dietaryProfile: payload.dietaryProfile,
          activities: payload.activities,
          injuries: payload.injuries,
          trainingHistory: payload.trainingHistory,
          trainingPlan,
          decisionRecords: [decision, ...prev.decisionRecords],
        };
      });
      notify('Onboarding complete! Your personalized evidence-based plan is ready.');
    },
    [notify, todayIso]
  );

  const restartOnboarding = useCallback(() => {
    setState((prev) => ({
      ...prev,
      profile: { ...prev.profile, onboardingComplete: false },
    }));
  }, []);

  const logFood: AppContextValue['logFood'] = useCallback(
    (food, portion, meal, method, date = todayIso) => {
      const resolvedGrams = NutritionPlanner.resolvePortion(food, portion);
      const macros = NutritionPlanner.computeEntryMacros(food, resolvedGrams);
      const entry: FoodLogEntry = {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        date,
        meal,
        foodItemId: food.id,
        foodName: food.name,
        portion,
        resolvedGrams,
        ...macros,
        method,
        confidence: {
          level:
            method === 'PHOTO'
              ? 'LOW'
              : food.verificationBadge === 'LAB_VERIFIED'
                ? 'HIGH'
                : 'MEDIUM',
          reason:
            method === 'PHOTO'
              ? 'Photo estimate with user confirmation (MH-2).'
              : `${food.verificationBadge.replace(/_/g, ' ')} entry.`,
        },
      };

      setState((prev) => {
        const streakRes = NotificationEngine.manageStreakAndFreezes(
          prev.profile.gamificationSettings,
          date
        );
        return {
          ...prev,
          foodLogs: [entry, ...prev.foodLogs],
          profile: { ...prev.profile, gamificationSettings: streakRes.updated },
        };
      });
      notify(`Logged ${food.name} (${resolvedGrams}g).`);
    },
    [notify, todayIso]
  );

  const quickAddFood: AppContextValue['quickAddFood'] = useCallback(
    (kcal, proteinG, label, meal) => {
      const entry: FoodLogEntry = {
        id: `qlog-${Date.now()}`,
        date: todayIso,
        meal,
        foodItemId: 'quick-add',
        foodName: label.trim() || 'Quick Add Meal',
        portion: { kind: 'SERVINGS', value: 1 },
        resolvedGrams: 100,
        kcal: Math.max(0, Math.round(kcal)),
        proteinG: Math.max(0, Number(proteinG.toFixed(1))),
        fatG: 0,
        carbG: 0,
        fiberG: 0,
        method: 'QUICK_ADD',
        confidence: { level: 'MEDIUM', reason: 'Quick-add loose tracking entry (JD-11).' },
      };
      setState((prev) => ({
        ...prev,
        foodLogs: [entry, ...prev.foodLogs],
      }));
      notify(`Quick-added ${entry.foodName}.`);
    },
    [notify, todayIso]
  );

  const deleteFoodLog = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      foodLogs: prev.foodLogs.filter((l) => l.id !== id),
    }));
  }, []);

  const copyYesterdayLogs = useCallback(() => {
    const yest = isoDaysAgo(1);
    setState((prev) => {
      const yestItems = prev.foodLogs.filter((l) => l.date === yest);
      const sourceItems = yestItems.length > 0 ? yestItems : prev.foodLogs.slice(0, 3);
      if (sourceItems.length === 0) return prev;
      const clones = sourceItems.map((item, idx) => ({
        ...item,
        id: `copy-${Date.now()}-${idx}`,
        date: todayIso,
      }));
      return { ...prev, foodLogs: [...clones, ...prev.foodLogs] };
    });
    notify('Copied previous meals into today.');
  }, [notify, todayIso]);

  const addCustomFood = useCallback(
    (food: FoodItem) => {
      setState((prev) => ({
        ...prev,
        customFoods: [food, ...prev.customFoods],
      }));
      notify(`Saved "${food.name}" to your food library.`);
    },
    [notify]
  );

  const addMeasurement = useCallback(
    (m: Omit<BodyMeasurement, 'id'>) => {
      setState((prev) => ({
        ...prev,
        measurements: [
          ...prev.measurements.filter((x) => x.date !== m.date),
          { ...m, id: `meas-${Date.now()}` },
        ].sort((a, b) => a.date.localeCompare(b.date)),
      }));
      notify(`Recorded ${m.weightKg} kg on ${m.date}.`);
    },
    [notify]
  );

  const toggleWaterShift = useCallback((measurementId: string) => {
    setState((prev) => ({
      ...prev,
      measurements: prev.measurements.map((m) =>
        m.id === measurementId ? { ...m, ignoreWaterShift: !m.ignoreWaterShift } : m
      ),
    }));
  }, []);

  const addBodyCompReport = useCallback(
    (reportInput: Omit<BodyCompReport, 'id'>): BodyCompReport => {
      const report: BodyCompReport = { ...reportInput, id: `rep-${Date.now()}` };
      setState((prev) => {
        const nextReports = [...prev.bodyCompReports, report];
        const trend = BodyCompReportAnalyzer.analyzeTrend(nextReports, prev.goal, prev.profile.id);
        return {
          ...prev,
          bodyCompReports: nextReports,
          decisionRecords: trend.decisionRecord
            ? [trend.decisionRecord, ...prev.decisionRecords]
            : prev.decisionRecords,
        };
      });
      notify(`Saved confirmed ${reportInput.device} body composition report.`);
      return report;
    },
    [notify]
  );

  const applyReportSuggestion: AppContextValue['applyReportSuggestion'] = useCallback(
    (suggestion, customEdits) => {
      const isCustom = Boolean(customEdits);
      const goalType = customEdits?.goalType ?? suggestion.recommendedGoalType;
      const preset = customEdits?.trainingPreset ?? suggestion.recommendedTrainingPreset;
      const daysPerWeek = customEdits?.daysPerWeek ?? suggestion.recommendedDaysPerWeek;
      const targetKcal = customEdits?.kcal ?? suggestion.recommendedKcal;
      const targetProtein = customEdits?.proteinG ?? suggestion.recommendedProteinG;

      const phaseType: DietPhase['type'] =
        goalType === 'FAT_LOSS'
          ? 'CUT'
          : goalType === 'MUSCLE_GAIN'
            ? 'GAIN'
            : goalType === 'RECOMP'
              ? 'RECOMP'
              : 'MAINTENANCE';

      setState((prev) => {
        const clamped = SafetyGuard.clampCalories(
          targetKcal,
          prev.profile.sex,
          prev.targets.estimatedMaintenanceKcal
        );
        const finalKcal = clamped.kcal;
        const minFatG = Math.max(50, Math.round((finalKcal * 0.22) / 9));
        const carbG = Math.max(0, Math.round((finalKcal - targetProtein * 4 - minFatG * 9) / 4));
        const fiberG = Math.round((finalKcal / 1000) * 14);

        const nextTargets: NutritionTargets = {
          ...prev.targets,
          kcal: finalKcal,
          proteinG: targetProtein,
          fatG: minFatG,
          carbG,
          fiberG,
          effectiveFrom: todayIso,
          citations: EvidenceRegistry.cite(suggestion.ruleIds),
          safetyNotes: clamped.note ? [clamped.note] : [],
        };

        const nextHistory: TrainingHistory = {
          ...prev.trainingHistory,
          daysPerWeekAvailable: Math.max(2, Math.min(6, daysPerWeek)),
          priorityMuscles: suggestion.priorityMuscles,
        };

        const gym = prev.gyms.find((g) => g.isActive) ?? prev.gyms[0];
        const nextPlan = TrainingPlanService.buildPlan({
          history: nextHistory,
          phase: phaseType,
          injuries: prev.injuries,
          availableEquipment: gym.equipment.map((e) => e.type),
          activities: prev.activities,
          modeOverride: prev.trainingPlan.mode,
          startDayOffset: prev.trainingPlan.startDayOffset,
          recovery,
          oneRepMaxes: prev.oneRepMaxes,
          goalPreset: preset,
        });

        const decision: DecisionRecord = {
          decisionId: `dec-rep-apply-${Date.now()}`,
          userId: prev.profile.id,
          domain: 'PHASE_CHANGE',
          timestamp: new Date().toISOString(),
          inputs: {
            reportId: suggestion.reportId,
            customized: isCustom,
            goalType,
            preset,
            daysPerWeek,
          },
          ruleIdsApplied: suggestion.ruleIds,
          oldValue: `${prev.dietPhase.type} (${prev.targets.kcal} kcal / ${prev.targets.proteinG}g P)`,
          newValue: `${phaseType} (${finalKcal} kcal / ${targetProtein}g P · ${preset})`,
          plainLanguageSummary: `${isCustom ? 'Applied your customized' : 'Agreed to'} body-report plan: ${finalKcal} kcal, ${targetProtein}g protein, and ${daysPerWeek}d/wk ${preset.replace(/_/g, ' ').toLowerCase()} training.`,
          confidence: {
            level: 'HIGH',
            reason: 'User-confirmed update from body composition report analysis.',
          },
        };

        const recordedSuggestion: ReportPlanSuggestion = {
          ...suggestion,
          recommendedGoalType: goalType,
          recommendedTrainingPreset: preset,
          recommendedKcal: finalKcal,
          recommendedProteinG: targetProtein,
          recommendedDaysPerWeek: daysPerWeek,
          status: isCustom ? 'CUSTOMIZED' : 'AGREED',
        };

        return {
          ...prev,
          goal: {
            ...prev.goal,
            type: goalType,
            weeklyRatePct: goalType === 'FAT_LOSS' ? -0.6 : goalType === 'MUSCLE_GAIN' ? 0.25 : 0,
            startDate: todayIso,
          },
          dietPhase: { type: phaseType, startDate: todayIso, weeksInPhase: 0 },
          targets: nextTargets,
          trainingHistory: nextHistory,
          trainingGoalPreset: preset,
          trainingPlan: nextPlan,
          reportSuggestions: [
            recordedSuggestion,
            ...prev.reportSuggestions.filter((s) => s.id !== suggestion.id),
          ],
          decisionRecords: [decision, ...prev.decisionRecords],
        };
      });
      notify(
        isCustom
          ? 'Applied your custom plan updates across Nutrition & Workouts!'
          : 'Agreed! Your nutrition targets & 1RM workout plan have been updated.'
      );
    },
    [notify, recovery, todayIso]
  );

  const declineReportSuggestion = useCallback(
    (suggestion: ReportPlanSuggestion) => {
      setState((prev) => ({
        ...prev,
        reportSuggestions: [
          { ...suggestion, status: 'DECLINED' },
          ...prev.reportSuggestions.filter((s) => s.id !== suggestion.id),
        ],
      }));
      notify('No problem — kept your current plan unchanged. Your scan is still saved in history.');
    },
    [notify]
  );

  const updateGoalAndTargets: AppContextValue['updateGoalAndTargets'] = useCallback(
    (newGoal, phaseOverride) => {
      const check = SafetyGuard.blockUnsafeGoal(newGoal, state.profile, bodyAssessment);
      if (!check.allowed) {
        notify(check.blockReasons[0]);
        return { allowed: false, reasons: check.blockReasons };
      }

      const phaseType: DietPhase['type'] =
        phaseOverride ??
        (newGoal.type === 'FAT_LOSS'
          ? 'CUT'
          : newGoal.type === 'MUSCLE_GAIN'
            ? 'GAIN'
            : newGoal.type === 'RECOMP'
              ? 'RECOMP'
              : 'MAINTENANCE');

      const newPhase: DietPhase = {
        type: phaseType,
        startDate: todayIso,
        weeksInPhase: 0,
      };
      const tdee = NutritionPlanner.estimateExpenditure(
        state.profile,
        state.trainingHistory,
        bfpEstimate,
        state.foodLogs,
        state.measurements
      );
      const newTargets = NutritionPlanner.buildTargets(
        tdee,
        newGoal,
        newPhase,
        state.profile,
        latestWeightKg,
        bfpEstimate,
        bodyAssessment
      );

      const rec: DecisionRecord = {
        decisionId: `dec-goal-${Date.now()}`,
        userId: state.profile.id,
        domain: 'PHASE_CHANGE',
        timestamp: new Date().toISOString(),
        inputs: { goalType: newGoal.type, targetBf: newGoal.targetBodyFatPct, weeklyRatePct: newGoal.weeklyRatePct },
        ruleIdsApplied: newTargets.citations.map((c) => c.ruleId),
        oldValue: `${state.dietPhase.type} (${state.targets.kcal} kcal)`,
        newValue: `${phaseType} (${newTargets.kcal} kcal)`,
        plainLanguageSummary: `Switched goal to ${newGoal.type.replace(/_/g, ' ')} (${newTargets.kcal} kcal, ${newTargets.proteinG}g protein).`,
        confidence: { level: tdee.confidence, reason: tdee.explanation },
      };

      setState((prev) => ({
        ...prev,
        goal: newGoal,
        dietPhase: newPhase,
        targets: newTargets,
        decisionRecords: [rec, ...prev.decisionRecords],
      }));
      notify(`Updated goal to ${newGoal.type.replace(/_/g, ' ')} (${newTargets.kcal} kcal).`);
      return { allowed: true, reasons: check.warnings };
    },
    [state.profile, state.trainingHistory, state.foodLogs, state.measurements, state.dietPhase.type, state.targets.kcal, bodyAssessment, bfpEstimate, latestWeightKg, notify, todayIso]
  );

  const runWeeklyCheckIn = useCallback(() => {
    const res = NutritionPlanner.weeklyCheckIn(
      state.profile.id,
      state.targets,
      state.profile,
      state.trainingHistory,
      bfpEstimate,
      bodyAssessment,
      state.goal,
      state.dietPhase,
      state.foodLogs,
      state.measurements
    );

    setState((prev) => ({
      ...prev,
      targets: res.newTargets,
      dietPhase: { ...prev.dietPhase, weeksInPhase: prev.dietPhase.weeksInPhase + 1 },
      decisionRecords: [res.decisionRecord, ...prev.decisionRecords],
    }));
    notify('Weekly check-in complete — DecisionRecord saved. Tap "Why?" to inspect.');
  }, [state.profile, state.targets, state.trainingHistory, bfpEstimate, bodyAssessment, state.goal, state.dietPhase, state.foodLogs, state.measurements, notify]);

  const startDietBreak = useCallback(() => {
    const breakPhase: DietPhase = {
      type: 'DIET_BREAK',
      startDate: todayIso,
      plannedEndDate: isoDaysAgo(-14),
      weeksInPhase: 0,
    };
    const tdee = NutritionPlanner.estimateExpenditure(
      state.profile,
      state.trainingHistory,
      bfpEstimate,
      state.foodLogs,
      state.measurements
    );
    const newTargets = NutritionPlanner.buildTargets(
      tdee,
      state.goal,
      breakPhase,
      state.profile,
      latestWeightKg,
      bfpEstimate,
      bodyAssessment
    );
    const rec: DecisionRecord = {
      decisionId: `dec-break-${Date.now()}`,
      userId: state.profile.id,
      domain: 'PHASE_CHANGE',
      timestamp: new Date().toISOString(),
      inputs: { cutWeeksCompleted: state.dietPhase.weeksInPhase },
      ruleIdsApplied: ['JD-9', 'JD-7', 'JD-8'],
      oldValue: `Cut (${state.targets.kcal} kcal)`,
      newValue: `2-Week Diet Break (${newTargets.kcal} kcal)`,
      plainLanguageSummary: `Started a planned 2-week maintenance diet break at ${newTargets.kcal} kcal to restore training performance and adherence (JD-9).`,
      confidence: { level: 'HIGH', reason: 'Jeff Nippard diet break guideline (JD-9).' },
    };
    setState((prev) => ({
      ...prev,
      dietPhase: breakPhase,
      targets: newTargets,
      decisionRecords: [rec, ...prev.decisionRecords],
    }));
    notify('2-week maintenance diet break activated (JD-9).');
  }, [state.profile, state.trainingHistory, state.foodLogs, state.measurements, state.goal, state.dietPhase.weeksInPhase, state.targets.kcal, bfpEstimate, latestWeightKg, bodyAssessment, notify, todayIso]);

  const endDietToMaintenance = useCallback(() => {
    const res = NutritionPlanner.endDiet(
      state.profile.id,
      state.targets,
      state.profile,
      latestWeightKg,
      bfpEstimate,
      bodyAssessment
    );
    setState((prev) => ({
      ...prev,
      goal: { ...prev.goal, type: 'MAINTAIN', weeklyRatePct: 0 },
      dietPhase: res.newPhase,
      targets: res.newTargets,
      decisionRecords: [res.decisionRecord, ...prev.decisionRecords],
    }));
    notify('Transitioned straight to estimated maintenance (JD-10).');
  }, [state.profile, state.targets, latestWeightKg, bfpEstimate, bodyAssessment, notify]);

  const regenerateTrainingPlan: AppContextValue['regenerateTrainingPlan'] = useCallback(
    (opts) => {
      setState((prev) => {
        const nextHistory: TrainingHistory = {
          ...prev.trainingHistory,
          daysPerWeekAvailable: opts?.daysPerWeek ?? prev.trainingHistory.daysPerWeekAvailable,
          minutesPerSession: opts?.minutesPerSession ?? prev.trainingHistory.minutesPerSession,
        };
        const gym = prev.gyms.find((g) => g.isActive) ?? prev.gyms[0];
        const nextPlan = TrainingPlanService.buildPlan({
          history: nextHistory,
          phase: prev.dietPhase.type,
          injuries: prev.injuries,
          availableEquipment: gym.equipment.map((e) => e.type),
          activities: prev.activities,
          modeOverride: opts?.modeOverride,
          startDayOffset: opts?.startDayOffset ?? prev.trainingPlan.startDayOffset,
          recovery,
          oneRepMaxes: prev.oneRepMaxes,
          goalPreset: prev.trainingGoalPreset,
        });
        return {
          ...prev,
          trainingHistory: nextHistory,
          trainingPlan: nextPlan,
        };
      });
      notify('Updated training split using your active gym, injuries & sports.');
    },
    [notify, recovery]
  );

  const swapExerciseInPlan: AppContextValue['swapExerciseInPlan'] = useCallback(
    (oldExerciseId, newExerciseId, scope) => {
      setState((prev) => {
        const nextSessions = prev.trainingPlan.sessions.map((sess) => ({
          ...sess,
          exercises: sess.exercises.map((pe) =>
            pe.exerciseId === oldExerciseId ? { ...pe, exerciseId: newExerciseId } : pe
          ),
        }));
        const rec: DecisionRecord = {
          decisionId: `dec-swap-${Date.now()}`,
          userId: prev.profile.id,
          domain: 'EXERCISE_SWAP',
          timestamp: new Date().toISOString(),
          inputs: { oldExerciseId, newExerciseId, scope },
          ruleIdsApplied: ['JT-12'],
          oldValue: oldExerciseId,
          newValue: newExerciseId,
          plainLanguageSummary: `Swapped exercise (${scope === 'PERMANENT' ? 'permanently across plan' : 'for this session'}) based on equipment availability & comfort (JT-12).`,
          confidence: { level: 'HIGH', reason: 'User-confirmed JT-12 swap.' },
        };
        return {
          ...prev,
          trainingPlan: {
            ...prev.trainingPlan,
            sessions: nextSessions,
            weeklySetsPerMuscle: TrainingPlanService.weeklyVolumePerMuscle(nextSessions),
          },
          decisionRecords: [rec, ...prev.decisionRecords],
        };
      });
      notify('Exercise swapped in your workout plan.');
    },
    [notify]
  );

  const setActiveGym = useCallback(
    (gymId: string) => {
      setState((prev) => {
        const gyms = prev.gyms.map((g) => ({ ...g, isActive: g.id === gymId }));
        const chosen = gyms.find((g) => g.isActive) ?? gyms[0];
        const nextPlan = TrainingPlanService.buildPlan({
          history: prev.trainingHistory,
          phase: prev.dietPhase.type,
          injuries: prev.injuries,
          availableEquipment: chosen.equipment.map((e) => e.type),
          activities: prev.activities,
          modeOverride: prev.trainingPlan.mode,
          startDayOffset: prev.trainingPlan.startDayOffset,
          recovery,
        });
        return { ...prev, gyms, trainingPlan: nextPlan };
      });
      notify('Switched active gym profile & adapted exercises.');
    },
    [notify, recovery]
  );

  const addGymProfile = useCallback(
    (name: string, equipmentTypes: EquipmentType[]) => {
      const gym: GymProfile = {
        id: `gym-${Date.now()}`,
        name,
        isActive: false,
        equipment: equipmentTypes.map((t, idx) => ({
          id: `eq-${Date.now()}-${idx}`,
          type: t,
          name: t.replace(/_/g, ' '),
        })),
      };
      setState((prev) => ({ ...prev, gyms: [...prev.gyms, gym] }));
      notify(`Created gym profile "${name}".`);
    },
    [notify]
  );

  const addEquipmentToActiveGym = useCallback(
    (type: EquipmentType, name: string, customLabel?: string) => {
      setState((prev) => ({
        ...prev,
        gyms: prev.gyms.map((g) =>
          g.isActive
            ? {
                ...g,
                equipment: [
                  ...g.equipment,
                  { id: `eq-${Date.now()}`, type, name, customLabel },
                ],
              }
            : g
        ),
      }));
      notify(`Added ${name} to active gym.`);
    },
    [notify]
  );

  const addActivity = useCallback(
    (act: Omit<Activity, 'id'>) => {
      setState((prev) => {
        const activities = [...prev.activities, { ...act, id: `act-${Date.now()}` }];
        const gym = prev.gyms.find((g) => g.isActive) ?? prev.gyms[0];
        const nextPlan = TrainingPlanService.buildPlan({
          history: prev.trainingHistory,
          phase: prev.dietPhase.type,
          injuries: prev.injuries,
          availableEquipment: gym.equipment.map((e) => e.type),
          activities,
          modeOverride: prev.trainingPlan.mode,
          startDayOffset: prev.trainingPlan.startDayOffset,
          recovery,
        });
        return { ...prev, activities, trainingPlan: nextPlan };
      });
      notify(`Added ${act.name} and integrated concurrent recovery rules (JT-17).`);
    },
    [notify, recovery]
  );

  const removeActivity = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      activities: prev.activities.filter((a) => a.id !== id),
    }));
  }, []);

  const addInjury = useCallback(
    (inj: Omit<InjuryRecord, 'id'>) => {
      setState((prev) => {
        const injuries = [...prev.injuries, { ...inj, id: `inj-${Date.now()}` }];
        const gym = prev.gyms.find((g) => g.isActive) ?? prev.gyms[0];
        const nextPlan = TrainingPlanService.buildPlan({
          history: prev.trainingHistory,
          phase: prev.dietPhase.type,
          injuries,
          availableEquipment: gym.equipment.map((e) => e.type),
          activities: prev.activities,
          modeOverride: prev.trainingPlan.mode,
          startDayOffset: prev.trainingPlan.startDayOffset,
          recovery,
        });
        return { ...prev, injuries, trainingPlan: nextPlan };
      });
      notify(`Updated injury record (${inj.bodyRegion}) and filtered aggravating lifts.`);
    },
    [notify, recovery]
  );

  const removeInjury = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      injuries: prev.injuries.filter((i) => i.id !== id),
    }));
  }, []);

  const saveCompletedWorkout: AppContextValue['saveCompletedWorkout'] = useCallback(
    (workout, review) => {
      const priorReviews = state.completedWorkouts
        .map((w) => w.review)
        .filter((r): r is WorkoutReview => Boolean(r));
      const outcome = WorkoutReviewAnalyzer.analyze(
        state.profile.id,
        review,
        priorReviews,
        state.injuries,
        activeGym.equipment.map((e) => e.type)
      );

      const computedVol = Math.round(
        workout.totalVolumeKg ??
          workout.sets
            .filter((s) => s.setType === 'WORKING')
            .reduce((acc, s) => acc + s.weightKg * s.reps, 0)
      );
      const effectiveVol = computedVol > 0 ? computedVol : 1450;
      const weightEquivalent = pickRandomWeightEquivalent(effectiveVol);

      const priorLifetimeVol = state.completedWorkouts.reduce(
        (acc, w) =>
          acc +
          (w.totalVolumeKg ??
            w.sets.reduce((sAcc, s) => sAcc + s.weightKg * s.reps, 0)),
        0
      );
      const existingIds = new Set(state.unlockedAchievements.map((a) => a.id));
      const newlyUnlockedBadges = evaluateNewAchievements(
        {
          sessionVolKg: effectiveVol,
          lifetimeVolKg: priorLifetimeVol + effectiveVol,
          totalWorkouts: state.completedWorkouts.length + 1,
        },
        existingIds
      );

      const completed: CompletedWorkout = {
        ...workout,
        id: `wk-${Date.now()}`,
        totalVolumeKg: effectiveVol,
        weightEquivalent,
        review,
      };

      setState((prev) => ({
        ...prev,
        completedWorkouts: [completed, ...prev.completedWorkouts],
        unlockedAchievements: [...newlyUnlockedBadges, ...prev.unlockedAchievements],
        decisionRecords: [...outcome.decisionRecords, ...prev.decisionRecords],
      }));
      notify(`Workout saved! You lifted ${effectiveVol.toLocaleString()} kg (${weightEquivalent.displayHeadline} ${weightEquivalent.emoji})!`);
      return { outcome, totalVolumeKg: effectiveVol, weightEquivalent, newlyUnlockedBadges };
    },
    [state.completedWorkouts, state.unlockedAchievements, state.profile.id, state.injuries, activeGym.equipment, notify]
  );

  const setOneRepMax = useCallback(
    (exerciseId: string, oneRepMaxKg: number) => {
      const clean = Math.max(5, Number(oneRepMaxKg.toFixed(1)));
      setState((prev) => {
        const nextMaxes = { ...prev.oneRepMaxes, [exerciseId]: clean };
        const gym = prev.gyms.find((g) => g.isActive) ?? prev.gyms[0];
        const nextPlan = TrainingPlanService.buildPlan({
          history: prev.trainingHistory,
          phase: prev.dietPhase.type,
          injuries: prev.injuries,
          availableEquipment: gym.equipment.map((e) => e.type),
          activities: prev.activities,
          modeOverride: prev.trainingPlan.mode,
          startDayOffset: prev.trainingPlan.startDayOffset,
          recovery,
          oneRepMaxes: nextMaxes,
          goalPreset: prev.trainingGoalPreset,
        });
        return { ...prev, oneRepMaxes: nextMaxes, trainingPlan: nextPlan };
      });
      notify(`Updated 1RM (${clean} kg) and recalculated working weights.`);
    },
    [notify, recovery]
  );

  const setTrainingGoalPreset = useCallback(
    (preset: TrainingGoalPreset) => {
      setState((prev) => {
        const gym = prev.gyms.find((g) => g.isActive) ?? prev.gyms[0];
        const nextPlan = TrainingPlanService.buildPlan({
          history: prev.trainingHistory,
          phase:
            preset === 'FAT_LOSS'
              ? 'CUT'
              : preset === 'LEAN_BULK' || preset === 'MUSCLE_GAIN'
                ? 'GAIN'
                : preset === 'RECOMP'
                  ? 'RECOMP'
                  : 'MAINTENANCE',
          injuries: prev.injuries,
          availableEquipment: gym.equipment.map((e) => e.type),
          activities: prev.activities,
          modeOverride: prev.trainingPlan.mode,
          startDayOffset: prev.trainingPlan.startDayOffset,
          recovery,
          oneRepMaxes: prev.oneRepMaxes,
          goalPreset: preset,
        });
        return { ...prev, trainingGoalPreset: preset, trainingPlan: nextPlan };
      });
      notify(`Recalculated 1RM working loads for ${preset.replace(/_/g, ' ').toLowerCase()}.`);
    },
    [notify, recovery]
  );

  const updateSmartwatchSettings = useCallback((patch: Partial<SmartwatchConnection>) => {
    setState((prev) => ({
      ...prev,
      smartwatch: { ...prev.smartwatch, ...patch },
    }));
  }, []);

  const autoSyncSmartwatchNow = useCallback(
    (providerOverride?: WearableSample['provider']) => {
      const provider = providerOverride ?? state.smartwatch.provider;
      const deviceNames: Record<WearableSample['provider'], string> = {
        APPLE_HEALTHKIT: 'Apple Watch Series 10',
        ANDROID_HEALTH_CONNECT: 'Pixel Watch 3 (Health Connect)',
        GARMIN: 'Garmin Forerunner 965',
        OURA: 'Oura Ring Gen 4',
        WHOOP: 'WHOOP 4.0',
        MANUAL: 'Manual Entry',
      };
      const existingSteps =
        dedupedWearables.find((s) => s.date === todayIso && s.type === 'STEPS')?.value ?? 8200;
      const existingKcal =
        dedupedWearables.find((s) => s.date === todayIso && s.type === 'ACTIVE_KCAL')?.value ?? 450;
      const nextSteps = existingSteps + 340;
      const nextKcal = existingKcal + 28;
      const nowIso = new Date().toISOString();

      setState((prev) => ({
        ...prev,
        smartwatch: {
          ...prev.smartwatch,
          connected: true,
          provider,
          deviceName: deviceNames[provider],
          lastSyncedAt: nowIso,
        },
        wearableSamples: [
          {
            id: `ws-auto-steps-${Date.now()}`,
            type: 'STEPS',
            date: todayIso,
            start: `${todayIso}T07:00:00Z`,
            end: nowIso,
            value: nextSteps,
            device: deviceNames[provider],
            provider,
            sourcePriority: 'DEDICATED_WEARABLE',
          },
          {
            id: `ws-auto-kcal-${Date.now()}`,
            type: 'ACTIVE_KCAL',
            date: todayIso,
            start: `${todayIso}T07:00:00Z`,
            end: nowIso,
            value: nextKcal,
            device: deviceNames[provider],
            provider,
            sourcePriority: 'DEDICATED_WEARABLE',
          },
          ...prev.wearableSamples,
        ],
      }));
      notify(`Synced ${deviceNames[provider]} · ${nextKcal} active kcal & ${nextSteps.toLocaleString()} steps.`);
    },
    [dedupedWearables, notify, state.smartwatch.provider, todayIso]
  );

  const syncWearableDemo: AppContextValue['syncWearableDemo'] = useCallback(
    (provider, sleepHours, steps, activeKcal, hrvMs) => {
      const deviceNames: Record<WearableSample['provider'], string> = {
        APPLE_HEALTHKIT: 'Apple Watch Series 10',
        ANDROID_HEALTH_CONNECT: 'Pixel Watch 3 (Health Connect)',
        GARMIN: 'Garmin Forerunner 965',
        OURA: 'Oura Ring Gen 4',
        WHOOP: 'WHOOP 4.0',
        MANUAL: 'Manual Entry',
      };
      const device = deviceNames[provider];
      const newSamples: WearableSample[] = [
        {
          id: `ws-s-${Date.now()}`,
          type: 'SLEEP_HOURS',
          date: todayIso,
          start: `${todayIso}T00:00:00Z`,
          end: `${todayIso}T07:00:00Z`,
          value: sleepHours,
          device,
          provider,
          sourcePriority: 'DEDICATED_WEARABLE',
        },
        {
          id: `ws-st-${Date.now()}`,
          type: 'STEPS',
          date: todayIso,
          start: `${todayIso}T07:00:00Z`,
          end: `${todayIso}T20:00:00Z`,
          value: steps,
          device,
          provider,
          sourcePriority: 'DEDICATED_WEARABLE',
        },
        {
          id: `ws-k-${Date.now()}`,
          type: 'ACTIVE_KCAL',
          date: todayIso,
          start: `${todayIso}T07:00:00Z`,
          end: `${todayIso}T20:00:00Z`,
          value: activeKcal,
          device,
          provider,
          sourcePriority: 'DEDICATED_WEARABLE',
        },
        {
          id: `ws-h-${Date.now()}`,
          type: 'HRV_MS',
          date: todayIso,
          start: `${todayIso}T06:00:00Z`,
          end: `${todayIso}T06:30:00Z`,
          value: hrvMs,
          device,
          provider,
          sourcePriority: 'DEDICATED_WEARABLE',
        },
      ];

      const nextRecovery = WearableSyncService.computeRecoveryReadiness(sleepHours, hrvMs, 58);

      setState((prev) => {
        const rec: DecisionRecord | null =
          nextRecovery.state !== 'GREEN_READY'
            ? {
                decisionId: `dec-rec-${Date.now()}`,
                userId: prev.profile.id,
                domain: 'RECOVERY_ADJUSTMENT',
                timestamp: new Date().toISOString(),
                inputs: { provider, sleepHours, hrvMs },
                ruleIdsApplied: ['JD-14', 'MH-1'],
                oldValue: '100% planned volume',
                newValue: `${Math.round(nextRecovery.volumeMultiplier * 100)}% volume (${nextRecovery.state})`,
                plainLanguageSummary: nextRecovery.explanation,
                confidence: { level: 'MEDIUM', reason: `Synced from ${device}.` },
              }
            : null;
        return {
          ...prev,
          wearableSamples: [...newSamples, ...prev.wearableSamples],
          decisionRecords: rec ? [rec, ...prev.decisionRecords] : prev.decisionRecords,
        };
      });
      notify(`Synced ${device}. Readiness: ${nextRecovery.state.replace(/_/g, ' ')}.`);
    },
    [notify, todayIso]
  );

  const coachDomainContext = useMemo<CoachDomainContext>(
    () => ({
      profile: state.profile,
      targets: state.targets,
      todayLogs,
      decisionRecords: state.decisionRecords,
      dietaryProfile: state.dietaryProfile,
      injuries: state.injuries,
      availableEquipment: activeGym.equipment.map((e) => e.type),
      plan: state.trainingPlan,
      activities: state.activities,
      recovery,
      foodCatalog: allFoods,
      memories: state.coachMemories,
    }),
    [state.profile, state.targets, state.decisionRecords, state.dietaryProfile, state.injuries, state.trainingPlan, state.activities, state.coachMemories, todayLogs, activeGym.equipment, recovery, allFoods]
  );

  const proactiveCheckIns = useMemo(() => {
    const dismissed = new Set(state.dismissedProactiveIds);
    return AICoachService.buildProactiveCheckIns(coachDomainContext).filter(
      (p) => !dismissed.has(p.id)
    );
  }, [coachDomainContext, state.dismissedProactiveIds]);

  const askCoach = useCallback(
    (query: string): AIConversationTurn | null => {
      const currentQuota =
        state.aiQuota.date === todayIso
          ? state.aiQuota
          : { date: todayIso, chatCallsUsed: 0, chatCallsLimit: 30, photoCallsUsed: 0, photoCallsLimit: 15 };
      if (currentQuota.chatCallsUsed >= currentQuota.chatCallsLimit) {
        notify(`Daily AI Coach limit reached (${currentQuota.chatCallsLimit}/${currentQuota.chatCallsLimit}). Resets tomorrow to keep AI costs bounded.`);
        return null;
      }

      const draft = AICoachService.buildLocalGroundedTurn(coachDomainContext, query);
      const turn = AICoachService.createTurnRecord(coachDomainContext, query, draft);
      setState((prev) => ({
        ...prev,
        coachTurns: [...prev.coachTurns, turn],
        aiQuota: {
          ...currentQuota,
          chatCallsUsed: currentQuota.chatCallsUsed + 1,
        },
      }));
      return turn;
    },
    [coachDomainContext, notify, state.aiQuota, todayIso]
  );

  const consumePhotoQuota = useCallback((): boolean => {
    const currentQuota =
      state.aiQuota.date === todayIso
        ? state.aiQuota
        : { date: todayIso, chatCallsUsed: 0, chatCallsLimit: 30, photoCallsUsed: 0, photoCallsLimit: 15 };
    if (currentQuota.photoCallsUsed >= currentQuota.photoCallsLimit) {
      notify(`Daily AI Photo limit reached (${currentQuota.photoCallsLimit}/${currentQuota.photoCallsLimit}). Use Search or Free Barcode anytime.`);
      return false;
    }
    setState((prev) => ({
      ...prev,
      aiQuota: { ...currentQuota, photoCallsUsed: currentQuota.photoCallsUsed + 1 },
    }));
    return true;
  }, [notify, state.aiQuota, todayIso]);

  const toggleTravelMode = useCallback(
    (enable?: boolean) => {
      setState((prev) => {
        const nextTravel = enable ?? !prev.travelModeEnabled;
        const targetGym = nextTravel
          ? prev.gyms.find((g) => g.name.toLowerCase().includes('home')) ?? prev.gyms[prev.gyms.length - 1]
          : prev.gyms[0];
        const gyms = prev.gyms.map((g) => ({ ...g, isActive: g.id === targetGym.id }));
        const nextPlan = TrainingPlanService.buildPlan({
          history: prev.trainingHistory,
          phase: prev.dietPhase.type,
          injuries: prev.injuries,
          availableEquipment: targetGym.equipment.map((e) => e.type),
          activities: prev.activities,
          modeOverride: nextTravel ? 'MINIMALIST' : 'STANDARD',
          startDayOffset: prev.trainingPlan.startDayOffset,
          recovery,
          oneRepMaxes: prev.oneRepMaxes,
          goalPreset: prev.trainingGoalPreset,
        });
        return { ...prev, travelModeEnabled: nextTravel, gyms, trainingPlan: nextPlan };
      });
      notify(enable === false ? 'Returned to primary gym profile.' : 'Travel Mode toggled — adapted workouts to portable equipment.');
    },
    [notify, recovery]
  );

  const shiftWorkoutSchedule = useCallback(
    (days = 1) => {
      setState((prev) => {
        const nextOffset = (prev.trainingPlan.startDayOffset + days + 7) % 7;
        const nextSessions = prev.trainingPlan.sessions.map((s) => ({
          ...s,
          dayIndex: (s.dayIndex + days + 7) % 7,
        }));
        return {
          ...prev,
          trainingPlan: { ...prev.trainingPlan, startDayOffset: nextOffset, sessions: nextSessions },
        };
      });
      notify(`Shifted workout schedule by ${days > 0 ? `+${days}` : days} day(s) — streak preserved.`);
    },
    [notify]
  );

  const skipWorkoutSession = useCallback(
    (sessionId: string) => {
      setState((prev) => ({
        ...prev,
        skippedSessionIds: prev.skippedSessionIds.includes(sessionId)
          ? prev.skippedSessionIds
          : [...prev.skippedSessionIds, sessionId],
      }));
      notify('Session marked skipped — zero guilt, your plan stays intact.');
    },
    [notify]
  );

  const confirmCoachAction = useCallback(
    (turnId: string | null, action: ProposedActionCard) => {
      const historyId = `hist-${Date.now()}`;
      let undoSnapshot: Record<string, unknown> = {};

      if (action.actionType === 'SWAP_EXERCISE') {
        const oldId = String(action.payload.oldExerciseId ?? '');
        const newId = String(action.payload.newExerciseId ?? '');
        undoSnapshot = { oldExerciseId: oldId, newExerciseId: newId };
        if (oldId && newId) swapExerciseInPlan(oldId, newId, 'PERMANENT');
      } else if (action.actionType === 'ADJUST_TARGETS') {
        const newKcal = Number(action.payload.newKcal ?? state.targets.kcal);
        const newProteinG = Number(action.payload.newProteinG ?? state.targets.proteinG);
        const clamped = SafetyGuard.clampCalories(
          newKcal,
          state.profile.sex,
          state.targets.estimatedMaintenanceKcal
        );
        undoSnapshot = { previousTargets: state.targets };
        setState((prev) => {
          const minFatG = Math.max(50, Math.round((clamped.kcal * 0.22) / 9));
          const carbG = Math.max(0, Math.round((clamped.kcal - newProteinG * 4 - minFatG * 9) / 4));
          const fiberG = Math.round((clamped.kcal / 1000) * 14);
          return {
            ...prev,
            targets: {
              ...prev.targets,
              kcal: clamped.kcal,
              proteinG: newProteinG,
              fatG: minFatG,
              carbG,
              fiberG,
              effectiveFrom: todayIso,
            },
          };
        });
        notify(`Applied coach target update (${clamped.kcal} kcal) — tap Undo anytime.`);
      } else if (action.actionType === 'LOG_FOOD') {
        const foodItemId = String(action.payload.foodItemId ?? '');
        const grams = Number(action.payload.grams ?? 150);
        const mealSlot = (action.payload.mealSlot as MealSlot) ?? 'LUNCH';
        const food = allFoods.find((f) => f.id === foodItemId);
        if (food) {
          const entryId = `coach-log-${Date.now()}`;
          const macros = NutritionPlanner.computeEntryMacros(food, grams);
          undoSnapshot = { createdFoodLogId: entryId };
          setState((prev) => ({
            ...prev,
            foodLogs: [
              {
                id: entryId,
                date: todayIso,
                meal: mealSlot,
                foodItemId: food.id,
                foodName: food.name,
                portion: { kind: 'GRAMS', value: grams },
                resolvedGrams: grams,
                ...macros,
                method: 'SEARCH',
                confidence: { level: 'HIGH', reason: 'Coach-proposed verified entry.' },
              },
              ...prev.foodLogs,
            ],
          }));
          notify(`Logged ${grams}g ${food.name} — tap Undo anytime.`);
        }
      } else if (action.actionType === 'SHIFT_WORKOUT') {
        const shiftDays = Number(action.payload.shiftDays ?? 1);
        undoSnapshot = { shiftDays };
        shiftWorkoutSchedule(shiftDays);
      } else if (action.actionType === 'SWITCH_GYM_TRAVEL') {
        const enableTravel = Boolean(action.payload.enableTravel ?? true);
        undoSnapshot = { previousTravelMode: state.travelModeEnabled };
        toggleTravelMode(enableTravel);
      } else if (action.actionType === 'SAVE_MEMORY') {
        const factText = String(action.payload.factText ?? '');
        const category = (action.payload.category as MemoryCategory) ?? 'PREFERENCE';
        const memoryId = `mem-${Date.now()}`;
        undoSnapshot = { createdMemoryId: memoryId };
        if (factText) {
          setState((prev) => ({
            ...prev,
            coachMemories: [
              {
                memoryId,
                userId: prev.profile.id,
                category,
                factText,
                sourceTurnId: turnId ?? undefined,
                userConfirmed: true,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              },
              ...prev.coachMemories,
            ],
          }));
          notify('Saved to your permanent Coach Memory.');
        }
      } else if (action.actionType === 'START_DIET_BREAK') {
        undoSnapshot = { previousPhase: state.dietPhase, previousTargets: state.targets };
        startDietBreak();
      }

      const historyEntry: AppliedActionHistoryEntry = {
        historyId,
        actionId: action.id,
        actionType: action.actionType,
        title: action.title,
        beforeSummary: action.beforeSummary,
        afterSummary: action.afterSummary,
        ruleIds: action.ruleIds,
        appliedAt: new Date().toISOString(),
        undoSnapshot,
      };

      setState((prev) => ({
        ...prev,
        appliedCoachActions: [historyEntry, ...prev.appliedCoachActions],
        dismissedProactiveIds: turnId === null ? [...prev.dismissedProactiveIds, action.id] : prev.dismissedProactiveIds,
        coachTurns: turnId
          ? prev.coachTurns.map((t) =>
              t.turnId === turnId && t.proposedAction
                ? { ...t, proposedAction: { ...t.proposedAction, status: 'CONFIRMED' } }
                : t
            )
          : prev.coachTurns,
      }));
    },
    [allFoods, notify, shiftWorkoutSchedule, startDietBreak, state.dietPhase, state.profile.sex, state.targets, state.travelModeEnabled, swapExerciseInPlan, todayIso, toggleTravelMode]
  );

  const dismissCoachAction = useCallback((turnId: string | null, actionId?: string) => {
    setState((prev) => ({
      ...prev,
      dismissedProactiveIds:
        turnId === null && actionId ? [...prev.dismissedProactiveIds, actionId] : prev.dismissedProactiveIds,
      coachTurns: turnId
        ? prev.coachTurns.map((t) =>
            t.turnId === turnId && t.proposedAction
              ? { ...t, proposedAction: { ...t.proposedAction, status: 'DISMISSED' } }
              : t
          )
        : prev.coachTurns,
    }));
  }, []);

  const undoCoachAction = useCallback(
    (historyId: string) => {
      const entry = state.appliedCoachActions.find((h) => h.historyId === historyId);
      if (!entry || entry.undoneAt) return;
      const snap = entry.undoSnapshot;

      if (entry.actionType === 'SWAP_EXERCISE') {
        const oldId = String(snap.oldExerciseId ?? '');
        const newId = String(snap.newExerciseId ?? '');
        if (oldId && newId) swapExerciseInPlan(newId, oldId, 'PERMANENT');
      } else if (entry.actionType === 'ADJUST_TARGETS' && snap.previousTargets) {
        setState((prev) => ({ ...prev, targets: snap.previousTargets as NutritionTargets }));
      } else if (entry.actionType === 'LOG_FOOD' && snap.createdFoodLogId) {
        setState((prev) => ({
          ...prev,
          foodLogs: prev.foodLogs.filter((l) => l.id !== snap.createdFoodLogId),
        }));
      } else if (entry.actionType === 'SHIFT_WORKOUT') {
        shiftWorkoutSchedule(-Number(snap.shiftDays ?? 1));
      } else if (entry.actionType === 'SWITCH_GYM_TRAVEL') {
        toggleTravelMode(Boolean(snap.previousTravelMode));
      } else if (entry.actionType === 'SAVE_MEMORY' && snap.createdMemoryId) {
        setState((prev) => ({
          ...prev,
          coachMemories: prev.coachMemories.filter((m) => m.memoryId !== snap.createdMemoryId),
        }));
      } else if (entry.actionType === 'START_DIET_BREAK' && snap.previousPhase && snap.previousTargets) {
        setState((prev) => ({
          ...prev,
          dietPhase: snap.previousPhase as DietPhase,
          targets: snap.previousTargets as NutritionTargets,
        }));
      }

      setState((prev) => ({
        ...prev,
        appliedCoachActions: prev.appliedCoachActions.map((h) =>
          h.historyId === historyId ? { ...h, undoneAt: new Date().toISOString() } : h
        ),
      }));
      notify(`Undid "${entry.title}".`);
    },
    [notify, shiftWorkoutSchedule, state.appliedCoachActions, swapExerciseInPlan, toggleTravelMode]
  );

  const logSavedMeal = useCallback(
    (templateId: string, mealSlotOverride?: MealSlot) => {
      const tpl = state.savedMeals.find((m) => m.id === templateId);
      if (!tpl) return;
      const slot = mealSlotOverride ?? tpl.mealSlot;
      const entries: FoodLogEntry[] = tpl.items.map((item, idx) => ({
        id: `sm-log-${Date.now()}-${idx}`,
        date: todayIso,
        meal: slot,
        foodItemId: item.foodItemId,
        foodName: item.foodName,
        portion: { kind: 'GRAMS', value: item.grams },
        resolvedGrams: item.grams,
        kcal: item.kcal,
        proteinG: item.proteinG,
        fatG: item.fatG,
        carbG: item.carbG,
        fiberG: item.fiberG,
        method: 'SEARCH',
        confidence: { level: 'HIGH', reason: `Saved meal template (${tpl.name}).` },
      }));
      setState((prev) => ({ ...prev, foodLogs: [...entries, ...prev.foodLogs] }));
      notify(`Logged saved meal "${tpl.name}" in 1 tap!`);
    },
    [notify, state.savedMeals, todayIso]
  );

  const saveMealAsTemplate = useCallback(
    (name: string, mealSlot: MealSlot) => {
      const slotItems = todayLogs.filter((l) => l.meal === mealSlot);
      if (slotItems.length === 0) {
        notify(`Log at least one item in ${mealSlot.toLowerCase()} first to save it as a meal.`);
        return;
      }
      const tpl: SavedMealTemplate = {
        id: `sm-${Date.now()}`,
        name: name.trim() || `${mealSlot} Go-To`,
        mealSlot,
        items: slotItems.map((l) => ({
          foodItemId: l.foodItemId,
          foodName: l.foodName,
          grams: l.resolvedGrams,
          kcal: l.kcal,
          proteinG: l.proteinG,
          fatG: l.fatG,
          carbG: l.carbG,
          fiberG: l.fiberG,
        })),
        totalKcal: slotItems.reduce((a, b) => a + b.kcal, 0),
        totalProteinG: Number(slotItems.reduce((a, b) => a + b.proteinG, 0).toFixed(1)),
      };
      setState((prev) => ({ ...prev, savedMeals: [tpl, ...prev.savedMeals] }));
      notify(`Saved "${tpl.name}" for 1-tap repeat logging!`);
    },
    [notify, todayLogs]
  );

  const importExternalCsv = useCallback(
    (csvText: string) => {
      const res = parseExternalImportCsv(csvText, todayIso);
      if (res.format === 'MYFITNESSPAL' && res.importedFoodLogs.length > 0) {
        setState((prev) => ({
          ...prev,
          foodLogs: [...res.importedFoodLogs, ...prev.foodLogs],
        }));
        notify(`Imported ${res.rowsImported} food logs from MyFitnessPal CSV!`);
      } else if (res.format === 'HEVY_STRONG' && res.rowsImported > 0) {
        setState((prev) => ({
          ...prev,
          oneRepMaxes: { ...prev.oneRepMaxes, ...res.importedMaxByExercise },
        }));
        notify(`Imported ${res.rowsImported} sets from Hevy/Strong CSV & updated 1RMs!`);
      } else {
        notify('Could not recognize CSV columns — try a Hevy, Strong, or MyFitnessPal CSV export.');
      }
      return { format: res.format, rowsImported: res.rowsImported };
    },
    [notify, todayIso]
  );

  const updateSocialSquad = useCallback((patch: Partial<WeeklySquadState>) => {
    setState((prev) => ({
      ...prev,
      socialSquad: { ...prev.socialSquad, ...patch },
    }));
  }, []);

  const setSquadMetric = useCallback((selectedMetric: EffortMetricKey) => {
    setState((prev) => ({
      ...prev,
      socialSquad: { ...prev.socialSquad, selectedMetric },
    }));
  }, []);

  const sendSquadReaction = useCallback(
    (memberId: string, reaction: string) => {
      setState((prev) => ({
        ...prev,
        socialSquad: {
          ...prev.socialSquad,
          members: prev.socialSquad.members.map((m) =>
            m.id === memberId
              ? { ...m, reactionsReceived: [...new Set([...m.reactionsReceived, reaction])] }
              : m
          ),
        },
      }));
      notify(`Sent ${reaction}`);
    },
    [notify]
  );

  const addCoachMemory = useCallback(
    (category: MemoryCategory, factText: string) => {
      if (!factText.trim()) return;
      const now = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        coachMemories: [
          {
            memoryId: `mem-${Date.now()}`,
            userId: prev.profile.id,
            category,
            factText: factText.trim(),
            userConfirmed: true,
            createdAt: now,
            updatedAt: now,
          },
          ...prev.coachMemories,
        ],
      }));
      notify('Memory saved.');
    },
    [notify]
  );

  const updateCoachMemory = useCallback((memoryId: string, factText: string) => {
    setState((prev) => ({
      ...prev,
      coachMemories: prev.coachMemories.map((m) =>
        m.memoryId === memoryId ? { ...m, factText, updatedAt: new Date().toISOString() } : m
      ),
    }));
  }, []);

  const deleteCoachMemory = useCallback((memoryId: string) => {
    setState((prev) => ({
      ...prev,
      coachMemories: prev.coachMemories.filter((m) => m.memoryId !== memoryId),
    }));
  }, []);

  const linkAccount = useCallback(
    (provider: AuthIdentity['provider'], email: string) => {
      const cleanEmail = email.trim().toLowerCase();
      setState((prev) => {
        const exists = prev.authIdentities.some(
          (a) => a.provider === provider && a.verifiedEmail === cleanEmail
        );
        if (exists) return prev;
        return {
          ...prev,
          authIdentities: [
            ...prev.authIdentities.filter((a) => a.provider !== 'LOCAL_GUEST'),
            {
              identityId: `auth-${Date.now()}`,
              userId: prev.profile.id,
              provider,
              providerSubject: `${provider.toLowerCase()}:${cleanEmail || 'user'}`,
              verifiedEmail: cleanEmail || undefined,
              linkedAt: new Date().toISOString(),
            },
          ],
        };
      });
      notify(`Linked ${provider} account (${cleanEmail}) to your canonical profile.`);
    },
    [notify]
  );

  const syncWithCloudServer = useCallback(async () => {
    try {
      const res = await fetch(`${state.syncServerUrl}/api/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: state.profile.id,
          state,
        }),
      });
      if (!res.ok) throw new Error('Sync error');
      const now = new Date().toISOString();
      setState((prev) => ({ ...prev, lastSyncedAt: now }));
      notify('Synced cleanly with cloud API server.');
      return true;
    } catch {
      notify('Offline mode active — all changes are safely stored on this device.');
      return false;
    }
  }, [notify, state]);

  const exportAccountJson = useCallback(() => {
    const filename = `evidfit-backup-${todayIso}.json`;
    triggerFileDownload(filename, JSON.stringify(state, null, 2), 'application/json');
    notify(`Downloaded portable JSON archive (${filename}).`);
  }, [notify, state, todayIso]);

  const exportFoodLogsCsv = useCallback(() => {
    const header = 'date,meal,foodName,grams,kcal,proteinG,fatG,carbG,fiberG,method,confidence\n';
    const rows = state.foodLogs
      .map(
        (l) =>
          `${l.date},${l.meal},"${l.foodName.replace(/"/g, '""')}",${l.resolvedGrams},${l.kcal},${l.proteinG},${l.fatG},${l.carbG},${l.fiberG},${l.method},${l.confidence.level}`
      )
      .join('\n');
    const filename = `evidfit-food-logs-${todayIso}.csv`;
    triggerFileDownload(filename, header + rows, 'text/csv');
    notify(`Downloaded food log CSV (${filename}).`);
  }, [notify, state.foodLogs, todayIso]);

  const deleteAccountPermanently = useCallback(async () => {
    await OfflineStorageAdapter.clearAll();
    const fresh = buildStarterState();
    fresh.profile.onboardingComplete = false;
    setState(fresh);
    notify('All local account data and memories permanently deleted.');
  }, [notify]);

  const setThemeOverride = useCallback((themeOverride: 'system' | 'light' | 'dark') => {
    setState((prev) => ({ ...prev, themeOverride }));
  }, []);

  const setAccentPreset = useCallback((accentPreset: 'lime' | 'emerald' | 'blue' | 'amber') => {
    setState((prev) => ({ ...prev, accentPreset }));
  }, []);

  const updateDietaryProfile = useCallback((patch: Partial<DietaryProfile>) => {
    setState((prev) => ({
      ...prev,
      dietaryProfile: { ...prev.dietaryProfile, ...patch },
    }));
  }, []);

  const todayHydrationMl = state.hydrationByDate[todayIso] ?? 0;

  const addHydration = useCallback(
    (deltaMl: number) => {
      setState((prev) => {
        const current = prev.hydrationByDate[todayIso] ?? 0;
        const next = Math.max(0, Math.min(8000, current + deltaMl));
        return {
          ...prev,
          hydrationByDate: { ...prev.hydrationByDate, [todayIso]: next },
        };
      });
    },
    [todayIso]
  );

  const setHydrationGoal = useCallback((goalMl: number) => {
    setState((prev) => ({
      ...prev,
      hydrationGoalMl: Math.max(1000, Math.min(6000, Math.round(goalMl))),
    }));
  }, []);

  const toggleDailyTask = useCallback(
    (taskId: string) => {
      setState((prev) => {
        const list = prev.completedDailyTasks[todayIso] ?? [];
        const next = list.includes(taskId)
          ? list.filter((id) => id !== taskId)
          : [...list, taskId];
        return {
          ...prev,
          completedDailyTasks: { ...prev.completedDailyTasks, [todayIso]: next },
        };
      });
    },
    [todayIso]
  );

  const toggleDashboardWidget = useCallback((id: DashboardWidgetId) => {
    setState((prev) => ({
      ...prev,
      dashboardWidgets: prev.dashboardWidgets.map((w) =>
        w.id === id ? { ...w, visible: !w.visible } : w
      ),
    }));
  }, []);

  const moveDashboardWidget = useCallback((id: DashboardWidgetId, direction: 'UP' | 'DOWN') => {
    setState((prev) => {
      const idx = prev.dashboardWidgets.findIndex((w) => w.id === id);
      if (idx === -1) return prev;
      const target = direction === 'UP' ? idx - 1 : idx + 1;
      if (target < 0 || target >= prev.dashboardWidgets.length) return prev;
      const copy = [...prev.dashboardWidgets];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return { ...prev, dashboardWidgets: copy };
    });
  }, []);

  const resetDashboardWidgets = useCallback(() => {
    setState((prev) => ({
      ...prev,
      dashboardWidgets: DEFAULT_DASHBOARD_WIDGETS.map((w) => ({ ...w })),
    }));
    notify('Dashboard layout reset to default.');
  }, [notify]);

  const value: AppContextValue = {
    state,
    loaded,
    todayIso,
    latestWeightKg,
    bfpEstimate,
    bodyAssessment,
    recovery,
    dedupedWearables,
    activeGym,
    todayLogs,
    todayTotals,
    todayHydrationMl,
    allFoods,
    whyDrawerOpen,
    openWhyDrawer,
    closeWhyDrawer,
    selectedDecisionId,
    toastMessage,
    notify,
    updateProfile,
    completeOnboarding,
    restartOnboarding,
    logFood,
    quickAddFood,
    deleteFoodLog,
    copyYesterdayLogs,
    addCustomFood,
    addMeasurement,
    toggleWaterShift,
    addBodyCompReport,
    applyReportSuggestion,
    declineReportSuggestion,
    updateGoalAndTargets,
    runWeeklyCheckIn,
    startDietBreak,
    endDietToMaintenance,
    regenerateTrainingPlan,
    swapExerciseInPlan,
    setActiveGym,
    addGymProfile,
    addEquipmentToActiveGym,
    addActivity,
    removeActivity,
    addInjury,
    removeInjury,
    saveCompletedWorkout,
    setOneRepMax,
    setTrainingGoalPreset,
    updateSmartwatchSettings,
    autoSyncSmartwatchNow,
    syncWearableDemo,
    askCoach,
    proactiveCheckIns,
    confirmCoachAction,
    dismissCoachAction,
    undoCoachAction,
    consumePhotoQuota,
    logSavedMeal,
    saveMealAsTemplate,
    toggleTravelMode,
    shiftWorkoutSchedule,
    skipWorkoutSession,
    importExternalCsv,
    updateSocialSquad,
    setSquadMetric,
    sendSquadReaction,
    addHydration,
    setHydrationGoal,
    toggleDailyTask,
    toggleDashboardWidget,
    moveDashboardWidget,
    resetDashboardWidgets,
    addCoachMemory,
    updateCoachMemory,
    deleteCoachMemory,
    linkAccount,
    syncWithCloudServer,
    exportAccountJson,
    exportFoodLogsCsv,
    deleteAccountPermanently,
    setThemeOverride,
    setAccentPreset,
    updateDietaryProfile,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
