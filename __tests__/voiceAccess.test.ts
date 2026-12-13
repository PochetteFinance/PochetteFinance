import { isQuickVoiceLink, voiceScope } from '@/voice/access';

describe('Quick Voice entry', () => {
  it.each(['pochette://voice', 'pochette://voice/'])('accepts the widget destination %s', (url) => {
    expect(isQuickVoiceLink(url)).toBe(true);
  });

  it.each([
    'pochette://voice?command=delete',
    'pochette://voice#confirm',
    'pochette://voice/delete',
    'https://pochette.example/voice',
    'pochette://voice@other',
  ])('rejects commands and lookalike links %s', (url) => {
    expect(isQuickVoiceLink(url)).toBe(false);
  });

  it('waits for hydration, onboarding and restored sign-in on cold start', () => {
    expect(voiceScope(false, true, true, 'alice')).toBeNull();
    expect(voiceScope(true, false, true, 'alice')).toBeNull();
    expect(voiceScope(true, true, true, null)).toBeNull();
    expect(voiceScope(true, true, true, 'alice', 'alice')).toBe('alice');
  });

  it('invalidates access when an account signs out or another user owns the ledger', () => {
    expect(voiceScope(true, true, true, null, 'alice')).toBeNull();
    expect(voiceScope(true, true, true, 'bob', 'alice')).toBeNull();
    expect(voiceScope(true, true, true, 'bob', '')).toBe('bob');
  });

  it('supports a local installation without Supabase', () => {
    expect(voiceScope(true, true, false, null)).toBe('local');
  });
});
