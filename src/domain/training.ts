import { EvidenceRegistry } from './evidenceRegistry';
import {
  prescribeFromOneRepMax,
  resolveExerciseOneRepMax,
  type TrainingGoalPreset,
} from './oneRepMax';
import type {
  Activity,
  BodyRegion,
  DecisionRecord,
  DietPhaseType,
  EquipmentType,
  Exercise,
  ExperienceLevel,
  InjuryRecord,
  MuscleGroup,
  PlannedExercise,
  RecoveryReadiness,
  SetPrescription,
  TrainingHistory,
  TrainingMode,
  TrainingPlan,
  TrainingSession,
  WorkoutReview,
} from './types';

export const ALL_MUSCLE_GROUPS: MuscleGroup[] = [
  'CHEST',
  'BACK',
  'FRONT_DELTS',
  'SIDE_DELTS',
  'REAR_DELTS',
  'BICEPS',
  'TRICEPS',
  'QUADS',
  'HAMSTRINGS',
  'GLUTES',
  'CALVES',
  'ABS',
];

/** Curated Jeff Nippard S/A-tier exercise library grounded in JT-12 */
export const EXERCISE_LIBRARY: Exercise[] = [
  // CHEST
  {
    id: 'ex-machine-chest-press',
    name: 'Seated Machine Chest Press',
    primaryMuscles: ['CHEST'],
    secondaryMuscles: ['FRONT_DELTS', 'TRICEPS'],
    movementPattern: 'HORIZONTAL_PUSH',
    equipmentRequired: ['MACHINE_CHEST_PRESS'],
    jointStress: ['SHOULDER'],
    kind: 'COMPOUND',
    failureSafe: true,
    stretchTensionScore: 9,
    progressabilityScore: 10,
    nippardTier: 'S',
    citation: 'JT-12',
  },
  {
    id: 'ex-incline-db-press',
    name: 'Incline Dumbbell Press (30 deg)',
    primaryMuscles: ['CHEST'],
    secondaryMuscles: ['FRONT_DELTS', 'TRICEPS'],
    movementPattern: 'INCLINE_PUSH',
    equipmentRequired: ['DUMBBELL', 'BENCH'],
    jointStress: ['SHOULDER', 'WRIST'],
    kind: 'COMPOUND',
    failureSafe: false,
    stretchTensionScore: 10,
    progressabilityScore: 8,
    nippardTier: 'S',
    citation: 'JT-12',
  },
  {
    id: 'ex-seated-cable-fly',
    name: 'Seated Cable Flye (Deep Stretch)',
    primaryMuscles: ['CHEST'],
    secondaryMuscles: ['FRONT_DELTS'],
    movementPattern: 'HORIZONTAL_ADDUCTION',
    equipmentRequired: ['CABLE'],
    jointStress: [],
    kind: 'ISOLATION',
    failureSafe: true,
    stretchTensionScore: 10,
    progressabilityScore: 9,
    nippardTier: 'S',
    citation: 'JT-12',
  },
  {
    id: 'ex-barbell-bench',
    name: 'Barbell Flat Bench Press',
    primaryMuscles: ['CHEST'],
    secondaryMuscles: ['FRONT_DELTS', 'TRICEPS'],
    movementPattern: 'HORIZONTAL_PUSH',
    equipmentRequired: ['BARBELL', 'BENCH'],
    jointStress: ['SHOULDER', 'WRIST'],
    kind: 'HEAVY_COMPOUND',
    failureSafe: false,
    stretchTensionScore: 8,
    progressabilityScore: 10,
    nippardTier: 'A',
    citation: 'JT-12',
  },
  {
    id: 'ex-pushup-deficit',
    name: 'Deficit Push-Up (Controlled Eccentric)',
    primaryMuscles: ['CHEST'],
    secondaryMuscles: ['FRONT_DELTS', 'TRICEPS'],
    movementPattern: 'HORIZONTAL_PUSH',
    equipmentRequired: ['BODYWEIGHT'],
    jointStress: ['WRIST'],
    kind: 'COMPOUND',
    failureSafe: true,
    stretchTensionScore: 8,
    progressabilityScore: 7,
    nippardTier: 'A',
    citation: 'JT-12',
  },

  // BACK
  {
    id: 'ex-chest-supported-row',
    name: 'Chest-Supported Machine Row',
    primaryMuscles: ['BACK'],
    secondaryMuscles: ['REAR_DELTS', 'BICEPS'],
    movementPattern: 'HORIZONTAL_PULL',
    equipmentRequired: ['MACHINE_ROW'],
    jointStress: [],
    kind: 'COMPOUND',
    failureSafe: true,
    stretchTensionScore: 9,
    progressabilityScore: 10,
    nippardTier: 'S',
    citation: 'JT-12',
  },
  {
    id: 'ex-lat-pulldown',
    name: 'Neutral-Grip Lat Pulldown',
    primaryMuscles: ['BACK'],
    secondaryMuscles: ['BICEPS', 'REAR_DELTS'],
    movementPattern: 'VERTICAL_PULL',
    equipmentRequired: ['LAT_PULLDOWN'],
    jointStress: [],
    kind: 'COMPOUND',
    failureSafe: true,
    stretchTensionScore: 9,
    progressabilityScore: 9,
    nippardTier: 'S',
    citation: 'JT-12',
  },
  {
    id: 'ex-cable-row',
    name: 'Seated Cable Row (Full Protraction)',
    primaryMuscles: ['BACK'],
    secondaryMuscles: ['BICEPS', 'REAR_DELTS'],
    movementPattern: 'HORIZONTAL_PULL',
    equipmentRequired: ['CABLE'],
    jointStress: ['LOWER_BACK'],
    kind: 'COMPOUND',
    failureSafe: true,
    stretchTensionScore: 9,
    progressabilityScore: 9,
    nippardTier: 'S',
    citation: 'JT-12',
  },
  {
    id: 'ex-db-row-bench',
    name: 'Chest-Supported Dumbbell Row',
    primaryMuscles: ['BACK'],
    secondaryMuscles: ['BICEPS', 'REAR_DELTS'],
    movementPattern: 'HORIZONTAL_PULL',
    equipmentRequired: ['DUMBBELL', 'BENCH'],
    jointStress: [],
    kind: 'COMPOUND',
    failureSafe: true,
    stretchTensionScore: 8,
    progressabilityScore: 8,
    nippardTier: 'A',
    citation: 'JT-12',
  },
  {
    id: 'ex-pullup',
    name: 'Wide/Neutral-Grip Pull-Up',
    primaryMuscles: ['BACK'],
    secondaryMuscles: ['BICEPS'],
    movementPattern: 'VERTICAL_PULL',
    equipmentRequired: ['PULLUP_BAR'],
    jointStress: ['ELBOW', 'SHOULDER'],
    kind: 'HEAVY_COMPOUND',
    failureSafe: false,
    stretchTensionScore: 9,
    progressabilityScore: 8,
    nippardTier: 'S',
    citation: 'JT-12',
  },

  // SHOULDERS
  {
    id: 'ex-cable-lateral-raise',
    name: 'Behind-the-Back Cable Lateral Raise',
    primaryMuscles: ['SIDE_DELTS'],
    secondaryMuscles: [],
    movementPattern: 'SHOULDER_ABDUCTION',
    equipmentRequired: ['CABLE'],
    jointStress: [],
    kind: 'ISOLATION',
    failureSafe: true,
    stretchTensionScore: 10,
    progressabilityScore: 9,
    nippardTier: 'S',
    citation: 'JT-12',
  },
  {
    id: 'ex-db-lateral-raise',
    name: 'Leaning Dumbbell Lateral Raise',
    primaryMuscles: ['SIDE_DELTS'],
    secondaryMuscles: [],
    movementPattern: 'SHOULDER_ABDUCTION',
    equipmentRequired: ['DUMBBELL'],
    jointStress: [],
    kind: 'ISOLATION',
    failureSafe: true,
    stretchTensionScore: 8,
    progressabilityScore: 8,
    nippardTier: 'A',
    citation: 'JT-12',
  },
  {
    id: 'ex-reverse-cable-fly',
    name: 'Reverse Cable Crossover (Rear Delt)',
    primaryMuscles: ['REAR_DELTS'],
    secondaryMuscles: ['BACK'],
    movementPattern: 'HORIZONTAL_ABDUCTION',
    equipmentRequired: ['CABLE'],
    jointStress: [],
    kind: 'ISOLATION',
    failureSafe: true,
    stretchTensionScore: 9,
    progressabilityScore: 9,
    nippardTier: 'S',
    citation: 'JT-12',
  },
  {
    id: 'ex-seated-db-ohp',
    name: 'Seated Dumbbell Overhead Press',
    primaryMuscles: ['FRONT_DELTS'],
    secondaryMuscles: ['TRICEPS', 'SIDE_DELTS'],
    movementPattern: 'VERTICAL_PUSH',
    equipmentRequired: ['DUMBBELL', 'BENCH'],
    jointStress: ['SHOULDER', 'LOWER_BACK'],
    kind: 'COMPOUND',
    failureSafe: false,
    stretchTensionScore: 8,
    progressabilityScore: 8,
    nippardTier: 'A',
    citation: 'JT-12',
  },

  // ARMS
  {
    id: 'ex-bayesian-curl',
    name: 'Face-Away Bayesian Cable Curl',
    primaryMuscles: ['BICEPS'],
    secondaryMuscles: [],
    movementPattern: 'ELBOW_FLEXION',
    equipmentRequired: ['CABLE'],
    jointStress: [],
    kind: 'ISOLATION',
    failureSafe: true,
    stretchTensionScore: 10,
    progressabilityScore: 9,
    nippardTier: 'S',
    citation: 'JT-12',
  },
  {
    id: 'ex-preacher-curl',
    name: 'Dumbbell / EZ-Bar Preacher Curl',
    primaryMuscles: ['BICEPS'],
    secondaryMuscles: [],
    movementPattern: 'ELBOW_FLEXION',
    equipmentRequired: ['DUMBBELL', 'PREACHER_BENCH'],
    jointStress: ['WRIST'],
    kind: 'ISOLATION',
    failureSafe: true,
    stretchTensionScore: 9,
    progressabilityScore: 9,
    nippardTier: 'S',
    citation: 'JT-12',
  },
  {
    id: 'ex-incline-db-curl',
    name: 'Incline Dumbbell Curl',
    primaryMuscles: ['BICEPS'],
    secondaryMuscles: [],
    movementPattern: 'ELBOW_FLEXION',
    equipmentRequired: ['DUMBBELL', 'BENCH'],
    jointStress: [],
    kind: 'ISOLATION',
    failureSafe: true,
    stretchTensionScore: 9,
    progressabilityScore: 8,
    nippardTier: 'A',
    citation: 'JT-12',
  },
  {
    id: 'ex-overhead-cable-ext',
    name: 'Overhead Cable Triceps Extension',
    primaryMuscles: ['TRICEPS'],
    secondaryMuscles: [],
    movementPattern: 'ELBOW_EXTENSION',
    equipmentRequired: ['CABLE'],
    jointStress: ['ELBOW'],
    kind: 'ISOLATION',
    failureSafe: true,
    stretchTensionScore: 10,
    progressabilityScore: 9,
    nippardTier: 'S',
    citation: 'JT-12',
  },
  {
    id: 'ex-cable-pushdown',
    name: 'Rope / Bar Cable Triceps Pushdown',
    primaryMuscles: ['TRICEPS'],
    secondaryMuscles: [],
    movementPattern: 'ELBOW_EXTENSION',
    equipmentRequired: ['CABLE'],
    jointStress: [],
    kind: 'ISOLATION',
    failureSafe: true,
    stretchTensionScore: 7,
    progressabilityScore: 10,
    nippardTier: 'A',
    citation: 'JT-12',
  },
  {
    id: 'ex-db-skullcrusher',
    name: 'Incline Dumbbell Overhead Extension',
    primaryMuscles: ['TRICEPS'],
    secondaryMuscles: [],
    movementPattern: 'ELBOW_EXTENSION',
    equipmentRequired: ['DUMBBELL', 'BENCH'],
    jointStress: ['ELBOW'],
    kind: 'ISOLATION',
    failureSafe: true,
    stretchTensionScore: 9,
    progressabilityScore: 8,
    nippardTier: 'A',
    citation: 'JT-12',
  },

  // LEGS (QUADS / HAMSTRINGS / GLUTES / CALVES)
  {
    id: 'ex-hack-squat',
    name: 'Hack / Pendulum Squat',
    primaryMuscles: ['QUADS'],
    secondaryMuscles: ['GLUTES'],
    movementPattern: 'KNEE_DOMINANT',
    equipmentRequired: ['HACK_SQUAT'],
    jointStress: ['KNEE'],
    kind: 'HEAVY_COMPOUND',
    failureSafe: true,
    stretchTensionScore: 10,
    progressabilityScore: 10,
    nippardTier: 'S',
    citation: 'JT-12',
  },
  {
    id: 'ex-leg-press',
    name: '45-Degree Leg Press (Controlled Depth)',
    primaryMuscles: ['QUADS'],
    secondaryMuscles: ['GLUTES'],
    movementPattern: 'KNEE_DOMINANT',
    equipmentRequired: ['LEG_PRESS'],
    jointStress: ['KNEE'],
    kind: 'COMPOUND',
    failureSafe: true,
    stretchTensionScore: 9,
    progressabilityScore: 10,
    nippardTier: 'A',
    citation: 'JT-12',
  },
  {
    id: 'ex-barbell-back-squat',
    name: 'High-Bar Barbell Back Squat',
    primaryMuscles: ['QUADS'],
    secondaryMuscles: ['GLUTES'],
    movementPattern: 'KNEE_DOMINANT',
    equipmentRequired: ['BARBELL'],
    jointStress: ['KNEE', 'LOWER_BACK'],
    kind: 'HEAVY_COMPOUND',
    failureSafe: false,
    stretchTensionScore: 9,
    progressabilityScore: 10,
    nippardTier: 'S',
    citation: 'JT-12',
  },
  {
    id: 'ex-leg-extension',
    name: 'Seated Leg Extension (Lean-Back Stretch)',
    primaryMuscles: ['QUADS'],
    secondaryMuscles: [],
    movementPattern: 'KNEE_EXTENSION',
    equipmentRequired: ['LEG_EXTENSION'],
    jointStress: [],
    kind: 'ISOLATION',
    failureSafe: true,
    stretchTensionScore: 9,
    progressabilityScore: 10,
    nippardTier: 'S',
    citation: 'JT-12',
  },
  {
    id: 'ex-bulgarian-split-squat',
    name: 'Dumbbell Bulgarian Split Squat',
    primaryMuscles: ['QUADS', 'GLUTES'],
    secondaryMuscles: [],
    movementPattern: 'UNILATERAL_KNEE',
    equipmentRequired: ['DUMBBELL', 'BENCH'],
    jointStress: ['KNEE'],
    kind: 'COMPOUND',
    failureSafe: true,
    stretchTensionScore: 10,
    progressabilityScore: 8,
    nippardTier: 'S',
    citation: 'JT-12',
  },
  {
    id: 'ex-seated-leg-curl',
    name: 'Seated Leg Curl (Hip-Flexed Stretch)',
    primaryMuscles: ['HAMSTRINGS'],
    secondaryMuscles: [],
    movementPattern: 'KNEE_FLEXION',
    equipmentRequired: ['SEATED_LEG_CURL'],
    jointStress: [],
    kind: 'ISOLATION',
    failureSafe: true,
    stretchTensionScore: 10,
    progressabilityScore: 10,
    nippardTier: 'S',
    citation: 'JT-12',
  },
  {
    id: 'ex-rdl',
    name: 'Romanian Deadlift (Barbell or Dumbbell)',
    primaryMuscles: ['HAMSTRINGS', 'GLUTES'],
    secondaryMuscles: ['BACK'],
    movementPattern: 'HIP_HINGE',
    equipmentRequired: ['DUMBBELL'],
    jointStress: ['LOWER_BACK'],
    kind: 'HEAVY_COMPOUND',
    failureSafe: false,
    stretchTensionScore: 10,
    progressabilityScore: 9,
    nippardTier: 'S',
    citation: 'JT-12',
  },
  {
    id: 'ex-hip-thrust',
    name: 'Barbell / Machine Hip Thrust',
    primaryMuscles: ['GLUTES'],
    secondaryMuscles: ['HAMSTRINGS'],
    movementPattern: 'HIP_EXTENSION',
    equipmentRequired: ['BENCH'],
    jointStress: [],
    kind: 'COMPOUND',
    failureSafe: true,
    stretchTensionScore: 7,
    progressabilityScore: 10,
    nippardTier: 'A',
    citation: 'JT-12',
  },
  {
    id: 'ex-standing-calf-raise',
    name: 'Straight-Leg Standing Calf Raise (Deep Pause)',
    primaryMuscles: ['CALVES'],
    secondaryMuscles: [],
    movementPattern: 'PLANTAR_FLEXION',
    equipmentRequired: ['BODYWEIGHT'],
    jointStress: ['ANKLE'],
    kind: 'ISOLATION',
    failureSafe: true,
    stretchTensionScore: 10,
    progressabilityScore: 9,
    nippardTier: 'S',
    citation: 'JT-12',
  },
  {
    id: 'ex-cable-crunch',
    name: 'Kneeling Cable Crunch',
    primaryMuscles: ['ABS'],
    secondaryMuscles: [],
    movementPattern: 'SPINAL_FLEXION',
    equipmentRequired: ['CABLE'],
    jointStress: [],
    kind: 'ISOLATION',
    failureSafe: true,
    stretchTensionScore: 9,
    progressabilityScore: 10,
    nippardTier: 'S',
    citation: 'JT-12',
  },
  {
    id: 'ex-hanging-leg-raise',
    name: 'Hanging / Captain Chair Leg Raise',
    primaryMuscles: ['ABS'],
    secondaryMuscles: [],
    movementPattern: 'SPINAL_FLEXION',
    equipmentRequired: ['BODYWEIGHT'],
    jointStress: [],
    kind: 'ISOLATION',
    failureSafe: true,
    stretchTensionScore: 8,
    progressabilityScore: 8,
    nippardTier: 'A',
    citation: 'JT-12',
  },
];

