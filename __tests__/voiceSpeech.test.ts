import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';

type Listener = (data?: unknown) => void;
const mockEvents = new Map<string, Listener>();
const mockSystem = { currentState: 'active', addEventListener: subscribe };
const mockPlatform = { OS: 'android', Version: 34 };
function subscribe(name: string, listener: Listener) {
  mockEvents.set(name, listener);
  return { remove: () => mockEvents.delete(name) };
}
const mockSpeech = {
  addListener: subscribe,
  getPermissionsAsync: jest.fn<() => Promise<{ granted: boolean }>>(),
  requestPermissionsAsync: jest.fn<() => Promise<{ granted: boolean }>>(),
  getMicrophonePermissionsAsync: jest.fn<() => Promise<{ granted: boolean }>>(),
  requestMicrophonePermissionsAsync: jest.fn<() => Promise<{ granted: boolean }>>(),
  setAudioSessionActiveIOS: jest.fn(),
  start: jest.fn(),
  stop: jest.fn(),
  abort: jest.fn(() => mockEvents.get('end')?.()),
};
const mockVoice = {
  recognitionLocale: jest.fn<() => Promise<string | null>>(),
  voices: jest.fn<() => Promise<{ id: string; name: string }[]>>(),
  speak: jest.fn<(text: string, id: string | null, speed: number) => Promise<boolean>>(),
  stop: jest.fn(),
};
jest.mock('react-native', () => ({ AppState: mockSystem, Platform: mockPlatform }));
jest.mock('expo', () => ({
  requireOptionalNativeModule: (name: string) => name === 'PochetteVoice' ? mockVoice : mockSpeech,
}));

const callbacks = { onText: jest.fn(), onLevel: jest.fn(), onError: jest.fn(), onEnd: jest.fn() };
let bridge: typeof import('../src/voice/speech');
beforeEach(async () => {
  jest.resetModules();
  jest.clearAllMocks();
  mockSystem.currentState = 'active';
  mockPlatform.OS = 'android';
  mockPlatform.Version = 34;
  mockVoice.recognitionLocale.mockResolvedValue('en-US');
  mockVoice.voices.mockResolvedValue([{ id: 'en-US', name: 'Local' }]);
  mockSpeech.getPermissionsAsync.mockResolvedValue({ granted: true });
  bridge = await import('../src/voice/speech');
});
afterEach(() => {
  bridge.cancelListening();
  bridge.stopSpeaking();
  jest.useRealTimers();
  expect(mockEvents.size).toBe(0);
});

test('unavailable English model never starts recognition or requests microphone access', async () => {
  mockVoice.recognitionLocale.mockResolvedValue(null);
  expect(await bridge.getCapabilities()).toMatchObject({ available: false, reason: expect.stringContaining('English') });
  expect(await bridge.requestPermission()).toBe(false);
  await expect(bridge.listen(callbacks)).rejects.toThrow('English');
  expect(mockSpeech.start).not.toHaveBeenCalled();
  expect(mockSpeech.requestPermissionsAsync).not.toHaveBeenCalled();
});

test('Android 12 fails closed even when a generic speech service exists', async () => {
  mockPlatform.Version = 32;
  await expect(bridge.listen(callbacks)).rejects.toThrow();
  expect(mockVoice.recognitionLocale).not.toHaveBeenCalled();
  expect(mockSpeech.start).not.toHaveBeenCalled();
});

test('a denied permission is distinct from a missing speech model', async () => {
  mockSpeech.getPermissionsAsync.mockResolvedValue({ granted: false });
  mockSpeech.requestPermissionsAsync.mockResolvedValue({ granted: false });
  expect(await bridge.getCapabilities()).toMatchObject({ available: true, permission: false });
  expect(await bridge.requestPermission()).toBe(false);
  await expect(bridge.listen(callbacks)).rejects.toThrow('microphone');
  expect(mockSpeech.start).not.toHaveBeenCalled();
});

test('Quick Voice can check recognition without initializing speech synthesis', async () => {
  expect(await bridge.getCapabilities(false)).toMatchObject({ available: true, voices: [] });
  expect(mockVoice.voices).not.toHaveBeenCalled();
});

test('iOS requests only microphone access, enforces offline mode and releases the session', async () => {
  mockPlatform.OS = 'ios';
  mockSpeech.getMicrophonePermissionsAsync.mockResolvedValue({ granted: true });
  mockSpeech.requestMicrophonePermissionsAsync.mockResolvedValue({ granted: true });
  expect(await bridge.requestPermission()).toBe(true);
  expect(mockSpeech.requestPermissionsAsync).not.toHaveBeenCalled();
  await bridge.listen(callbacks);
  expect(mockSpeech.start).toHaveBeenCalledWith(expect.objectContaining({ requiresOnDeviceRecognition: true }));
  mockEvents.get('end')?.();
  expect(mockSpeech.setAudioSessionActiveIOS).toHaveBeenCalledWith(false);
});

