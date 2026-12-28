import React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AppProvider } from '../../services/appStore';
import { CoachView } from '../CoachView';
import { DashboardView } from '../DashboardView';
import { NutritionView } from '../NutritionView';
import { ProgressView } from '../ProgressView';
import { ReportsView } from '../ReportsView';
import { SettingsView } from '../SettingsView';
import { TrainingView } from '../TrainingView';

describe('All App Views Render Without Crashing', () => {
  const noop = () => undefined;

  it('renders DashboardView (Today)', () => {
    const html = renderToString(
      React.createElement(AppProvider, null, React.createElement(DashboardView, { onNavigate: noop }))
    );
    expect(html).toContain('Energy Summary');
  });

  it('renders NutritionView (Diary)', () => {
    const html = renderToString(
      React.createElement(AppProvider, null, React.createElement(NutritionView))
    );
    expect(html).toContain('Food Diary');
    expect(html).toContain('3D Body Fat');
  });

  it('renders TrainingView (Workout)', () => {
    const html = renderToString(
      React.createElement(AppProvider, null, React.createElement(TrainingView))
    );
    expect(html).toContain('Workout');
    expect(html).toContain('3D Muscles');
  });

  it('renders ReportsView', () => {
    const html = renderToString(
      React.createElement(AppProvider, null, React.createElement(ReportsView))
    );
    expect(html).toContain('Report');
  });

  it('renders ProgressView (Trends)', () => {
    const html = renderToString(
      React.createElement(AppProvider, null, React.createElement(ProgressView))
    );
    expect(html).toContain('Trend Weight');
  });

  it('renders CoachView', () => {
    const html = renderToString(
      React.createElement(AppProvider, null, React.createElement(CoachView))
    );
    expect(html).toContain('AI Coach');
  });

  it('renders SettingsView', () => {
    const html = renderToString(
      React.createElement(AppProvider, null, React.createElement(SettingsView))
    );
    expect(html).toContain('Settings');
  });
});
