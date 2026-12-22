import { useState, useEffect } from "react";

export const AUDIO_SLOTS = [
  "Makar Sankranti Music 2022",
  "MC Stan",
  "Mahavir Wala",
  "Punjabi Gaali",
  "Punjabi Gaali 2",
  "Funny Reaction",
  "Bhudda Lode",
  "Bhok Lagi",
  "SpongeBob Fail",
  "Vine Boom",
  "Bruh",
  "Wow Anime",
  "Oh No No Laugh",
];

// Reference slugs on Myinstants (not direct audio downloads — users may import licensed clips
// into IndexedDB or drop files into public/audio/memes/).
const refs = [
  "",
  "mc-stan-47174",
  "tmkc-mahavirwa-wala-99742",
  "ay-punjabi-gaali-44339",
  "ay-punjabi-gaali-2-24861",
  "tu-thoda-l-nd-hai-kya-54948",
  "bhudda-lode-1929",
  "bhok-lagi-38501",
  "spongebob-fail-11236",
  "vine-boom",
  "bruh",
  "wow-anime",
  "oh-no-no-no-no-laugh",
];

export const DEFAULT_MEME_PATHS = [
  "/audio/makar-sankranti.mp3",
  "/audio/memes/mc-stan.mp3",
  "/audio/memes/mahavir-wala.mp3",
  "/audio/memes/punjabi-gaali.mp3",
  "/audio/memes/punjabi-gaali-2.mp3",
  "/audio/memes/funny-reaction.mp3",
  "/audio/memes/bhudda-lode.mp3",
  "/audio/memes/bhok-lagi.mp3",
  "/audio/memes/spongebob-fail.mp3",
  "/audio/memes/vine-boom.mp3",
  "/audio/memes/bruh.mp3",
  "/audio/memes/wow-anime.mp3",
  "/audio/memes/oh-no-no-no-no-laugh.mp3",
];

const lines = [
  "Kai po che!",
  "Woh kaata!",
  "Arey bhau, sambhal!",
  "Dheel de re!",
  "Kheench kheench!",
  "Ek number patang hai!",
  "Bhau, patang gayi! Haha!",
  "Aaj toh full competition hai!",
];

let ctx = null;
let db = null;
let prefs = { mute: false, volume: 0.7, music: 0.4, meme: 0.6, memes: true };
let clips = [];
let clipUrls = [];
let playing = null;
let mode = "menu"; // "menu" = BGM only; "playing" = BGM + meme reactions
let lastNear = 0;
let lastBattle = 0;
let lastWin = 0;
let prevClip = null;
let paused = false;
let fade = null;
let defaultsLoaded = false;

function mix() {
  clearInterval(fade);
  const m = clips[0];
  if (!m) return;
  const target =
    paused || prefs.mute ? 0 : Math.max(0, Math.min(1, prefs.music ?? 0.4));
  m.muted = target <= 0;
  if (target <= 0) {
    m.volume = 0;
    m.pause();
    return;
  }
  if (ctx) {
    m.play().catch(() => {});
  }
  fade = setInterval(() => {
    const d = target - m.volume;
    if (Math.abs(d) < 0.035) {
      m.volume = target;
      clearInterval(fade);
    } else {
      m.volume = Math.max(0, Math.min(1, m.volume + Math.sign(d) * 0.035));
    }
  }, 40);
}

function loadBlob(i, file) {
  clips[i]?.pause();
  if (clipUrls[i]) {
    URL.revokeObjectURL(clipUrls[i]);
    clipUrls[i] = null;
  }
  const url = URL.createObjectURL(file);
  clipUrls[i] = url;
  const a = new Audio(url);
  a.preload = i === 0 ? "auto" : "metadata";
  a.loop = i === 0;
  a.volume = 0;
  clips[i] = a;
  if (i === 0) mix();
}

function loadDefaultUrl(i, url) {
  if (clips[i]) return;
  const a = new Audio(url);
  a.preload = i === 0 ? "auto" : "metadata";
  a.loop = i === 0;
  a.volume = 0;
  a.addEventListener("error", () => {
    if (clips[i] === a) clips[i] = null;
  });
  clips[i] = a;
  if (i === 0 && ctx && !paused && !prefs.mute) mix();
}

function ensureDefaults() {
  if (defaultsLoaded || typeof window === "undefined") return;
  defaultsLoaded = true;
  DEFAULT_MEME_PATHS.forEach((url, i) => loadDefaultUrl(i, url));
}

