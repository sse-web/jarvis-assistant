import RNFS from 'react-native-fs';

export type Lang = 'en' | 'hi';
export type Settings = {
  lang: Lang;
  female: boolean;
  speed: number;
  length: 'short' | 'medium' | 'long';
  persona: 'friendly' | 'professional' | 'witty';
  qwenThreads: number;
  voiceThreads: number;
  interrupt: boolean;
  pastChats: boolean;
  webLookups: boolean;
  callNotes: boolean;
};

export const DEFAULTS: Settings = {
  lang: 'en',
  female: false,
  speed: 1.05,
  length: 'short',
  persona: 'friendly',
  qwenThreads: 3,
  voiceThreads: 3,
  interrupt: true,
  pastChats: true,
  webLookups: true,
  callNotes: false,
};

export const LENGTH = {short: 70, medium: 130, long: 220};
export const PERSONAS = {
  friendly: 'warm, cheerful and casual, like a close friend',
  professional: 'polite, precise and professional, like a good personal assistant',
  witty: 'playful with light humour, but still genuinely helpful',
};

const FILE = `${RNFS.DocumentDirectoryPath}/settings.json`;
export const loadSettings = async (): Promise<Settings> => ({
  ...DEFAULTS,
  ...(await RNFS.readFile(FILE, 'utf8').then(JSON.parse).catch(() => ({}))),
});
export const saveSettings = (s: Settings) => RNFS.writeFile(FILE, JSON.stringify(s), 'utf8');
