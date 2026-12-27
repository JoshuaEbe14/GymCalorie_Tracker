// Core Domain Entities — Pure TypeScript types (Section 3 of fitness_app_architecture.md)

export type Sex = 'MALE' | 'FEMALE';
export type BmiBandSet = 'STANDARD' | 'ASIAN';
export type Units = 'METRIC' | 'IMPERIAL';
export type TonePreference = 'PLAYFUL' | 'NEUTRAL' | 'MINIMAL';
export type ConfidenceLevel = 'HIGH' | 'MEDIUM' | 'LOW';

export interface Confidence {
  level: ConfidenceLevel;
  reason: string;
}

export interface Citation {
  ruleId: string;
  shortText: string;
  url: string;
  sourceType: 'NIPPARD_WRITTEN' | 'NIPPARD_VIDEO_SUMMARY' | 'PEER_REVIEWED' | 'CLINICAL_GUIDELINE';
  lastVerified: string;
}

export interface GamificationSettings {
  streaksEnabled: boolean;
  streakFreezesAvailable: number;
  currentStreakDays: number;
  lastLoggedDate?: string;
}

export interface NotificationSettings {
  enabled: boolean;
  maxPerDay: number;
  quietHoursStart: string; // "22:00"
  quietHoursEnd: string;   // "07:00"
  categories: {
    mealReminders: boolean;
    proteinGap: boolean;
    postWorkoutReview: boolean;
    recoveryAdjustments: boolean;
    dietBreaks: boolean;
  };
}

export interface UserProfile {
  id: string;
  pseudonymousAiId: string;
  displayName: string;
  sex: Sex;
  birthDate: string; // YYYY-MM-DD
  heightCm: number;
  bmiBandSet: BmiBandSet;
  units: Units;
  tonePreference: TonePreference;
  saferModeEnabled: boolean;
  aiCoachOptIn: boolean;
  aiMemoryEnabled: boolean;
  onboardingComplete: boolean;
  injuryScreenComplete: boolean;
  safetyFlags: SafetyFlags;
  gamificationSettings: GamificationSettings;
  notificationSettings: NotificationSettings;
}

export interface SafetyFlags {
  isUnder18: boolean;
  pregnantOrPostpartum: boolean;
  parqFlagged: boolean;
  edHistoryFlagged: boolean;
  medicalClearanceRequired: boolean;
  reasons: string[];
}

export type MeasurementSource = 'MANUAL' | 'SCALE' | 'REPORT' | 'WEARABLE';

export interface BodyMeasurement {
  id: string;
  date: string; // YYYY-MM-DD
  weightKg: number;
  waistCm?: number;
  neckCm?: number;
  hipCm?: number;
  bodyFatPct?: number;
  source: MeasurementSource;
  ignoreWaterShift?: boolean;
}

export interface BodyCompReport {
  id: string;
  date: string;
  device: 'DEXA' | 'INBODY' | 'BIOIMPEDANCE_SCALE' | 'OTHER';
  weightKg: number;
  bodyFatPct: number;
  bodyFatMassKg?: number;
  skeletalMuscleKg: number;
  inBodyScore?: number;
  visceralFatLevel?: number;
  visceralFatAreaCm2?: number;
  ecwRatio?: number;
  bmrKcal?: number;
  waistHipRatio?: number;
  smi?: number;
  boneMineralKg?: number;
  segmental?: {
    leftArmKg?: number;
    rightArmKg?: number;
    trunkKg?: number;
    leftLegKg?: number;
    rightLegKg?: number;
    leftArmPct?: number;
    rightArmPct?: number;
    trunkPct?: number;
    leftLegPct?: number;
    rightLegPct?: number;
  };
  rawImageRef?: string;
  fileName?: string;
  confirmedByUser: boolean;
}

export type SuggestionDecision = 'PENDING' | 'AGREED' | 'CUSTOMIZED' | 'DECLINED';

