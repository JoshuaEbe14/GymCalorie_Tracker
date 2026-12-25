import type { Exercise, ExerciseKind, GoalType } from './types';

export type TrainingGoalPreset = 'MUSCLE_GAIN' | 'LEAN_BULK' | 'FAT_LOSS' | 'RECOMP' | 'STRENGTH' | 'MAINTAIN';

export interface OneRepMaxPrescription {
  oneRepMaxKg: number;
  targetWeightKg: number;
  pct1RM: number; // e.g., 75 means 75%
  sets: number;
  repRange: [number, number];
  rirTarget: [number, number];
  restSeconds: number;
  goalLabel: string;
  rationale: string;
}

/**
 * Standard Epley 1RM estimator from any submaximal set (weightKg x reps).
 * For reps === 1 returns weightKg directly.
 */
export function estimateOneRepMax(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return Number(weightKg.toFixed(1));
  const raw = weightKg * (1 + reps / 30);
  return Number(raw.toFixed(1));
}

/** Rounds load to practical gym plate increments (2.5 kg for heavy/barbell, 1 kg for isolations/machines) */
export function roundToGymIncrement(weightKg: number, kind: ExerciseKind): number {
  if (weightKg <= 0) return 0;
  const step = kind === 'HEAVY_COMPOUND' ? 2.5 : kind === 'COMPOUND' ? 2 : 1;
  return Math.max(step, Math.round(weightKg / step) * step);
}

/**
 * Maps any GoalType to a TrainingGoalPreset.
 */
export function mapGoalToPreset(goalType: GoalType): TrainingGoalPreset {
  if (goalType === 'MUSCLE_GAIN') return 'LEAN_BULK';
  if (goalType === 'FAT_LOSS') return 'FAT_LOSS';
  if (goalType === 'RECOMP') return 'RECOMP';
  return 'MAINTAIN';
}

/**
 * Computes exact working weight (kg), %1RM, sets, reps, RIR, and rest from the user's 1RM
 * tailored to their goal (Muscle Growth / Lean Bulk, Fat Loss Cut, Body Recomp, Strength, Maintenance).
 */
export function prescribeFromOneRepMax(
  oneRepMaxKg: number,
  goalPreset: TrainingGoalPreset,
  kind: ExerciseKind
): OneRepMaxPrescription {
  const safe1RM = Math.max(5, oneRepMaxKg);

  if (goalPreset === 'FAT_LOSS') {
    // Cut (JT-15): Keep load intensity high (77.5%-82.5% on heavy lifts) to preserve strength/muscle, trim sets
    const pct = kind === 'HEAVY_COMPOUND' ? 80 : kind === 'COMPOUND' ? 75 : 68;
    return {
      oneRepMaxKg: safe1RM,
      targetWeightKg: roundToGymIncrement((safe1RM * pct) / 100, kind),
      pct1RM: pct,
      sets: kind === 'ISOLATION' ? 2 : 3,
      repRange: kind === 'HEAVY_COMPOUND' ? [5, 8] : kind === 'COMPOUND' ? [8, 10] : [10, 14],
      rirTarget: [1, 2],
      restSeconds: kind === 'HEAVY_COMPOUND' ? 180 : kind === 'COMPOUND' ? 120 : 90,
      goalLabel: 'Fat Loss (Strength Retention)',
      rationale: 'Maintains heavy tension (~75-80% 1RM) with trimmed volume to protect lean mass in a deficit.',
    };
  }

  if (goalPreset === 'STRENGTH') {
    const pct = kind === 'HEAVY_COMPOUND' ? 85 : kind === 'COMPOUND' ? 78 : 70;
    return {
      oneRepMaxKg: safe1RM,
      targetWeightKg: roundToGymIncrement((safe1RM * pct) / 100, kind),
      pct1RM: pct,
      sets: kind === 'HEAVY_COMPOUND' ? 4 : 3,
      repRange: kind === 'HEAVY_COMPOUND' ? [3, 5] : kind === 'COMPOUND' ? [6, 8] : [8, 12],
      rirTarget: [1, 2],
      restSeconds: kind === 'HEAVY_COMPOUND' ? 240 : 150,
      goalLabel: 'Strength Focus',
      rationale: 'Higher relative intensity (82-87% 1RM) with longer rest for maximal neural & force output.',
    };
  }

  if (goalPreset === 'MUSCLE_GAIN' || goalPreset === 'LEAN_BULK') {
    const pct = kind === 'HEAVY_COMPOUND' ? 76 : kind === 'COMPOUND' ? 72 : 65;
    return {
      oneRepMaxKg: safe1RM,
      targetWeightKg: roundToGymIncrement((safe1RM * pct) / 100, kind),
      pct1RM: pct,
      sets: kind === 'ISOLATION' ? 3 : 4,
      repRange: kind === 'HEAVY_COMPOUND' ? [6, 9] : kind === 'COMPOUND' ? [8, 12] : [10, 15],
      rirTarget: [1, 2],
      restSeconds: kind === 'HEAVY_COMPOUND' ? 180 : kind === 'COMPOUND' ? 120 : 90,
      goalLabel: goalPreset === 'LEAN_BULK' ? 'Lean Bulk Hypertrophy' : 'Muscle Growth',
      rationale: 'Optimal hypertrophy loading (70-78% 1RM, 6-12 reps) with higher weekly volume fueled by a lean surplus.',
    };
  }

  if (goalPreset === 'RECOMP') {
    const pct = kind === 'HEAVY_COMPOUND' ? 78 : kind === 'COMPOUND' ? 73 : 67;
    return {
      oneRepMaxKg: safe1RM,
      targetWeightKg: roundToGymIncrement((safe1RM * pct) / 100, kind),
      pct1RM: pct,
      sets: 3,
      repRange: kind === 'HEAVY_COMPOUND' ? [6, 8] : kind === 'COMPOUND' ? [8, 12] : [10, 14],
      rirTarget: [1, 2],
      restSeconds: kind === 'HEAVY_COMPOUND' ? 180 : 120,
      goalLabel: 'Body Recomposition',
      rationale: 'Balanced moderate-heavy tension (~73-78% 1RM) to drive progressive overload around maintenance.',
    };
  }

  // MAINTAIN
  const pct = kind === 'HEAVY_COMPOUND' ? 75 : kind === 'COMPOUND' ? 70 : 65;
  return {
    oneRepMaxKg: safe1RM,
    targetWeightKg: roundToGymIncrement((safe1RM * pct) / 100, kind),
    pct1RM: pct,
    sets: 2,
    repRange: kind === 'HEAVY_COMPOUND' ? [6, 10] : [8, 12],
    rirTarget: [2, 3],
    restSeconds: kind === 'HEAVY_COMPOUND' ? 150 : 90,
    goalLabel: 'Maintenance',
    rationale: 'Sustainable minimum-effective volume at 70-75% 1RM to lock in strength and muscle.',
  };
}

