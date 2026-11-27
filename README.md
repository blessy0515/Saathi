# साथी Saathi — update your bank KYC just by speaking

**Saathi is a voice-first assistant that helps senior citizens in India finish online paperwork without typing.** The first task it handles is a bank KYC update: it guides the camera by voice to photograph the Aadhaar and PAN cards, turns them into a clean scanned PDF with the Aadhaar number masked, fills the form from the cards, asks for anything missing, reads every field back, and submits only after the user says "हाँ, जमा करो" ("yes, submit").

Built for **India Runs on Voice** (Scaler × Wispr Flow) · Theme: **Everyday access for all**

![Saathi screens: start, card capture, scanned PDF, read-back, success](samples/screenshots.png)

## Why voice
Many older Indians own a smartphone but can't manage small keyboards, English-only forms, and "upload a scanned copy" steps. Today they wait for their children, or hand their Aadhaar and PAN to a cyber café agent. Saathi replaces that helper: the user talks, in Hindi, English or Hinglish, and Saathi does the clicking.

## Try it
**Live demo:** https://blessy0515.github.io/Saathi/ (open in **Google Chrome**, add `?demo` to the URL to use the sample cards)

**Run with Docker (one command):**

```bash
git clone https://github.com/blessy0515/Saathi.git
cd Saathi
docker compose up --build
# open http://localhost:3000 in Google Chrome
```

No API keys, no accounts, and no `.env` file needed (`.env.example` is only there for completeness). The microphone and camera work on `http://localhost:3000`. Browsers block them on a plain-`http` IP address, so open it as `localhost` or use the live link.

**Or run without Docker.** Nothing to install:

```bash
 git clone https://github.com/blessy0515/Saathi.git
cd Saathi
python3 -m http.server 8000      # or: npx serve .
# open http://localhost:8000 in Google Chrome
```

Tick **Demo mode** on the start screen to use the built-in sample cards instead of the camera.

> Use Chrome on Android or desktop. Speech recognition uses the browser's built-in Web Speech API, which Safari and Firefox don't fully support. The camera and microphone need `localhost` or `https`.

### Try saying
| Step | Say |
|---|---|
| Start | "KYC update karna hai" / "मुझे बैंक का केवाईसी अपडेट करना है" |
| Consent | "हाँ" / "theek hai" |
| Each card | "फोटो लो" / "photo lo" |
| Mobile number | "nine eight saat chhah…" / "नौ आठ सात…" / "double five…" |
| Read-back | "सही" or "गलत", then the correct value |
| Submit | "हाँ, जमा करो" |
| Any time | "दोबारा बोलो" (repeat) · "वापस" (back) · "मदद" (help) · "English mein bolo" · "शुरू से करो" (restart) |

## How it works
| Part | What it uses |
|---|---|
| Speech to text | Browser Web Speech API, `hi-IN` (handles Hinglish and Devanagari), `en-IN` in English mode |
| Text to speech | Browser SpeechSynthesis, rate 0.85 (slower for older listeners), every line also shown as large text |
| Card reading | [Tesseract.js](https://github.com/naptha/tesseract.js) OCR in the browser, with regex field extraction (name, DOB, gender, address, PAN, last 4 Aadhaar digits) |
| Scanned PDF | Canvas grayscale/contrast clean-up, Aadhaar digits blacked out using OCR word boxes, then [jsPDF](https://github.com/parallax/jsPDF) |
| Form | A mock "Bank KYC Update" form. Nothing is sent to any bank |

Card images, OCR and the PDF all stay in the browser. The only thing that leaves the device is speech audio, which goes to the browser's own speech service.

```
index.html          app shell (splash, prompt bubble, stage, mic bar)
style.css           elderly-friendly UI: 22px+ text, high contrast, 128px mic button
js/app.js           step-by-step voice flow and error handling
js/voice.js         speech recognition / synthesis wrapper (swap for Sarvam, Whisper, etc.)
js/parse.js         understanding speech + OCR field extraction (pure, unit-tested)
js/prompts.js       every spoken line, in Hindi and English (add languages here)
js/docs.js          camera, frame-quality check, OCR, masking, PDF
samples/            FICTIONAL demo cards, clearly marked "SAMPLE - NOT A REAL DOCUMENT"
tests/              node tests/parse.test.mjs
```

## When things go wrong
- **Silence:** repeats the question once, then waits with no time limit and never loses progress.
- **Noise or misheard input:** asks again. After 2 failures it also shows big buttons or a typing box (Yes/No, number field, date picker) while the mic stays on.
- **Low recognition confidence:** confirms first ("क्या आपने कहा …? हाँ या नहीं?").
- **Mixed language:** "nine eight saat chhah", "९८७६", "नौ आठ" and "double five" all become digits. Say "English mein bolo" or "हिंदी में बोलो" to switch.
- **Wrong card:** if a PAN card is shown when Aadhaar was asked for, it says so and retakes. If the card is unreadable, it retakes up to 3 times and then asks for the details by voice.
- **Camera:** live "move to light" / "hold steady" guidance. If permission is denied, you can pick a photo from the gallery.
- **Misheard names:** fuzzy-matched against the name read from the card, so "Rames" becomes "Ramesh".
- **Scam safety:** Saathi never asks for an OTP, PIN or password. If the user starts saying one, it stops them.
- **Submission:** only after an explicit spoken "yes". Never on silence.

## Tests
```bash
node tests/parse.test.mjs
```
Covers yes/no, intents and commands in four forms (Hindi, Devanagari, English, Hinglish), spoken numbers, dates, PAN, gender, card detection, and field extraction from real Tesseract output of the sample cards.

## Limits and what's next
- Prototype: the bank form is a mock, and real submission needs bank or portal integration.
- Browser speech recognition is weaker for very soft or slurred elderly voices and rare dialects. Next step: plug an Indic speech model (e.g. Sarvam or AI4Bharat) into `js/voice.js`.
- Next: Tamil, Marathi and Bengali prompts, pension and scheme forms, and a WhatsApp/Android version.

## License
MIT. The sample cards are fictional and are not real documents.
