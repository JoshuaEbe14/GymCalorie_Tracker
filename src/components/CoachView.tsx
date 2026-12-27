import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Brain,
  Check,
  ExternalLink,
  History,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { MemoryCategory, ProposedActionCard } from '../domain/types';
import { useApp } from '../services/appStore';

const SUGGESTED_PROMPTS = [
  'Lower calories by 150',
  'Log 150g chicken breast',
  'My shoulder feels tight on bench press — suggest a swap',
  'Switch to Travel / Home Gym',
  'Shift my workout by 1 day',
  'Remember that I prefer 40-minute morning workouts',
];

const ActionProposalBox: React.FC<{
  action: ProposedActionCard;
  onConfirm: () => void;
  onDismiss: () => void;
  proactive?: boolean;
}> = ({ action, onConfirm, onDismiss, proactive = false }) => {
  const tierLabel =
    action.guardrailTier === 'FREE_CONFIRM'
      ? 'Freely Editable · Confirm Required'
      : 'Guardrailed · SafetyGuard Checked';

  return (
    <div
      className="card"
      style={{
        marginTop: proactive ? 0 : '0.55rem',
        padding: '0.85rem 0.95rem',
        background: proactive
          ? 'color-mix(in srgb, var(--brand) 7%, var(--surface))'
          : 'var(--surface)',
        borderColor: proactive
          ? 'color-mix(in srgb, var(--brand) 40%, var(--border))'
          : 'var(--border)',
      }}
    >
      <div className="row-wrap" style={{ gap: '0.35rem', marginBottom: '0.35rem' }}>
        {proactive && <span className="badge badge-brand">Proactive Check-In</span>}
        <span className="badge badge-success">
          <ShieldCheck size={11} aria-hidden="true" /> {tierLabel}
        </span>
        {action.ruleIds?.map((rid) => (
          <span key={rid} className="badge">
            Rule {rid}
          </span>
        ))}
      </div>

      <strong style={{ display: 'block', fontSize: '0.94rem' }}>{action.title}</strong>
      <div className="card-subtitle" style={{ marginTop: '0.15rem' }}>
        {action.description}
      </div>

      {(action.beforeSummary || action.afterSummary) && (
        <div
          className="row-wrap"
          style={{
            marginTop: '0.55rem',
            padding: '0.5rem 0.65rem',
            borderRadius: 10,
            background: 'var(--surface-subtle)',
            fontSize: '0.82rem',
            gap: '0.45rem',
          }}
        >
          {action.beforeSummary && (
            <span style={{ color: 'var(--text-muted)' }}>
              <strong>Before:</strong> {action.beforeSummary}
            </span>
          )}
          <ArrowRight size={13} color="var(--brand)" aria-hidden="true" />
          {action.afterSummary && (
            <span style={{ color: 'var(--text)', fontWeight: 600 }}>
              <strong>After:</strong> {action.afterSummary}
            </span>
          )}
        </div>
      )}

      {action.validationNote && (
        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
          {action.validationNote}
        </div>
      )}

      <div className="row-between" style={{ marginTop: '0.65rem', flexWrap: 'wrap', gap: '0.4rem' }}>
        <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
          Nothing changes until you tap Confirm. Reversible with 1-tap Undo.
        </span>
        {action.status === 'PENDING' ? (
          <div className="row" style={{ gap: '0.4rem' }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={onConfirm}>
              <Check size={14} aria-hidden="true" /> Confirm
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onDismiss}>
              <X size={14} aria-hidden="true" /> Dismiss
            </button>
          </div>
        ) : (
          <span className={`badge ${action.status === 'CONFIRMED' ? 'badge-success' : 'badge-warm'}`}>
            {action.status}
          </span>
        )}
      </div>
    </div>
  );
};