test('only one final transcript is emitted, after partial results and before end', async () => {
  mockVoice.recognitionLocale.mockResolvedValue('en-GB');
  await bridge.listen(callbacks);
  expect(mockSpeech.start).toHaveBeenCalledWith(expect.objectContaining({
    lang: 'en-GB', requiresOnDeviceRecognition: true, recordingOptions: { persist: false }, androidAudioFocus: true,
  }));
  mockEvents.get('volumechange')?.({ value: 13 });
  expect(callbacks.onLevel).toHaveBeenCalledWith(1);
  mockEvents.get('result')?.({ results: [{ transcript: 'fuel' }], isFinal: false });
  bridge.stopListening();
  expect(mockSpeech.stop).toHaveBeenCalledTimes(1);
  expect(callbacks.onEnd).not.toHaveBeenCalled();
  for (let i = 0; i < 2; i++) mockEvents.get('result')?.({ results: [{ transcript: 'fuel 50' }], isFinal: true });
  mockEvents.get('end')?.();
  expect(callbacks.onText.mock.calls).toEqual([['fuel', false], ['fuel 50', true]]);
  expect(callbacks.onError).not.toHaveBeenCalled();
  expect(callbacks.onEnd).toHaveBeenCalledTimes(1);
});

test('unknown Android model only attempts the strict offline recognizer, without network retry', async () => {
  mockVoice.recognitionLocale.mockResolvedValue('unknown');
  await bridge.listen(callbacks);
  expect(mockSpeech.start).toHaveBeenCalledWith(expect.objectContaining({ requiresOnDeviceRecognition: true, lang: 'en-US' }));
  mockEvents.get('error')?.({ error: 'network' });
  expect(callbacks.onError).toHaveBeenCalledWith(expect.stringContaining('Offline'));
  expect(callbacks.onEnd).toHaveBeenCalledTimes(1);
  expect(mockSpeech.start).toHaveBeenCalledTimes(1);
});

test('wake mode accepts multiple offline segments, then releases the microphone in the background', async () => {
  await bridge.listen(callbacks, true);
  expect(mockSpeech.start).toHaveBeenCalledWith(expect.objectContaining({
    continuous: true,
    requiresOnDeviceRecognition: true,
    recordingOptions: { persist: false },
    androidAudioFocus: false,
    maxAlternatives: 5,
  }));
  mockEvents.get('result')?.({ results: [{ transcript: 'background conversation' }], isFinal: true });
  mockEvents.get('result')?.({ results: [{ transcript: 'Hey Pochette' }], isFinal: true });
  expect(callbacks.onText.mock.calls).toEqual([
    ['background conversation', true],
    ['Hey Pochette', true],
  ]);
  mockEvents.get('change')?.('background');
  expect(mockSpeech.abort).toHaveBeenCalledTimes(1);
  expect(mockEvents.has('result')).toBe(false);
});

test('wake recognition exposes final alternatives for a misheard phrase', async () => {
  await bridge.listen(callbacks, true);
  mockEvents.get('result')?.({ results: [{ transcript: 'a pocket' }, { transcript: 'hey pocket' }], isFinal: true });
  expect(callbacks.onText).toHaveBeenCalledWith('a pocket', true, ['hey pocket']);
});

test('wake recognition forwards alternatives in interim results', async () => {
  await bridge.listen(callbacks, true);
  mockEvents.get('result')?.({ results: [{ transcript: 'a pocket' }, { transcript: 'hey pocket' }], isFinal: false });
  expect(callbacks.onText).toHaveBeenCalledWith('a pocket', false, ['hey pocket']);
});

test('an empty primary wake transcript does not promote an alternative to a command', async () => {
  await bridge.listen(callbacks, true);
  mockEvents.get('result')?.({ results: [{ transcript: ' ' }, { transcript: 'hey pocket open settings' }], isFinal: true });
  expect(callbacks.onText).toHaveBeenCalledWith('', true, ['hey pocket open settings']);
});

test('quiet command capture releases the mic and signals standby once', async () => {
  const onSilence = jest.fn();
  await bridge.listen({ ...callbacks, onSilence });
  mockEvents.get('error')?.({ error: 'no-speech' });
  mockEvents.get('end')?.();
  expect(onSilence).toHaveBeenCalledTimes(1);
  expect(callbacks.onError).not.toHaveBeenCalled();
  expect(callbacks.onEnd).not.toHaveBeenCalled();
  expect(mockEvents.has('result')).toBe(false);
});

