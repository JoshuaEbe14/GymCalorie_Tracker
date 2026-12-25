import React from 'react';
import { RefreshCw, Watch } from 'lucide-react';
import type { WearableSample } from '../domain/types';
import { useApp } from '../services/appStore';

interface RingProps {
  value: number;
  max: number;
  label: string;
  sublabel: string;
  color: string;
  unit?: string;
}

export const CircularRing: React.FC<RingProps> = ({
  value,
  max,
  label,
  sublabel,
  color,
  unit = 'kcal',
}) => {
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const pct = Math.min(1, Math.max(0, value / Math.max(1, max)));
  const dashOffset = circumference * (1 - pct);

  return (
    <div className="ring-tile">
      <div className="ring-wrap">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke="var(--surface-subtle)"
            strokeWidth="9"
          />
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ transition: 'stroke-dashoffset 0.35s ease' }}
          />
        </svg>
        <div className="ring-center">
          <span className="ring-num">{Math.round(value).toLocaleString()}</span>
          <span className="ring-unit">{unit}</span>
        </div>
      </div>
      <div>
        <div style={{ fontSize: '0.84rem', fontWeight: 700 }}>{label}</div>
        <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>{sublabel}</div>
      </div>
    </div>
  );
};

export const MacroTargetsCard: React.FC<{
  protein: number;
  proteinTarget: number;
  carbs: number;
  carbsTarget: number;
  fat: number;
  fatTarget: number;
  fiber: number;
  fiberTarget: number;
  saferMode: boolean;
}> = ({
  protein,
  proteinTarget,
  carbs,
  carbsTarget,
  fat,
  fatTarget,
  fiber,
  fiberTarget,
  saferMode,
}) => {
  const rows = [
    { name: 'Protein', val: protein, max: proteinTarget, color: 'var(--protein)' },
    ...(saferMode
      ? []
      : [
          { name: 'Net Carbs', val: carbs, max: carbsTarget, color: 'var(--carbs)' },
          { name: 'Fat', val: fat, max: fatTarget, color: 'var(--fat)' },
        ]),
    { name: 'Fiber', val: fiber, max: fiberTarget, color: 'var(--fiber)' },
  ];

  return (
    <div className="stack" style={{ gap: '0.72rem' }}>
      {rows.map((r) => {
        const pct = Math.min(100, Math.round((r.val / Math.max(1, r.max)) * 100));
        return (
          <div key={r.name} className="macro-bar-row">
            <div className="macro-bar-header">
              <span style={{ fontWeight: 600 }}>{r.name}</span>
              <span className="tabular" style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                <strong style={{ color: 'var(--text)' }}>{r.val}g</strong> / {r.max}g · {pct}%
              </span>
            </div>
            <div className="macro-bar-track">
              <div
                className="macro-bar-fill"
                style={{ width: `${pct}%`, background: r.color }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};

export const SmartwatchAutoStrip: React.FC<{ onOpenSettings?: () => void }> = () => {
  const { state, dedupedWearables, todayIso, autoSyncSmartwatchNow, updateSmartwatchSettings } =
    useApp();

  const todayWatch = dedupedWearables.filter((s) => s.date === todayIso);
  const steps = todayWatch.find((s) => s.type === 'STEPS')?.value ?? 0;
  const activeKcal = todayWatch.find((s) => s.type === 'ACTIVE_KCAL')?.value ?? 0;
  const sleep = todayWatch.find((s) => s.type === 'SLEEP_HOURS')?.value ?? 7.4;

  const providers: Array<{ value: WearableSample['provider']; label: string }> = [
    { value: 'APPLE_HEALTHKIT', label: 'Apple Watch' },
    { value: 'ANDROID_HEALTH_CONNECT', label: 'Health Connect' },
    { value: 'GARMIN', label: 'Garmin' },
    { value: 'OURA', label: 'Oura Ring' },
    { value: 'WHOOP', label: 'WHOOP' },
  ];

  return (
    <div className="watch-strip">
      <div className="row" style={{ gap: '0.75rem' }}>
        <span className="live-dot" aria-hidden="true" />
        <Watch size={19} color="var(--success)" aria-hidden="true" />
        <div>
          <div className="row-wrap" style={{ gap: '0.4rem' }}>
            <strong style={{ fontSize: '0.9rem' }}>{state.smartwatch.deviceName}</strong>
            <span className="badge badge-success">
              {state.smartwatch.autoSyncEnabled ? 'Auto-Sync Live' : 'Manual Sync'}
            </span>
          </div>
          <div className="card-subtitle tabular" style={{ marginTop: 1 }}>
            {!state.profile.saferModeEnabled && <>~{activeKcal} active kcal · </>}
            {steps.toLocaleString()} / {state.smartwatch.dailyStepGoal.toLocaleString()} steps ·{' '}
            {sleep.toFixed(1)}h sleep · Synced{' '}
            {new Date(state.smartwatch.lastSyncedAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </div>
        </div>
      </div>

      <div className="row-wrap" style={{ gap: '0.45rem' }}>
        <select
          aria-label="Connected smartwatch"
          value={state.smartwatch.provider}
          onChange={(e) => autoSyncSmartwatchNow(e.target.value as WearableSample['provider'])}
          style={{ width: 'auto', minHeight: 36, padding: '0.25rem 0.6rem', fontSize: '0.82rem' }}
        >
          {providers.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() =>
            updateSmartwatchSettings({ autoSyncEnabled: !state.smartwatch.autoSyncEnabled })
          }
          title="Toggle automatic background watch sync"
        >
          Auto: {state.smartwatch.autoSyncEnabled ? 'On' : 'Off'}
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => autoSyncSmartwatchNow()}
        >
          <RefreshCw size={13} aria-hidden="true" /> Sync Now
        </button>
      </div>
    </div>
  );
};