// Expressive synthesized comedy SFX so gameplay immediately feels lively and funny
// even before external meme MP3s are imported.
function playComedySfx(kind) {
  if (!ctx || prefs.mute || prefs.volume <= 0) return;
  const t = ctx.currentTime;
  const vol = 0.14 * Math.max(0, Math.min(1, prefs.volume ?? 0.7));
  const tone = (freqStart, freqEnd, startOffset, dur, type = "sawtooth", gainMul = 1) => {
    try {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freqStart, t + startOffset);
      o.frequency.exponentialRampToValueAtTime(
        Math.max(25, freqEnd),
        t + startOffset + dur,
      );
      g.gain.setValueAtTime(vol * gainMul, t + startOffset);
      g.gain.exponentialRampToValueAtTime(0.0001, t + startOffset + dur);
      o.connect(g).connect(ctx.destination);
      o.start(t + startOffset);
      o.stop(t + startOffset + dur + 0.02);
    } catch {
      // ignore audio context errors
    }
  };

  if (kind === "fail") {
    // Classic comedic sad trombone ("wah-wah-wah-wahhh")
    tone(311, 294, 0.0, 0.24, "sawtooth", 0.9);
    tone(294, 277, 0.26, 0.24, "sawtooth", 0.9);
    tone(277, 261, 0.52, 0.24, "sawtooth", 0.9);
    tone(261, 185, 0.78, 0.58, "sawtooth", 1.0);
  } else if (kind === "win") {
    // Festive celebratory dhol + brass fanfare ("Kai po che!")
    tone(140, 62, 0.0, 0.14, "triangle", 1.4);
    tone(140, 62, 0.16, 0.14, "triangle", 1.2);
    tone(523, 523, 0.04, 0.12, "square", 0.45);
    tone(659, 659, 0.16, 0.12, "square", 0.45);
    tone(784, 1046, 0.28, 0.35, "triangle", 0.8);
  } else if (kind === "near" || kind === "battle") {
    // Playful boing / cartoon horn sting
    const variant = Math.floor(Math.random() * 2);
    if (variant === 0) {
      tone(220, 620, 0.0, 0.16, "triangle", 0.9);
      tone(620, 290, 0.16, 0.18, "triangle", 0.75);
    } else {
      tone(440, 520, 0.0, 0.09, "square", 0.4);
      tone(587, 440, 0.1, 0.12, "square", 0.4);
    }
  } else if (kind === "cut-ready") {
    tone(880, 1175, 0.0, 0.09, "sine", 0.7);
  }
}