export interface ReportPlanSuggestion {
  id: string;
  reportId?: string;
  createdAt: string;
  headline: string;
  muscleFatShape: 'D_ATHLETIC' | 'I_BALANCED' | 'C_HIGHER_FAT';
  findings: string[];
  actionItems: string[];
  recommendedGoalType: GoalType;
  recommendedTrainingPreset: 'MUSCLE_GAIN' | 'LEAN_BULK' | 'FAT_LOSS' | 'RECOMP' | 'STRENGTH' | 'MAINTAIN';
  recommendedKcal: number;
  recommendedProteinG: number;
  recommendedDaysPerWeek: number;
  priorityMuscles: MuscleGroup[];
  status: SuggestionDecision;
  ruleIds: string[];
}

export type BodyTypePhenotype =
  | 'UNDERWEIGHT'
  | 'LEAN_ATHLETIC'
  | 'AVERAGE'
  | 'SKINNY_FAT'
  | 'MUSCULAR_HIGH_BMI'
  | 'OVERWEIGHT'
  | 'OBESE';

export type BmiBand =
  | 'UNDERWEIGHT'
  | 'NORMAL'
  | 'OVERWEIGHT'
  | 'OBESE_CLASS_1'
  | 'OBESE_CLASS_2'
  | 'OBESE_CLASS_3';

export type BodyFatMethod = 'DEXA' | 'NAVY_TAPE' | 'BIOIMPEDANCE' | 'DEURENBERG_BMI';
export type BodyFatBand = 'ESSENTIAL' | 'ATHLETES' | 'FITNESS' | 'AVERAGE' | 'OBESE';

export interface BFPEstimate {
  pct: number;
  marginPct: number;
  method: BodyFatMethod;
  confidence: Confidence;
  band: BodyFatBand;
}

export interface WHtRResult {
  ratio: number;
  tier: 'UNDER' | 'HEALTHY' | 'INCREASED_CENTRAL_ADIPOSITY' | 'HIGH_RISK';
  waistCutoffExceeded: boolean;
  citationIds: string[];
}

export interface BodyTypeAssessment {
  selfReported?: BodyTypePhenotype;
  computed: BodyTypePhenotype;
  bmi: number;
  bmiBand: BmiBand;
  whtr?: WHtRResult;
  bodyFatPct: number;
  bfMethod: BodyFatMethod;
  confidence: Confidence;
  explanation: string;
  citations: Citation[];
}

export type GoalType = 'FAT_LOSS' | 'MUSCLE_GAIN' | 'RECOMP' | 'MAINTAIN';

export interface Goal {
  type: GoalType;
  targetBodyFatPct?: number;
  targetWeightKg?: number;
  weeklyRatePct: number; // negative for loss, positive for gain, 0 for maintain
  startDate: string;
  explicitLowBfRationale?: string;
}

export type DietPhaseType = 'CUT' | 'GAIN' | 'RECOMP' | 'MAINTENANCE' | 'DIET_BREAK';

export interface DietPhase {
  type: DietPhaseType;
  startDate: string;
  plannedEndDate?: string;
  weeksInPhase: number;
}

export interface NutritionTargets {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbG: number;
  fiberG: number;
  estimatedMaintenanceKcal: number;
  method: 'FORMULA' | 'ADAPTIVE_TDEE';
  effectiveFrom: string;
  citations: Citation[];
  safetyNotes: string[];
}

export type DecisionDomain =
  | 'NUTRITION_CHECKIN'
  | 'PHASE_CHANGE'
  | 'RECOVERY_ADJUSTMENT'
  | 'EXERCISE_SWAP'
  | 'DELOAD'
  | 'SAFETY_GUARD'
  | 'BODY_COMP_ANALYSIS';

export interface DecisionRecord {
  decisionId: string;
  userId: string;
  domain: DecisionDomain;
  timestamp: string;
  inputs: Record<string, unknown>;
  ruleIdsApplied: string[];
  oldValue: string;
  newValue: string;
  plainLanguageSummary: string;
  confidence: Confidence;
}

export type DietaryPattern = 'OMNIVORE' | 'VEGETARIAN' | 'VEGAN' | 'HALAL' | 'KOSHER' | 'PESCATARIAN';

