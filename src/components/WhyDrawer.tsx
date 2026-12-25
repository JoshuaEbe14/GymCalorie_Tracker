import React from 'react';
import { BookOpen, ExternalLink, ShieldCheck } from 'lucide-react';
import { EvidenceRegistry } from '../domain/evidenceRegistry';
import { useApp } from '../services/appStore';
import { ModalDialog } from './ModalDialog';

export const WhyDrawer: React.FC = () => {
  const { state, whyDrawerOpen, closeWhyDrawer, selectedDecisionId } = useApp();
  const safer = state.profile.saferModeEnabled;

  const records = selectedDecisionId
    ? [
        ...state.decisionRecords.filter((r) => r.decisionId === selectedDecisionId),
        ...state.decisionRecords.filter((r) => r.decisionId !== selectedDecisionId),
      ]
    : state.decisionRecords;

  return (
    <ModalDialog
      open={whyDrawerOpen}
      onClose={closeWhyDrawer}
      title="Why? — Zero-LLM Evidence & Decision Audit"
    >
      <div className="notice-box">
        <div className="row">
          <ShieldCheck size={18} aria-hidden="true" />
          <strong>Deterministic Audit Trail (Zero LLM Hallucination)</strong>
        </div>
        <p className="card-subtitle" style={{ marginTop: '0.35rem' }}>
          Every nutrition target, phase transition, recovery trim, or exercise swap writes an
          append-only <code>DecisionRecord</code> linked to versioned rules in{' '}
          <code>EvidenceRegistry</code>.
        </p>
      </div>

      {records.length === 0 ? (
        <p className="card-subtitle">
          No decision records yet. Run a Weekly Check-In or complete a workout review to generate
          one.
        </p>
      ) : (
        <div className="stack">
          {records.slice(0, 12).map((rec) => {
            const cites = EvidenceRegistry.cite(rec.ruleIdsApplied);
            const redactCalories = safer && rec.domain === 'NUTRITION_CHECKIN';
            return (
              <article key={rec.decisionId} className="card">
                <div className="row-between" style={{ flexWrap: 'wrap' }}>
                  <span className="badge badge-brand">{rec.domain.replace(/_/g, ' ')}</span>
                  <span className="badge">
                    Confidence: {rec.confidence.level}
                  </span>
                </div>

                <p style={{ margin: '0.6rem 0 0.35rem', fontWeight: 600 }}>
                  {redactCalories
                    ? 'Targets updated via adaptive check-in (calorie numbers redacted while SaferMode is active).'
                    : rec.plainLanguageSummary}
                </p>

                {!redactCalories && (
                  <p className="card-subtitle" style={{ marginBottom: '0.5rem' }}>
                    Change: <strong>{rec.oldValue}</strong> &rarr; <strong>{rec.newValue}</strong>
                  </p>
                )}

                <p className="card-subtitle" style={{ marginBottom: '0.55rem' }}>
                  {rec.confidence.reason} · {new Date(rec.timestamp).toLocaleString()}
                </p>

                <div className="row-wrap">
                  {cites.map((c) => (
                    <a
                      key={c.ruleId}
                      href={c.url}
                      target="_blank"
                      rel="noreferrer"
                      className="citation-link"
                    >
                      <BookOpen size={12} aria-hidden="true" />
                      {c.shortText}
                      <ExternalLink size={11} aria-hidden="true" />
                    </a>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </ModalDialog>
  );
};
