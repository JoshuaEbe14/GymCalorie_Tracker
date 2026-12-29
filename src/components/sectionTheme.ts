import { createContext, useContext } from 'react';

/**
 * The app has three colour themes, all dark, picked by tab:
 *   training   (Workout)   navy + neon cyan
 *   nutrition  (Diary)     beige cream + black
 *   core       (the rest)  navy + baby blue
 *
 * Page colours live in styles/tokens.css under `:root[data-section=…]`. This file holds the colours
 * the 3D anatomy model needs, because WebGL cannot read CSS variables.
 */
export type SectionTheme = 'core' | 'training' | 'nutrition';

export function sectionThemeForTab(tab: string): SectionTheme {
  if (tab === 'training') return 'training';
  if (tab === 'nutrition') return 'nutrition';
  return 'core';
}

export interface HologramPalette {
  /** Stage behind the model: colour at the edges, at the centre of the glow, and of the grid lines */
  backdrop: string;
  backdropGlow: string;
  grid: string;
  /** Resting (unlit) tissue */
  muscle: string;
  tendon: string;
  bone: string;
  head: string;
  /** Rim light and highlight on resting tissue */
  sheen: string;
  specular: string;
  /** Glowing outline of the skin */
  shell: string;
  /** Lit muscles: primary movers and the muscles that assist them */
  primary: string;
  secondary: string;
  /** Pale lift on the one muscle that was tapped */
  inspect: string;
  /** Body-composition map: lean mass below / inside / above its typical range */
  below: string;
  inRange: string;
  above: string;
}

export const HOLOGRAM_PALETTES: Record<SectionTheme, HologramPalette> = {
  core: {
    backdrop: '#04070d',
    backdropGlow: '#09111e',
    grid: '#1a3861',
    muscle: '#202a3b',
    tendon: '#354257',
    bone: '#1a2231',
    head: '#16233a',
    sheen: '#244d85',
    specular: '#6b94d1',
    shell: '#3f9dff',
    primary: '#22f39b',
    secondary: '#38bdf8',
    inspect: '#dff3ff',
    below: '#fbbf24',
    inRange: '#22f39b',
    above: '#38bdf8',
  },
  training: {
    backdrop: '#030712',
    backdropGlow: '#0a1630',
    grid: '#16407a',
    muscle: '#202a3b',
    tendon: '#354257',
    bone: '#1a2231',
    head: '#16233a',
    sheen: '#244d85',
    specular: '#6b94d1',
    // A deeper blue than the highlight, so lit muscles stand clear of the body outline
    shell: '#2f74f0',
    primary: '#22e6ff',
    secondary: '#a78bfa',
    inspect: '#e6fbff',
    below: '#fbbf24',
    inRange: '#22e6ff',
    above: '#a78bfa',
  },
  nutrition: {
    backdrop: '#060504',
    backdropGlow: '#16130d',
    grid: '#5c5138',
    muscle: '#2d2a25',
    tendon: '#474239',
    bone: '#23211c',
    head: '#221f1a',
    sheen: '#73664a',
    specular: '#d9cfb8',
    shell: '#c9b990',
    // Muscle is drawn pinkish red here, whatever the page accent is
    primary: '#ff5c77',
    secondary: '#d09a57',
    inspect: '#fff0f2',
    below: '#fbbf24',
    inRange: '#ff5c77',
    above: '#5cb8f2',
  },
};

/** '#rrggbb' → 0xrrggbb, the form the 3D engine takes */
export function hexNumber(hex: string): number {
  return parseInt(hex.slice(1), 16);
}

export const SectionThemeContext = createContext<SectionTheme>('core');

/** Theme of the tab this component is rendered in */
export function useSectionTheme(): SectionTheme {
  return useContext(SectionThemeContext);
}

export function useHologramPalette(): HologramPalette {
  return HOLOGRAM_PALETTES[useSectionTheme()];
}
