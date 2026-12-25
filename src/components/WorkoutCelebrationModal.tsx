import React, { useEffect, useState } from 'react';
import { Shuffle, Sparkles, Trophy } from 'lucide-react';
import {
  pickRandomWeightEquivalent,
  type UnlockedAchievement,
  type WeightEquivalentMatch,
} from '../domain/achievements';
import { ModalDialog } from './ModalDialog';

export interface CelebrationPayload {
  sessionLabel: string;
  totalVolumeKg: number;
  completedSets: number;
  durationMinutes: number;
  weightEquivalent: WeightEquivalentMatch;
  newlyUnlockedBadges: UnlockedAchievement[];
}

interface WorkoutCelebrationModalProps {
  celebration: CelebrationPayload | null;
  onClose: () => void;
}

export const WorkoutCelebrationModal: React.FC<WorkoutCelebrationModalProps> = ({
  celebration,
  onClose,
}) => {
  const [match, setMatch] = useState<WeightEquivalentMatch | null>(
    celebration?.weightEquivalent ?? null
  );

  useEffect(() => {
    setMatch(celebration?.weightEquivalent ?? null);
  }, [celebration]);

  const handleShuffle = () => {
    if (!celebration || !match) return;
    setMatch(pickRandomWeightEquivalent(celebration.totalVolumeKg, match.objectId));
  };

  return (
    <ModalDialog
      open={Boolean(celebration)}
      onClose={onClose}
      title="Workout Complete!"
    >
      {celebration && match && (
        <div className="stack" style={{ alignItems: 'center', textAlign: 'center', gap: '0.95rem' }}>
          {/* Cute Hevy-Style Glowing Mascot Badge */}
          <div
            style={{
              width: 108,
              height: 108,
              borderRadius: '999px',
              background:
                'radial-gradient(circle at 30% 30%, color-mix(in srgb, var(--brand) 22%, var(--surface)), color-mix(in srgb, var(--success) 16%, var(--surface-subtle)))',
              border: '2px solid color-mix(in srgb, var(--brand) 32%, var(--border))',
              display: 'grid',
              placeItems: 'center',
              fontSize: '3.2rem',
              boxShadow: '0 10px 28px rgba(37, 99, 235, 0.16)',
            }}
            aria-hidden="true"
          >
            {match.emoji}
          </div>

          <div>
            <span className="badge badge-success" style={{ marginBottom: '0.4rem' }}>
              <Sparkles size={12} aria-hidden="true" /> {celebration.sessionLabel}
            </span>
            <h3
              className="tabular"
              style={{ margin: '0.2rem 0 0', fontSize: '1.45rem', fontWeight: 800 }}
            >
              You lifted {celebration.totalVolumeKg.toLocaleString()} kg!
            </h3>
            <p style={{ margin: '0.4rem 0 0', fontSize: '1.05rem', fontWeight: 700, color: 'var(--brand)' }}>
              That’s equivalent to {match.displayHeadline} {match.emoji}
            </p>
            <p className="card-subtitle" style={{ marginTop: '0.25rem' }}>
              “{match.funFact}”
            </p>
          </div>

          <button type="button" className="btn btn-ghost btn-sm" onClick={handleShuffle}>
            <Shuffle size={14} aria-hidden="true" /> Try Another Fun Object
          </button>

          {/* Compact Session Stats */}
          <div
            className="grid-3"
            style={{ width: '100%', paddingTop: '0.25rem' }}
          >
            <div style={{ padding: '0.65rem', borderRadius: 12, background: 'var(--surface-subtle)' }}>
              <div className="metric-label">Total Weight</div>
              <div className="tabular" style={{ fontWeight: 800, fontSize: '1.05rem' }}>
                {celebration.totalVolumeKg.toLocaleString()} kg
              </div>
            </div>
            <div style={{ padding: '0.65rem', borderRadius: 12, background: 'var(--surface-subtle)' }}>
              <div className="metric-label">Sets</div>
              <div className="tabular" style={{ fontWeight: 800, fontSize: '1.05rem' }}>
                {celebration.completedSets}
              </div>
            </div>
            <div style={{ padding: '0.65rem', borderRadius: 12, background: 'var(--surface-subtle)' }}>
              <div className="metric-label">Duration</div>
              <div className="tabular" style={{ fontWeight: 800, fontSize: '1.05rem' }}>
                {celebration.durationMinutes} min
              </div>
            </div>
          </div>

          {/* Newly Unlocked Badges */}
          {celebration.newlyUnlockedBadges.length > 0 && (
            <div className="notice-box" style={{ width: '100%', textAlign: 'start' }}>
              <div className="row" style={{ marginBottom: '0.45rem' }}>
                <Trophy size={16} color="var(--brand)" aria-hidden="true" />
                <strong>New Achievement{celebration.newlyUnlockedBadges.length > 1 ? 's' : ''} Unlocked!</strong>
              </div>
              <div className="stack" style={{ gap: '0.4rem' }}>
                {celebration.newlyUnlockedBadges.map((b) => (
                  <div key={b.id} className="row" style={{ fontSize: '0.88rem' }}>
                    <span style={{ fontSize: '1.25rem' }}>{b.emoji}</span>
                    <div>
                      <strong>{b.title}</strong>
                      <div className="card-subtitle" style={{ marginTop: 0 }}>
                        {b.description}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <button type="button" className="btn btn-primary" style={{ width: '100%' }} onClick={onClose}>
            Awesome!
          </button>
        </div>
      )}
    </ModalDialog>
  );
};
