import { EvidenceRegistry } from './evidenceRegistry';
import type {
  GamificationSettings,
  NotificationSettings,
  RecoveryReadiness,
  TonePreference,
  WearableSample,
  WearableSourcePriority,
} from './types';

const SOURCE_PRIORITY_RANK: Record<WearableSourcePriority, number> = {
  DEDICATED_WEARABLE: 3,
  CHEST_STRAP: 2,
  PHONE_SENSOR: 1,
};

export const WearableSyncService = {
  /**
   * Deduplicates overlapping intervals across watch, chest strap, and phone sensor
   * using strict priority: DEDICATED_WEARABLE > CHEST_STRAP > PHONE_SENSOR (Module 4).
   */
  deduplicate(samples: WearableSample[]): WearableSample[] {
    const grouped = new Map<string, WearableSample>();
    for (const s of samples) {
      const key = `${s.date}::${s.type}`;
      const existing = grouped.get(key);
      if (!existing) {
        grouped.set(key, s);
        continue;
      }
      if (SOURCE_PRIORITY_RANK[s.sourcePriority] > SOURCE_PRIORITY_RANK[existing.sourcePriority]) {
        grouped.set(key, s);
      } else if (
        SOURCE_PRIORITY_RANK[s.sourcePriority] === SOURCE_PRIORITY_RANK[existing.sourcePriority] &&
        s.end > existing.end
      ) {
        grouped.set(key, s);
      }
    }
    return [...grouped.values()].sort((a, b) => b.date.localeCompare(a.date));
  },

  /** Computes GREEN_READY / YELLOW_MODERATE / RED_RECOVER from sleep, HRV & resting HR (JD-14) */
  computeRecoveryReadiness(
    sleepHours: number,
    hrvMs?: number,
    restingHr?: number,
    baseline = { sleepHours: 7.5, hrvMs: 65, restingHr: 58 }
  ): RecoveryReadiness {
    let score = 100;
    const reasons: string[] = [];

    if (sleepHours < 5.5) {
      score -= 40;
      reasons.push(`Short sleep (${sleepHours.toFixed(1)}h vs ~${baseline.sleepHours}h target)`);
    } else if (sleepHours < 6.8) {
      score -= 20;
      reasons.push(`Slightly reduced sleep (${sleepHours.toFixed(1)}h)`);
    } else {
      reasons.push(`Solid sleep (${sleepHours.toFixed(1)}h)`);
    }

    if (hrvMs !== undefined && baseline.hrvMs > 0) {
      const hrvRatio = hrvMs / baseline.hrvMs;
      if (hrvRatio < 0.8) {
        score -= 25;
        reasons.push(`HRV suppressed (${hrvMs} ms vs ${baseline.hrvMs} ms baseline)`);
      } else if (hrvRatio < 0.9) {
        score -= 10;
        reasons.push(`HRV slightly below baseline (${hrvMs} ms)`);
      }
    }

    if (restingHr !== undefined && baseline.restingHr > 0) {
      const hrDelta = restingHr - baseline.restingHr;
      if (hrDelta >= 6) {
        score -= 20;
        reasons.push(`Resting HR elevated (+${hrDelta} bpm)`);
      } else if (hrDelta >= 3) {
        score -= 10;
      }
    }

    if (score >= 80) {
      return {
        state: 'GREEN_READY',
        sleepHours,
        hrvMs,
        restingHr,
        volumeMultiplier: 1.0,
        explanation: `${reasons.join(' · ')}. Green light for full planned volume.`,
        citations: EvidenceRegistry.cite(['JD-14', 'MH-1']),
      };
    }
    if (score >= 55) {
      return {
        state: 'YELLOW_MODERATE',
        sleepHours,
        hrvMs,
        restingHr,
        volumeMultiplier: 0.85,
        explanation: `${reasons.join(' · ')}. Trimming ~15% accessory volume while keeping key sets sharp (JD-14).`,
        citations: EvidenceRegistry.cite(['JD-14', 'MH-1']),
      };
    }
    return {
      state: 'RED_RECOVER',
      sleepHours,
      hrvMs,
      restingHr,
      volumeMultiplier: 0.7,
      explanation: `${reasons.join(' · ')}. Dialing session volume down ~30% — recovery counts as training (JD-14).`,
      citations: EvidenceRegistry.cite(['JD-14', 'MH-1']),
    };
  },
};

export type NotificationCategory =
  | 'MISSED_LUNCH'
  | 'PROTEIN_GAP'
  | 'POST_WORKOUT_REVIEW'
  | 'SHORT_SLEEP'
  | 'DIET_BREAK';

export interface NotificationPreview {
  category: NotificationCategory;
  title: string;
  body: string;
  suppressedReason?: string;
}

