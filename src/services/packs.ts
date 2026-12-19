import RNFS from 'react-native-fs';

const DIR = RNFS.DocumentDirectoryPath;
const STATE = `${DIR}/packs.json`;
export type WhisperSize = 'tiny' | 'base';
export const WHISPER = {
  tiny: {label: 'Fast', file: 'ggml-tiny.bin', approx: 75_000_000,
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin'},
  base: {label: 'Balanced', file: 'ggml-base.bin', approx: 142_000_000,
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin'},
};
export type Packs = {langs: string[]; size: WhisperSize | null};

export const fmtSize = (bytes: number) =>
  bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`;
export const loadPacks = async (): Promise<Packs> =>
  ({langs: [], size: null, ...(await RNFS.readFile(STATE, 'utf8').then(JSON.parse).catch(() => ({})))});
const savePacks = (p: Packs) => RNFS.writeFile(STATE, JSON.stringify(p), 'utf8');
const pathOf = (size: WhisperSize) => `${DIR}/${WHISPER[size].file}`;

// The speech model for the languages that are installed, or null when none is.
export async function whisperFile(): Promise<string | null> {
  const p = await loadPacks();
  return p.size && p.langs.length && (await RNFS.exists(pathOf(p.size))) ? pathOf(p.size) : null;
}

// Asks the server for the real file size, so the Store shows what you will download.
export async function remoteSize(size: WhisperSize): Promise<number> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(WHISPER[size].url, {method: 'HEAD', signal: ctrl.signal});
    const n = Number(res.headers.get('content-length'));
    return n > 1_000_000 ? n : WHISPER[size].approx;
  } catch {
    return WHISPER[size].approx;
  } finally {
    clearTimeout(timer);
  }
}

export async function installedBytes(): Promise<number> {
  let total = 0;
  for (const s of Object.keys(WHISPER) as WhisperSize[]) {
    if (await RNFS.exists(pathOf(s))) total += Number((await RNFS.stat(pathOf(s))).size);
  }
  return total;
}

// Downloads the Whisper model (if it is not there yet) and marks the language as installed.
export function installLanguage(code: string, size: WhisperSize, onProgress: (pct: number) => void) {
  const path = pathOf(size);
  let jobId = -1;
  let cancelled = false;
  const promise = (async () => {
    if (!(await RNFS.exists(path))) {
      const job = RNFS.downloadFile({
        fromUrl: WHISPER[size].url, toFile: path + '.part', progressInterval: 400,
        progress: p => onProgress(Math.round((100 * p.bytesWritten) / Math.max(p.contentLength, 1))),
      });
      jobId = job.jobId;
      const res = await job.promise;
      if (cancelled) {
        await RNFS.unlink(path + '.part').catch(() => {});
        throw new Error('cancelled');
      }
      if (res.statusCode !== 200) throw new Error(`Download failed (${res.statusCode})`);
      await RNFS.moveFile(path + '.part', path);
    }
    const state = await loadPacks();
    await savePacks({langs: [...new Set([...state.langs, code])], size});
  })();
  return {promise, cancel: () => {cancelled = true; if (jobId >= 0) RNFS.stopDownload(jobId);}};
}

export async function removeLanguage(code: string) {
  const state = await loadPacks();
  const langs = state.langs.filter(l => l !== code);
  if (!langs.length) {
    for (const s of Object.keys(WHISPER) as WhisperSize[]) await RNFS.unlink(pathOf(s)).catch(() => {});
    await savePacks({langs: [], size: null});
  } else {
    await savePacks({langs, size: state.size});
  }
}