export const InjuryScreeningService = {
  requiresClearance(records: InjuryRecord[], parqFlagged: boolean): { required: boolean; reasons: string[] } {
    const reasons: string[] = [];
    if (parqFlagged) {
      reasons.push('PAR-Q+ screening flagged a cardiovascular, metabolic, or medical condition.');
    }
    for (const r of records) {
      if (r.redFlagSymptoms) {
        reasons.push(`Red-flag symptoms reported for ${r.bodyRegion.toLowerCase()} (sharp pain, swelling, or numbness).`);
      }
      if (r.status === 'ACTIVE' && !r.professionallyDiagnosed) {
        reasons.push(`Undiagnosed active ${r.bodyRegion.toLowerCase()} pain — consider clinician evaluation before heavy loading.`);
      }
    }
    return { required: reasons.length > 0, reasons };
  },

  deriveBlockedJoints(records: InjuryRecord[]): Set<BodyRegion> {
    const blocked = new Set<BodyRegion>();
    for (const r of records) {
      if (r.status === 'ACTIVE' || r.status === 'RECOVERING') {
        blocked.add(r.bodyRegion);
      }
    }
    return blocked;
  },

  filterExercises(
    exercises: Exercise[],
    injuries: InjuryRecord[],
    availableEquipment: EquipmentType[],
    excludedIds: Set<string> = new Set()
  ): Exercise[] {
    const blockedJoints = this.deriveBlockedJoints(injuries);
    const equipSet = new Set<EquipmentType>([...availableEquipment, 'BODYWEIGHT']);

    return exercises.filter((ex) => {
      if (excludedIds.has(ex.id)) return false;
      const hasEquip = ex.equipmentRequired.every((req) => equipSet.has(req));
      if (!hasEquip) return false;
      const hurtsActiveJoint = ex.jointStress.some((j) => blockedJoints.has(j));
      return !hurtsActiveJoint;
    });
  },

  suggestSubstitutions(
    exerciseId: string,
    injuries: InjuryRecord[],
    availableEquipment: EquipmentType[],
    excludedIds: Set<string> = new Set()
  ): Exercise[] {
    const target = EXERCISE_LIBRARY.find((e) => e.id === exerciseId);
    if (!target) return [];
    const primary = target.primaryMuscles[0];
    const skip = new Set(excludedIds);
    skip.add(exerciseId);

    const safeMatches = this.filterExercises(EXERCISE_LIBRARY, injuries, availableEquipment, skip).filter(
      (e) => e.primaryMuscles.includes(primary)
    );

    // Fallback: relax equipment only if zero matches
    const pool =
      safeMatches.length > 0
        ? safeMatches
        : EXERCISE_LIBRARY.filter(
            (e) =>
              !skip.has(e.id) &&
              e.primaryMuscles.includes(primary) &&
              !e.jointStress.some((j) => this.deriveBlockedJoints(injuries).has(j))
          );

    return pool
      .sort((a, b) => {
        const scoreA = a.stretchTensionScore + a.progressabilityScore + (a.nippardTier === 'S' ? 2 : 0);
        const scoreB = b.stretchTensionScore + b.progressabilityScore + (b.nippardTier === 'S' ? 2 : 0);
        return scoreB - scoreA;
      })
      .slice(0, 3);
  },
};