export interface DietaryProfile {
  pattern: DietaryPattern;
  allergies: string[];
  dislikes: string[];
  looseTrackingPreferred: boolean;
}

export type VerificationBadge = 'LAB_VERIFIED' | 'LABEL_SCANNED' | 'COMMUNITY';

export interface MacroPer100g {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbG: number;
  fiberG: number;
}

export interface ServingSize {
  label: string;
  grams: number;
}

export interface FoodItem {
  id: string;
  name: string;
  brand?: string;
  barcode?: string;
  per100g: MacroPer100g;
  servingSizes: ServingSize[];
  source: 'USDA_FDC' | 'LABEL_OCR' | 'OPEN_FOOD_FACTS' | 'BATCH_RECIPE' | 'USER_CUSTOM';
  verificationBadge: VerificationBadge;
  dietaryTags?: DietaryPattern[];
}

export type PortionKind = 'GRAMS' | 'SERVINGS' | 'FRACTION' | 'PERCENT';

export interface Portion {
  kind: PortionKind;
  value: number; // e.g., 150 grams, 1.5 servings, 0.333 fraction (1/3), 40 percent
  servingLabel?: string;
  packageGrams?: number;
}

export type MealSlot = 'BREAKFAST' | 'LUNCH' | 'DINNER' | 'SNACK';
export type LogMethod = 'BARCODE' | 'PHOTO' | 'SEARCH' | 'MANUAL' | 'QUICK_ADD';

export interface FoodLogEntry {
  id: string;
  date: string; // YYYY-MM-DD
  meal: MealSlot;
  foodItemId: string;
  foodName: string;
  portion: Portion;
  resolvedGrams: number;
  kcal: number;
  proteinG: number;
  fatG: number;
  carbG: number;
  fiberG: number;
  method: LogMethod;
  confidence: Confidence;
  photoRef?: string;
}

export interface PhotoIngredientGuess {
  id: string;
  name: string;
  estimatedGrams: number;
  kcalPer100g: number;
  proteinPer100g: number;
  fatPer100g: number;
  carbPer100g: number;
  fiberPer100g: number;
  included: boolean;
}

export interface PhotoEstimate {
  id: string;
  mealTitle: string;
  ingredients: PhotoIngredientGuess[];
  kcalRange: [number, number];
  confidence: Confidence;
  oilSauceAdded: boolean;
  oilTablespoons: number;
  disclaimer: string;
}

export type MuscleGroup =
  | 'CHEST'
  | 'BACK'
  | 'FRONT_DELTS'
  | 'SIDE_DELTS'
  | 'REAR_DELTS'
  | 'BICEPS'
  | 'TRICEPS'
  | 'QUADS'
  | 'HAMSTRINGS'
  | 'GLUTES'
  | 'CALVES'
  | 'ABS';

export interface Activity {
  id: string;
  name: string;
  category: 'ENDURANCE' | 'TEAM_SPORT' | 'COMBAT' | 'SWIMMING' | 'CYCLING' | 'OTHER';
  typicalSessionsPerWeek: number;
  typicalMinutes: number;
  impactLevel: 'LOW' | 'MODERATE' | 'HIGH';
  musclesTaxed: MuscleGroup[];
}

export type BodyRegion =
  | 'SHOULDER'
  | 'LOWER_BACK'
  | 'KNEE'
  | 'ELBOW'
  | 'WRIST'
  | 'HIP'
  | 'ANKLE'
  | 'NECK';

export interface InjuryRecord {
  id: string;
  bodyRegion: BodyRegion;
  side: 'LEFT' | 'RIGHT' | 'BOTH' | 'CENTER';
  status: 'ACTIVE' | 'RECOVERING' | 'HISTORY';
  professionallyDiagnosed: boolean;
  painfulMovements: string[];
  redFlagSymptoms?: boolean;
  notes?: string;
}

