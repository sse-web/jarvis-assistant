import {NativeModules} from 'react-native';
import {isOnline} from './net';

const {Notifications} = NativeModules;

export type AppNotification = {
  app: string;
  title: string;
  text: string;
  time: number;
};

export async function getNotificationsContext(): Promise<{
  directReply?: string;
  context?: string;
}> {
  if (!(await isOnline())) {
    return {directReply: "You're offline right now, so I can't summarize your notifications."};
  }

  const enabled: boolean = await Notifications.isEnabled().catch(() => false);
  if (!enabled) {
    Notifications.openSettings();
    return {directReply: 'Please enable Notification Access for Spectrum in Settings, then ask me again.'};
  }

  const list: AppNotification[] = await Notifications.getNotifications().catch(() => []);
  if (!list.length) {
    return {directReply: 'You have no unread message notifications right now.'};
  }

  const lines = list
    .slice(0, 10)
    .map(n => `- [${n.app}] ${n.title}: ${n.text}`)
    .join('\n');

  return {
    context: `\nRecent unread notifications (summarize briefly for the user):\n${lines}`,
  };
}

export function clearStoredNotifications(): string {
  Notifications.clearNotifications();
  return '✓ Cleared stored notifications.';
}
