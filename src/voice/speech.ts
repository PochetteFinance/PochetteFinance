import { requireOptionalNativeModule } from 'expo';
import { AppState, Platform } from 'react-native';

type Recognition = typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule;
type NativeVoice = {
  recognitionLocale(): Promise<string | null>;
  voices(): Promise<{ id: string; name: string }[]>;
  speak(text: string, id: string | null, speed: number): Promise<boolean>;
  stop(): void | Promise<void>;
};
type Callbacks = {
  onStart?(): void;
  onText(text: string, final: boolean, alternatives?: readonly string[]): void;
  onSilence?(): void;
  onLevel(level: number): void;
  onError(message: string, retry?: 'silence' | 'interrupted'): void;
  onEnd(): void;
};

// Never load the browser SpeechRecognition polyfill or a network-capable recognizer.
const native = Platform.OS === 'web' ? null : requireOptionalNativeModule<NativeVoice>('PochetteVoice');
const recognition = native ? requireOptionalNativeModule<Recognition>('ExpoSpeechRecognition') : null;
const missingModel = 'Offline English recognition is unavailable. Check your installed speech languages or type a command.';
const denied = 'Allow microphone access in Settings or type a command.';
const noSpeech = 'No clear speech detected. Please try again or type a command.';

const WAKE_CONTEXTUAL_STRINGS = [
  'Hey Pochette',
  'Pochette',
  'Hey Poshette',
  'Hey Poshet',
  'Hey Po Shet',
  'Hey Po-shet',
  'Hey Posh Et',
  'Hey Posh It',
  'Hey Pouchette',
  'Hey Pauchette',
  'Hey Po Chette',
  'Hey Pocket',
  'Hey Poshat',
  'Hey Push Chat',
];

function supportsOffline() {
  // expo-speech-recognition 58 uses the generic SpeechRecognizer below API 33.
  return !!recognition && (Platform.OS === 'ios' || (Platform.OS === 'android' && Number(Platform.Version) >= 33));
}

async function microphone(request: boolean) {
  if (!recognition || !supportsOffline()) return false;
  try {
    // Apple's on-device-only path needs microphone permission, not server speech authorization.
    const result = Platform.OS === 'ios'
      ? await (request ? recognition.requestMicrophonePermissionsAsync() : recognition.getMicrophonePermissionsAsync())
      : await (request ? recognition.requestPermissionsAsync() : recognition.getPermissionsAsync());
    return result.granted;
  } catch {
    return false;
  }
}

let probe: { expires: number; value: Promise<string | null> } | undefined;

function resolveRecognizer(): Promise<string | null> {
  if (!native || !supportsOffline()) return Promise.resolve(null);
  if (!probe || probe.expires < Date.now()) {
    probe = {
      expires: Date.now() + 15_000,
      value: native.recognitionLocale().catch(() => null),
    };
  }
  return probe.value;
}

export async function getCapabilities(includeVoices = true) {
  const [language, permission, voices] = await Promise.all([
    resolveRecognizer(), microphone(false), includeVoices && native ? native.voices().catch(() => []) : [],
  ]);
  const reason = !native || !recognition ? 'Install the native Pochette app to use voice. You can still type.'
    : !supportsOffline() ? 'Offline dictation requires Android 13 or newer. You can still type.'
      : !language ? missingModel
        : language === 'unknown' ? 'Your device will check the English speech model when you start listening.'
          : undefined;
  if (!language) probe = undefined;
  const canDownloadEnUs = Platform.OS === 'android'
    && supportsOffline()
    && typeof recognition?.androidTriggerOfflineModelDownload === 'function'
    && language !== 'en-US';
  return {
    available: !!language,
    permission,
    voices,
    reason,
    locale: language && language !== 'unknown' ? language : null,
    canDownloadEnUs,
  };
}

export async function downloadOfflineEnglishModel(): Promise<'downloaded' | 'scheduled' | 'opened' | 'unavailable'> {
  if (Platform.OS !== 'android' || !recognition || !supportsOffline() ||
      typeof recognition.androidTriggerOfflineModelDownload !== 'function') {
    return 'unavailable';
  }
  try {
    const res = await recognition.androidTriggerOfflineModelDownload({ locale: 'en-US' });
    probe = undefined;
    if (res.status === 'download_success') return 'downloaded';
    if (res.status === 'download_scheduled') return 'scheduled';
    if (res.status === 'opened_dialog') return 'opened';
    return 'unavailable';
  } catch {
    return 'unavailable';
  }
}

export async function requestPermission() {
  return (await resolveRecognizer()) ? microphone(true) : false;
}

let generation = 0;
let session: { stop(): void; cancel(): void } | undefined;
let draining: Promise<void> | undefined;

