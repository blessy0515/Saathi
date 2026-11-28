// parse.js — understanding what the user said (Hindi, English, Hinglish, Devanagari or Latin script)
// and pulling fields out of OCR text. Pure functions, no browser APIs, so they can be unit-tested in Node.

const DEVANAGARI_DIGITS = { '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9' };

export function normalize(text) {
  return (text || '')
    .toLowerCase()
    .replace(/[०-९]/g, (d) => DEVANAGARI_DIGITS[d])
    .replace(/[.,!?।"'’‘]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// True if any keyword appears as a whole word/phrase in the text.
function hasAny(text, keywords) {
  const t = ` ${normalize(text)} `;
  return keywords.some((k) => t.includes(` ${k} `));
}

const YES = ['haan', 'han', 'ha', 'haa', 'haanji', 'hanji', 'ji', 'jee', 'theek hai', 'thik hai', 'theek', 'thik', 'sahi', 'sahi hai', 'bilkul', 'chalo', 'karo', 'jama karo', 'yes', 'yeah', 'yep', 'ok', 'okay', 'correct', 'right', 'sure',
  'हाँ', 'हां', 'हा', 'हाँजी', 'हांजी', 'जी', 'जी हां', 'जी हाँ', 'ठीक है', 'ठीक', 'सही', 'सही है', 'बिल्कुल', 'चलो', 'करो', 'जमा करो', 'हाँ जमा करो', 'हां जमा करो', 'यस', 'ओके'];
const NO = ['nahi', 'nahin', 'nai', 'galat', 'galat hai', 'mat karo', 'no', 'nope', 'wrong', 'incorrect', 'not',
  'नहीं', 'नही', 'गलत', 'ग़लत', 'गलत है', 'मत करो', 'नो'];

// Returns 'yes', 'no' or null. "No" words win over "yes" words ("nahi, theek nahi hai" → no).
export function yesNo(text) {
  // "na" alone means no, but "haan na" / "theek hai na" is a yes, so only treat a bare "na" as no.
  if (['na', 'naa', 'ना'].includes(normalize(text))) return 'no';
  if (hasAny(text, NO)) return 'no';
  if (hasAny(text, YES)) return 'yes';
  return null;
}

// Global commands that work at any step. Order matters: the first match wins.
const COMMANDS = [
  ['otp', ['otp', 'ओटीपी', 'pin', 'पिन', 'password', 'पासवर्ड', 'cvv']],
  ['restart', ['shuru se', 'shuru se karo', 'start again', 'restart', 'शुरू से', 'फिर से शुरू']],
  ['back', ['wapas', 'wapas jao', 'vapas', 'pichhla', 'pichla', 'go back', 'back', 'वापस', 'वापस जाओ', 'पिछला']],
  ['repeat', ['dobara', 'dobara bolo', 'phir se bolo', 'kya kaha', 'repeat', 'say again', 'again', 'दोबारा', 'दुबारा', 'क्या कहा', 'फिर से बोलो']],
  ['help', ['madad', 'help', 'samajh nahi', 'samajh nahi aaya', 'kya karna hai', 'मदद', 'समझ नहीं', 'समझ नहीं आया', 'क्या करना है']],
  ['english', ['english mein', 'english me', 'in english', 'english please', 'इंग्लिश में', 'अंग्रेजी में', 'अंग्रेज़ी में']],
  ['hindi', ['hindi mein', 'hindi me', 'in hindi', 'हिंदी में', 'हिन्दी में']],
];

export function command(text) {
  for (const [name, words] of COMMANDS) if (hasAny(text, words)) return name;
  return null;
}

const KYC = ['kyc', 'k y c', 'के वाई सी', 'केवाईसी', 'केवाईसी अपडेट', 'bank', 'बैंक', 'form', 'फॉर्म', 'फार्म', 'account', 'खाता', 'khata', 'update', 'अपडेट'];
export function isKycIntent(text) { return hasAny(text, KYC); }

const PHOTO = ['photo', 'photo lo', 'photo le lo', 'le lo', 'lo', 'click', 'capture', 'kheencho', 'khicho', 'ready', 'ho gaya', 'done', 'take',
  'फोटो', 'फ़ोटो', 'फोटो लो', 'ले लो', 'लो', 'क्लिक', 'खींचो', 'हो गया', 'रेडी'];
export function isPhotoCommand(text) { return hasAny(text, PHOTO); }

// ---------- Spoken numbers → digits ----------
const DIGIT_WORDS = {
  zero: '0', oh: '0', o: '0', shunya: '0', shoonya: '0', sunya: '0', 'शून्य': '0', 'जीरो': '0', 'ज़ीरो': '0',
  one: '1', ek: '1', 'एक': '1', 'वन': '1',
  two: '2', do: '2', to: '2', too: '2', 'दो': '2', 'टू': '2',
  three: '3', teen: '3', tin: '3', 'तीन': '3', 'थ्री': '3',
  four: '4', for: '4', chaar: '4', char: '4', 'चार': '4', 'फोर': '4',
  five: '5', paanch: '5', panch: '5', 'पांच': '5', 'पाँच': '5', 'फाइव': '5',
  six: '6', chhah: '6', chhe: '6', chah: '6', che: '6', chheh: '6', 'छह': '6', 'छः': '6', 'छे': '6', 'सिक्स': '6',
  seven: '7', saat: '7', sat: '7', 'सात': '7', 'सेवन': '7',
  eight: '8', aath: '8', ath: '8', 'आठ': '8', 'एट': '8',
  nine: '9', nau: '9', no: '9', 'नौ': '9', 'नाइन': '9',
};
// Two-digit English tens words, so "ninety eight seventy six" → 9876.
const TENS = { ten: 1, twenty: 2, thirty: 3, forty: 4, fifty: 5, sixty: 6, seventy: 7, eighty: 8, ninety: 9 };
const TEENS = { eleven: '11', twelve: '12', thirteen: '13', fourteen: '14', fifteen: '15', sixteen: '16', seventeen: '17', eighteen: '18', nineteen: '19' };
const REPEAT = { double: 2, dabal: 2, 'डबल': 2, triple: 3, tripal: 3, 'ट्रिपल': 3 };

// Converts a spoken phone number in any mix of scripts/languages into a digit string.
export function spokenDigits(text) {
  const tokens = normalize(text).replace(/-/g, ' ').split(' ').filter(Boolean);
  let out = '';
  let repeat = 1;
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (REPEAT[tok]) { repeat = REPEAT[tok]; continue; }
    let digits = null;
    if (/^\d+$/.test(tok)) digits = tok;
    else if (TEENS[tok]) digits = TEENS[tok];
    else if (TENS[tok] !== undefined) {
      const next = tokens[i + 1];
      const unit = next && /^[a-z]+$/.test(next) ? DIGIT_WORDS[next] : null;
      if (unit && unit !== '0') { digits = `${TENS[tok]}${unit}`; i++; } else digits = `${TENS[tok]}0`;
    } else if (DIGIT_WORDS[tok] !== undefined) digits = DIGIT_WORDS[tok];
    if (digits !== null) {
      // "double five" repeats only the first digit spoken after it.
      out += digits[0].repeat(repeat) + digits.slice(1);
      repeat = 1;
    }
  }
  return out;
}

export function validMobile(digits) {
  const d = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

// ---------- OCR field extraction ----------
export function detectCardType(text) {
  const t = (text || '').toUpperCase();
  if (/INCOME\s*TAX|PERMANENT\s*ACCOUNT|\b[A-Z]{5}\d{4}[A-Z]\b/.test(t)) return 'pan';
  if (/AADHAAR|AADHAR|UNIQUE\s*IDENTIFICATION|GOVERNMENT\s*OF\s*INDIA|\b\d{4}\s\d{4}\s\d{4}\b|ADDRESS|VID/.test(t)) return 'aadhaar';
  return null;
}

function lines(text) {
  return (text || '').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

const NOISE = /GOVERNMENT|INDIA|AADHAAR|AADHAR|INCOME|TAX|DEPARTMENT|PERMANENT|ACCOUNT|NUMBER|SAMPLE|DEMO|NOT A ?REAL|SIGNATURE|CARD|DOB|BIRTH|MALE|FEMALE|ADDRESS|NAME|FATHER|ISSUE|VID|\d/i;
function looksLikeName(line) {
  return /^[A-Za-z][A-Za-z .]{2,40}$/.test(line) && !NOISE.test(line) && line.split(' ').length <= 5;
}

function titleCase(s) { return s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()); }

export function extractAadhaarFront(text) {
  const out = {};
  const ls = lines(text);
  const num = (text || '').match(/\b(\d{4})\s?(\d{4})\s?(\d{4})\b/);
  if (num) out.aadhaarLast4 = num[3];
  const dob = (text || '').match(/(\d{2})[/\-.](\d{2})[/\-.](\d{4})/);
  if (dob) out.dob = `${dob[1]}/${dob[2]}/${dob[3]}`;
  if (/\bFEMALE\b/i.test(text)) out.gender = 'Female';
  else if (/\bMALE\b/i.test(text)) out.gender = 'Male';
  // Name is usually the line just above the DOB line.
  const dobIdx = ls.findIndex((l) => /DOB|BIRTH|\d{2}[/\-.]\d{2}[/\-.]\d{4}/i.test(l));
  for (let i = dobIdx - 1; i >= 0 && i >= dobIdx - 3; i--) {
    if (looksLikeName(ls[i])) { out.name = titleCase(ls[i]); break; }
  }
  return out;
}

export function extractAadhaarBack(text) {
  const out = {};
  const ls = lines(text);
  const start = ls.findIndex((l) => /ADDRESS/i.test(l));
  if (start >= 0) {
    const parts = [ls[start].replace(/.*ADDRESS\s*:?\s*/i, '')];
    for (let i = start + 1; i < ls.length && parts.length < 6; i++) {
      if (/\d{4}\s\d{4}\s\d{4}|SAMPLE|NOT A ?REAL/i.test(ls[i])) break;
      parts.push(ls[i]);
      if (/\b\d{6}\b/.test(ls[i])) break; // pincode ends the address
    }
    const addr = parts.join(', ').replace(/,\s*,/g, ',').replace(/^,\s*/, '').trim();
    if (addr) out.address = addr;
  }
  const num = (text || '').match(/\b(\d{4})\s?(\d{4})\s?(\d{4})\b/);
  if (num) out.aadhaarLast4 = num[3];
  return out;
}

export function extractPan(text) {
  const out = {};
  const ls = lines(text);
  const pan = (text || '').toUpperCase().replace(/[^A-Z0-9\n ]/g, ' ').match(/\b([A-Z]{5}\d{4}[A-Z])\b/);
  if (pan) out.pan = pan[1];
  const dob = (text || '').match(/(\d{2})[/\-.](\d{2})[/\-.](\d{4})/);
  if (dob) out.dob = `${dob[1]}/${dob[2]}/${dob[3]}`;
  const nameIdx = ls.findIndex((l) => /^NAME\b/i.test(l) || /\bNAME\s*$/i.test(l));
  if (nameIdx >= 0 && ls[nameIdx + 1] && looksLikeName(ls[nameIdx + 1])) out.name = titleCase(ls[nameIdx + 1]);
  return out;
}

// Loose name comparison so a misheard "Rames Kumar" still matches "Ramesh Kumar".
export function similar(a, b) {
  a = normalize(a); b = normalize(b);
  if (!a || !b) return 0;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return 1 - dp[a.length][b.length] / Math.max(a.length, b.length);
}

// ---------- Other spoken fields ----------
export function spokenGender(text) {
  if (hasAny(text, ['female', 'mahila', 'aurat', 'stri', 'lady', 'woman', 'महिला', 'औरत', 'स्त्री', 'फीमेल'])) return 'Female';
  if (hasAny(text, ['male', 'purush', 'aadmi', 'mard', 'man', 'gents', 'पुरुष', 'आदमी', 'मर्द', 'मेल'])) return 'Male';
  return null;
}

const MONTHS = [
  ['january', 'jan', 'जनवरी'], ['february', 'feb', 'फरवरी', 'फ़रवरी'], ['march', 'mar', 'मार्च'], ['april', 'apr', 'अप्रैल'],
  ['may', 'मई'], ['june', 'jun', 'जून'], ['july', 'jul', 'जुलाई'], ['august', 'aug', 'अगस्त'],
  ['september', 'sep', 'sept', 'सितंबर', 'सितम्बर'], ['october', 'oct', 'अक्टूबर'], ['november', 'nov', 'नवंबर', 'नवम्बर'], ['december', 'dec', 'दिसंबर', 'दिसम्बर'],
];

// "15 August 1958", "15 अगस्त 1958", "15/08/1958" → "15/08/1958"
export function spokenDate(text) {
  const t = normalize(text);
  const numeric = t.match(/(\d{1,2})\s*[/\-. ]\s*(\d{1,2})\s*[/\-. ]\s*(\d{4})/);
  let d, m, y;
  if (numeric) [, d, m, y] = numeric;
  else {
    const day = t.match(/\b(\d{1,2})\b/); const year = t.match(/\b(19\d{2}|20\d{2})\b/);
    const mi = MONTHS.findIndex((names) => names.some((n) => ` ${t} `.includes(` ${n} `)));
    if (day && year && mi >= 0) { d = day[1]; m = String(mi + 1); y = year[1]; }
  }
  if (!d) return null;
  if (+d < 1 || +d > 31 || +m < 1 || +m > 12) return null;
  return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
}

const LETTER_WORDS = { 'ए': 'A', 'बी': 'B', 'सी': 'C', 'डी': 'D', 'ई': 'E', 'एफ': 'F', 'जी': 'G', 'एच': 'H', 'आई': 'I', 'जे': 'J', 'के': 'K', 'एल': 'L', 'एम': 'M', 'एन': 'N', 'ओ': 'O', 'पी': 'P', 'क्यू': 'Q', 'आर': 'R', 'एस': 'S', 'टी': 'T', 'यू': 'U', 'वी': 'V', 'डब्ल्यू': 'W', 'एक्स': 'X', 'वाई': 'Y', 'ज़ेड': 'Z', 'जेड': 'Z' };
// Spoken PAN ("A B C P K 1 2 3 4 F", or Devanagari letter names) → "ABCPK1234F"
export function spokenPan(text) {
  const tokens = normalize(text).split(' ');
  let out = '';
  for (const tok of tokens) {
    if (LETTER_WORDS[tok]) out += LETTER_WORDS[tok];
    else if (DIGIT_WORDS[tok] !== undefined && !/^[a-z]$/.test(tok)) out += DIGIT_WORDS[tok];
    else out += tok.toUpperCase().replace(/[^A-Z0-9]/g, '');
  }
  const m = out.match(/[A-Z]{5}\d{4}[A-Z]/);
  return m ? m[0] : null;
}

// "Beta ko bhej do", "send it to my son", "भेज दो" → wants to share the documents.
export function isShareIntent(text) {
  return hasAny(text, ['bhejo', 'bhej do', 'bhej', 'send', 'share', 'whatsapp', 'bhejna hai', 'भेजो', 'भेज दो', 'भेज', 'भेजना है', 'शेयर', 'व्हाट्सएप']);
}
