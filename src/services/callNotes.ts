import {NativeModules, PermissionsAndroid, Platform} from 'react-native';
import RNFS from 'react-native-fs';

const {CallManager} = NativeModules;
const CALL_NOTES_FILE = `${RNFS.DocumentDirectoryPath}/call_notes.json`;

export type CallNote = {
  id: string;
  date: string;
  source: 'recording' | 'speakerphone';
  recordingPath?: string;
  transcript: string;
  summary: string;
};

export async function loadCallNotes(): Promise<CallNote[]> {
  return RNFS.readFile(CALL_NOTES_FILE, 'utf8').then(JSON.parse).catch(() => []);
}

export async function saveCallNote(note: CallNote): Promise<CallNote[]> {
  const all = [note, ...(await loadCallNotes())].slice(0, 100);
  await RNFS.writeFile(CALL_NOTES_FILE, JSON.stringify(all), 'utf8');
  return all;
}

export async function requestCallPermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  const perms = [
    PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE,
    PermissionsAndroid.PERMISSIONS.ANSWER_PHONE_CALLS,
    Platform.Version >= 33
      ? 'android.permission.READ_MEDIA_AUDIO'
      : PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE,
  ];
  const res = await PermissionsAndroid.requestMultiple(perms as any);
  return res[PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE] === PermissionsAndroid.RESULTS.GRANTED;
}

export async function initCallMonitoring(): Promise<boolean> {
  const ok = await requestCallPermissions();
  if (!ok) return false;
  return CallManager.startMonitoring().catch(() => false);
}

export async function acceptIncomingCall(): Promise<string> {
  try {
    await CallManager.acceptCall();
    return '✓ Call accepted.';
  } catch (e: any) {
    return e?.message || "I couldn't answer the call.";
  }
}

export function toggleSpeakerphoneNotes(on: boolean) {
  CallManager.setSpeakerphone(on);
}
