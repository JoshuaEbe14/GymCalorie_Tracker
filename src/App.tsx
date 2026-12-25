import React, { useEffect, useState } from 'react';
import {
  Activity,
  Download,
  Dumbbell,
  FileBarChart2,
  HelpCircle,
  LayoutDashboard,
  Settings,
  Shield,
  Sparkles,
  Utensils,
} from 'lucide-react';
import { NativeBridge } from './adapters/nativeBridge';
import { CoachView } from './components/CoachView';
import { DashboardView } from './components/DashboardView';
import { NutritionView } from './components/NutritionView';
import { OnboardingWizard } from './components/OnboardingWizard';
import { ProgressView } from './components/ProgressView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { TrainingView } from './components/TrainingView';
import { WhyDrawer } from './components/WhyDrawer';
import { AppProvider, useApp } from './services/appStore';

type TabKey = 'dashboard' | 'nutrition' | 'training' | 'reports' | 'progress' | 'coach' | 'settings';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const NAV_ITEMS: Array<{ key: TabKey; label: string; icon: React.ComponentType<{ size?: number }> }> = [
  { key: 'dashboard', label: 'Today', icon: LayoutDashboard },
  { key: 'nutrition', label: 'Diary', icon: Utensils },
  { key: 'training', label: 'Workout', icon: Dumbbell },
  { key: 'reports', label: 'Reports', icon: FileBarChart2 },
  { key: 'progress', label: 'Trends', icon: Activity },
  { key: 'coach', label: 'Coach', icon: Sparkles },
  { key: 'settings', label: 'Settings', icon: Settings },
];

const AppShell: React.FC = () => {
  const { state, loaded, openWhyDrawer, toastMessage } = useApp();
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

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    NativeBridge.initNativeShell(mq.matches);
    const onChange = (e: MediaQueryListEvent) => NativeBridge.initNativeShell(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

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

  return (
    <div className="app-shell">
      {/* Desktop / Tablet Sidebar */}
      <aside className="sidebar" aria-label="Primary navigation">
        <div className="topbar-brand" style={{ padding: '0.35rem 0.65rem 1rem' }}>
          <div className="brand-mark">EF</div>
          <div>
            <div>EvidFit</div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 500 }}>
              Science-Backed Tracker
            </div>
          </div>
        </div>

        <nav className="stack" style={{ gap: '0.25rem', flex: 1 }}>
          {NAV_ITEMS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              className="sidebar-nav-btn"
              aria-current={activeTab === key ? 'page' : undefined}
              onClick={() => setActiveTab(key)}
            >
              <Icon size={18} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="stack" style={{ paddingTop: '0.75rem', borderTop: '1px solid var(--border)' }}>
          {state.profile.saferModeEnabled && (
            <span className="badge badge-success">
              <Shield size={12} aria-hidden="true" /> SaferMode Active
            </span>
          )}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => openWhyDrawer()}>
            <HelpCircle size={15} aria-hidden="true" /> Why? Audit Log
          </button>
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
                <Download size={14} aria-hidden="true" /> Install App
              </button>
            )}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => openWhyDrawer()}>
              <HelpCircle size={15} aria-hidden="true" /> Why?
            </button>
          </div>
        </header>

        <main className="content-container">
          {activeTab === 'dashboard' && <DashboardView onNavigate={setActiveTab} />}
          {activeTab === 'nutrition' && <NutritionView />}
          {activeTab === 'training' && <TrainingView />}
          {activeTab === 'reports' && <ReportsView />}
          {activeTab === 'progress' && <ProgressView />}
          {activeTab === 'coach' && <CoachView />}
          {activeTab === 'settings' && <SettingsView />}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav className="bottom-nav" aria-label="Mobile navigation">
        {NAV_ITEMS.map(({ key, label, icon: Icon }) => (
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
