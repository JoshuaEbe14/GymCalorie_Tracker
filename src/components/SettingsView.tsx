import React, { useState } from 'react';
import {
  Bell,
  CloudUpload,
  Download,
  FileUp,
  RefreshCw,
  Shield,
  Smartphone,
  Trash2,
  UserCheck,
  Watch,
} from 'lucide-react';
import { NativeBridge } from '../adapters/nativeBridge';
import type { Sex, TonePreference, WearableSample } from '../domain/types';
import { NotificationEngine, type NotificationCategory } from '../domain/wearablesAndNotifications';
import { useApp } from '../services/appStore';

export const SettingsView: React.FC = () => {
  const {
    state,
    todayTotals,
    recovery,
    updateProfile,
    setThemeOverride,
    setAccentPreset,
    syncWearableDemo,
    linkAccount,
    syncWithCloudServer,
    exportAccountJson,
    exportFoodLogsCsv,
    importExternalCsv,
    deleteAccountPermanently,
    restartOnboarding,
    notify,
  } = useApp();

  const [importStatus, setImportStatus] = useState<string | null>(null);

  const [emailInput, setEmailInput] = useState('');
  const [wearProvider, setWearProvider] = useState<WearableSample['provider']>('APPLE_HEALTHKIT');
  const [simSleep, setSimSleep] = useState(5.7);
  const [simSteps, setSimSteps] = useState(9150);
  const [simKcal, setSimKcal] = useState(460);
  const [simHrv, setSimHrv] = useState(54);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const platform = NativeBridge.getPlatform();
  const remProtein = Math.max(0, state.targets.proteinG - todayTotals.proteinG);

  const previewCategories: NotificationCategory[] = [
    'MISSED_LUNCH',
    'PROTEIN_GAP',
    'POST_WORKOUT_REVIEW',
    'SHORT_SLEEP',
    'DIET_BREAK',
  ];

  return (
    <div className="stack" style={{ gap: '1rem' }}>
      {/* Account Persistence & Cloud Sync (Module 6) */}
      <section className="card stack">
        <div className="row-between" style={{ flexWrap: 'wrap' }}>
          <div>
            <h1 className="card-title" style={{ fontSize: '1.25rem' }}>
              <UserCheck size={17} aria-hidden="true" /> Account Persistence, Sync &amp; Settings
            </h1>
            <p className="card-subtitle">
              Running on: <strong>{platform.toUpperCase()}</strong> ({NativeBridge.isNative() ? 'Native Capacitor Shell' : 'Web / Installable PWA'}) · Offline-first storage active
            </p>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => syncWithCloudServer()}>
            <CloudUpload size={15} aria-hidden="true" /> Sync Cloud API
          </button>
        </div>

        <div className="row-wrap">
          {state.authIdentities.map((id) => (
            <span key={id.identityId} className="badge badge-brand">
              {id.provider}: {id.verifiedEmail ?? id.providerSubject}
            </span>
          ))}
          {state.lastSyncedAt && (
            <span className="badge badge-success">
              Last synced: {new Date(state.lastSyncedAt).toLocaleTimeString()}
            </span>
          )}
        </div>

        <form
          className="row-wrap"
          onSubmit={(e) => {
            e.preventDefault();
            if (!emailInput.trim()) return;
            linkAccount('EMAIL', emailInput);
            setEmailInput('');
          }}
        >
          <input
            type="email"
            placeholder="Link email for permanent cross-device sync..."
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            style={{ flex: 1, minWidth: 220 }}
            autoComplete="email"
          />
          <button type="submit" className="btn btn-primary btn-sm">
            Link Email
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => linkAccount('GOOGLE', emailInput || `${state.profile.displayName.toLowerCase()}@gmail.com`)}
          >
            Link Google Account
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => linkAccount('APPLE', emailInput || `${state.profile.displayName.toLowerCase()}@icloud.com`)}
          >
            Sign in with Apple
          </button>
        </form>
      </section>

      {/* SaferMode, Theme & Tone */}
      <div className="grid-2">
        <section className="card stack">
          <h2 className="card-title">
            <Shield size={16} aria-hidden="true" /> Behavioral Safety &amp; Appearance
          </h2>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={state.profile.saferModeEnabled}
              onChange={(e) => updateProfile({ saferModeEnabled: e.target.checked })}
            />
            <span>
              <strong>SaferMode (MH-3):</strong> Hide calorie numbers &amp; streaks across Dashboard,
              Nutrition, Why? Drawer, and AI Coach tools.
            </span>
          </label>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={state.profile.aiCoachOptIn}
              onChange={(e) => updateProfile({ aiCoachOptIn: e.target.checked })}
            />
            <span>AI Coach Explicit Opt-In Consent</span>
          </label>

          <div className="grid-3">
            <div className="field">
              <label htmlFor="sex-sel">Anatomy Model / Sex</label>
              <select
                id="sex-sel"
                value={state.profile.sex}
                onChange={(e) => updateProfile({ sex: e.target.value as Sex })}
              >
                <option value="MALE">Male (3D &amp; 2D)</option>
                <option value="FEMALE">Female (3D &amp; 2D)</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="tone-sel">Notification Tone (MH-4)</label>
              <select
                id="tone-sel"
                value={state.profile.tonePreference}
                onChange={(e) => updateProfile({ tonePreference: e.target.value as TonePreference })}
              >
                <option value="PLAYFUL">Playful &amp; Zero-Shame</option>
                <option value="NEUTRAL">Neutral Coaching</option>
                <option value="MINIMAL">Minimal</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="theme-sel">Color Scheme</label>
              <select
                id="theme-sel"
                value={state.themeOverride}
                onChange={(e) => setThemeOverride(e.target.value as 'system' | 'light' | 'dark')}
              >
                <option value="dark">Kinora Dark Mode (Default)</option>
                <option value="light">Light Mode</option>
                <option value="system">Match System</option>
              </select>
            </div>
          </div>

          {/* Kinora Dynamic Accent Theme Swatches */}
          <div className="field" style={{ marginBottom: 0 }}>
            <label>Accent Theme (Kinora Style)</label>
            <div className="row-wrap" style={{ gap: '0.45rem', marginTop: '0.2rem' }}>
              {(
                [
                  { id: 'lime', label: 'Kinora Lime', hex: '#9ae600' },
                  { id: 'emerald', label: 'Emerald', hex: '#22c55e' },
                  { id: 'blue', label: 'Electric Blue', hex: '#3b82f6' },
                  { id: 'amber', label: 'Amber', hex: '#f59e0b' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`btn btn-sm ${state.accentPreset === preset.id ? 'btn-primary' : 'btn-ghost'}`}
                  onClick={() => setAccentPreset(preset.id)}
                >
                  <span
                    style={{
                      width: 11,
                      height: 11,
                      borderRadius: '999px',
                      background: preset.hex,
                      border: '1px solid rgba(0,0,0,0.25)',
                    }}
                    aria-hidden="true"
                  />
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <button type="button" className="btn btn-ghost btn-sm" onClick={restartOnboarding}>
            <RefreshCw size={14} aria-hidden="true" /> Re-Run Onboarding &amp; Injury Screen
          </button>
        </section>

        {/* Smartwatch Sync (HealthKit / Health Connect / Garmin / Oura / WHOOP) */}
        <section className="card stack">
          <h2 className="card-title">
            <Watch size={16} aria-hidden="true" /> Wearable Sync &amp; Recovery Simulator
          </h2>
          <p className="card-subtitle">
            Deduplicates watch &gt; chest strap &gt; phone. Test short sleep (&lt;6h) to watch
            readiness drop and emit an automatic <code>RECOVERY_ADJUSTMENT</code> DecisionRecord.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              syncWearableDemo(wearProvider, simSleep, simSteps, simKcal, simHrv);
            }}
            className="stack"
          >
            <div className="grid-2">
              <div className="field">
                <label htmlFor="wear-prov">Wearable Provider</label>
                <select id="wear-prov" value={wearProvider} onChange={(e) => setWearProvider(e.target.value as WearableSample['provider'])}>
                  <option value="APPLE_HEALTHKIT">Apple HealthKit (iOS)</option>
                  <option value="ANDROID_HEALTH_CONNECT">Android Health Connect</option>
                  <option value="GARMIN">Garmin Health API</option>
                  <option value="OURA">Oura Ring v2</option>
                  <option value="WHOOP">WHOOP v2</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="wear-sleep">Sleep Synced (hours)</label>
                <input id="wear-sleep" type="number" step="0.1" min={2} max={12} value={simSleep} onChange={(e) => setSimSleep(Number(e.target.value))} />
              </div>
              <div className="field">
                <label htmlFor="wear-steps">Steps</label>
                <input id="wear-steps" type="number" step="250" value={simSteps} onChange={(e) => setSimSteps(Number(e.target.value))} />
              </div>
              <div className="field">
                <label htmlFor="wear-hrv">HRV (ms)</label>
                <input id="wear-hrv" type="number" value={simHrv} onChange={(e) => setSimHrv(Number(e.target.value))} />
              </div>
            </div>
            <button type="submit" className="btn btn-primary btn-sm">
              Sync Wearable Now
            </button>
          </form>
        </section>
      </div>

      {/* Zero-Shame Push Notifications Preview (MH-4) */}
      <section className="card stack">
        <div className="row-between" style={{ flexWrap: 'wrap' }}>
          <div>
            <h2 className="card-title">
              <Bell size={16} aria-hidden="true" /> Tailored Zero-Shame Notifications (Max 3/day, MH-4)
            </h2>
            <p className="card-subtitle">
              Quiet hours {state.profile.notificationSettings.quietHoursStart} -{' '}
              {state.profile.notificationSettings.quietHoursEnd} · Tone:{' '}
              {state.profile.tonePreference}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={async () => {
              const sample = NotificationEngine.selectMessage(
                'PROTEIN_GAP',
                state.profile.tonePreference,
                { remainingProteinG: remProtein }
              );
              const sent = await NativeBridge.sendLocalNotification(sample.title, sample.body);
              notify(sent ? 'Sent test notification!' : `Preview: "${sample.body}"`);
            }}
          >
            Test Local Notification
          </button>
        </div>

        <div className="grid-2">
          {previewCategories.map((cat) => {
            const msg = NotificationEngine.selectMessage(cat, state.profile.tonePreference, {
              remainingProteinG: remProtein,
              sleepHours: recovery.sleepHours,
              cutWeeks: 12,
            });
            return (
              <div key={cat} className="notice-box">
                <strong>{msg.title}</strong>
                <div className="card-subtitle" style={{ marginTop: '0.2rem' }}>
                  “{msg.body}”
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Install on iPhone, Android & Data Portability */}
      <div className="grid-2">
        <section className="card stack">
          <h2 className="card-title">
            <Smartphone size={16} aria-hidden="true" /> Use as a Standalone App (iPhone &amp; Android)
          </h2>
          <p className="card-subtitle">
            EvidFit works in any browser AND installs as a standalone full-screen mobile app in two
            ways:
          </p>
          <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.88rem', color: 'var(--text-muted)' }}>
            <li>
              <strong>Instant PWA (iPhone Safari):</strong> Tap the Share button &rarr;{' '}
              <em>Add to Home Screen</em>. Launches full-screen with offline caching.
            </li>
            <li>
              <strong>Instant PWA (Android Chrome):</strong> Tap browser menu &rarr;{' '}
              <em>Install app</em>.
            </li>
            <li>
              <strong>Native App Store / Google Play (Capacitor):</strong> Pre-configured with{' '}
              <code>capacitor.config.ts</code>. Run <code>npm run cap:ios</code> (Xcode) or{' '}
              <code>npm run cap:android</code> (Android Studio) for native HealthKit/Health Connect
              and App Store distribution.
            </li>
          </ul>
        </section>

        <section className="card stack">
          <h2 className="card-title">
            <Download size={16} aria-hidden="true" /> Import, Data Portability &amp; Permanent Deletion
          </h2>
          <p className="card-subtitle">
            Switch seamlessly from Hevy, Strong, or MyFitnessPal CSV exports, or export portable
            JSON/CSV archives anytime (App Store / Google Play / GDPR compliant).
          </p>

          <div
            style={{
              padding: '0.7rem 0.85rem',
              borderRadius: 12,
              background: 'var(--surface-subtle)',
              border: '1px solid var(--border)',
            }}
            className="stack"
          >
            <strong style={{ fontSize: '0.86rem' }}>
              <FileUp size={14} style={{ verticalAlign: '-2px', marginRight: 4 }} aria-hidden="true" />
              Import from Hevy / Strong / MyFitnessPal (CSV)
            </strong>
            <input
              type="file"
              accept=".csv,text/csv"
              aria-label="Upload Hevy, Strong, or MyFitnessPal CSV export"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                file.text().then((txt) => {
                  const res = importExternalCsv(txt);
                  setImportStatus(
                    res.rowsImported > 0
                      ? `Imported ${res.rowsImported} rows (${res.format.replace(/_/g, ' ')})`
                      : 'Could not detect Hevy, Strong, or MyFitnessPal CSV columns.'
                  );
                });
              }}
            />
            <div className="row-wrap" style={{ gap: '0.4rem' }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  const sampleHevy =
                    'exercise_title,weight_kg,reps\nBarbell Bench Press,85,5\nBarbell Back Squat,115,5\nRomanian Deadlift,110,6';
                  const res = importExternalCsv(sampleHevy);
                  setImportStatus(`Sample Hevy import: ${res.rowsImported} sets parsed into 1RMs.`);
                }}
              >
                Try Sample Hevy CSV
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  const sampleMfp =
                    'Date,Meal,Food,Calories,Protein,Fat,Carbs,Fiber\n2026-12-28,Lunch,Grilled Salmon Bowl,540,42,18,52,6';
                  const res = importExternalCsv(sampleMfp);
                  setImportStatus(`Sample MyFitnessPal import: ${res.rowsImported} meal logged.`);
                }}
              >
                Try Sample MFP CSV
              </button>
            </div>
            {importStatus && <span className="badge badge-success">{importStatus}</span>}
          </div>

          <div className="row-wrap">
            <button type="button" className="btn btn-primary btn-sm" onClick={exportAccountJson}>
              Export Full JSON Backup
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={exportFoodLogsCsv}>
              Export Food Logs CSV
            </button>
          </div>
          <hr className="divider" />
          {!confirmDelete ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={14} aria-hidden="true" /> Permanently Delete Account Data
            </button>
          ) : (
            <div className="caution-box row-between" style={{ flexWrap: 'wrap' }}>
              <span>Confirm permanent deletion of all local logs &amp; memories?</span>
              <div className="row">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    deleteAccountPermanently();
                    setConfirmDelete(false);
                  }}
                >
                  Yes, Delete All
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