export const NotificationEngine = {
  selectMessage(
    category: NotificationCategory,
    tone: TonePreference,
    context: { remainingProteinG?: number; sleepHours?: number; cutWeeks?: number } = {}
  ): { title: string; body: string } {
    const pGap = Math.max(0, Math.round(context.remainingProteinG ?? 18));
    const sleep = (context.sleepHours ?? 5.7).toFixed(1);
    const weeks = context.cutWeeks ?? 12;

    if (tone === 'PLAYFUL') {
      switch (category) {
        case 'MISSED_LUNCH':
          return {
            title: 'Lunch Check-In',
            body: 'Lunch happened. The app heard nothing. Suspicious. Log it in 10 seconds.',
          };
        case 'PROTEIN_GAP':
          return {
            title: 'Easy Protein Win',
            body: `${pGap} g of protein to go. That is one Greek yoghurt. You have got this.`,
          };
        case 'POST_WORKOUT_REVIEW':
          return {
            title: 'Workout Logged',
            body: "Leg day done. Stairs are tomorrow's problem. How did it feel? 30-second review.",
          };
        case 'SHORT_SLEEP':
          return {
            title: 'Recovery Mode',
            body: `${sleep} h of sleep synced. Today's plan is dialled down a notch. Recovery counts as training.`,
          };
        case 'DIET_BREAK':
          return {
            title: 'Diet Break Unlocked',
            body: `${weeks} weeks of cutting. You have earned two weeks at maintenance. Yes, it is part of the plan.`,
          };
      }
    }

    if (tone === 'MINIMAL') {
      switch (category) {
        case 'MISSED_LUNCH':
          return { title: 'Lunch', body: 'Quick-log lunch when ready.' };
        case 'PROTEIN_GAP':
          return { title: 'Protein', body: `${pGap} g protein remaining today.` };
        case 'POST_WORKOUT_REVIEW':
          return { title: 'Session Review', body: 'Rate RPE & joint comfort (30s).' };
        case 'SHORT_SLEEP':
          return { title: 'Recovery', body: `${sleep} h sleep — volume adjusted.` };
        case 'DIET_BREAK':
          return { title: 'Maintenance Break', body: '2-week diet break available.' };
      }
    }

    // NEUTRAL
    switch (category) {
      case 'MISSED_LUNCH':
        return { title: 'Midday Log', body: 'Log your lunch in 10 seconds to keep your adaptive TDEE accurate.' };
      case 'PROTEIN_GAP':
        return { title: 'Protein Target', body: `${pGap} g of protein remaining to hit today’s target.` };
      case 'POST_WORKOUT_REVIEW':
        return { title: 'Post-Workout Check-In', body: 'Take 30 seconds to log RPE and joint comfort so your plan adapts.' };
      case 'SHORT_SLEEP':
        return { title: 'Sleep Adjusted Plan', body: `${sleep} h of sleep synced. Today’s training volume was gently reduced for recovery.` };
      case 'DIET_BREAK':
        return { title: 'Planned Diet Break', body: `After ${weeks} weeks in a deficit, a 2-week maintenance break supports long-term adherence.` };
    }
  },

  shouldSend(
    settings: NotificationSettings,
    sentTodayCount: number,
    nowHour: number,
    category: NotificationCategory
  ): { allowed: boolean; reason?: string } {
    if (!settings.enabled) return { allowed: false, reason: 'Notifications disabled in settings.' };
    if (sentTodayCount >= Math.min(3, settings.maxPerDay)) {
      return { allowed: false, reason: 'Daily cap reached (max 3 pushes/day, MH-4).' };
    }

    const startH = parseInt(settings.quietHoursStart.split(':')[0] ?? '22', 10);
    const endH = parseInt(settings.quietHoursEnd.split(':')[0] ?? '7', 10);
    const inQuiet =
      startH > endH ? nowHour >= startH || nowHour < endH : nowHour >= startH && nowHour < endH;
    if (inQuiet) return { allowed: false, reason: `Quiet hours active (${settings.quietHoursStart}-${settings.quietHoursEnd}).` };

    const catMap: Record<NotificationCategory, boolean> = {
      MISSED_LUNCH: settings.categories.mealReminders,
      PROTEIN_GAP: settings.categories.proteinGap,
      POST_WORKOUT_REVIEW: settings.categories.postWorkoutReview,
      SHORT_SLEEP: settings.categories.recoveryAdjustments,
      DIET_BREAK: settings.categories.dietBreaks,
    };
    if (!catMap[category]) return { allowed: false, reason: 'Category opted out.' };
    return { allowed: true };
  },

  /** Auto-applies Streak Freezes so missed days never trigger shame spirals (MH-3, MH-4) */
  manageStreakAndFreezes(
    settings: GamificationSettings,
    todayDate: string
  ): { updated: GamificationSettings; freezeUsed: boolean } {
    if (!settings.streaksEnabled || !settings.lastLoggedDate) {
      return {
        updated: { ...settings, currentStreakDays: Math.max(1, settings.currentStreakDays), lastLoggedDate: todayDate },
        freezeUsed: false,
      };
    }
    const diffDays = Math.round(
      (Date.parse(todayDate) - Date.parse(settings.lastLoggedDate)) / (1000 * 60 * 60 * 24)
    );
    if (diffDays <= 0) {
      return { updated: settings, freezeUsed: false };
    }
    if (diffDays === 1) {
      return {
        updated: {
          ...settings,
          currentStreakDays: settings.currentStreakDays + 1,
          lastLoggedDate: todayDate,
        },
        freezeUsed: false,
      };
    }
    const missedDays = diffDays - 1;
    if (missedDays <= settings.streakFreezesAvailable) {
      return {
        updated: {
          ...settings,
          streakFreezesAvailable: settings.streakFreezesAvailable - missedDays,
          currentStreakDays: settings.currentStreakDays + 1,
          lastLoggedDate: todayDate,
        },
        freezeUsed: true,
      };
    }
    return {
      updated: {
        ...settings,
        currentStreakDays: 1,
        lastLoggedDate: todayDate,
      },
      freezeUsed: false,
    };
  },
};
