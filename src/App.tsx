import React, { useEffect, useLayoutEffect, useState } from 'react';
import {
  Activity,
  Download,
  Dumbbell,
  FileBarChart2,
  HelpCircle,
  LayoutDashboard,
  Moon,
  Settings,
  Shield,
  Sparkles,
  Sun,
  Utensils,
} from 'lucide-react';
import { NativeBridge } from './adapters/nativeBridge';
import { CoachView } from './components/CoachView';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NutritionView } from './components/NutritionView';
import { OnboardingWizard } from './components/OnboardingWizard';
import { ProgressView } from './components/ProgressView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { TrainingView } from './components/TrainingView';
import { WhyDrawer } from './components/WhyDrawer';
import { SectionThemeContext, sectionThemeForTab } from './components/sectionTheme';
import { AppProvider, useApp } from './services/appStore';

type TabKey = 'dashboard' | 'nutrition' | 'training' | 'reports' | 'progress' | 'coach' | 'settings';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const NAV_ITEMS: Array<{
  key: TabKey;
  label: string;
  section: 'OVERVIEW' | 'TRAINING' | 'HEALTH & AI';
  icon: React.ComponentType<{ size?: number }>;
}> = [
  { key: 'dashboard', label: 'Today', section: 'OVERVIEW', icon: LayoutDashboard },
  { key: 'progress', label: 'Trends', section: 'OVERVIEW', icon: Activity },
  { key: 'training', label: 'Workout', section: 'TRAINING', icon: Dumbbell },
  { key: 'reports', label: 'Reports', section: 'TRAINING', icon: FileBarChart2 },
  { key: 'nutrition', label: 'Diary', section: 'HEALTH & AI', icon: Utensils },
  { key: 'coach', label: 'Coach', section: 'HEALTH & AI', icon: Sparkles },
  { key: 'settings', label: 'Settings', section: 'HEALTH & AI', icon: Settings },
];

const MOBILE_NAV_ORDER: TabKey[] = [
  'dashboard',
  'nutrition',
  'training',
  'reports',
  'progress',
  'coach',
  'settings',
];