export type EquipmentType =
  | 'BARBELL'
  | 'DUMBBELL'
  | 'CABLE'
  | 'MACHINE_CHEST_PRESS'
  | 'MACHINE_ROW'
  | 'LAT_PULLDOWN'
  | 'HACK_SQUAT'
  | 'LEG_PRESS'
  | 'SEATED_LEG_CURL'
  | 'LEG_EXTENSION'
  | 'PREACHER_BENCH'
  | 'BENCH'
  | 'PULLUP_BAR'
  | 'BODYWEIGHT';

export interface Equipment {
  id: string;
  type: EquipmentType;
  name: string;
  customLabel?: string;
  photoRef?: string;
}

export interface GymProfile {
  id: string;
  name: string;
  equipment: Equipment[];
  isActive: boolean;
}

export type ExerciseKind = 'HEAVY_COMPOUND' | 'COMPOUND' | 'ISOLATION';

export interface Exercise {
  id: string;
  name: string;
  primaryMuscles: MuscleGroup[];
  secondaryMuscles: MuscleGroup[];
  movementPattern: string;
  equipmentRequired: EquipmentType[];
  jointStress: BodyRegion[];
  kind: ExerciseKind;
  failureSafe: boolean;
  stretchTensionScore: number; // 1-10 (JT-12)
  progressabilityScore: number; // 1-10 (JT-12)
  nippardTier?: 'S' | 'A' | 'B';
  citation?: string;
  videoUrl?: string;
}

export interface SetPrescription {
  sets: number;
  repRange: [number, number];
  rirTarget: [number, number];
  lastSetToFailure: boolean;
  restSeconds: [number, number];
  eccentricSeconds: [number, number];
  targetWeightKg?: number;
  pct1RM?: number;
  oneRepMaxKg?: number;
}

export interface PlannedExercise {
  exerciseId: string;
  prescription: SetPrescription;
  supersetGroup?: string;
  notes?: string;
}

export interface TrainingSession {
  id: string;
  dayIndex: number; // 0..6
  label: string;
  exercises: PlannedExercise[];
  estimatedMinutes: number;
}

export type TrainingMode = 'STANDARD' | 'MINIMALIST' | 'RETURN_RAMP';
export type ExperienceLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';

export interface TrainingHistory {
  liftingYears: number;
  weeksSinceLastConsistentTraining: number;
  daysPerWeekAvailable: number;
  minutesPerSession: number;
  activityLevel: 'SEDENTARY' | 'LIGHT' | 'MODERATE' | 'ACTIVE' | 'VERY_ACTIVE';
  priorityMuscles?: MuscleGroup[];
}

export interface TrainingPlan {
  id: string;
  splitTemplateId: string;
  splitName: string;
  mode: TrainingMode;
  startDayOffset: number; // 0 = Mon .. 6 = Sun
  sessions: TrainingSession[];
  weeklySetsPerMuscle: Record<MuscleGroup, number>;
  phase: DietPhaseType;
  citations: Citation[];
  sportNotes: string[];
}

export interface LoggedSet {
  setIndex: number;
  exerciseId: string;
  setType: 'WARMUP' | 'WORKING';
  weightKg: number;
  reps: number;
  rir: number;
  timestamp: string;
}

export interface CompletedWorkout {
  id: string;
  sessionId: string;
  sessionLabel: string;
  date: string;
  gymId: string;
  sets: LoggedSet[];
  durationMinutes: number;
  totalVolumeKg?: number;
  weightEquivalent?: {
    objectId: string;
    emoji: string;
    objectName: string;
    count: number;
    displayHeadline: string;
    funFact: string;
    volumeKg: number;
  };
  review?: WorkoutReview;
}

export type PainQuality = 'NONE' | 'MUSCLE_BURN_DOMS' | 'SHARP_JOINT_PAIN';

export interface ExerciseReviewInput {
  exerciseId: string;
  pumpScore: number; // 1-5
  painScore: number; // 0-10
  painQuality: PainQuality;
  painRegion?: BodyRegion;
  difficulty: 'TOO_EASY' | 'JUST_RIGHT' | 'TOO_HARD';
}

export interface WorkoutReview {
  sessionId: string;
  date: string;
  overallRpe: number; // 1-10
  enjoyment: number; // 1-5
  perExercise: ExerciseReviewInput[];
  newInjury?: boolean;
  swellingOrNumbness?: boolean;
  freeText?: string;
}

