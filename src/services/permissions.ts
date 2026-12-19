import {NativeModules, PermissionsAndroid, Platform} from 'react-native';

export type PermId = 'mic' | 'notify' | 'calendar' | 'phone' | 'access';
export type PermItem = {id: PermId; title: string; why: string; unlocks: string; required?: boolean};

export const PERMS: PermItem[] = [
  {id: 'mic', title: 'Microphone', required: true,
    why: 'So Spectrum can hear you and notice the wake word “Spectrum”.',
    unlocks: 'Talking, command mode and the wake word'},
  {id: 'notify', title: 'Notifications',
    why: 'So reminders and alarms can ring, and the wake word can run in the background.',
    unlocks: 'Reminders, alarms and the wake word'},
  {id: 'calendar', title: 'Calendar',
    why: 'To read your schedule, find free slots and add events.',
    unlocks: 'Timetable, free slots and scheduling'},
  {id: 'phone', title: 'Phone and call recordings',
    why: 'To notice calls, answer them by voice and find call recordings.',
    unlocks: 'Call commands and call notes'},
  {id: 'access', title: 'Notification access',
    why: 'To read and summarise your message notifications. It stays on this phone.',
    unlocks: '“Read my notifications”'},
];

const android = (name: string) => `android.permission.${name}` as any;
const list = (id: PermId): string[] => {
  const sdk = Number(Platform.Version);
  switch (id) {
    case 'mic': return [android('RECORD_AUDIO')];
    case 'notify': return sdk >= 33 ? [android('POST_NOTIFICATIONS')] : [];
    case 'calendar': return [android('READ_CALENDAR'), android('WRITE_CALENDAR')];
    case 'phone':
      return [android('READ_PHONE_STATE'), android('ANSWER_PHONE_CALLS'),
        sdk >= 33 ? android('READ_MEDIA_AUDIO') : android('READ_EXTERNAL_STORAGE')];
    default: return [];
  }
};

export async function isGranted(id: PermId): Promise<boolean> {
  if (id === 'access') return !!(await NativeModules.Notifications?.isEnabled?.().catch(() => false));
  for (const p of list(id)) if (!(await PermissionsAndroid.check(p))) return false;
  return true;
}

// Notification access cannot be requested in a pop-up: it opens the system page instead.
export async function requestPerm(id: PermId): Promise<boolean> {
  if (id === 'access') {
    NativeModules.Notifications?.openSettings?.();
    return false;
  }
  const perms = list(id);
  if (perms.length) await PermissionsAndroid.requestMultiple(perms as any);
  return isGranted(id);
}

export async function allStatus(): Promise<Record<PermId, boolean>> {
  const out = {} as Record<PermId, boolean>;
  for (const p of PERMS) out[p.id] = await isGranted(p.id);
  return out;
}