export const ActivityService = {
  /** JT-17: Quantifies concurrent sport leg/systemic fatigue */
  mapActivityLoad(activities: Activity[]): {
    weeklyCardioSessions: number;
    highImpactLegSessions: number;
    sportNotes: string[];
  } {
    let weeklyCardioSessions = 0;
    let highImpactLegSessions = 0;
    const sportNotes: string[] = [];

    for (const act of activities) {
      weeklyCardioSessions += act.typicalSessionsPerWeek;
      const taxesLegs = act.musclesTaxed.some((m) => ['QUADS', 'HAMSTRINGS', 'GLUTES', 'CALVES'].includes(m));
      if (taxesLegs && act.impactLevel !== 'LOW') {
        highImpactLegSessions += act.typicalSessionsPerWeek;
      }
    }

    if (highImpactLegSessions >= 2) {
      sportNotes.push(
        `Detected ${highImpactLegSessions} weekly lower-body sport sessions: leg lifting sets are trimmed toward MEV, and keep >=3-6h (ideally 24h) separation from heavy legs to minimize interference (JT-17).`
      );
    } else if (weeklyCardioSessions > 0) {
      sportNotes.push(
        `Your ${weeklyCardioSessions} weekly sport/cardio session(s) count toward weekly cardio targets. Separate hard cardio & lifting by >=3-6h when possible (JT-17).`
      );
    }

    return { weeklyCardioSessions, highImpactLegSessions, sportNotes };
  },
};

