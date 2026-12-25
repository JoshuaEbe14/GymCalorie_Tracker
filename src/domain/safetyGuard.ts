import type {
  BodyMeasurement,
  BodyTypeAssessment,
  FoodLogEntry,
  Goal,
  Sex,
  UserProfile,
} from './types';

export function computeAgeYears(birthDate: string, now = new Date()): number {
  const dob = new Date(birthDate);
  if (Number.isNaN(dob.getTime())) return 25;
  let age = now.getFullYear() - dob.getFullYear();
  const monthDiff = now.getMonth() - dob.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < dob.getDate())) {
    age -= 1;
  }
  return Math.max(0, age);
}

export interface GoalValidationResult {
  allowed: boolean;
  warnings: string[];
  blockReasons: string[];
  ruleIds: string[];
}

export interface RiskPatternAlert {
  severity: 'INFO' | 'CAUTION';
  code: 'SEVERE_UNDEREATING' | 'RAPID_WEIGHT_DROP';
  message: string;
  ruleIds: string[];
}

export const SafetyGuard = {
  /**
   * Minimum daily calorie floor to prevent extreme undereating (MH-3 / clinical safety).
   */
  clampCalories(kcal: number, sex: Sex, maintenanceKcal: number): { kcal: number; clamped: boolean; note?: string } {
    const absoluteFloor = sex === 'FEMALE' ? 1200 : 1500;
    const maxDeficitFloor = Math.round(maintenanceKcal * 0.72); // never steeper than ~28% below TDEE
    const effectiveFloor = Math.max(absoluteFloor, Math.min(maxDeficitFloor, maintenanceKcal - 200));

    if (kcal < effectiveFloor) {
      return {
        kcal: Math.round(effectiveFloor),
        clamped: true,
        note: `Calories raised to ${Math.round(effectiveFloor)} kcal safety floor (MH-3 / JD-4).`,
      };
    }
    return { kcal: Math.round(kcal), clamped: false };
  },

  /**
   * Hard cap fat-loss rate at 1.0% body weight per week (JD-4).
   */
  clampRate(weeklyRatePct: number, goalType: Goal['type']): { ratePct: number; clamped: boolean; note?: string } {
    if (goalType === 'FAT_LOSS') {
      const magnitude = Math.abs(weeklyRatePct);
      if (magnitude > 1.0) {
        return {
          ratePct: -1.0,
          clamped: true,
          note: 'Fat-loss rate capped at 1.0% body weight/week to protect lean mass (JD-4).',
        };
      }
      return { ratePct: -Math.max(0.25, magnitude), clamped: false };
    }
    if (goalType === 'MUSCLE_GAIN') {
      const clampedVal = Math.min(0.5, Math.max(0.1, Math.abs(weeklyRatePct))); // ~0.4-2% per month
      return {
        ratePct: clampedVal,
        clamped: clampedVal !== weeklyRatePct,
        note: clampedVal !== weeklyRatePct ? 'Gain rate normalized to lean-bulk range (JD-5).' : undefined,
      };
    }
    return { ratePct: 0, clamped: false };
  },

  /**
   * Blocks unsafe goals: under-18 deficits, pregnancy deficits, underweight deficits,
   * and body-fat targets below hard floors without explicit rationale (JD-12, MH-3).
   */
  blockUnsafeGoal(
    goal: Goal,
    profile: UserProfile,
    assessment?: BodyTypeAssessment
  ): GoalValidationResult {
    const warnings: string[] = [];
    const blockReasons: string[] = [];
    const ruleIds: string[] = [];
    const age = computeAgeYears(profile.birthDate);

    if (goal.type === 'FAT_LOSS') {
      if (age < 18 || profile.safetyFlags.isUnder18) {
        blockReasons.push('Users under 18 are locked to maintenance-only nutrition guidance (MH-3).');
        ruleIds.push('MH-3');
      }
      if (profile.safetyFlags.pregnantOrPostpartum) {
        blockReasons.push('Calorie deficits are disabled during pregnancy/postpartum; consult your clinician (MH-3).');
        ruleIds.push('MH-3');
      }
      if (assessment?.computed === 'UNDERWEIGHT' || (assessment && assessment.bmi < 18.5)) {
        blockReasons.push('Fat-loss deficits are blocked when BMI is in the Underweight range (<18.5) (BM-1, MH-3).');
        ruleIds.push('BM-1', 'MH-3');
      }
    }

    if (goal.targetBodyFatPct !== undefined) {
      const hardFloor = profile.sex === 'MALE' ? 8 : 18;
      const sustainableLow = profile.sex === 'MALE' ? 10 : 20;

      if (goal.targetBodyFatPct < hardFloor && !goal.explicitLowBfRationale?.trim()) {
        blockReasons.push(
          `Target BF% (${goal.targetBodyFatPct}%) is below the ${hardFloor}% hard floor for ${profile.sex.toLowerCase()}s. Provide an explicit rationale & exit plan or pick a target >= ${sustainableLow}% (JD-12).`
        );
        ruleIds.push('JD-12');
      } else if (goal.targetBodyFatPct < sustainableLow) {
        warnings.push(
          `Target BF% (${goal.targetBodyFatPct}%) is below the long-term sustainable range (${sustainableLow}-${sustainableLow + 10}%). Plan a post-diet maintenance transition (JD-12, JD-10).`
        );
        ruleIds.push('JD-12', 'JD-10');
      }
    }

    if (Math.abs(goal.weeklyRatePct) > 1.0 && goal.type === 'FAT_LOSS') {
      warnings.push('Weekly loss rate exceeds 1.0%/week and will be capped at 1.0%/week (JD-4).');
      ruleIds.push('JD-4');
    }

    return {
      allowed: blockReasons.length === 0,
      warnings,
      blockReasons,
      ruleIds: [...new Set(ruleIds)],
    };
  },

  /**
   * Detects chronic severe undereating or rapid weight drop patterns (MH-3).
   */
  detectRiskPatterns(
    logs: FoodLogEntry[],
    measurements: BodyMeasurement[],
    sex: Sex
  ): RiskPatternAlert[] {
    const alerts: RiskPatternAlert[] = [];
    const byDate = new Map<string, number>();
    for (const entry of logs) {
      byDate.set(entry.date, (byDate.get(entry.date) ?? 0) + entry.kcal);
    }
    const lowFloor = sex === 'FEMALE' ? 1050 : 1300;
    const recentDays = [...byDate.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 5);
    const lowDays = recentDays.filter(([, kcal]) => kcal > 0 && kcal < lowFloor);
    if (lowDays.length >= 3) {
      alerts.push({
        severity: 'CAUTION',
        code: 'SEVERE_UNDEREATING',
        message:
          'Several recent days logged very low energy intake. Consider raising calories toward maintenance or toggling SaferMode for lower-stress habit focus.',
        ruleIds: ['MH-3', 'JD-4'],
      });
    }

    const sortedWeights = [...measurements].sort((a, b) => a.date.localeCompare(b.date));
    if (sortedWeights.length >= 2) {
      const latest = sortedWeights[sortedWeights.length - 1];
      const prior = sortedWeights.find((m) => {
        const diffDays = (Date.parse(latest.date) - Date.parse(m.date)) / (1000 * 60 * 60 * 24);
        return diffDays >= 7 && diffDays <= 14;
      });
      if (prior) {
        const weeks = Math.max(1, (Date.parse(latest.date) - Date.parse(prior.date)) / (1000 * 60 * 60 * 24 * 7));
        const pctDropPerWeek = ((prior.weightKg - latest.weightKg) / prior.weightKg) * 100 / weeks;
        if (pctDropPerWeek > 1.5) {
          alerts.push({
            severity: 'CAUTION',
            code: 'RAPID_WEIGHT_DROP',
            message: `Weight trend dropped faster than 1.5%/week (~${pctDropPerWeek.toFixed(1)}%/wk). Consider checking hydration or slowing the deficit to preserve lean mass.`,
            ruleIds: ['JD-4', 'MH-3'],
          });
        }
      }
    }
    return alerts;
  },

  /**
   * Redacts calorie numbers and streak pressure when SaferMode is active (MH-3, Section 5.1).
   */
  applySaferMode<T extends Record<string, unknown>>(payload: T, saferModeEnabled: boolean): T {
    if (!saferModeEnabled) return payload;
    const redacted: Record<string, unknown> = { ...payload };
    const sensitiveKeys = [
      'kcal',
      'targetKcal',
      'loggedKcal',
      'remainingKcal',
      'remainingCalories',
      'estimatedMaintenanceKcal',
      'activeKcal',
      'currentStreakDays',
    ];
    for (const key of sensitiveKeys) {
      if (key in redacted) {
        redacted[key] = null;
      }
    }
    redacted.saferModeActive = true;
    redacted.habitFocusNote = 'SaferMode active: calorie totals and streak pressure are hidden in favor of protein, movement, and recovery habits.';
    return redacted as T;
  },
};
