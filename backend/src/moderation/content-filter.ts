// SECURITY_NOTE: lightweight server-side profanity filter for user-generated
// chat and display names. Normalises common obfuscations (leet-speak,
// repeated letters, punctuation inside words) before matching whole words.

const BLOCKED_TERMS = new Set([
  'fuck', 'fucker', 'fucking', 'fuckin', 'motherfucker', 'shit', 'bullshit', 'bitch', 'bastard',
  'asshole', 'dick', 'cock', 'cunt', 'pussy', 'whore', 'slut', 'prick', 'wanker',
  'twat', 'retard', 'faggot', 'fag', 'nigger', 'nigga', 'chink', 'kike',
  'rape', 'rapist', 'porn', 'nudes',
  'madarchod', 'behenchod', 'bhenchod', 'chutiya', 'chutia', 'bhosdike', 'bhosadike',
  'gandu', 'randi', 'lund', 'lauda', 'bsdk',
]);

// Strong terms that are also blocked when embedded in a longer word.
const EMBEDDED_TERMS = ['fuck', 'motherfucker', 'nigger', 'faggot', 'madarchod', 'behenchod', 'bhenchod', 'chutiya'];

const LEET: Record<string, string> = {
  '0': 'o', '1': 'i', '!': 'i', '3': 'e', '4': 'a', '@': 'a', '5': 's', '$': 's', '7': 't', '8': 'b',
};

function deLeet(token: string): string {
  return token
    .toLowerCase()
    .split('')
    .map((char) => LEET[char] ?? char)
    .join('')
    .replace(/[^a-z]/g, '');
}

function variants(token: string): string[] {
  const base = deLeet(token);
  return [base, base.replace(/(.)\1{2,}/g, '$1$1'), base.replace(/(.)\1+/g, '$1')];
}

function isBlockedWord(token: string): boolean {
  const trimmed = token.replace(/[!@$]+$/, '');
  const forms = trimmed && trimmed !== token ? [...variants(token), ...variants(trimmed)] : variants(token);
  if (forms.some((form) => form && BLOCKED_TERMS.has(form))) return true;
  return forms.some((form) => EMBEDDED_TERMS.some((term) => form.includes(term)));
}

const WORD_SPLIT = /[\s_\-.,;:'"()[\]{}<>/\\|+=*~`?#%^&]+/;

export function containsBlockedLanguage(text: string): boolean {
  if (!text) return false;
  return text.split(WORD_SPLIT).some((word) => word && isBlockedWord(word));
}

export function maskBlockedLanguage(text: string): string {
  return text.replace(/\S+/g, (word) => {
    const core = word.replace(/^[^a-zA-Z0-9@$!]+|[^a-zA-Z0-9@$!]+$/g, '');
    if (!core || !isBlockedWord(core)) return word;
    const bare = core.replace(/[!@$]+$/, '');
    const target = bare && isBlockedWord(bare) ? bare : core;
    return word.replace(target, '*'.repeat(target.length));
  });
}
