import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { LocalNotifications } from '@capacitor/local-notifications';
import { StatusBar, Style } from '@capacitor/status-bar';

export type PlatformKind = 'ios' | 'android' | 'web';

export const NativeBridge = {
  getPlatform(): PlatformKind {
    const p = Capacitor.getPlatform();
    if (p === 'ios' || p === 'android') return p;
    return 'web';
  },

  isNative(): boolean {
    return Capacitor.isNativePlatform();
  },

  async initNativeShell(isDark: boolean): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    try {
      await StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light });
    } catch {
      // StatusBar unavailable on some emulators
    }
  },

  async hapticTap(style: 'LIGHT' | 'MEDIUM' = 'LIGHT'): Promise<void> {
    try {
      if (Capacitor.isNativePlatform()) {
        await Haptics.impact({
          style: style === 'MEDIUM' ? ImpactStyle.Medium : ImpactStyle.Light,
        });
      } else if ('vibrate' in navigator) {
        navigator.vibrate(style === 'MEDIUM' ? 20 : 10);
      }
    } catch {
      // Ignore haptic failures
    }
  },

  async sendLocalNotification(title: string, body: string): Promise<boolean> {
    try {
      if (Capacitor.isNativePlatform()) {
        const perm = await LocalNotifications.requestPermissions();
        if (perm.display !== 'granted') return false;
        await LocalNotifications.schedule({
          notifications: [
            {
              id: Math.floor(Math.random() * 100000),
              title,
              body,
              schedule: { at: new Date(Date.now() + 1000) },
            },
          ],
        });
        return true;
      }

      if ('Notification' in window) {
        if (Notification.permission === 'default') {
          await Notification.requestPermission();
        }
        if (Notification.permission === 'granted') {
          new Notification(title, { body, icon: '/icons/icon-192.png' });
          return true;
        }
      }
      return false;
    } catch {
      return false;
    }
  },
};