const AppShell: React.FC = () => {
  const { state, loaded, proactiveCheckIns, setThemeOverride, openWhyDrawer, toastMessage } = useApp();
  const [activeTab, setActiveTab] = useState<TabKey>(() => {
    const param = new URLSearchParams(window.location.search).get('tab');
    if (
      param &&
      ['dashboard', 'nutrition', 'training', 'reports', 'progress', 'coach', 'settings'].includes(param)
    ) {
      return param as TabKey;
    }
    return 'dashboard';
  });
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const isDarkActive =
    state.themeOverride === 'dark' ||
    (state.themeOverride === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    NativeBridge.initNativeShell(mq.matches);
    const onChange = (e: MediaQueryListEvent) => NativeBridge.initNativeShell(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Each tab has its own colour theme (see styles/tokens.css). Set before paint so a tab never
  // flashes in the previous tab's colours.
  const section = state.profile.onboardingComplete ? sectionThemeForTab(activeTab) : 'core';
  useLayoutEffect(() => {
    document.documentElement.setAttribute('data-section', section);
  }, [section]);

  // Keep the browser / status-bar colour in step with the page background
  useEffect(() => {
    const sync = () => {
      const meta = document.querySelector('meta[name="theme-color"]');
      const background = getComputedStyle(document.body).backgroundColor;
      if (meta && background) meta.setAttribute('content', background);
    };
    // One frame later, so the theme attribute set by the store's own effect is already applied
    const frame = requestAnimationFrame(sync);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', sync);
    return () => {
      cancelAnimationFrame(frame);
      mq.removeEventListener('change', sync);
    };
  }, [section, state.themeOverride]);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  if (!loaded) {
    return (
      <main className="content-container" style={{ paddingTop: '3rem', textAlign: 'center' }}>
        <p className="card-subtitle">Loading your offline-first EvidFit data...</p>
      </main>
    );
  }

  if (!state.profile.onboardingComplete) {
    return (
      <>
        <OnboardingWizard />
        {toastMessage && (
          <div className="toast" role="status" aria-live="polite">
            {toastMessage}
          </div>
        )}
      </>
    );
  }

  const handleInstallClick = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    setInstallPrompt(null);
  };

  const toggleLightDark = () => {
    setThemeOverride(isDarkActive ? 'light' : 'dark');
  };

  const sections: Array<'OVERVIEW' | 'TRAINING' | 'HEALTH & AI'> = [
    'OVERVIEW',
    'TRAINING',
    'HEALTH & AI',
  ];

  const mobileNavItems = MOBILE_NAV_ORDER.map(
    (k) => NAV_ITEMS.find((n) => n.key === k)!
  );

  return (
    <div className="app-shell">
      {/* Grouped desktop / tablet sidebar */}
      <aside className="sidebar" aria-label="Primary navigation">
        <div className="topbar-brand" style={{ padding: '0.25rem 0.65rem 0.75rem' }}>
          <div className="brand-mark">EF</div>
          <div>
            <div style={{ fontWeight: 800 }}>EvidFit</div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}>
              Performance &amp; Nutrition
            </div>
          </div>
        </div>

        <nav className="stack" style={{ gap: '0.15rem', flex: 1 }}>
          {sections.map((sec) => (
            <div key={sec} className="stack" style={{ gap: '0.15rem' }}>
              <div className="sidebar-section-label">{sec}</div>
              {NAV_ITEMS.filter((item) => item.section === sec).map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  type="button"
                  className="sidebar-nav-btn"
                  aria-current={activeTab === key ? 'page' : undefined}
                  onClick={() => setActiveTab(key)}
                >
                  <Icon size={18} />
                  <span style={{ flex: 1 }}>{label}</span>
                  {key === 'coach' && proactiveCheckIns.length > 0 && (
                    <span className="badge badge-brand tabular" style={{ fontSize: '0.68rem', padding: '0.1rem 0.42rem' }}>
                      {proactiveCheckIns.length}
                    </span>
                  )}
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="stack" style={{ gap: '0.5rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border)' }}>
          {state.profile.saferModeEnabled && (
            <span className="badge badge-success">
              <Shield size={12} aria-hidden="true" /> SaferMode Active
            </span>
          )}
          <div className="sidebar-profile-chip">
            <div className="sidebar-avatar" aria-hidden="true">
              {state.profile.displayName.charAt(0).toUpperCase()}
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: '0.84rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {state.profile.displayName}
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                {state.trainingGoalPreset.replace(/_/g, ' ')}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ minHeight: 32, padding: '0.2rem 0.45rem' }}
              aria-label="Open Why audit log"
              onClick={() => openWhyDrawer()}
              title="Why? Audit Log"
            >
              <HelpCircle size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="main-area">
        <header className="topbar">
          <div className="topbar-brand">
            <div className="brand-mark">EF</div>
            <span>EvidFit</span>
          </div>
          <div className="topbar-actions">
            {installPrompt && (
              <button type="button" className="btn btn-primary btn-sm" onClick={handleInstallClick}>
                <Download size={14} aria-hidden="true" /> Install
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={toggleLightDark}
              aria-label={isDarkActive ? 'Switch to light theme' : 'Switch to dark theme'}
              title={isDarkActive ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {isDarkActive ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => openWhyDrawer()}>
              <HelpCircle size={15} aria-hidden="true" /> Why?
            </button>
          </div>
        </header>

        <main className="content-container">
          <SectionThemeContext.Provider value={section}>
            <ErrorBoundary key={activeTab} title="Page failed to load">
              {activeTab === 'dashboard' && <DashboardView onNavigate={setActiveTab} />}
              {activeTab === 'nutrition' && <NutritionView />}
              {activeTab === 'training' && <TrainingView />}
              {activeTab === 'reports' && <ReportsView />}
              {activeTab === 'progress' && <ProgressView />}
              {activeTab === 'coach' && <CoachView />}
              {activeTab === 'settings' && <SettingsView />}
            </ErrorBoundary>
          </SectionThemeContext.Provider>
        </main>
      </div>

      {/* Mobile bottom tab bar */}
      <nav className="bottom-nav" aria-label="Mobile navigation">
        {mobileNavItems.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            className="bottom-nav-btn"
            aria-current={activeTab === key ? 'page' : undefined}
            onClick={() => {
              setActiveTab(key);
              NativeBridge.hapticTap('LIGHT');
            }}
          >
            <Icon size={20} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <WhyDrawer />

      {toastMessage && (
        <div className="toast" role="status" aria-live="polite">
          {toastMessage}
        </div>
      )}
    </div>
  );
};

export const App: React.FC = () => (
  <AppProvider>
    <AppShell />
  </AppProvider>
);

export default App;