export const sound = {
  configure(p) {
    prefs = { ...prefs, ...p };
    mix();
    if (playing) {
      const memeOff =
        prefs.mute ||
        !prefs.memes ||
        mode !== "playing" ||
        (prefs.meme ?? 0.6) <= 0;
      playing.muted = memeOff;
      if (memeOff) {
        playing.pause();
      } else {
        playing.volume = Math.max(0, Math.min(1, prefs.meme ?? 0.6));
      }
    }
    if ((prefs.mute || mode !== "playing") && typeof window !== "undefined") {
      window.speechSynthesis?.cancel();
    }
    if (typeof window === "undefined") return;
    ensureDefaults();
    if (!db && window.indexedDB) {
      try {
        const r = indexedDB.open("patang-audio", 1);
        r.onupgradeneeded = () => r.result.createObjectStore("files");
        r.onsuccess = () => {
          db = r.result;
          const req = db.transaction("files").objectStore("files").openCursor();
          req.onsuccess = (e) => {
            const c = e.target.result;
            if (c) {
              loadBlob(c.key, c.value);
              c.continue();
            }
          };
        };
      } catch {
        // IndexedDB unavailable in private browsing
      }
    }
  },
  // "menu" plays ONLY the Makar Sankranti BGM; "playing" unlocks meme reactions & SFX.
  setMode(nextMode) {
    mode = nextMode === "playing" ? "playing" : "menu";
    if (mode !== "playing") {
      playing?.pause();
      if (typeof window !== "undefined") window.speechSynthesis?.cancel();
    }
  },
  start() {
    if (typeof window === "undefined") return;
    ensureDefaults();
    if (!ctx && (window.AudioContext || window.webkitAudioContext)) {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      mix();
    } else if (ctx?.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    if (!paused && !prefs.mute && clips[0]?.paused && prefs.music > 0) {
      mix();
    }
  },
  pause(v) {
    paused = !!v;
    mix();
    if (paused) {
      playing?.pause();
      if (typeof window !== "undefined") window.speechSynthesis?.cancel();
    }
  },
  beep(hz, len = 0.2, end = hz * 1.4) {
    if (!ctx || prefs.mute || prefs.volume <= 0) return;
    try {
      const a = ctx.createOscillator();
      const g = ctx.createGain();
      const t = ctx.currentTime;
      a.frequency.value = hz;
      a.frequency.exponentialRampToValueAtTime(Math.max(20, end), t + len);
      g.gain.value = 0.1 * prefs.volume;
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      a.connect(g).connect(ctx.destination);
      a.start();
      a.stop(t + len);
    } catch {
      // ignore audio context errors
    }
  },
  event(type) {
    // Strictly keep start/menu screen as BGM only — memes trigger ONLY while playing!
    if (
      typeof window === "undefined" ||
      mode !== "playing" ||
      prefs.mute ||
      paused
    )
      return;

    const now = Date.now();
    if (type === "near" && now - lastNear < 8500) return;
    if (type === "battle" && now - lastBattle < 6500) return;
    if (type === "win" && now - lastWin < 1200) return;

    if (type === "near") lastNear = now;
    if (type === "battle") lastBattle = now;
    if (type === "win") lastWin = now;

    if (type === "cut-ready") {
      playComedySfx("cut-ready");
      return;
    }

    // Win pool: celebration / reaction memes; Fail pool: SpongeBob Fail + Oh No Laugh + Bruh
    const winPool = [
      clips[1],
      clips[2],
      clips[3],
      clips[4],
      clips[5],
      clips[6],
      clips[7],
      clips[9],
      clips[11],
    ].filter(Boolean);
    const failPool = [clips[8], clips[10], clips[12]].filter(Boolean);
    let pool = type === "fail" ? failPool : winPool;
    if (pool.length > 1) pool = pool.filter((a) => a !== prevClip);
    const clip = pool[Math.floor(Math.random() * pool.length)];

    playing?.pause();
    window.speechSynthesis?.cancel();

    if (clip && prefs.memes && (prefs.meme ?? 0.6) > 0) {
      if (type === "win") this.beep(660, 0.25, 1180);
      prevClip = playing = clip;
      clip.muted = false;
      clip.volume = Math.max(0, Math.min(1, prefs.meme ?? 0.6));
      clip.currentTime = 0;
      clip.play().catch(() => {});
    } else if (prefs.memes && window.speechSynthesis) {
      playComedySfx(type);
      const idx =
        type === "fail"
          ? 6
          : type === "win"
            ? Math.floor(Math.random() * 2)
            : 2 + Math.floor(Math.random() * 6);
      const u = new SpeechSynthesisUtterance(lines[idx]);
      u.lang = "en-IN";
      u.rate = 1.05;
      u.pitch = type === "fail" ? 0.85 : 1.05;
      u.volume = Math.max(0, Math.min(1, prefs.volume ?? 0.7));
      window.speechSynthesis.speak(u);
    } else {
      playComedySfx(type);
    }
  },
  hasClip(i) {
    return !!clips[i];
  },
  loadedMemeCount() {
    return clips.slice(1, DEFAULT_MEME_PATHS.length).filter(Boolean).length;
  },
};

export function AudioPanel({ prefs: p, change }) {
  const [, refresh] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => refresh((v) => v + 1), 350);
    return () => clearTimeout(t);
  }, []);
  const memeCount = sound.loadedMemeCount();
  return (
    <>
      <h3>Audio</h3>
      <p style={{ fontSize: 12, opacity: 0.9, marginBottom: 8 }}>
        Menu plays <strong>BGM only</strong>. Meme reactions &amp; funny SFX
        trigger automatically during kite battles.
        {memeCount === 0 &&
          " (Using built-in funny SFX + Hinglish voice until meme MP3s are added.)"}
      </p>
      {["volume", "music", "meme"].map((k, i) => (
        <label key={k} className="slider">
          {["Effects", "Music", "Memes"][i]}
          <input
            type="range"
            min="0"
            max="1"
            step=".01"
            value={p[k]}
            onChange={(e) => change({ ...p, [k]: +e.target.value })}
          />
        </label>
      ))}
      <label>
        <input
          type="checkbox"
          checked={p.memes}
          onChange={() => change({ ...p, memes: !p.memes })}
        />{" "}
        Meme reactions (in-match only)
      </label>
    </>
  );
}
