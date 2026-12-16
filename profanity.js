// Basic profanity filter (English + Turkish). Extend the lists as needed.
// Matching is done on a "folded" form: lowercase (Turkish-aware), ı→i,
// diacritics removed (ş→s, ü→u ...), leetspeak mapped, non-letters stripped.

const LEET = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', '$': 's', '!': 'i', '€': 'e' };

// Blocked if they appear ANYWHERE inside the input.
const SUBSTRING = [
  'fuck', 'shit', 'cunt', 'bitch', 'whore', 'slut', 'pussy', 'nigger', 'nigga', 'faggot',
  'retard', 'bastard', 'asshole', 'motherf', 'porn', 'dildo', 'wanker',
  'orospu', 'yarrak', 'yarak', 'amcik', 'amina', 'aminak', 'sikerim', 'siktir', 'sikik', 'sikis',
  'sikim', 'sikeyim', 'gavat', 'kahpe', 'pezevenk', 'ibne', 'yavsak', 'serefsiz', 'kaltak', 'gotveren', 'puset'
];

// Blocked only as whole words (short words that would cause false positives as substrings).
const EXACT = ['ass', 'dick', 'cock', 'fag', 'sex', 'tits', 'sik', 'got', 'amk', 'aq', 'oc', 'pic', 'pust', 'mk', 'pic kurusu'];

function fold(s) {
  let out = '';
  for (const ch of String(s)) out += LEET[ch] || ch;
  return out
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

const collapse = (s) => s.replace(/(.)\1+/g, '$1'); // "fuuuck" -> "fuck"

function isProfane(input) {
  const f = fold(input);
  const letters = f.replace(/[^a-z]/g, '');
  const lettersCol = collapse(letters);
  for (const w of SUBSTRING) {
    if (letters.includes(w)) return true;
    if (w === collapse(w) && lettersCol.includes(w)) return true;
  }
  const tokens = f.split(/[^a-z]+/).filter(Boolean);
  for (const t of tokens) {
    if (EXACT.includes(t) || EXACT.includes(collapse(t))) return true;
  }
  return false;
}

module.exports = { isProfane, fold };
