// app.js — Saathi's step-by-step voice flow for a bank KYC update.
import { PROMPTS } from './prompts.js';
import { voice, speechSupported } from './voice.js';
import * as P from './parse.js';
import { camera, captureFrame, loadImage, frameQuality, scanLook, maskAadhaar, ocr, warmUpOcr, makePdf } from './docs.js';

const $ = (id) => document.getElementById(id);
const STEPS = ['welcome', 'consent', 'aadhaarFront', 'aadhaarBack', 'pan', 'pdf', 'missing', 'confirm', 'submit', 'done'];
const SAMPLES = { aadhaarFront: 'samples/aadhaar_front.png', aadhaarBack: 'samples/aadhaar_back.png', pan: 'samples/pan.png' };

const state = {
  lang: 'hi',
  demo: new URLSearchParams(location.search).has('demo'),
  stepIndex: 0,
  cards: {},          // cleaned, masked card images (canvas)
  fields: {},         // name, dob, gender, aadhaarLast4, pan, mobile, address
  ocrNames: [],       // names read from cards, used to fix misheard spoken names
  pdf: null,
};
const T = () => PROMPTS[state.lang];

// Thrown inside a step to jump elsewhere in the flow.
class Jump { constructor(to) { this.to = to; } }

// ---------------- Screen helpers ----------------
function show(text) { $('prompt').textContent = text; }
function heard(text) { $('heard').textContent = text ? `🗣️ “${text}”` : ''; }
function setMic(mode) {
  const mic = $('mic');
  mic.classList.toggle('listening', mode === 'listening');
  mic.classList.toggle('speaking', mode === 'speaking');
  $('micLabel').textContent = mode === 'listening' ? T().listening : T().tapToSpeak;
}
function stage(html) { $('stage').innerHTML = html; }
function fallback(buttons) {
  const box = $('fallback'); box.innerHTML = '';
  for (const b of buttons || []) {
    if (b.input) {
      // Typing fallback, e.g. a big number field for the mobile number.
      const wrap = document.createElement('div'); wrap.className = 'type-box';
      const inp = document.createElement('input');
      inp.type = b.input; inp.inputMode = b.input === 'tel' ? 'numeric' : 'text'; inp.placeholder = b.label;
      const ok = document.createElement('button'); ok.className = 'big-btn yes'; ok.textContent = 'OK';
      ok.onclick = () => { if (inp.value.trim()) provide(b.transform ? b.transform(inp.value) : inp.value.trim(), true); };
      wrap.append(inp, ok); box.appendChild(wrap);
      continue;
    }
    const el = document.createElement('button');
    el.className = `big-btn ${b.kind || ''}`; el.textContent = b.label;
    el.onclick = () => provide(b.value, true);
    box.appendChild(el);
  }
}
function updateForm(active) {
  const f = state.fields; const t = T().fieldNames;
  const rows = [
    ['name', f.name], ['dob', f.dob], ['gender', f.gender && T().genderWord[f.gender]],
    ['aadhaar', f.aadhaarLast4 && `XXXX XXXX ${f.aadhaarLast4}`], ['pan', f.pan], ['mobile', f.mobile], ['address', f.address],
  ];
  $('form').innerHTML = `<h3>Bank KYC Update <small>(demo form)</small></h3>` + rows.map(([k, v]) =>
    `<div class="row ${k === active ? 'active' : ''} ${v ? 'filled' : ''}"><span>${t[k]}</span><b>${v ? escapeHtml(v) : '—'}</b></div>`).join('') +
    `<div class="row ${state.pdf ? 'filled' : ''}"><span>${state.lang === 'hi' ? 'दस्तावेज़' : 'Documents'}</span><b>${state.pdf ? 'KYC_Documents.pdf ✓' : '—'}</b></div>`;
}
function isoToDmy(v) { const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${m[3]}/${m[2]}/${m[1]}` : v; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function escapeHtml(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

// ---------------- Speaking and listening ----------------
let lastPrompt = '';
let pending = null; // resolver for "user gave input" (voice, button or mic tap)

async function say(text, { remember = true } = {}) {
  if (remember) lastPrompt = text;
  show(text); setMic('speaking');
  await voice.speak(text, T().speechLang);
  setMic('idle');
}

// Resolves with text from a button press or a voice result, whichever comes first.
// A press while Saathi is still talking is kept and used as soon as she would listen.
let queued = null;
function provide(text, fromButton = false) {
  if (pending) { const r = pending; pending = null; tapWaiter = null; voice.stopListening(); r({ text, confidence: 1, fromButton }); return; }
  queued = { text, confidence: 1, fromButton };
  voice.stopSpeaking();
}
function takeQueued() { const q = queued; queued = null; return q; }

function listenOnce() {
  const q = takeQueued(); if (q) return Promise.resolve(q);
  return new Promise((resolve) => {
    pending = resolve;
    setMic('listening'); heard('');
    voice.listen(T().speechLang, { onInterim: (t) => heard(t) }).then((res) => {
      setMic('idle');
      if (pending === resolve) { pending = null; resolve(res); }
    });
  });
}

// Wait (with no time limit) for the user to press the mic or a fallback button.
function waitForTap() {
  const q = takeQueued(); if (q) return Promise.resolve(q);
  return new Promise((resolve) => { pending = resolve; tapWaiter = resolve; setMic('idle'); });
}
let tapWaiter = null;

// Global commands that work at every step. Returns true if handled (caller should re-ask).
async function handleCommand(text) {
  switch (P.command(text)) {
    case 'otp': await say(T().otpWarning, { remember: false }); return true;
    case 'repeat': return true;
    case 'help': await say(T().help, { remember: false }); return true;
    case 'english': if (state.lang !== 'en') { state.lang = 'en'; syncLang(); await say(T().switched, { remember: false }); throw new Jump(state.stepIndex); } return true;
    case 'hindi': if (state.lang !== 'hi') { state.lang = 'hi'; syncLang(); await say(T().switched, { remember: false }); throw new Jump(state.stepIndex); } return true;
    case 'back': throw new Jump(Math.max(0, state.stepIndex - 1));
    case 'restart': {
      const ans = await ask(() => T().restartAsk, P.yesNo, { yesNoButtons: true, commands: false });
      if (ans === 'yes') { resetData(); throw new Jump(0); }
      return true;
    }
    default: return false;
  }
}

/**
 * Speak a prompt, listen, and keep trying until parse(text) returns a value.
 * Handles silence, noise, low confidence and global commands; shows big buttons after 2 failures.
 */
async function ask(promptFn, parse, opts = {}) {
  const { buttons, yesNoButtons, commands = true, confirmLowConfidence = false } = opts;
  let failures = 0; let silences = 0;
  const btns = () => (yesNoButtons ? [{ label: T().yes, value: T().yes, kind: 'yes' }, { label: T().no, value: T().no, kind: 'no' }] : buttons?.() || []);
  let needPrompt = true;
  for (;;) {
    if (needPrompt) await say(promptFn());
    needPrompt = false;
    if (failures >= 2) fallback(btns());
    const res = silences >= 2 ? await waitForTap().then((r) => (r?.text ? r : listenOnce())) : await listenOnce();
    if (res.error === 'aborted') { while (window.speechSynthesis?.speaking) await sleep(200); continue; }
    if (!res.text) {
      if (res.error === 'no-speech') {
        silences++;
        if (silences === 1) { await say(T().silence1, { remember: false }); needPrompt = true; }
        else if (silences === 2) await say(T().silence2, { remember: false });
      } else if (res.error === 'not-allowed' || res.error === 'service-not-allowed' || res.error === 'unsupported') {
        failures = 2; silences = 2; // no microphone: rely on buttons and mic taps
      } else { failures++; await say(T().noise, { remember: false }); }
      continue;
    }
    if (res.text === '__relang__') throw new Jump(state.stepIndex); // header button switched language
    silences = 0; heard(res.text);
    if (commands) {
      const handled = await handleCommand(res.text);
      if (handled) { needPrompt = true; continue; }
    }
    const value = parse(res.text);
    if (value === null || value === undefined) {
      failures++;
      await say(failures >= 2 ? `${opts.retry?.() || T().notUnderstood} ${T().fallbackShown}` : opts.retry?.() || T().notUnderstood, { remember: false });
      if (failures >= 2) fallback(btns());
      continue;
    }
    // Low confidence on a free-text answer: confirm before acting.
    if (confirmLowConfidence && !res.fromButton && res.confidence > 0 && res.confidence < 0.6) {
      const ok = await ask(() => T().confirmHeard(res.text), P.yesNo, { yesNoButtons: true, commands: false });
      if (ok !== 'yes') { needPrompt = true; continue; }
    }
    fallback([]);
    return value;
  }
}

// ---------------- Steps ----------------
const steps = {
  async welcome() {
    stage(`<div class="hint">${T().welcomeHint}</div>`);
    fallback([{ label: state.lang === 'hi' ? 'बैंक KYC अपडेट' : 'Bank KYC update', value: 'kyc update', kind: 'yes' }]);
    await ask(() => T().welcome, (t) => (P.isKycIntent(t) ? true : null), {
      buttons: () => [{ label: state.lang === 'hi' ? 'बैंक KYC अपडेट' : 'Bank KYC update', value: 'kyc update', kind: 'yes' }],
      retry: () => T().notUnderstoodIntent, confirmLowConfidence: true,
    });
  },

  async consent() {
    stage(`<div class="cards-needed"><div class="chip">🪪 ${T().cardLabel.aadhaarFront.split(' ')[0]}</div><div class="chip">💳 ${T().cardLabel.pan}</div><div class="chip">🔒 ${state.lang === 'hi' ? 'सिर्फ़ इस फ़ोन में' : 'Stays on this phone'}</div></div>`);
    const ans = await ask(() => T().consent, P.yesNo, { yesNoButtons: true, retry: () => T().notYesNo });
    if (ans === 'no') { await say(T().consentNo); await waitForTap(); throw new Jump(0); }
    warmUpOcr();
  },

  aadhaarFront: () => captureStep('aadhaarFront'),
  aadhaarBack: () => captureStep('aadhaarBack'),
  pan: () => captureStep('pan'),

  async pdf() {
    await say(T().makingPdf);
    state.pdf = makePdf(state.cards, { aadhaarFront: 'Aadhaar - front', aadhaarBack: 'Aadhaar - back', pan: 'PAN card' });
    const thumbs = ['aadhaarFront', 'aadhaarBack', 'pan'].filter((k) => state.cards[k])
      .map((k) => `<img src="${state.cards[k].toDataURL('image/jpeg', 0.7)}" alt="${T().cardLabel[k]}">`).join('');
    stage(`<div class="pdf-page"><div class="pdf-title">KYC_Documents.pdf</div>${thumbs}</div>`);
    updateForm();
    await say(T().pdfReady);
  },

  async missing() {
    const f = state.fields;
    if (!f.name) f.name = await askName(T().ask.name);
    updateForm('name');
    if (!f.dob) { updateForm('dob'); f.dob = await ask(() => T().ask.dob, P.spokenDate, { buttons: () => [{ input: 'date', label: T().fieldNames.dob, transform: isoToDmy }] }); }
    if (!f.gender) {
      updateForm('gender');
      f.gender = await ask(() => T().ask.gender, P.spokenGender, { buttons: () => [{ label: T().male, value: 'male' }, { label: T().female, value: 'female' }] });
    }
    if (!f.pan) { updateForm('pan'); f.pan = await ask(() => T().ask.pan, P.spokenPan, { buttons: () => [{ input: 'text', label: 'ABCDE1234F' }] }); }
    if (!f.address) { updateForm('address'); f.address = await ask(() => T().ask.address, (t) => (t.length > 8 ? t : null), { buttons: () => [{ input: 'text', label: T().fieldNames.address }] }); }
    if (!f.mobile) { updateForm('mobile'); f.mobile = await askMobile(); }
    updateForm();
  },

  async confirm() {
    await say(T().readBackIntro);
    const t = T(); const f = state.fields;
    const spoken = {
      name: () => f.name,
      dob: () => { const [d, m, y] = f.dob.split('/'); return `${+d} ${t.months[+m - 1] || m} ${y}`; },
      gender: () => t.genderWord[f.gender] || f.gender,
      aadhaar: () => (f.aadhaarLast4 ? t.aadhaarSpoken(f.aadhaarLast4, t.digits) : null),
      pan: () => f.pan.split('').map((c) => (/\d/.test(c) ? t.digits(c) : c)).join(', '),
      mobile: () => t.digits(f.mobile),
      address: () => f.address,
    };
    for (const key of ['name', 'dob', 'gender', 'aadhaar', 'pan', 'mobile', 'address']) {
      for (;;) {
        const words = spoken[key]();
        if (!words) break;
        updateForm(key);
        const ok = await ask(() => T().readField(T().fieldNames[key], spoken[key]()), P.yesNo, { yesNoButtons: true, retry: () => T().notYesNo });
        if (ok === 'yes') break;
        await correct(key);
      }
    }
    updateForm();
  },

  async submit() {
    const ans = await ask(() => T().submitAsk, P.yesNo, { yesNoButtons: true, retry: () => T().notYesNo });
    if (ans !== 'yes') { await say(T().submitNo); throw new Jump(state.stepIndex); }
  },

  async done() {
    // One reference number and one download per submission, however often this screen is redrawn.
    if (!state.ref) { state.ref = `KYC-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`; state.pdf?.save('KYC_Documents.pdf'); }
    const ref = state.ref;
    const render = () => {
      stage(`<div class="success"><div class="tick">✓</div><div class="ref">${ref}</div>
        <button class="big-btn yes" id="share">${T().shareFamily}</button>
        <button class="big-btn" id="dl">⬇️ ${T().downloadPdf}</button>
        <button class="big-btn" id="again">${T().startOver}</button></div>`);
      $('share').onclick = () => sharePdf(ref);
      $('dl').onclick = () => state.pdf?.save('KYC_Documents.pdf');
      $('again').onclick = () => provide('__restart__', true);
    };
    for (;;) {
      render();
      await say(T().done(`K, Y, C, ${T().digits(ref.split('-')[2])}`));
      show(T().done(ref));
      const r = await waitForTap();
      if (r?.text === '__relang__') continue;            // language switched: say it again in the new language
      if (r?.text === '__restart__') { resetData(); throw new Jump(0); }
      const res = r?.text ? r : await listenOnce();
      if (res.text === '__relang__') continue;
      // Sharing needs a tap (browsers only open the share sheet from a touch), so point to the button.
      if (res.text && P.isShareIntent(res.text)) { await say(T().shareByTap, { remember: false }); continue; }
      if (res.text && (P.isKycIntent(res.text) || P.yesNo(res.text) === 'yes')) { resetData(); throw new Jump(0); }
    }
  },
};

// Share the masked PDF with family through the phone's share sheet (WhatsApp, SMS, email…).
// Where the browser can't share files, download the PDF and open WhatsApp with a ready message.
async function sharePdf(ref) {
  if (!state.pdf) return;
  const text = T().shareText(ref);
  const file = new File([state.pdf.output('blob')], 'KYC_Documents.pdf', { type: 'application/pdf' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'KYC_Documents.pdf', text }); return; }
    catch (e) { if (e.name === 'AbortError') return; } // user closed the share sheet
  }
  state.pdf.save('KYC_Documents.pdf');
  window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${T().shareAttachNote}`)}`, '_blank', 'noopener');
}

async function askName(prompt) {
  const name = await ask(() => prompt, (t) => (t.trim().length >= 2 ? t.trim() : null), { confirmLowConfidence: true, buttons: () => [{ input: 'text', label: T().fieldNames.name }] });
  // Prefer the card's spelling if the spoken name is close to a name read from a card.
  const best = state.ocrNames.map((n) => [n, P.similar(n, name)]).sort((a, b) => b[1] - a[1])[0];
  return best && best[1] >= 0.75 ? best[0] : name.replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

async function askMobile() {
  for (;;) {
    const digits = await ask(() => T().ask.mobile, (t) => P.spokenDigits(t) || null, {
      buttons: () => [{ input: 'tel', label: T().fieldNames.mobile }],
    });
    const m = P.validMobile(digits);
    if (m) return m;
    await say(T().badMobile(digits.length), { remember: false });
  }
}

async function correct(key) {
  const t = T(); const f = state.fields; const label = t.fieldNames[key];
  if (key === 'name') f.name = await askName(t.sayCorrect(label));
  else if (key === 'dob') f.dob = await ask(() => t.sayCorrect(label), P.spokenDate, { buttons: () => [{ input: 'date', label, transform: isoToDmy }] });
  else if (key === 'gender') f.gender = await ask(() => t.sayCorrect(label), P.spokenGender, { buttons: () => [{ label: t.male, value: 'male' }, { label: t.female, value: 'female' }] });
  else if (key === 'pan') f.pan = await ask(() => t.sayCorrect(label), P.spokenPan, { buttons: () => [{ input: 'text', label: 'ABCDE1234F' }] });
  else if (key === 'mobile') f.mobile = await askMobile();
  else if (key === 'address') f.address = await ask(() => t.sayCorrect(label), (x) => (x.length > 8 ? x : null), { buttons: () => [{ input: 'text', label }] });
  else if (key === 'aadhaar') f.aadhaarLast4 = await ask(() => t.sayCorrect(label), (x) => { const d = P.spokenDigits(x); return d.length >= 4 ? d.slice(-4) : null; });
}

// ---------------- Card capture ----------------
async function captureStep(kind) {
  const t = T();
  const expected = kind === 'pan' ? 'pan' : 'aadhaar';
  for (let attempt = 1; ; attempt++) {
    const canvas = await getPhoto(kind);
    stage(`<div class="viewer"><img src="${canvas.toDataURL('image/jpeg', 0.8)}" alt=""><div class="spinner"></div></div>`);
    await say(t.reading);

    let result = null;
    if (window.Tesseract) { try { result = await ocr(canvas); } catch (e) { console.warn('OCR failed', e); } }
    if (!result) { state.cards[kind] = scanLook(canvas); return; } // no OCR available: keep photo, ask fields later

    const type = P.detectCardType(result.text);
    if (type && type !== expected && attempt < 3) { await say(expected === 'aadhaar' ? t.wrongCardPan : t.wrongCardAadhaar); continue; }

    const found = kind === 'aadhaarFront' ? P.extractAadhaarFront(result.text)
      : kind === 'aadhaarBack' ? P.extractAadhaarBack(result.text) : P.extractPan(result.text);
    if (!Object.keys(found).length && attempt < 3) { await say(t.unreadable); continue; }
    if (!Object.keys(found).length) await say(t.unreadableGiveUp);

    if (found.name) state.ocrNames.push(found.name);
    for (const [k, v] of Object.entries(found)) if (!state.fields[k]) state.fields[k] = v;
    const clean = scanLook(canvas);
    if (expected === 'aadhaar') maskAadhaar(clean, result.words);
    state.cards[kind] = clean;
    updateForm();
    return;
  }
}

// Shows the camera (or the sample card in Demo mode) and waits for "photo lo" or a tap.
async function getPhoto(kind) {
  const t = T();
  const label = t.cardLabel[kind];
  stage(`<div class="viewer">
      ${state.demo ? `<img id="sample" src="${SAMPLES[kind]}" alt="${label}">` : '<video id="video" playsinline muted></video>'}
      <div class="outline"></div><div class="guide" id="guide">${label}</div>
    </div>
    <label class="file-btn">🖼️ ${t.choosePhoto}<input type="file" accept="image/*" id="file" hidden></label>`);

  let fileCanvas = null;
  $('file').onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    fileCanvas = await loadImage(URL.createObjectURL(file));
    provide('__file__', true);
  };

  let guideTimer = null;
  if (!state.demo) {
    try {
      await camera.start($('video'));
      let lastSpoken = 0; let lastState = '';
      guideTimer = setInterval(async () => {
        const q = frameQuality($('video')); if (!q) return;
        const s = q.brightness < 60 ? 'dark' : q.sharpness < 3 ? 'blur' : 'good';
        const msg = { dark: t.guideDark, blur: t.guideBlur, good: t.guideGood }[s];
        $('guide').textContent = msg; $('guide').className = `guide ${s}`;
        // Speak guidance only when it changes and not more than every 6 s, so it doesn't talk over the user.
        if (s !== lastState && Date.now() - lastSpoken > 6000 && s !== 'good') {
          lastSpoken = Date.now(); voice.stopListening(); await voice.speak(msg, t.speechLang);
        }
        lastState = s;
      }, 2000);
    } catch (e) {
      await say(t.cameraDenied);
    }
  }

  try {
    await ask(() => t.capture[kind], (x) => (x === '__file__' || P.isPhotoCommand(x) || P.yesNo(x) === 'yes' ? true : null), {
      buttons: () => [{ label: `📸 ${t.takePhoto}`, value: 'photo', kind: 'yes' }],
      retry: () => t.capture[kind],
    });
  } finally { clearInterval(guideTimer); }

  let canvas;
  if (fileCanvas) canvas = fileCanvas;
  else if (state.demo) canvas = await loadImage(SAMPLES[kind]);
  else if (camera.stream) canvas = captureFrame($('video'));
  else { await say(t.cameraDenied); return getPhoto(kind); }
  camera.stop();
  return canvas;
}

// ---------------- Flow runner ----------------
function resetData() { state.cards = {}; state.fields = {}; state.ocrNames = []; state.pdf = null; state.ref = null; updateForm(); }

async function run() {
  for (;;) {
    const name = STEPS[state.stepIndex];
    document.body.dataset.step = name;
    $('progress').style.width = `${(state.stepIndex / (STEPS.length - 1)) * 100}%`;
    fallback([]); if (queued?.text !== '__relang__') queued = null;
    try {
      await steps[name]();
      state.stepIndex = Math.min(state.stepIndex + 1, STEPS.length - 1);
    } catch (e) {
      if (e instanceof Jump) {
        camera.stop();
        // Going back into a capture step means retaking that photo.
        state.stepIndex = e.to;
        continue;
      }
      console.error(e); await say(T().notUnderstood);
    }
  }
}

// ---------------- Wiring ----------------
function syncLang() {
  document.documentElement.lang = state.lang;
  $('langBtn').textContent = state.lang === 'hi' ? 'English' : 'हिंदी';
  $('repeat').textContent = `🔁 ${T().repeat}`;
  setMic('idle'); updateForm();
}

$('mic').onclick = () => {
  if (window.speechSynthesis?.speaking) { voice.stopSpeaking(); return; }
  if (tapWaiter && pending === tapWaiter) { tapWaiter = null; provide('', true); return; }
  if (!pending) return;
  // Already listening: tapping again restarts listening.
};
$('repeat').onclick = () => { voice.stopListening(); if (lastPrompt) { show(lastPrompt); voice.speak(lastPrompt, T().speechLang); } };
$('langBtn').onclick = () => {
  state.lang = state.lang === 'hi' ? 'en' : 'hi';
  syncLang();
  // Stop the old-language voice and redo the current step: screen, voice and listening all switch.
  if (!$('app').hidden) provide('__relang__', true);
};
$('demoToggle').checked = state.demo;
$('demoToggle').onchange = (e) => { state.demo = e.target.checked; };
$('muteBtn').onclick = () => { voice.muted = !voice.muted; $('muteBtn').textContent = voice.muted ? '🔇' : '🔊'; if (voice.muted) voice.stopSpeaking(); };

$('start').onclick = () => {
  $('splash').hidden = true; $('app').hidden = false;
  // Speech synthesis must be unlocked by a tap on mobile.
  voice.speak('', T().speechLang);
  run();
};
if (!speechSupported) $('unsupported').hidden = false;
syncLang();