test('wake recognition distinguishes retriable microphone interruption from unsupported recognition', async () => {
  await bridge.listen(callbacks, true);
  mockEvents.get('error')?.({ error: 'busy' });
  expect(callbacks.onError).toHaveBeenLastCalledWith(expect.stringContaining('microphone'), 'interrupted');
  await bridge.listen(callbacks, true);
  mockEvents.get('error')?.({ error: 'network' });
  expect(callbacks.onError).toHaveBeenLastCalledWith(expect.stringContaining('Offline'), undefined);
});

test('cancel during permission check prevents a delayed microphone start', async () => {
  const pending = bridge.listen(callbacks);
  bridge.cancelListening();
  await pending;
  expect(mockSpeech.start).not.toHaveBeenCalled();
  expect(callbacks.onEnd).not.toHaveBeenCalled();
});

test('background interruption or abort never treats partial words as final', async () => {
  await bridge.listen(callbacks);
  mockEvents.get('result')?.({ results: [{ transcript: 'transfer' }], isFinal: false });
  mockEvents.get('change')?.('background');
  expect(mockSpeech.abort).toHaveBeenCalledTimes(1);
  expect(callbacks.onText.mock.calls).toEqual([['transfer', false]]);
  expect(callbacks.onEnd).toHaveBeenCalledTimes(1);
  await bridge.listen(callbacks);
  bridge.cancelListening();
  expect(callbacks.onEnd).toHaveBeenCalledTimes(1);
});

test('a stalled recognizer is stopped and then aborted within a bounded period', async () => {
  jest.useFakeTimers();
  await bridge.listen(callbacks);
  jest.advanceTimersByTime(34000);
  expect(mockSpeech.stop).toHaveBeenCalledTimes(1);
  expect(mockSpeech.abort).toHaveBeenCalledTimes(1);
  expect(callbacks.onEnd).toHaveBeenCalledTimes(1);
});

test('speech output is bounded and never initiated in the background', async () => {
  const completion = jest.fn();
  mockVoice.speak.mockResolvedValue(true);
  await bridge.speak('Saved', 'voice', 4, completion);
  expect(mockVoice.speak).toHaveBeenCalledWith('Saved', 'voice', 2);
  mockSystem.currentState = 'background';
  await bridge.speak('Balance', 'voice', 1, completion);
  expect(mockVoice.speak).toHaveBeenCalledTimes(1);
  expect(completion).toHaveBeenCalledTimes(2);
});

test('unavailable output is reported without substituting a network voice', async () => {
  mockVoice.speak.mockResolvedValue(false);
  await expect(bridge.speak('Balance', 'missing', 1, jest.fn())).rejects.toThrow('offline voice');
  expect(mockVoice.speak).toHaveBeenCalledTimes(1);
});

test('a dismissed or locked screen suppresses a pending spoken response', async () => {
  const completion = jest.fn();
  const output = bridge.speak('Balance', undefined, 1, completion);
  bridge.stopSpeaking();
  await output;
  expect(mockVoice.speak).not.toHaveBeenCalled();
  expect(completion).not.toHaveBeenCalled();
});

test('web does not use browser speech services', async () => {
  jest.resetModules();
  mockPlatform.OS = 'web';
  const web = await import('../src/voice/speech');
  expect(await web.getCapabilities()).toMatchObject({ available: false, permission: false, voices: [] });
  await expect(web.listen(callbacks)).rejects.toThrow('Offline');
  expect(mockSpeech.start).not.toHaveBeenCalled();
  expect(mockVoice.voices).not.toHaveBeenCalled();
});

test('Android keeps the dedicated on-device recognizer and forwards command alternatives', async () => {
  mockVoice.recognitionLocale.mockResolvedValue('en-GB');
  await bridge.listen(callbacks, false, ['Whish', 'OMT']);
  expect(mockSpeech.start).toHaveBeenCalledWith(expect.objectContaining({
    lang: 'en-GB',
    requiresOnDeviceRecognition: true,
    maxAlternatives: 5,
    contextualStrings: ['Whish', 'OMT'],
  }));
  const options = (mockSpeech.start.mock.calls[0] as unknown[])[0];
  expect(options).not.toHaveProperty('androidRecognitionServicePackage');
  expect(options).toMatchObject({
    androidIntentOptions: {
      EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 2200,
      EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: 1500,
    },
  });
  mockEvents.get('result')?.({
    results: [{ transcript: 'spent 15 on few' }, { transcript: 'spent 15 on fuel' }],
    isFinal: true,
  });
  expect(callbacks.onText).toHaveBeenCalledWith('spent 15 on few', true, ['spent 15 on fuel']);
});
