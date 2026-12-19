// Voices are the speakers inside the shared Kokoro 1.0 pack. "espeak" is the pronunciation language.
export type LangInfo = {
  name: string; native: string; stt: string; whisper: string; espeak: string;
  female: number; male: number; script?: string;
};
export const LANGS: Record<string, LangInfo> = {
  en: {name: 'English', native: 'English', stt: 'en-IN', whisper: 'en', espeak: 'en', female: 0, male: 26},
  hi: {name: 'Hindi', native: 'हिंदी', stt: 'hi-IN', whisper: 'hi', espeak: 'hi', female: 31, male: 33, script: ' written in Devanagari script'},
  es: {name: 'Spanish', native: 'Español', stt: 'es-ES', whisper: 'es', espeak: 'es', female: 28, male: 29},
  fr: {name: 'French', native: 'Français', stt: 'fr-FR', whisper: 'fr', espeak: 'fr-fr', female: 30, male: 30},
  it: {name: 'Italian', native: 'Italiano', stt: 'it-IT', whisper: 'it', espeak: 'it', female: 35, male: 36},
  pt: {name: 'Portuguese (Brazil)', native: 'Português', stt: 'pt-BR', whisper: 'pt', espeak: 'pt-br', female: 42, male: 43},
};
