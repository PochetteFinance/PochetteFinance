import { create } from 'zustand';

type Check = {
  stage: 'idle' | 'waiting' | 'heard' | 'matched' | 'opened' | 'not-opened' | 'timeout';
  text: string;
};

const empty: Check = { stage: 'idle', text: '' };
export const useWakeCheck = create<Check>(() => empty);
let timeout: ReturnType<typeof setTimeout> | undefined;

export function clearWakeCheck() {
  clearTimeout(timeout);
  useWakeCheck.setState(empty);
}

export function startWakeCheck() {
  clearWakeCheck();
  useWakeCheck.setState({ stage: 'waiting' });
  timeout = setTimeout(() => useWakeCheck.setState(({ stage }) => ({
    stage: stage === 'matched' ? 'not-opened' : 'timeout',
  })), 15_000);
}

export function reportWakeTranscript(transcript: string) {
  const { stage } = useWakeCheck.getState();
  // Only the explicitly started, foreground test can display words. They are
  // never written to history, logs, or disk.
  if (stage === 'waiting' || stage === 'heard') {
    useWakeCheck.setState({ stage: 'heard', text: transcript.trim().slice(0, 80) });
  }
}

export function reportWakeMatch(): boolean {
  const { stage } = useWakeCheck.getState();
  if (stage !== 'waiting' && stage !== 'heard') return false;
  useWakeCheck.setState({ stage: 'matched' });
  return true;
}

export function reportWakePanelOpened() {
  if (useWakeCheck.getState().stage !== 'matched') return;
  clearTimeout(timeout);
  useWakeCheck.setState({ stage: 'opened' });
}