// Native recognition events are global and have no session ID. Drain the old
// recognizer before attaching listeners for a second tap or a new screen.
function abort(speech: Recognition) {
  draining = new Promise<void>(resolve => {
    const finish = () => {
      clearTimeout(timer);
      subscription.remove();
      resolve();
    };
    const subscription = speech.addListener('end', finish);
    const timer = setTimeout(finish, 750);
    try { speech.abort(); } catch { finish(); }
  });
}

export function cancelListening() {
  generation++;
  session?.cancel();
}

export function stopListening() {
  if (session) session.stop();
  else generation++;
}

function failure(code: string) {
  switch (code) {
    case 'not-allowed': return denied;
    case 'no-speech':
    case 'no-match':
    case 'speech-timeout': return noSpeech;
    case 'audio-capture':
    case 'interrupted':
    case 'busy': return 'The microphone was interrupted or is in use. Please try again.';
    default: return missingModel;
  }
}

export async function listen(callbacks: Callbacks, wakePhrase = false, hints?: string[]) {
  cancelListening();
  stopSpeaking();
  const id = generation;
  const speech = recognition;
  const [language, granted] = await Promise.all([resolveRecognizer(), microphone(false), draining]);
  if (id !== generation) return;
  if (!speech || !language) throw new Error(missingModel);
  if (!granted) throw new Error(denied);
  if (AppState.currentState !== 'active') throw new Error('Return to Pochette to start listening.');

  let timer: ReturnType<typeof setTimeout>;
  let stopped = false;
  let finished = false;
  let final = false;
  const subscriptions: { remove(): void }[] = [];
  const finish = (cancel: boolean, notify: boolean, message?: string, interrupted = false) => {
    if (finished) return;
    finished = true;
    session = undefined;
    clearTimeout(timer);
    subscriptions.forEach(sub => sub.remove());
    if (cancel) abort(speech);
    if (Platform.OS === 'ios') {
      try { speech.setAudioSessionActiveIOS(false); } catch { /* Already interrupted. */ }
    }
    if (notify) {
      if (message === noSpeech && !final && callbacks.onSilence) {
        callbacks.onSilence();
        return;
      }
      if (message && !final) {
        if (wakePhrase) callbacks.onError(message, message === noSpeech ? 'silence' : interrupted ? 'interrupted' : undefined);
        else callbacks.onError(message);
      }
      callbacks.onEnd();
    }
  };
  const stop = () => {
    if (stopped || finished) return;
    stopped = true;
    clearTimeout(timer);
    timer = setTimeout(() => finish(true, true, noSpeech), 3500);
    try { speech.stop(); } catch { finish(true, true, noSpeech); }
  };
  session = { stop, cancel: () => finish(true, false) };
  try {
    if (callbacks.onStart) subscriptions.push(speech.addListener('start', callbacks.onStart));
    subscriptions.push(speech.addListener('result', event => {
      if (final || finished || AppState.currentState !== 'active') return;
      const text = event.results[0]?.transcript.trim() ?? '';
      const alternatives = event.results
        .slice(1)
        .map(result => result.transcript.trim())
        .filter((value, index, list) => Boolean(value) && value !== text && list.indexOf(value) === index);
      if (!text && !alternatives.length) return;
      final = !wakePhrase && event.isFinal;
      // Wake mode can receive several final segments before the session ends.
      if (alternatives.length) {
        callbacks.onText(text, event.isFinal, alternatives);
      } else {
        callbacks.onText(text, event.isFinal);
      }
    }));
    subscriptions.push(speech.addListener('volumechange', event => {
      if (!finished) callbacks.onLevel(Math.max(0, Math.min(1, event.value / 10)));
    }));
    subscriptions.push(speech.addListener('error', event => {
      if (event.error === 'language-not-supported') probe = undefined;
      const interrupted = ['audio-capture', 'busy', 'interrupted'].includes(event.error);
      finish(false, true, failure(event.error), interrupted);
    }));
    subscriptions.push(speech.addListener('end', () => finish(false, true, noSpeech)));
    subscriptions.push(AppState.addEventListener('change', state => {
      if (state !== 'active') finish(true, true, 'Listening paused. Tap the microphone to try again.');
    }));
    timer = wakePhrase
      ? setTimeout(() => finish(true, true), 45_000)
      : setTimeout(stop, 30_000);

    speech.start({
      lang: language === 'unknown' ? 'en-US' : language,
      requiresOnDeviceRecognition: true,
      ...(Platform.OS === 'android'
        ? {
            androidIntentOptions: wakePhrase
              ? { EXTRA_MASK_OFFENSIVE_WORDS: false }
              : {
                  EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 2200,
                  EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: 1500,
                },
          }
        : {}),
      interimResults: true,
      continuous: wakePhrase,
      maxAlternatives: 5,
      contextualStrings: wakePhrase ? WAKE_CONTEXTUAL_STRINGS : hints,
      androidAudioFocus: !wakePhrase,
      recordingOptions: { persist: false },
      volumeChangeEventOptions: { enabled: !wakePhrase, intervalMillis: 85 },
    });
  } catch {
    finish(true, false);
    throw new Error(missingModel);
  }
}

