// voice.js — thin wrapper around the browser's built-in speech recognition and speech synthesis.
// No API keys. Swap this file to use another speech engine (e.g. Sarvam, Whisper) later.

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
export const speechSupported = Boolean(Recognition) && 'speechSynthesis' in window;

let voices = [];
function loadVoices() { voices = window.speechSynthesis ? speechSynthesis.getVoices() : []; }
if (window.speechSynthesis) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }

function pickVoice(lang) {
  const base = lang.split('-')[0];
  return voices.find((v) => v.lang === lang) || voices.find((v) => v.lang.replace('_', '-').startsWith(base)) || null;
}

export const voice = {
  muted: false,
  current: null,

  // Speak slowly (rate 0.85) for older listeners. Resolves when speech ends.
  speak(text, lang) {
    return new Promise((resolve) => {
      if (this.muted || !window.speechSynthesis) return resolve();
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang; u.rate = 0.85; u.pitch = 1.0;
      const v = pickVoice(lang); if (v) u.voice = v;
      // Some Android builds never fire onend; fall back to a length-based timer.
      const fallback = setTimeout(resolve, 1500 + text.length * 90);
      u.onend = u.onerror = () => { clearTimeout(fallback); resolve(); };
      speechSynthesis.speak(u);
    });
  },

  stopSpeaking() { if (window.speechSynthesis) speechSynthesis.cancel(); },

  // Listen once. Resolves { text, confidence, alternatives } or { text: '', error } on silence/noise.
  listen(lang, { onInterim } = {}) {
    return new Promise((resolve) => {
      if (!Recognition) return resolve({ text: '', error: 'unsupported' });
      this.stopListening();
      const r = new Recognition();
      r.lang = lang; r.interimResults = true; r.maxAlternatives = 3; r.continuous = false;
      this.current = r;
      let final = null; let error = null; let lastInterim = '';
      r.onresult = (e) => {
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i];
          if (res.isFinal) {
            final = { text: res[0].transcript.trim(), confidence: res[0].confidence, alternatives: Array.from(res).map((a) => a.transcript.trim()) };
          } else {
            lastInterim = res[0].transcript;
            onInterim?.(lastInterim);
          }
        }
      };
      r.onerror = (e) => { error = e.error; };
      r.onend = () => {
        this.current = null;
        if (final && final.text) resolve(final);
        else if (lastInterim) resolve({ text: lastInterim.trim(), confidence: 0, alternatives: [lastInterim.trim()] });
        else resolve({ text: '', error: error || 'no-speech' });
      };
      try { r.start(); } catch { resolve({ text: '', error: 'start-failed' }); }
    });
  },

  stopListening() { try { this.current?.abort(); } catch { /* ignore */ } this.current = null; },
};