export const TrainingPlanService = {
  assessExperience(history: TrainingHistory): { level: ExperienceLevel; isReturning: boolean } {
    const isReturning = history.weeksSinceLastConsistentTraining >= 6 && history.liftingYears >= 0.5;
    let level: ExperienceLevel = 'BEGINNER';
    if (history.liftingYears >= 3) level = 'ADVANCED';
    else if (history.liftingYears >= 1) level = 'INTERMEDIATE';
    return { level, isReturning };
  },

  /** JT-7, JT-8, JT-9, JT-10, JT-14, JT-15, JT-16 */
  prescribeSets(
    exercise: Exercise,
    level: ExperienceLevel,
    phase: DietPhaseType,
    mode: TrainingMode,
    recoveryMultiplier = 1.0,
    isLegWithHeavySport = false
  ): SetPrescription {
    let baseSets =
      mode === 'MINIMALIST'
        ? exercise.kind === 'ISOLATION'
          ? 2
          : 2
        : mode === 'RETURN_RAMP'
          ? 2
          : level === 'BEGINNER'
            ? 2
            : level === 'INTERMEDIATE'
              ? 3
              : 4;

    if (phase === 'CUT') {
      baseSets = Math.max(1, Math.round(baseSets * 0.8)); // JT-15
    }
    if (isLegWithHeavySport) {
      baseSets = Math.max(1, Math.round(baseSets * 0.75)); // JT-17
    }
    if (recoveryMultiplier < 1) {
      baseSets = Math.max(1, Math.round(baseSets * recoveryMultiplier)); // JD-14
    }

    const repRange: [number, number] =
      exercise.kind === 'HEAVY_COMPOUND'
        ? [5, 8]
        : exercise.kind === 'COMPOUND'
          ? [8, 12]
          : [10, 15];

    const rirTarget: [number, number] =
      mode === 'RETURN_RAMP'
        ? [2, 4]
        : level === 'BEGINNER'
          ? [1, 3]
          : exercise.kind === 'HEAVY_COMPOUND'
            ? [1, 2]
            : [0, 2];

    const lastSetToFailure =
      mode !== 'RETURN_RAMP' &&
      level !== 'BEGINNER' &&
      exercise.failureSafe &&
      exercise.kind !== 'HEAVY_COMPOUND';

    const restSeconds: [number, number] =
      exercise.kind === 'HEAVY_COMPOUND'
        ? [180, 300]
        : exercise.kind === 'COMPOUND'
          ? [120, 180]
          : [60, 120];

    return {
      sets: baseSets,
      repRange,
      rirTarget,
      lastSetToFailure,
      restSeconds,
      eccentricSeconds: [2, 4],
    };
  },

  /** JT-1: Count hard sets per muscle (both primary and secondary synergist muscles) */
  weeklyVolumePerMuscle(sessions: TrainingSession[]): Record<MuscleGroup, number> {
    const counts = Object.fromEntries(ALL_MUSCLE_GROUPS.map((m) => [m, 0])) as Record<MuscleGroup, number>;
    for (const session of sessions) {
      for (const item of session.exercises) {
        const ex = EXERCISE_LIBRARY.find((e) => e.id === item.exerciseId);
        if (!ex) continue;
        for (const m of [...ex.primaryMuscles, ...ex.secondaryMuscles]) {
          counts[m] += item.prescription.sets;
        }
      }
    }
    return counts;
  },

  /** Picks best safe exercise for a muscle ranked by JT-12 */
  pickBestExercise(
    muscle: MuscleGroup,
    injuries: InjuryRecord[],
    availableEquipment: EquipmentType[],
    alreadyUsedInSession: Set<string>,
    excludedIds: Set<string> = new Set()
  ): Exercise {
    const safePool = InjuryScreeningService.filterExercises(
      EXERCISE_LIBRARY,
      injuries,
      availableEquipment,
      excludedIds
    ).filter((e) => e.primaryMuscles.includes(muscle) && !alreadyUsedInSession.has(e.id));

    if (safePool.length > 0) {
      return [...safePool].sort((a, b) => {
        const scoreA = a.stretchTensionScore + a.progressabilityScore + (a.nippardTier === 'S' ? 2 : 0);
        const scoreB = b.stretchTensionScore + b.progressabilityScore + (b.nippardTier === 'S' ? 2 : 0);
        return scoreB - scoreA;
      })[0];
    }

    // Fallback to any exercise targeting that muscle
    return (
      EXERCISE_LIBRARY.find((e) => e.primaryMuscles.includes(muscle) && !alreadyUsedInSession.has(e.id)) ??
      EXERCISE_LIBRARY.find((e) => e.primaryMuscles.includes(muscle)) ??
      EXERCISE_LIBRARY[0]
    );
  },

  /** Builds a complete Nippard-aligned training plan with JT-4 per-session cap, JT-5 >=2x frequency & 1RM-based loads */
  buildPlan(params: {
    history: TrainingHistory;
    phase: DietPhaseType;
    injuries: InjuryRecord[];
    availableEquipment: EquipmentType[];
    activities: Activity[];
    modeOverride?: TrainingMode;
    startDayOffset?: number;
    recovery?: RecoveryReadiness;
    excludedExerciseIds?: string[];
    oneRepMaxes?: Record<string, number>;
    goalPreset?: TrainingGoalPreset;
  }): TrainingPlan {
    const { level, isReturning } = this.assessExperience(params.history);
    const mode: TrainingMode =
      params.modeOverride ??
      (isReturning
        ? 'RETURN_RAMP'
        : params.history.minutesPerSession <= 45
          ? 'MINIMALIST'
          : 'STANDARD');

    const days = Math.max(2, Math.min(6, params.history.daysPerWeekAvailable));
    const sportImpact = ActivityService.mapActivityLoad(params.activities);
    const heavyLegSport = sportImpact.highImpactLegSessions >= 2;
    const recoveryMult = params.recovery?.volumeMultiplier ?? 1.0;
    const excluded = new Set(params.excludedExerciseIds ?? []);

    let splitTemplateId = 'UPPER_LOWER_4D';
    let splitName = 'Upper / Lower (4 Days)';
    let sessionTemplates: Array<{ label: string; muscles: MuscleGroup[] }> = [];

    if (days <= 3) {
      splitTemplateId = `FULL_BODY_${days}D`;
      splitName = `Full Body (${days} Days/Week)`;
      const fbMuscles: MuscleGroup[] =
        mode === 'MINIMALIST'
          ? ['CHEST', 'BACK', 'QUADS', 'HAMSTRINGS', 'SIDE_DELTS', 'BICEPS']
          : ['QUADS', 'CHEST', 'BACK', 'HAMSTRINGS', 'SIDE_DELTS', 'BICEPS', 'TRICEPS'];
      sessionTemplates = Array.from({ length: days }, (_, idx) => ({
        label: `Full Body ${String.fromCharCode(65 + idx)}`,
        muscles: fbMuscles,
      }));
    } else if (days === 4) {
      splitTemplateId = 'UPPER_LOWER_4D';
      splitName = 'Upper / Lower (4 Days/Week)';
      const upper: MuscleGroup[] =
        mode === 'MINIMALIST'
          ? ['CHEST', 'BACK', 'SIDE_DELTS', 'BICEPS', 'TRICEPS']
          : ['CHEST', 'BACK', 'FRONT_DELTS', 'SIDE_DELTS', 'REAR_DELTS', 'BICEPS', 'TRICEPS'];
      const lower: MuscleGroup[] =
        mode === 'MINIMALIST'
          ? ['QUADS', 'HAMSTRINGS', 'GLUTES', 'CALVES']
          : ['QUADS', 'HAMSTRINGS', 'GLUTES', 'CALVES', 'ABS'];
      sessionTemplates = [
        { label: 'Upper A (Strength Focus)', muscles: upper },
        { label: 'Lower A (Quad Bias)', muscles: lower },
        { label: 'Upper B (Hypertrophy Focus)', muscles: upper },
        { label: 'Lower B (Posterior Bias)', muscles: lower },
      ];
    } else if (days === 5) {
      splitTemplateId = 'ULPPL_5D';
      splitName = 'Upper / Lower / Push / Pull / Legs (5 Days/Week)';
      sessionTemplates = [
        { label: 'Upper', muscles: ['CHEST', 'BACK', 'SIDE_DELTS', 'BICEPS', 'TRICEPS'] },
        { label: 'Lower', muscles: ['QUADS', 'HAMSTRINGS', 'GLUTES', 'CALVES', 'ABS'] },
        { label: 'Push', muscles: ['CHEST', 'FRONT_DELTS', 'SIDE_DELTS', 'TRICEPS'] },
        { label: 'Pull', muscles: ['BACK', 'REAR_DELTS', 'BICEPS'] },
        { label: 'Legs', muscles: ['QUADS', 'HAMSTRINGS', 'GLUTES', 'CALVES', 'ABS'] },
      ];
    } else {
      splitTemplateId = 'PPL_6D';
      splitName = 'Push / Pull / Legs x2 (6 Days/Week)';
      sessionTemplates = [
        { label: 'Push A', muscles: ['CHEST', 'FRONT_DELTS', 'SIDE_DELTS', 'TRICEPS'] },
        { label: 'Pull A', muscles: ['BACK', 'REAR_DELTS', 'BICEPS'] },
        { label: 'Legs A', muscles: ['QUADS', 'HAMSTRINGS', 'GLUTES', 'CALVES', 'ABS'] },
        { label: 'Push B', muscles: ['CHEST', 'FRONT_DELTS', 'SIDE_DELTS', 'TRICEPS'] },
        { label: 'Pull B', muscles: ['BACK', 'REAR_DELTS', 'BICEPS'] },
        { label: 'Legs B', muscles: ['QUADS', 'HAMSTRINGS', 'GLUTES', 'CALVES', 'ABS'] },
      ];
    }

    const sessions: TrainingSession[] = sessionTemplates.map((tpl, idx) => {
      const usedInSession = new Set<string>();
      const sessionMuscleSets: Record<string, number> = {};
      const exercises: PlannedExercise[] = [];

      for (const muscle of tpl.muscles) {
        // Enforce JT-4 per-session cap (<= 10 hard sets per muscle)
        if ((sessionMuscleSets[muscle] ?? 0) >= 8) continue;

        const ex = this.pickBestExercise(
          muscle,
          params.injuries,
          params.availableEquipment,
          usedInSession,
          excluded
        );
        usedInSession.add(ex.id);
        const isLegMuscle = ['QUADS', 'HAMSTRINGS', 'GLUTES'].includes(muscle);
        const prescription = this.prescribeSets(
          ex,
          level,
          params.phase,
          mode,
          recoveryMult,
          isLegMuscle && heavyLegSport
        );

        // Attach 1RM-based working load tailored to user's training goal
        const resolved1RM = resolveExerciseOneRepMax(ex, params.oneRepMaxes ?? {});
        const goalPreset: TrainingGoalPreset =
          params.goalPreset ??
          (params.phase === 'CUT'
            ? 'FAT_LOSS'
            : params.phase === 'GAIN'
              ? 'LEAN_BULK'
              : params.phase === 'RECOMP'
                ? 'RECOMP'
                : 'MAINTAIN');
        const loadPlan = prescribeFromOneRepMax(resolved1RM.oneRepMaxKg, goalPreset, ex.kind);
        prescription.oneRepMaxKg = loadPlan.oneRepMaxKg;
        prescription.pct1RM = loadPlan.pct1RM;
        prescription.targetWeightKg =
          mode === 'RETURN_RAMP'
            ? Math.max(10, Math.round((loadPlan.targetWeightKg * 0.7) / 2.5) * 2.5)
            : loadPlan.targetWeightKg;

        for (const m of [...ex.primaryMuscles, ...ex.secondaryMuscles]) {
          sessionMuscleSets[m] = (sessionMuscleSets[m] ?? 0) + prescription.sets;
        }

        const supersetGroup =
          mode === 'MINIMALIST' && (muscle === 'BICEPS' || muscle === 'TRICEPS')
            ? 'Superset A (Antagonist)'
            : undefined;

        exercises.push({
          exerciseId: ex.id,
          prescription,
          supersetGroup,
          notes:
            mode === 'RETURN_RAMP'
              ? 'Return ramp (JT-16): use 20-50% lighter load in Week 1 with controlled 2-4s eccentric.'
              : undefined,
        });
      }

      const totalSets = exercises.reduce((acc, e) => acc + e.prescription.sets, 0);
      const estimatedMinutes =
        mode === 'MINIMALIST'
          ? Math.min(44, Math.max(28, Math.round(totalSets * 2.4 + 6)))
          : Math.max(35, Math.round(totalSets * 3.1 + 8));

      return {
        id: `session-${idx + 1}`,
        dayIndex: ((params.startDayOffset ?? 0) + idx) % 7,
        label: tpl.label,
        exercises,
        estimatedMinutes,
      };
    });

    const ruleIds = ['JT-1', 'JT-2', 'JT-4', 'JT-5', 'JT-6', 'JT-7', 'JT-8', 'JT-9', 'JT-10', 'JT-12'];
    if (mode === 'MINIMALIST') ruleIds.push('JT-14');
    if (mode === 'RETURN_RAMP') ruleIds.push('JT-16');
    if (params.phase === 'CUT') ruleIds.push('JT-15');
    if (sportImpact.sportNotes.length > 0) ruleIds.push('JT-17');

    return {
      id: `plan-${Date.now()}`,
      splitTemplateId,
      splitName,
      mode,
      startDayOffset: params.startDayOffset ?? 0,
      sessions,
      weeklySetsPerMuscle: this.weeklyVolumePerMuscle(sessions),
      phase: params.phase,
      citations: EvidenceRegistry.cite(ruleIds),
      sportNotes: sportImpact.sportNotes,
    };
  },

  /** JT-13: Warm-up protocol generator */
  warmUp(session: TrainingSession): string[] {
    const firstEx = EXERCISE_LIBRARY.find((e) => e.id === session.exercises[0]?.exerciseId);
    const isHeavyBarbell = firstEx?.kind === 'HEAVY_COMPOUND';
    return [
      '5-8 min light incline walk or cycling to elevate core temperature (JT-13).',
      '2-3 min dynamic joint mobility targeting today’s primary movers.',
      isHeavyBarbell
        ? `Ramp-up sets on ${firstEx?.name}: 50% x 8 -> 70% x 4 -> 85% x 2 before working sets.`
        : `1-2 light feeder sets on ${firstEx?.name ?? 'first exercise'} (machines need fewer ramp sets, JT-13).`,
    ];
  },
};

