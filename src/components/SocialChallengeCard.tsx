import React, { useState } from 'react';
import { Copy, Lock, ShieldCheck, Trophy, Users } from 'lucide-react';
import {
  computeTeamGoalProgress,
  getMemberRelativeScore,
  PRESET_REACTIONS,
  rankSquadMembers,
  type EffortMetricKey,
} from '../domain/socialChallenge';
import { useApp } from '../services/appStore';

const METRIC_TABS: Array<{ key: EffortMetricKey; label: string }> = [
  { key: 'PLANNED_WORKOUTS_PCT', label: '% Plan Done' },
  { key: 'CONSISTENCY_STREAK', label: 'Streak' },
  { key: 'PROTEIN_DAYS_HIT', label: 'Protein Days' },
  { key: 'WEEKLY_STEPS', label: 'Steps' },
  { key: 'PRS_BEATEN', label: 'PRs Beaten' },
];

export const SocialChallengeCard: React.FC = () => {
  const { state, updateSocialSquad, setSquadMetric, sendSquadReaction, notify } = useApp();
  const squad = state.socialSquad;
  const safer = state.profile.saferModeEnabled;

  const [consentChecked, setConsentChecked] = useState(squad.healthDataShareConsent);

  // Automatic exclusion when SaferMode is active (MH-3)
  if (safer) {
    return (
      <section className="card stack">
        <div className="row-between">
          <h2 className="card-title">
            <Users size={16} aria-hidden="true" /> Weekly 6-Friend Effort Squad
          </h2>
          <span className="badge badge-success">
            <ShieldCheck size={12} aria-hidden="true" /> SaferMode Protected
          </span>
        </div>
        <p className="card-subtitle">
          Social comparisons and weekly rankings are automatically paused while{' '}
          <strong>SaferMode</strong> is enabled. Your workouts and meals remain completely private.
        </p>
      </section>
    );
  }

  // Private & opt-in by default with separate health-data sharing consent
  if (!squad.optedIn) {
    return (
      <section className="card stack">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.4rem' }}>
          <div>
            <h2 className="card-title">
              <Users size={16} aria-hidden="true" /> Small-Group Weekly Effort Squad (Opt-In)
            </h2>
            <p className="card-subtitle">
              Private by default. Join a small 6-friend squad with a Monday weekly reset and a
              shared team workout goal.
            </p>
          </div>
          <span className="badge">
            <Lock size={11} aria-hidden="true" /> Private by Default
          </span>
        </div>

        <div className="notice-box" style={{ fontSize: '0.84rem' }}>
          <strong>Effort &amp; Consistency Only:</strong> Ranks relative effort (% of planned
          sessions completed, consistency streak, protein-target days, steps, PRs beaten) so a
          beginner can beat a veteran. <strong>Never ranks or shares</strong> weight lost, body fat
          %, calories eaten, or calorie deficit. Preset reactions only — no free-text comments.
        </div>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={consentChecked}
            onChange={(e) => setConsentChecked(e.target.checked)}
          />
          <span style={{ fontSize: '0.85rem' }}>
            <strong>Health-Data Sharing Consent:</strong> I consent to share my weekly workout
            completion %, streak, protein-target days, steps, and PR count (never weight, BF%, or
            calories) with my invited 6-person squad.
          </span>
        </label>

        <div className="row-wrap">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!consentChecked}
            onClick={() =>
              updateSocialSquad({
                optedIn: true,
                healthDataShareConsent: true,
              })
            }
          >
            <Trophy size={14} aria-hidden="true" /> Join {squad.squadName} (6 Friends)
          </button>
        </div>
      </section>
    );
  }

  const teamGoal = computeTeamGoalProgress(squad);
  const ranked = rankSquadMembers(squad.members, squad.selectedMetric, safer);

  return (
    <section className="card stack">
      <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <h2 className="card-title">
            <Trophy size={16} color="var(--brand)" aria-hidden="true" /> {squad.squadName} (6-Friend
            Squad)
          </h2>
          <p className="card-subtitle">
            {squad.weekLabel} · Relative effort &amp; consistency only (never weight, BF%, or
            calories)
          </p>
        </div>
        <div className="row-wrap" style={{ gap: '0.35rem' }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              navigator.clipboard?.writeText(squad.inviteCode).catch(() => undefined);
              notify(`Copied invite code ${squad.inviteCode}`);
            }}
          >
            <Copy size={13} aria-hidden="true" /> Invite: {squad.inviteCode}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => updateSocialSquad({ optedIn: false })}
          >
            Leave Squad
          </button>
        </div>
      </div>

      {/* Shared Team Goal Progress Bar */}
      <div
        style={{
          padding: '0.7rem 0.85rem',
          borderRadius: 12,
          background: 'var(--surface-subtle)',
          border: '1px solid var(--border)',
        }}
      >
        <div className="row-between" style={{ marginBottom: '0.35rem' }}>
          <strong style={{ fontSize: '0.86rem' }}>
            Shared Team Goal: {teamGoal.targetWorkouts} Group Workouts This Week
          </strong>
          <span className="badge badge-success tabular">
            {teamGoal.completedWorkouts}/{teamGoal.targetWorkouts} ({teamGoal.pct}%)
          </span>
        </div>
        <div className="macro-bar-track" style={{ height: 8 }}>
          <div
            className="macro-bar-fill"
            style={{ width: `${teamGoal.pct}%`, background: 'var(--success)' }}
          />
        </div>
      </div>

      {/* Relative Effort Metric Switcher */}
      <div className="row-wrap" role="group" aria-label="Squad ranking metric">
        {METRIC_TABS.map((m) => (
          <button
            key={m.key}
            type="button"
            className={`btn btn-sm ${squad.selectedMetric === m.key ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setSquadMetric(m.key)}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Ranked 6-Friend Effort List with Preset Reactions Only */}
      <div className="stack" style={{ gap: '0.5rem' }}>
        {ranked.map((member, idx) => {
          const score = getMemberRelativeScore(member, squad.selectedMetric);
          return (
            <div
              key={member.id}
              style={{
                padding: '0.65rem 0.85rem',
                borderRadius: 12,
                background: member.isCurrentUser
                  ? 'color-mix(in srgb, var(--brand) 9%, var(--surface))'
                  : 'var(--surface-subtle)',
                border: `1px solid ${member.isCurrentUser ? 'var(--brand)' : 'var(--border)'}`,
              }}
            >
              <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.4rem' }}>
                <div className="row" style={{ gap: '0.55rem' }}>
                  <span
                    className="badge badge-brand tabular"
                    style={{ minWidth: 28, justifyContent: 'center' }}
                  >
                    #{idx + 1}
                  </span>
                  <div>
                    <strong style={{ fontSize: '0.9rem' }}>{member.displayName}</strong>
                    {member.reactionsReceived.length > 0 && (
                      <div className="card-subtitle" style={{ fontSize: '0.73rem' }}>
                        {member.reactionsReceived.slice(-3).join(' · ')}
                      </div>
                    )}
                  </div>
                </div>
                <strong className="tabular" style={{ color: 'var(--brand)', fontSize: '0.9rem' }}>
                  {score.display}
                </strong>
              </div>

              {!member.isCurrentUser && (
                <div className="row-wrap" style={{ marginTop: '0.45rem', gap: '0.3rem' }}>
                  {PRESET_REACTIONS.map((rx) => (
                    <button
                      key={rx}
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ fontSize: '0.74rem', minHeight: 30, padding: '0.2rem 0.5rem' }}
                      onClick={() => sendSquadReaction(member.id, rx)}
                    >
                      {rx}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
