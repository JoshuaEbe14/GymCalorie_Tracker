/**
 * Module 7: Small-Group Effort Competition & Weekly Rankings
 *
 * Grounded in Zhang et al. (790-participant RCT):
 * - Small (~6-person) invited friend groups, weekly reset every Monday
 * - Ranks ONLY effort & consistency using relative scores (% planned sessions done,
 *   consistency streak, protein-target days, steps, PRs beaten)
 * - NEVER ranks or shares weight lost, BF%, calories eaten, or deficit size (MH-3)
 * - Opt-in, private by default, automatically excluded when SaferMode is active
 * - Preset reaction chips only (no free-text comments or user photo uploads)
 */

export type EffortMetricKey =
  | 'PLANNED_WORKOUTS_PCT'
  | 'CONSISTENCY_STREAK'
  | 'PROTEIN_DAYS_HIT'
  | 'WEEKLY_STEPS'
  | 'PRS_BEATEN';

export const PRESET_REACTIONS = [
  '🔥 Crushing it!',
  '💪 Nice PR!',
  '👏 Great consistency!',
  '⚡ Keep moving!',
] as const;

export interface SquadMember {
  id: string;
  displayName: string;
  isCurrentUser?: boolean;
  plannedWorkoutsDone: number;
  plannedWorkoutsTotal: number;
  consistencyStreakDays: number;
  proteinDaysHit: number;
  weeklySteps: number;
  prsBeatenThisWeek: number;
  reactionsReceived: string[];
}

export interface WeeklySquadState {
  optedIn: boolean;
  healthDataShareConsent: boolean;
  squadName: string;
  inviteCode: string;
  weekLabel: string;
  teamGoalWorkouts: number;
  selectedMetric: EffortMetricKey;
  members: SquadMember[];
}

export function getMemberRelativeScore(member: SquadMember, metric: EffortMetricKey): {
  numeric: number;
  display: string;
} {
  switch (metric) {
    case 'PLANNED_WORKOUTS_PCT': {
      const pct = Math.min(
        100,
        Math.round((member.plannedWorkoutsDone / Math.max(1, member.plannedWorkoutsTotal)) * 100)
      );
      return { numeric: pct, display: `${pct}% (${member.plannedWorkoutsDone}/${member.plannedWorkoutsTotal})` };
    }
    case 'CONSISTENCY_STREAK':
      return { numeric: member.consistencyStreakDays, display: `${member.consistencyStreakDays}d streak` };
    case 'PROTEIN_DAYS_HIT':
      return { numeric: member.proteinDaysHit, display: `${member.proteinDaysHit}/7 days` };
    case 'WEEKLY_STEPS':
      return { numeric: member.weeklySteps, display: `${member.weeklySteps.toLocaleString()} steps` };
    case 'PRS_BEATEN':
      return { numeric: member.prsBeatenThisWeek, display: `${member.prsBeatenThisWeek} PRs` };
  }
}

export function rankSquadMembers(
  members: SquadMember[],
  metric: EffortMetricKey,
  saferModeEnabled: boolean
): SquadMember[] {
  // Automatically exclude current user from comparisons if SaferMode is active (MH-3)
  const visible = saferModeEnabled ? members.filter((m) => !m.isCurrentUser) : members;
  return [...visible].sort(
    (a, b) => getMemberRelativeScore(b, metric).numeric - getMemberRelativeScore(a, metric).numeric
  );
}

export function computeTeamGoalProgress(squad: WeeklySquadState): {
  completedWorkouts: number;
  targetWorkouts: number;
  pct: number;
} {
  const completedWorkouts = squad.members.reduce((sum, m) => sum + m.plannedWorkoutsDone, 0);
  const pct = Math.min(100, Math.round((completedWorkouts / Math.max(1, squad.teamGoalWorkouts)) * 100));
  return { completedWorkouts, targetWorkouts: squad.teamGoalWorkouts, pct };
}

export function createStarterSquad(userDisplayName: string, userStreak: number, userWorkoutsDone: number): WeeklySquadState {
  return {
    optedIn: false, // Private & opt-in by default
    healthDataShareConsent: false,
    squadName: 'Iron & Consistency Crew',
    inviteCode: 'EVID-6SQD',
    weekLabel: 'Resets Monday 00:00',
    teamGoalWorkouts: 20,
    selectedMetric: 'PLANNED_WORKOUTS_PCT',
    members: [
      {
        id: 'sq-you',
        displayName: `${userDisplayName} (You)`,
        isCurrentUser: true,
        plannedWorkoutsDone: Math.max(2, userWorkoutsDone),
        plannedWorkoutsTotal: 4,
        consistencyStreakDays: userStreak,
        proteinDaysHit: 5,
        weeklySteps: 54200,
        prsBeatenThisWeek: 2,
        reactionsReceived: ['🔥 Crushing it!'],
      },
      {
        id: 'sq-maya',
        displayName: 'Maya',
        plannedWorkoutsDone: 3,
        plannedWorkoutsTotal: 3, // Beginner doing 3/3 = 100% can beat a veteran doing 3/5!
        consistencyStreakDays: 11,
        proteinDaysHit: 6,
        weeklySteps: 61400,
        prsBeatenThisWeek: 3,
        reactionsReceived: ['👏 Great consistency!'],
      },
      {
        id: 'sq-liam',
        displayName: 'Liam',
        plannedWorkoutsDone: 4,
        plannedWorkoutsTotal: 5,
        consistencyStreakDays: 8,
        proteinDaysHit: 5,
        weeklySteps: 49800,
        prsBeatenThisWeek: 1,
        reactionsReceived: [],
      },
      {
        id: 'sq-priya',
        displayName: 'Priya',
        plannedWorkoutsDone: 3,
        plannedWorkoutsTotal: 4,
        consistencyStreakDays: 14,
        proteinDaysHit: 6,
        weeklySteps: 64500,
        prsBeatenThisWeek: 2,
        reactionsReceived: ['💪 Nice PR!'],
      },
      {
        id: 'sq-sam',
        displayName: 'Sam',
        plannedWorkoutsDone: 2,
        plannedWorkoutsTotal: 4,
        consistencyStreakDays: 6,
        proteinDaysHit: 4,
        weeklySteps: 44100,
        prsBeatenThisWeek: 1,
        reactionsReceived: [],
      },
      {
        id: 'sq-chloe',
        displayName: 'Chloe',
        plannedWorkoutsDone: 3,
        plannedWorkoutsTotal: 3,
        consistencyStreakDays: 9,
        proteinDaysHit: 5,
        weeklySteps: 58900,
        prsBeatenThisWeek: 2,
        reactionsReceived: [],
      },
    ],
  };
}
