import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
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
import { HOLOGRAM_PALETTES, sectionThemeForTab, type SectionTheme } from '../sectionTheme';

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
    // Body-composition map: opens on the muscle view with one card per body segment
    expect(html).toContain('3D Body Composition Map');
    expect(html).toContain('Right Arm');
    expect(html).toContain('Left Leg');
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

describe('Per-tab colour themes', () => {
  const tokens = readFileSync(fileURLToPath(new URL('../../styles/tokens.css', import.meta.url)), 'utf8');

  /** Declarations inside one rule of tokens.css, e.g. `:root[data-section='training']` */
  const rule = (selector: string): Record<string, string> => {
    const start = tokens.indexOf(`${selector} {`);
    expect(start, `tokens.css has no rule ${selector}`).toBeGreaterThanOrEqual(0);
    const body = tokens.slice(start, tokens.indexOf('\n}', start));
    return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
  };
  const SELECTORS: Record<SectionTheme, string> = {
    core: ':root',
    training: ":root[data-section='training']",
    nutrition: ":root[data-section='nutrition']",
  };

  it('gives Workout the maroon theme, Diary the cream theme and every other tab the navy theme', () => {
    expect(sectionThemeForTab('training')).toBe('training');
    expect(sectionThemeForTab('nutrition')).toBe('nutrition');
    for (const tab of ['dashboard', 'reports', 'progress', 'coach', 'settings']) {
      expect(sectionThemeForTab(tab)).toBe('core');
    }
  });

  it('keeps the 3D model highlight colours in step with the page tokens', () => {
    for (const theme of Object.keys(SELECTORS) as SectionTheme[]) {
      const vars = rule(SELECTORS[theme]);
      expect(vars['--hud-accent'], `${theme} --hud-accent`).toBe(HOLOGRAM_PALETTES[theme].primary);
      expect(vars['--hud-accent-2'], `${theme} --hud-accent-2`).toBe(HOLOGRAM_PALETTES[theme].secondary);
      expect(vars['--hud-stage'], `${theme} --hud-stage`).toBe(HOLOGRAM_PALETTES[theme].backdrop);
    }
  });

  it('keeps every theme dark: page and card colours are far darker than the text', () => {
    const luminance = (hex: string) => {
      const [r, g, b] = [1, 3, 5]
        .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a: string, b: string) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    const core = rule(SELECTORS.core);
    for (const theme of Object.keys(SELECTORS) as SectionTheme[]) {
      const vars = { ...core, ...rule(SELECTORS[theme]) };
      for (const surface of ['--bg-dark', '--surface-dark', '--surface-subtle-dark']) {
        expect(luminance(vars[surface]), `${theme} ${surface}`).toBeLessThan(0.03);
        // WCAG AA for body text
        expect(contrast(vars['--text-dark'], vars[surface]), `${theme} text on ${surface}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(vars['--text-muted-dark'], vars[surface]), `${theme} muted on ${surface}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(vars['--brand-dark'], vars[surface]), `${theme} accent on ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
      expect(
        contrast(vars['--brand-text-dark'], vars['--brand-btn-bg-dark']),
        `${theme} button label`
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});
