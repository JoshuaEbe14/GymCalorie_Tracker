import React, { useState } from 'react';
import {
  BookOpen,
  Brain,
  Check,
  ExternalLink,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { MemoryCategory } from '../domain/types';
import { useApp } from '../services/appStore';

const SUGGESTED_PROMPTS = [
  'Why did my calorie target change?',
  'Suggest high-protein meals for my remaining macros',
  'My shoulder feels tight on bench press — suggest a swap',
  'How does my sleep and running affect my training today?',
  'Remember that I prefer 40-minute morning workouts',
];

export const CoachView: React.FC = () => {
  const {
    state,
    updateProfile,
    askCoach,
    confirmCoachAction,
    dismissCoachAction,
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
          Following Section 5.1 Privacy Rule 6, AI coaching requires explicit opt-in consent.
          Queries use a pseudonymous ID (<code>{state.profile.pseudonymousAiId}</code>), enforce{' '}
          <code>SafetyGuard</code> and <code>SaferMode</code> redaction at every tool boundary, and
          never invent unverified nutrition math.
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
      {/* Main Chat Panel */}
      <section className="card stack">
        <div className="row-between" style={{ flexWrap: 'wrap' }}>
          <div>
            <h1 className="card-title" style={{ fontSize: '1.2rem' }}>
              <Sparkles size={17} aria-hidden="true" /> EvidFit Domain AI Coach
            </h1>
            <p className="card-subtitle">
              The domain layer reasons; the coach phrases. Verified citations + numeric grounding check.
            </p>
          </div>
          <span className="badge badge-success">
            <ShieldCheck size={12} aria-hidden="true" /> ID: {state.profile.pseudonymousAiId}
          </span>
        </div>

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
        <div className="stack" style={{ maxHeight: 460, overflowY: 'auto', paddingRight: '0.2rem' }} aria-live="polite">
          {state.coachTurns.length === 0 ? (
            <div className="notice-box">
              Ask a question above or tap a quick prompt. Every answer calls allowlisted domain
              tools, checks clinical safety templates first, and resolves citations directly from{' '}
              <code>EvidenceRegistry</code>.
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
                        Clinical Safety Template: {turn.safetyTemplateTriggered}
                      </span>
                    )}
                  </div>

                  <p style={{ margin: '0 0 0.6rem', fontSize: '0.93rem' }}>{turn.responseText}</p>

                  {turn.resolvedCitations.length > 0 && (
                    <div className="row-wrap" style={{ marginBottom: turn.proposedAction ? '0.65rem' : 0 }}>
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
                    <div className="card" style={{ marginTop: '0.5rem' }}>
                      <div className="row-between" style={{ flexWrap: 'wrap' }}>
                        <div>
                          <strong>ActionCard: {turn.proposedAction.title}</strong>
                          <div className="card-subtitle">{turn.proposedAction.description}</div>
                        </div>
                        {turn.proposedAction.status === 'PENDING' ? (
                          <div className="row">
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => confirmCoachAction(turn.turnId, turn.proposedAction!)}
                            >
                              <Check size={14} aria-hidden="true" /> Confirm
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => dismissCoachAction(turn.turnId)}
                            >
                              <X size={14} aria-hidden="true" /> Dismiss
                            </button>
                          </div>
                        ) : (
                          <span className="badge badge-brand">{turn.proposedAction.status}</span>
                        )}
                      </div>
                    </div>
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
            placeholder="Ask about calories, meals, exercise swaps, recovery..."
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

      {/* Long-Term Account-Bound Coach Memory (Module 6) */}
      <section className="card stack">
        <div className="row-between">
          <div>
            <h2 className="card-title">
              <Brain size={16} aria-hidden="true" /> Permanent Coach Memory
            </h2>
            <p className="card-subtitle">
              Bound to your account so preferences survive device upgrades. Inspect, edit, or delete
              any item.
            </p>
          </div>
          <span className="badge">{state.coachMemories.length} saved</span>
        </div>

        <div className="stack">
          {state.coachMemories.map((mem) => (
            <div key={mem.memoryId} className="row-between" style={{ padding: '0.55rem 0', borderBottom: '1px solid var(--border)' }}>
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
            <select id="mem-cat" value={memCategory} onChange={(e) => setMemCategory(e.target.value as MemoryCategory)}>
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
  );
};
