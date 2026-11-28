// Run with: node tests/parse.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as P from '../js/parse.js';

const ocr = (n) => readFileSync(new URL(`./ocr/${n}.txt`, import.meta.url), 'utf8');
let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('✓', name); };

t('yes / no in Hindi, English, Hinglish, Devanagari', () => {
  for (const y of ['haan', 'Haan ji', 'हाँ', 'हां जमा करो', 'theek hai', 'yes', 'ok', 'sahi hai', 'haan na', 'बिल्कुल']) assert.equal(P.yesNo(y), 'yes', y);
  for (const n of ['nahi', 'नहीं', 'galat', 'गलत है', 'no', 'na', 'theek nahi hai', 'mat karo']) assert.equal(P.yesNo(n), 'no', n);
  assert.equal(P.yesNo('pata nahi kya'), 'no');
  assert.equal(P.yesNo('aloo gobi'), null);
});

t('KYC intent', () => {
  for (const s of ['KYC update karna hai', 'मुझे बैंक का केवाईसी अपडेट करना है', 'bank wala form bharna hai', 'mera account band ho gaya', 'I want to update my KYC']) assert.ok(P.isKycIntent(s), s);
  assert.ok(!P.isKycIntent('chai pi lo'));
});

t('global commands', () => {
  assert.equal(P.command('mera OTP 4521 hai'), 'otp');
  assert.equal(P.command('ओटीपी बता दूँ?'), 'otp');
  assert.equal(P.command('wapas jao'), 'back');
  assert.equal(P.command('क्या कहा'), 'repeat');
  assert.equal(P.command('samajh nahi aaya'), 'help');
  assert.equal(P.command('English mein bolo'), 'english');
  assert.equal(P.command('हिंदी में बोलो'), 'hindi');
  assert.equal(P.command('shuru se karo'), 'restart');
  assert.equal(P.command('haan'), null);
});

t('spoken mobile numbers (mixed language and script)', () => {
  assert.equal(P.spokenDigits('nine eight saat chhah five four three two one zero'), '9876543210');
  assert.equal(P.spokenDigits('नौ आठ सात छह पांच चार तीन दो एक शून्य'), '9876543210');
  assert.equal(P.spokenDigits('98765 43210'), '9876543210');
  assert.equal(P.spokenDigits('९८७६५४३२१०'), '9876543210');
  assert.equal(P.spokenDigits('ninety eight seventy six double five four three two one'), '9876554321');
  assert.equal(P.spokenDigits('nau aath double five triple zero'), '9855000');
  assert.equal(P.validMobile('9876543210'), '9876543210');
  assert.equal(P.validMobile('919876543210'), '9876543210');
  assert.equal(P.validMobile('12345'), null);
});

t('photo command', () => {
  for (const s of ['photo lo', 'फोटो लो', 'le lo', 'click karo', 'take photo', 'ho gaya']) assert.ok(P.isPhotoCommand(s), s);
});

t('gender, date and PAN from speech', () => {
  assert.equal(P.spokenGender('main purush hoon'), 'Male');
  assert.equal(P.spokenGender('महिला'), 'Female');
  assert.equal(P.spokenDate('15 August 1958'), '15/08/1958');
  assert.equal(P.spokenDate('15 अगस्त 1958'), '15/08/1958');
  assert.equal(P.spokenDate('5/3/1960'), '05/03/1960');
  assert.equal(P.spokenDate('kal'), null);
  assert.equal(P.spokenPan('A B C P K 1 2 3 4 F'), 'ABCPK1234F');
  assert.equal(P.spokenPan('ए बी सी पी के 1 2 3 4 एफ'), 'ABCPK1234F');
  assert.equal(P.spokenPan('abcpk1234f'), 'ABCPK1234F');
});

t('card type detection from OCR', () => {
  assert.equal(P.detectCardType(ocr('aadhaar_front')), 'aadhaar');
  assert.equal(P.detectCardType(ocr('aadhaar_back')), 'aadhaar');
  assert.equal(P.detectCardType(ocr('pan')), 'pan');
});

t('field extraction from OCR of sample cards', () => {
  assert.deepEqual(P.extractAadhaarFront(ocr('aadhaar_front')), { aadhaarLast4: '9012', dob: '15/08/1958', gender: 'Male', name: 'Ramesh Kumar' });
  const back = P.extractAadhaarBack(ocr('aadhaar_back'));
  assert.equal(back.address, 'S/O Mohan Lal, House No 24, Gandhi Nagar, Near Ram Mandir, Jaipur, Rajasthan - 302015');
  assert.deepEqual(P.extractPan(ocr('pan')), { pan: 'ABCPK1234F', dob: '15/08/1958', name: 'Ramesh Kumar' });
});

t('fuzzy name match', () => {
  assert.ok(P.similar('Rames Kumar', 'Ramesh Kumar') > 0.85);
  assert.ok(P.similar('Sita Devi', 'Ramesh Kumar') < 0.5);
});

t('share intent', () => {
  for (const x of ['beta ko bhej do', 'भेज दो', 'send it to my son', 'WhatsApp pe bhejo']) assert.ok(P.isShareIntent(x), x);
  assert.ok(!P.isShareIntent('haan'));
});

console.log(`\n${passed} test groups passed`);
