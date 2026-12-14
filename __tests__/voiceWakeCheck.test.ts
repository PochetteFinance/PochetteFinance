import { afterEach, expect, jest, test } from '@jest/globals';
import {
  clearWakeCheck, reportWakeMatch, reportWakePanelOpened, reportWakeTranscript, startWakeCheck, useWakeCheck,
} from '@/voice/wakeCheck';

afterEach(() => {
  clearWakeCheck();
  jest.useRealTimers();
});

test('displays speech only during an explicitly started check and clears it after leaving', () => {
  reportWakeTranscript('ambient conversation');
  expect(useWakeCheck.getState()).toEqual({ stage: 'idle', text: '' });
  startWakeCheck();
  reportWakeTranscript('Hey pocket');
  expect(useWakeCheck.getState()).toEqual({ stage: 'heard', text: 'Hey pocket' });
  expect(reportWakeMatch()).toBe(true);
  reportWakePanelOpened();
  expect(useWakeCheck.getState().stage).toBe('opened');
  clearWakeCheck();
  expect(useWakeCheck.getState().text).toBe('');
});

test('distinguishes a phrase match without a panel from a recognizer timeout', () => {
  jest.useFakeTimers();
  startWakeCheck();
  jest.advanceTimersByTime(15_000);
  expect(useWakeCheck.getState().stage).toBe('timeout');
  startWakeCheck();
  expect(reportWakeMatch()).toBe(true);
  jest.advanceTimersByTime(15_000);
  expect(useWakeCheck.getState().stage).toBe('not-opened');
});
