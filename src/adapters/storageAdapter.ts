import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import type { StoragePort } from '../ports';

const PREFIX = 'evidfit::';

/**
 * Offline-first storage adapter:
 * - Uses Capacitor Preferences on native iOS & Android
 * - Uses localStorage in Web & PWA browsers
 */
export const OfflineStorageAdapter: StoragePort = {
  async load<T>(key: string): Promise<T | null> {
    try {
      if (Capacitor.isNativePlatform()) {
        const { value } = await Preferences.get({ key: PREFIX + key });
        return value ? (JSON.parse(value) as T) : null;
      }
      const raw = window.localStorage.getItem(PREFIX + key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  },

  async save<T>(key: string, value: T): Promise<void> {
    const serialized = JSON.stringify(value);
    if (Capacitor.isNativePlatform()) {
      await Preferences.set({ key: PREFIX + key, value: serialized });
      return;
    }
    window.localStorage.setItem(PREFIX + key, serialized);
  },

  async remove(key: string): Promise<void> {
    if (Capacitor.isNativePlatform()) {
      await Preferences.remove({ key: PREFIX + key });
      return;
    }
    window.localStorage.removeItem(PREFIX + key);
  },

  async clearAll(): Promise<void> {
    if (Capacitor.isNativePlatform()) {
      await Preferences.clear();
      return;
    }
    const keys = Object.keys(window.localStorage).filter((k) => k.startsWith(PREFIX));
    for (const k of keys) window.localStorage.removeItem(k);
  },
};

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
