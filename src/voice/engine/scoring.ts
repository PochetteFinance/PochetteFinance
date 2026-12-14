type Candidate = { text: string; label: string; score: number };
type Match = { kind: 'match'; text: string } | { kind: 'question'; choices: string[] };

// Evidence points, not probabilities. A winner needs both enough evidence
// and a clear lead over the next valid value.
const minimumScore = 7;
const minimumLead = 2;
const actionPoints = 4;
const valuePoints = 4;
const appearancePoints = 3;
const directionPoints = 2;
const themeWords = /\b(?:theme|mode|appearance|look|display|colou?r scheme)\b/;
const themeAction = /\b(?:turn|switch|change|set|make|put|enable|use|prefer|want|match|follow|go)\b/;
const implicitAppearance = /\b(?:app|pochette|darker|lighter)\b|^(?:(?:switch|change|go)(?: back)? to|(?:make|set|put) (?:it|this)|(?:match|follow) (?:my )?(?:phone|device|system))\b/;
const appearanceTargets = [
  { mode: 'dark', pattern: /\b(?:dark(?:er)?|night)\b/ },
  { mode: 'light', pattern: /\b(?:light(?:er)?|day)\b/ },
  { mode: 'system', pattern: /\b(?:system|device|phone|automatic|auto)\b/ },
];
const themeVocabulary = /^(?:i|id|me|my|the|a|app|pochette|it|this|look|looks|theme|mode|appearance|display|color|colour|scheme|from|to|back|on|in|into|for|with|right|now|again|please|like|turn|switch|change|set|make|put|enable|use|prefer|want|match|follow|go|and|or|dark|darker|night|light|lighter|day|system|device|phone|automatic|auto|settings)$/;
const uncertain = /\b(?:not|dont|doesnt|didnt|never|if|unless|whether|maybe|should|could i|how|why|what|when|tell|example|quote)\b/;
const navigationAction = /^(?:bring up|pull up|head(?: back)? to|can i see|i want to see|jump to|get me to|take me(?: back)? to|lets go to|open|go(?: back)? to|show me|switch to)\s+/;
const shortAppearance = /^(?:(?:dark|light|night|day|system) (?:mode|theme|appearance))(?: (?:on|now))?$/;
const appearanceDirection = /\bfrom (?:the )?(?:dark|light|night|day|system|automatic)(?: (?:mode|theme|appearance))? to (?:the )?(.+)$/;
const destinationAliases: ReadonlyMap<string, string> = new Map([
  ['budget', 'budgets'],
  ['account', 'accounts'],
  ['transaction list', 'transactions'],
  ['spending insights', 'insights'],
  ['app settings', 'settings'],
]);

export function scoreCommand(text: string, isDestination: (command: string) => boolean): Match | undefined {
  if (uncertain.test(text)) return;
  const appearanceText = text.replace(/\b(dark|light|night|day) mood\b/g, '$1 mode')
    .replace(/\bphones? (appearance|theme|mode)\b/g, 'phone $1');
  const candidates: Candidate[] = [];

  if (appearanceText.split(' ').every(word => themeVocabulary.test(word))) {
    const action = themeAction.test(appearanceText) ? actionPoints : 0;
    const appearance = themeWords.test(appearanceText) ? appearancePoints : 0;
    if ((action && (appearance || implicitAppearance.test(appearanceText))) || shortAppearance.test(appearanceText)) {
      const specificMode = /\b(?:dark(?:er)?|night|light(?:er)?|day)\b/.test(appearanceText);
      const destination = appearanceText.match(appearanceDirection)?.[1] ?? '';
      for (const { mode, pattern } of appearanceTargets) {
        // “Switch to dark mode on my phone” uses the device as context.
        if (mode === 'system' && specificMode && !/\b(?:system|automatic|auto)\b/.test(appearanceText)) continue;
        if (!pattern.test(appearanceText)) continue;
        const direction = pattern.test(destination) ? directionPoints : 0;
        candidates.push({ text: 'use ' + mode + ' mode', label: 'Use ' + mode + ' mode', score: action + appearance + valuePoints + direction });
      }
      if (!candidates.length && action && appearance && !/\bsettings\b/.test(appearanceText)) {
        return { kind: 'question', choices: appearanceTargets.map(({ mode }) => 'Use ' + mode + ' mode') };
      }
    }
  }

  const match = text.match(navigationAction);
  if (match) {
    const target = text.slice(match[0].length).replace(/^(?:the |my )/, '').replace(/ (?:page|screen)$/, '');
    const command = 'open ' + (destinationAliases.get(target) ?? target);
    if (isDestination(command)) candidates.push({ text: command, label: command, score: actionPoints + valuePoints });
  }

  candidates.sort((a, b) => b.score - a.score);
  const [winner, runnerUp] = candidates;
  if (!winner || winner.score < minimumScore) return;
  if (runnerUp && winner.score - runnerUp.score < minimumLead) {
    return { kind: 'question', choices: candidates.filter(candidate => winner.score - candidate.score < minimumLead).map(candidate => candidate.label) };
  }
  return { kind: 'match', text: winner.text };
}