export const CoachView: React.FC = () => {
  const {
    state,
    updateProfile,
    askCoach,
    proactiveCheckIns,
    confirmCoachAction,
    dismissCoachAction,
    undoCoachAction,
    addCoachMemory,
    deleteCoachMemory,
  } = useApp();

  const [input, setInput] = useState('');
  const [memCategory, setMemCategory] = useState<MemoryCategory>('PREFERENCE');
  const [memText, setMemText] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    askCoach(input.trim());
    setInput('');
  };

  if (!state.profile.aiCoachOptIn) {
    return (
      <section className="card stack">
        <div className="row">
          <Sparkles size={22} color="var(--brand)" aria-hidden="true" />
          <h1 className="card-title">Domain-Grounded AI Coach (Opt-In Required)</h1>
        </div>
        <p className="card-subtitle">
          Following Privacy Rule 6, AI coaching requires explicit opt-in consent. Queries use a
          pseudonymous ID (<code>{state.profile.pseudonymousAiId}</code>), validate every proposed
          change through <code>SafetyGuard</code>, require your confirmation with a Before/After
          preview, and keep a 1-tap Undo history.
        </p>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => updateProfile({ aiCoachOptIn: true })}
        >
          Enable AI Coach (Explicit Opt-In)
        </button>
      </section>
    );
  }

  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      {/* Main Chat & Proactive Check-Ins Panel */}
      <section className="card stack">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
          <div>
            <h1 className="card-title" style={{ fontSize: '1.2rem' }}>
              <Sparkles size={17} aria-hidden="true" /> EvidFit AI Coach
            </h1>
            <p className="card-subtitle">
              Proposes structured changes → SafetyGuard validates → You confirm → 1-tap Undo.
            </p>
          </div>
          <div className="row-wrap" style={{ gap: '0.35rem' }}>
            <span className="badge badge-brand tabular" title="Per-user daily AI usage limit">
              Chat {state.aiQuota.chatCallsUsed}/{state.aiQuota.chatCallsLimit} · Photos{' '}
              {state.aiQuota.photoCallsUsed}/{state.aiQuota.photoCallsLimit}
            </span>
            <span className="badge badge-success">
              <ShieldCheck size={12} aria-hidden="true" /> {state.profile.pseudonymousAiId}
            </span>
          </div>
        </div>

        {/* Permission Guardrails Strip */}
        <div
          style={{
            padding: '0.55rem 0.75rem',
            borderRadius: 10,
            background: 'var(--surface-subtle)',
            fontSize: '0.78rem',
            color: 'var(--text-muted)',
          }}
        >
          <strong style={{ color: 'var(--text)' }}>Coach Permissions:</strong> Can propose meal logs,
          swaps, schedule shifts &amp; travel mode (with confirm); calories/protein/volume within{' '}
          <code>SafetyGuard</code>. <strong>Never</strong> alters safety floors, injury screens, or
          gives medical advice.
        </div>

        {/* Proactive Coach Check-Ins */}
        {proactiveCheckIns.length > 0 && (
          <div className="stack" style={{ gap: '0.6rem' }}>
            {proactiveCheckIns.map((card) => (
              <ActionProposalBox
                key={card.id}
                action={card}
                proactive
                onConfirm={() => confirmCoachAction(null, card)}
                onDismiss={() => dismissCoachAction(null, card.id)}
              />
            ))}
          </div>
        )}

        {/* Prompt chips */}
        <div className="row-wrap">
          {SUGGESTED_PROMPTS.map((p) => (
            <button
              key={p}
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => askCoach(p)}
            >
              {p}
            </button>
          ))}
        </div>

        {/* Conversation history */}
        <div
          className="stack"
          style={{ maxHeight: 460, overflowY: 'auto', paddingRight: '0.2rem' }}
          aria-live="polite"
        >
          {state.coachTurns.length === 0 ? (
            <div className="notice-box">
              Ask a question or request a plan change above. The assistant proposes a structured
              Before/After card checked by <code>SafetyGuard</code> — nothing changes until you tap{' '}
              <strong>Confirm</strong>.
            </div>
          ) : (
            state.coachTurns.map((turn) => (
              <div key={turn.turnId} className="stack" style={{ gap: '0.45rem' }}>
                <div
                  style={{
                    alignSelf: 'flex-end',
                    background: 'var(--brand)',
                    color: 'var(--brand-text)',
                    padding: '0.6rem 0.9rem',
                    borderRadius: '14px 14px 4px 14px',
                    maxWidth: '88%',
                    fontSize: '0.92rem',
                    fontWeight: 500,
                  }}
                >
                  {turn.query}
                </div>

                <div
                  className="card"
                  style={{
                    background: 'var(--surface-subtle)',
                    borderRadius: '14px 14px 14px 4px',
                    padding: '0.85rem 1rem',
                  }}
                >
                  <div className="row-wrap" style={{ marginBottom: '0.45rem' }}>
                    {turn.toolCallsExecuted.map((tool) => (
                      <span key={tool} className="badge">
                        tool: {tool}
                      </span>
                    ))}
                    <span className={`badge ${turn.numericCheckPassed ? 'badge-success' : 'badge-warm'}`}>
                      {turn.numericCheckPassed ? 'Numeric Check: Grounded' : 'Numeric Check: Flagged'}
                    </span>
                    {turn.safetyTemplateTriggered && (
                      <span className="badge badge-warm">
                        Safety Check: {turn.safetyTemplateTriggered}
                      </span>
                    )}
                  </div>

                  <p style={{ margin: '0 0 0.6rem', fontSize: '0.93rem' }}>{turn.responseText}</p>

                  {turn.resolvedCitations.length > 0 && (
                    <div
                      className="row-wrap"
                      style={{ marginBottom: turn.proposedAction ? '0.65rem' : 0 }}
                    >
                      {turn.resolvedCitations.map((c) => (
                        <a
                          key={c.ruleId}
                          href={c.url}
                          target="_blank"
                          rel="noreferrer"
                          className="citation-link"
                        >
                          <BookOpen size={11} aria-hidden="true" />
                          {c.shortText}
                          <ExternalLink size={10} aria-hidden="true" />
                        </a>
                      ))}
                    </div>
                  )}

                  {turn.proposedAction && (
                    <ActionProposalBox
                      action={turn.proposedAction}
                      onConfirm={() => confirmCoachAction(turn.turnId, turn.proposedAction!)}
                      onDismiss={() => dismissCoachAction(turn.turnId)}
                    />
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* IME-safe Chat Input Form */}
        <form onSubmit={handleSubmit} className="row">
          <label htmlFor="coach-chat-input" className="visually-hidden">
            Ask EvidFit Coach
          </label>
          <input
            id="coach-chat-input"
            type="text"
            placeholder="e.g., Lower calories by 150, log 150g chicken, swap bench press..."
            value={input}
            enterKeyHint="send"
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && e.nativeEvent.isComposing) {
                e.preventDefault();
              }
            }}
          />
          <button type="submit" className="btn btn-primary">
            <Send size={16} aria-hidden="true" /> Send
          </button>
        </form>
      </section>

      {/* Right Column: Applied Changes Undo History + Permanent Coach Memory */}
      <div className="stack" style={{ gap: '1rem' }}>
        {/* Applied Coach Changes with One-Tap Undo */}
        <section className="card stack">
          <div className="row-between">
            <div>
              <h2 className="card-title">
                <History size={16} aria-hidden="true" /> Applied Coach Changes (1-Tap Undo)
              </h2>
              <p className="card-subtitle">
                Every confirmed AI proposal is logged with its before/after snapshot and can be
                reverted anytime.
              </p>
            </div>
            <span className="badge badge-brand tabular">{state.appliedCoachActions.length}</span>
          </div>

          {state.appliedCoachActions.length === 0 ? (
            <div className="notice-box" style={{ fontSize: '0.84rem' }}>
              No AI changes applied yet. Confirm a proactive check-in or chat proposal to see it
              tracked here with one-tap undo.
            </div>
          ) : (
            <div className="stack" style={{ gap: '0.55rem' }}>
              {state.appliedCoachActions.slice(0, 8).map((entry) => (
                <div
                  key={entry.historyId}
                  style={{
                    padding: '0.65rem 0.8rem',
                    borderRadius: 12,
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div className="row-between" style={{ gap: '0.4rem', flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '0.86rem' }}>{entry.title}</strong>
                    {entry.undoneAt ? (
                      <span className="badge badge-warm">Undone</span>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => undoCoachAction(entry.historyId)}
                      >
                        <RotateCcw size={12} aria-hidden="true" /> Undo
                      </button>
                    )}
                  </div>
                  <div className="card-subtitle" style={{ fontSize: '0.78rem', marginTop: '0.2rem' }}>
                    {entry.beforeSummary} → <strong>{entry.afterSummary}</strong>
                  </div>
                  <div className="row-wrap" style={{ marginTop: '0.3rem', gap: '0.3rem' }}>
                    {entry.ruleIds.map((r) => (
                      <span key={r} className="badge">
                        {r}
                      </span>
                    ))}
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      {new Date(entry.appliedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Long-Term Account-Bound Coach Memory (Module 6) */}
        <section className="card stack">
          <div className="row-between">
            <div>
              <h2 className="card-title">
                <Brain size={16} aria-hidden="true" /> Permanent Coach Memory
              </h2>
              <p className="card-subtitle">
                Bound to your account so preferences survive device upgrades. Inspect or delete any
                item.
              </p>
            </div>
            <span className="badge">{state.coachMemories.length} saved</span>
          </div>

          <div className="stack">
            {state.coachMemories.map((mem) => (
              <div
                key={mem.memoryId}
                className="row-between"
                style={{ padding: '0.55rem 0', borderBottom: '1px solid var(--border)' }}
              >
                <div>
                  <span className="badge badge-brand" style={{ marginBottom: '0.25rem' }}>
                    {mem.category.replace(/_/g, ' ')}
                  </span>
                  <div style={{ fontSize: '0.9rem' }}>{mem.factText}</div>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-label="Delete memory"
                  onClick={() => deleteCoachMemory(mem.memoryId)}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!memText.trim()) return;
              addCoachMemory(memCategory, memText);
              setMemText('');
            }}
            className="stack"
          >
            <div className="field">
              <label htmlFor="mem-cat">Add Memory Category</label>
              <select
                id="mem-cat"
                value={memCategory}
                onChange={(e) => setMemCategory(e.target.value as MemoryCategory)}
              >
                <option value="PREFERENCE">Preference</option>
                <option value="GOAL_CONTEXT">Goal Context</option>
                <option value="TRAINING_NOTE">Training Note</option>
                <option value="DIET_HABIT">Diet Habit</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="mem-fact">Fact to Remember</label>
              <input
                id="mem-fact"
                type="text"
                placeholder="e.g., Travel every second Thursday — switch to Hotel Gym"
                value={memText}
                onChange={(e) => setMemText(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary btn-sm">
              Save Memory Fact
            </button>
          </form>
        </section>
      </div>
    </div>
  );
};