/**
 * Estimates a sensible 1RM for an exercise if the user hasn't entered one directly,
 * scaling proportionally from their core anchor 1RMs (Bench, Squat, RDL/Deadlift, Row, OHP).
 */
export function resolveExerciseOneRepMax(
  exercise: Exercise,
  oneRepMaxes: Record<string, number>
): { oneRepMaxKg: number; isDirect: boolean } {
  const direct = oneRepMaxes[exercise.id];
  if (direct && direct > 0) {
    return { oneRepMaxKg: direct, isDirect: true };
  }

  const benchRef = oneRepMaxes['ex-barbell-bench'] ?? oneRepMaxes['ex-machine-chest-press'] ?? 80;
  const squatRef = oneRepMaxes['ex-barbell-back-squat'] ?? oneRepMaxes['ex-hack-squat'] ?? 110;
  const hingeRef = oneRepMaxes['ex-rdl'] ?? 115;
  const rowRef = oneRepMaxes['ex-chest-supported-row'] ?? oneRepMaxes['ex-lat-pulldown'] ?? 75;
  const ohpRef = oneRepMaxes['ex-seated-db-ohp'] ?? 50;

  let inferred = 50;
  switch (exercise.movementPattern) {
    case 'HORIZONTAL_PUSH':
    case 'INCLINE_PUSH':
      inferred = exercise.kind === 'HEAVY_COMPOUND' ? benchRef : benchRef * 0.85;
      break;
    case 'HORIZONTAL_ADDUCTION':
      inferred = benchRef * 0.45;
      break;
    case 'HORIZONTAL_PULL':
    case 'VERTICAL_PULL':
      inferred = rowRef;
      break;
    case 'VERTICAL_PUSH':
      inferred = ohpRef;
      break;
    case 'SHOULDER_ABDUCTION':
    case 'HORIZONTAL_ABDUCTION':
      inferred = ohpRef * 0.35;
      break;
    case 'ELBOW_FLEXION':
    case 'ELBOW_EXTENSION':
      inferred = benchRef * 0.42;
      break;
    case 'KNEE_DOMINANT':
      inferred = exercise.id === 'ex-leg-press' ? squatRef * 1.6 : squatRef;
      break;
    case 'UNILATERAL_KNEE':
      inferred = squatRef * 0.45;
      break;
    case 'KNEE_EXTENSION':
    case 'KNEE_FLEXION':
      inferred = squatRef * 0.6;
      break;
    case 'HIP_HINGE':
    case 'HIP_EXTENSION':
      inferred = hingeRef;
      break;
    case 'PLANTAR_FLEXION':
      inferred = squatRef * 0.85;
      break;
    default:
      inferred = 45;
  }

  return {
    oneRepMaxKg: roundToGymIncrement(Math.max(10, inferred), exercise.kind),
    isDirect: false,
  };
}