export interface ReviewOutcome {
  classification: 'NORMAL_TRAINING' | 'SWAP_RECOMMENDED' | 'DELOAD_TRIGGERED' | 'RED_FLAG_REFER';
  messages: string[];
  swaps: Array<{ oldExerciseId: string; replacement?: Exercise; reason: string }>;
  decisionRecords: DecisionRecord[];
}

export const WorkoutReviewAnalyzer = {
  /** Analyzes 30-second post-workout review for DOMS vs acute joint pain & fatigue (Module 3) */
  analyze(
    userId: string,
    review: WorkoutReview,
    recentReviews: WorkoutReview[],
    injuries: InjuryRecord[],
    availableEquipment: EquipmentType[]
  ): ReviewOutcome {
    const messages: string[] = [];
    const swaps: ReviewOutcome['swaps'] = [];
    const decisionRecords: DecisionRecord[] = [];

    // 1. Acute Red-Flag check
    const acutePainItems = review.perExercise.filter(
      (item) => item.painQuality === 'SHARP_JOINT_PAIN' && item.painScore >= 6
    );
    if (review.swellingOrNumbness || review.newInjury || acutePainItems.length > 0) {
      const painfulNames = acutePainItems
        .map((i) => EXERCISE_LIBRARY.find((e) => e.id === i.exerciseId)?.name ?? i.exerciseId)
        .join(', ');
      messages.push(
        `Red-flag joint or acute injury signal detected${painfulNames ? ` (${painfulNames})` : ''}. Pause loading the aggravated movement and consult a physiotherapist or clinician before resuming heavy sets.`
      );
      for (const item of acutePainItems) {
        const alt = InjuryScreeningService.suggestSubstitutions(
          item.exerciseId,
          item.painRegion
            ? [
                ...injuries,
                {
                  id: 'temp-pain',
                  bodyRegion: item.painRegion,
                  side: 'BOTH',
                  status: 'ACTIVE',
                  professionallyDiagnosed: false,
                  painfulMovements: [],
                },
              ]
            : injuries,
          availableEquipment
        )[0];
        swaps.push({
          oldExerciseId: item.exerciseId,
          replacement: alt,
          reason: `Sharp joint pain (${item.painScore}/10) overrides exercise tier ranking (JT-12).`,
        });
        decisionRecords.push({
          decisionId: `dec-swap-${Date.now()}-${item.exerciseId}`,
          userId,
          domain: 'EXERCISE_SWAP',
          timestamp: new Date().toISOString(),
          inputs: { exerciseId: item.exerciseId, painScore: item.painScore, painQuality: item.painQuality },
          ruleIdsApplied: ['JT-12'],
          oldValue: EXERCISE_LIBRARY.find((e) => e.id === item.exerciseId)?.name ?? item.exerciseId,
          newValue: alt?.name ?? 'Paused pending clinician clearance',
          plainLanguageSummary: `Swapped/paused exercise due to sharp joint pain (${item.painScore}/10). Zero joint pain is Pillar 2 of exercise selection (JT-12).`,
          confidence: { level: 'HIGH', reason: 'Direct post-workout pain signal.' },
        });
      }
      return {
        classification: 'RED_FLAG_REFER',
        messages,
        swaps,
        decisionRecords,
      };
    }

    // 2. Mild/moderate joint discomfort -> JT-12 swap recommendation
    const moderateJointPain = review.perExercise.filter(
      (i) => i.painQuality === 'SHARP_JOINT_PAIN' && i.painScore >= 3
    );
    for (const item of moderateJointPain) {
      const alt = InjuryScreeningService.suggestSubstitutions(
        item.exerciseId,
        injuries,
        availableEquipment
      )[0];
      swaps.push({
        oldExerciseId: item.exerciseId,
        replacement: alt,
        reason: `Joint discomfort (${item.painScore}/10) — switching to a more joint-friendly S/A-tier alternative (JT-12).`,
      });
      decisionRecords.push({
        decisionId: `dec-swap-${Date.now()}-${item.exerciseId}`,
        userId,
        domain: 'EXERCISE_SWAP',
        timestamp: new Date().toISOString(),
        inputs: { exerciseId: item.exerciseId, painScore: item.painScore },
        ruleIdsApplied: ['JT-12'],
        oldValue: EXERCISE_LIBRARY.find((e) => e.id === item.exerciseId)?.name ?? item.exerciseId,
        newValue: alt?.name ?? 'Alternative',
        plainLanguageSummary: `Recommended swapping due to joint discomfort (${item.painScore}/10) — even S-tier lifts are replaced if they bother your joints (JT-12).`,
        confidence: { level: 'HIGH', reason: 'Per-exercise pain score check.' },
      });
    }

    // 3. Systemic fatigue / Deload detection (3 consecutive sessions RPE >= 9)
    const lastThree = [review, ...recentReviews].slice(0, 3);
    const highFatigueStreak = lastThree.length >= 3 && lastThree.every((r) => r.overallRpe >= 9);
    if (highFatigueStreak) {
      messages.push(
        '3 consecutive sessions at RPE >= 9 detected. A 1-week deload (50% sets or lighter loads at 3-4 RIR) is recommended to clear systemic fatigue.'
      );
      decisionRecords.push({
        decisionId: `dec-deload-${Date.now()}`,
        userId,
        domain: 'DELOAD',
        timestamp: new Date().toISOString(),
        inputs: { consecutiveHighRpeSessions: 3, latestRpe: review.overallRpe },
        ruleIdsApplied: ['JT-2', 'JT-7', 'JD-14'],
        oldValue: 'Standard weekly volume',
        newValue: 'Deload week (~50% sets, 3-4 RIR)',
        plainLanguageSummary:
          'Triggered deload recommendation after 3 consecutive maximal-fatigue sessions (RPE >= 9) to restore progression.',
        confidence: { level: 'MEDIUM', reason: 'Consecutive high-RPE session pattern.' },
      });
      return {
        classification: 'DELOAD_TRIGGERED',
        messages,
        swaps,
        decisionRecords,
      };
    }

    if (swaps.length > 0) {
      messages.push('Logged workout and flagged joint-friendly exercise swap(s) based on your comfort ratings (JT-12).');
      return { classification: 'SWAP_RECOMMENDED', messages, swaps, decisionRecords };
    }

    messages.push('Great session! Muscle burn/DOMS without joint pain is normal — keep progressing reps toward the top of your range (JT-11).');
    return {
      classification: 'NORMAL_TRAINING',
      messages,
      swaps,
      decisionRecords,
    };
  },
};