let playback = 0;
let speaking = false;
let preferredVoiceId: string | null | undefined;

const PREFERRED_FEMALE_PATTERNS = [
  /pochette-kitten-expr-voice-4-f/i,
  /Google UK English Female/i,
  /Google US English/i,
  /en[-_]gb[-_]x[-_](gba|gbc|rjs)/i,
  /en[-_]us[-_]x[-_](sfg|tpf|iog|iol)/i,
  /Microsoft (Aria|Jenny|Zira|Libby|Sonia|Natasha|Clara|Neerja|Ava|Emma)/i,
  /\b(Samantha|Karen|Moira|Tessa|Fiona|Victoria|Susan|Allison|Ava|Zoe|Serena|Martha|Kate|Nicky|Female)\b/i,
  /\b(Aria|Jenny|Zira|Libby|Sonia|Natasha|Clara|Emma|Sara|Sarah|Emily|Olivia|Mia|Chloe|Grace|Hannah|Ella|Maya|Nora|Lucy|Alice|Laura|Julia|Claire|Rachel|Jessica|Amanda|Heather|Melissa|Stephanie|Kimberly|Nicole|Amy|Anna|Lisa|Linda|Maria|Elena|Sofia|Sophia)\b/i,
];

const EXCLUDED_MALE_PATTERN =
  /\b(Male|David|Mark|Daniel|Guy|George|Ryan|Andrew|Brian|Christopher|Eric|Roger|Steffan|Alex|Fred|Thomas|Oliver|Arthur|James|William|Richard|Robert|Michael|John|Paul|Peter|Kevin|Jason|Matthew|Joshua|Joseph|Charles|Henry|Edward|Liam|Noah|Ben|Benjamin|Sam|Samuel|Tom|Tim|Nick|Jack|Luke|Owen|Ethan|Caleb|Nathan|Aaron|Sean|Shane|Gordon|Rishi|Albert|Bruce|Ralph|Junior)\b|en[-_]gb[-_]x[-_](gbb|gbd)|en[-_]us[-_]x[-_](tpd|iom|iob)/i;

function pickPreferredVoiceId(voices: { id: string; name: string }[]): string | null {
  if (!voices.length) return null;
  const label = (v: { id: string; name: string }) => `${v.name} ${v.id}`;
  const isEnglish = (v: { id: string; name: string }) => /\b(en[-_]|English)/i.test(label(v));
  const enVoices = voices.filter(isEnglish);
  const candidates = enVoices.length ? enVoices : voices;

  for (const pattern of PREFERRED_FEMALE_PATTERNS) {
    const match = candidates.find((v) => pattern.test(label(v)) && !EXCLUDED_MALE_PATTERN.test(label(v)));
    if (match) return match.id;
  }

  return candidates.find((v) => !EXCLUDED_MALE_PATTERN.test(label(v)))?.id ?? candidates[0]?.id ?? null;
}

async function resolveDefaultVoiceId(): Promise<string | null> {
  if (preferredVoiceId !== undefined) return preferredVoiceId;
  if (!native) return null;
  try {
    const voices = await native.voices();
    preferredVoiceId = pickPreferredVoiceId(voices);
    return preferredVoiceId;
  } catch {
    return null;
  }
}

export function stopSpeaking() {
  playback++;
  if (!speaking) return;
  speaking = false;
  void Promise.resolve(native?.stop()).catch(() => undefined);
}

export async function speak(text: string, voiceId: string | undefined, speed: number, onDone: () => void) {
  stopSpeaking();
  const token = playback;
  if (!text.trim() || AppState.currentState !== 'active') return onDone();
  if (!native) throw new Error('No offline voice available.');
  speaking = true;
  const rate = Number.isFinite(speed) ? Math.max(0.5, Math.min(2, speed)) : 1;
  try {
    await draining;
    if (token !== playback || AppState.currentState !== 'active') return;
    const chosenVoiceId = voiceId ?? (await resolveDefaultVoiceId());
    if (token !== playback || AppState.currentState !== 'active') return;
    const played = await native.speak(text, chosenVoiceId, rate);
    if (!played && token === playback) throw new Error('The selected offline voice was unavailable or interrupted.');
  } finally {
    if (token === playback) {
      speaking = false;
      onDone();
    }
  }
}