export type WearableSampleType =
  | 'STEPS'
  | 'ACTIVE_KCAL'
  | 'SLEEP_HOURS'
  | 'WORKOUT_MINUTES'
  | 'RESTING_HR'
  | 'HRV_MS';

export type WearableSourcePriority = 'DEDICATED_WEARABLE' | 'CHEST_STRAP' | 'PHONE_SENSOR';

export interface WearableSample {
  id: string;
  type: WearableSampleType;
  date: string; // YYYY-MM-DD
  start: string;
  end: string;
  value: number;
  device: string;
  provider: 'APPLE_HEALTHKIT' | 'ANDROID_HEALTH_CONNECT' | 'GARMIN' | 'OURA' | 'WHOOP' | 'MANUAL';
  sourcePriority: WearableSourcePriority;
}

export type RecoveryState = 'GREEN_READY' | 'YELLOW_MODERATE' | 'RED_RECOVER';

export interface RecoveryReadiness {
  state: RecoveryState;
  sleepHours: number;
  hrvMs?: number;
  restingHr?: number;
  explanation: string;
  volumeMultiplier: number; // 1.0, 0.85, 0.7
  citations: Citation[];
}

export interface AuthIdentity {
  identityId: string;
  userId: string;
  provider: 'GOOGLE' | 'EMAIL' | 'APPLE' | 'LOCAL_GUEST';
  providerSubject: string;
  verifiedEmail?: string;
  linkedAt: string;
}

export type MemoryCategory = 'PREFERENCE' | 'GOAL_CONTEXT' | 'TRAINING_NOTE' | 'DIET_HABIT';

export interface CoachMemoryEntry {
  memoryId: string;
  userId: string;
  category: MemoryCategory;
  factText: string;
  sourceTurnId?: string;
  userConfirmed: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ProposedActionType =
  | 'SWAP_EXERCISE'
  | 'LOG_FOOD'
  | 'ADJUST_TARGETS'
  | 'SHIFT_WORKOUT'
  | 'SWITCH_GYM_TRAVEL'
  | 'UPDATE_NOTIFICATIONS'
  | 'START_DIET_BREAK'
  | 'SAVE_MEMORY';

export interface ProposedActionCard {
  id: string;
  actionType: ProposedActionType;
  guardrailTier: 'FREE_CONFIRM' | 'GUARDRAILED_CONFIRM';
  title: string;
  description: string;
  beforeSummary: string;
  afterSummary: string;
  ruleIds: string[];
  payload: Record<string, unknown>;
  status: 'PENDING' | 'CONFIRMED' | 'DISMISSED' | 'UNDONE';
  validatedBySafetyGuard: boolean;
  validationNote?: string;
}

export interface AppliedActionHistoryEntry {
  historyId: string;
  actionId: string;
  actionType: ProposedActionType;
  title: string;
  beforeSummary: string;
  afterSummary: string;
  ruleIds: string[];
  appliedAt: string;
  undoneAt?: string;
  undoSnapshot: Record<string, unknown>;
}

export interface AIQuotaState {
  date: string; // YYYY-MM-DD
  chatCallsUsed: number;
  chatCallsLimit: number;
  photoCallsUsed: number;
  photoCallsLimit: number;
}

export interface SavedMealTemplate {
  id: string;
  name: string;
  mealSlot: MealSlot;
  items: Array<{ foodItemId: string; foodName: string; grams: number; kcal: number; proteinG: number; fatG: number; carbG: number; fiberG: number }>;
  totalKcal: number;
  totalProteinG: number;
}

export interface AIConversationTurn {
  turnId: string;
  pseudonymousAiId: string;
  timestamp: string;
  query: string;
  toolCallsExecuted: string[];
  emittedRuleIds: string[];
  resolvedCitations: Citation[];
  numericCheckPassed: boolean;
  proposedAction?: ProposedActionCard;
  safetyTemplateTriggered?: string;
  responseText: string;
}
