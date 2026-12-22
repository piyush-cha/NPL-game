"use client";
import { useEffect, useState, useRef } from "react";
import {
  MapPin,
  ChevronDown,
  Volume2,
  VolumeX,
  Settings,
  Play,
  Users,
  Gamepad2,
  Trophy,
  Shirt,
  BookOpen,
  X,
  Search,
  Check,
  Copy,
  ChevronRight,
  Globe,
  Lock,
  Link2,
  RefreshCw,
  Wallet,
  Crown,
} from "lucide-react";
import { modes, outfits, patterns, roofs } from "./rules";
import {
  BUILTIN_LOCATIONS,
  LOCATION_ENV_TYPES,
  isLocationPlayable,
} from "./locations";
import {
  CHARACTER_TYPES,
  PLAYER_TITLES,
  SKIN_TONES,
  HAIR_STYLES,
  HAIR_COLORS,
  FACIAL_HAIR,
  GLASSES_OPTIONS,
  HEADWEAR_OPTIONS,
  OUTFIT_TYPES,
  ACCESSORIES,
  FOOTWEAR_OPTIONS,
  EXPRESSIONS,
  KITE_DESIGNS,
  KITE_SILHOUETTES,
  TAIL_STYLES,
  FRAME_STYLES,
  SPOOL_STYLES,
  THREAD_COLORS,
  KITE_PHRASES,
  moderateText,
  normalizeTitle,
  formatDisplayName,
  validateDisplayName,
} from "./catalog";
import StudioPreview from "./StudioPreview";
import Session from "./session";
import { sound, AudioPanel } from "./sound";

// Shared API helper. Parses structured server errors ({code, error}) so the UI
// can show an honest, specific message (e.g. DB_UNAVAILABLE = nothing saved).
export async function api(data = {}) {
  let r;
  try {
    r = await fetch("/api/play", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  } catch {
    const err = new Error("Connection unavailable. Check your network and retry.");
    err.code = "NETWORK";
    throw err;
  }
  let payload = null;
  try {
    payload = await r.json();
  } catch {
    payload = null;
  }
  if (!r.ok) {
    const err = new Error(
      payload?.error ||
        (r.status === 503
          ? "Progress database is unavailable — nothing was saved."
          : "Request failed. Please retry."),
    );
    err.code = payload?.code || `HTTP_${r.status}`;
    err.status = r.status;
    throw err;
  }
  return payload;
}

function Choice({ text, selected, onClick, info }) {
  return (
    <button
      type="button"
      className={"choice " + (selected ? "chosen" : "")}
      onClick={onClick}
    >
      <div>
        {text}
        {info && <small>{info}</small>}
      </div>
      {selected ? <Check /> : <ChevronRight />}
    </button>
  );
}

const defaults = {
  mute: false,
  volume: 0.7,
  music: 0.4,
  meme: 0.6,
  memes: true,
  graphics: "Balanced",
};

// Promise-free fallback registry for offline / first paint. Indices match the
// server registry for all built-in localities.
const FALLBACK_LOCATIONS = BUILTIN_LOCATIONS.filter(isLocationPlayable).map(
  (l, i) => ({ ...l, index: i, source: "builtin" }),
);

export function hydrateStyle(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  const ct =
    CHARACTER_TYPES.find((c) => c.id === s.characterType) ||
    CHARACTER_TYPES.find((c) => c.id === "young_man") ||
    CHARACTER_TYPES[0];
  const hairStyle = HAIR_STYLES.some((h) => h.id === s.hairStyle)
    ? s.hairStyle
    : ct.defaultHair || (ct.female ? "long" : "short");
  return {
    kite: 0,
    color: 0,
    paper: "#ff4213",
    trim: "#ffcc12",
    custom: false,
    customText: "",
    skinTone: "#b8764c",
    hairColor: ct.age === "elder" ? "#c8ccd4" : "#1e1b24",
    facialHair: "none",
    glasses: "none",
    accessory: "scarf",
    footwear: "kolhapuri",
    expression: "smile",
    silhouette: "traditional",
    tailStyle: "ribbon",
    frameStyle: "bamboo",
    spoolStyle: "classic",
    threadColor: "ivory",
    paperFinish: "matte",
    ...s,
    characterType: ct.id,
    female: ct.female,
    outfit: OUTFIT_TYPES.some((o) => o.id === s.outfit)
      ? s.outfit
      : ct.defaultOutfit,
    headwear: HEADWEAR_OPTIONS.some((h) => h.id === s.headwear)
      ? s.headwear
      : ct.defaultHeadwear || "none",
    hairStyle,
    long: hairStyle === "long" || hairStyle === "braid",
  };
}

const start = {
  id: "",
  name: "Kite Rookie",
  title: "",
  displayName: "Kite Rookie",
  points: 0,
  coins: 0,
  style: hydrateStyle({}),
};

const labels = [
  "Select Location",
  "Game Modes",
  "Multiplayer",
  "Customise",
  "Leaderboard",
  "How to Play",
  "Settings",
  "Choose Rooftop",
  "Player Profile",
];

function Logo() {
  return (
    <div className="logo" aria-label="Nagpur Patang League">
      <div data-word="NAGPUR">NAGPUR</div>
      <div data-word="PATANG">PATANG</div>
      <section>
        <b>★</b> LEAGUE <b>★</b>
      </section>
    </div>
  );
}

function money(n) {
  return Number(n || 0).toLocaleString("en-IN");
}

export default function Home() {
  const [panel, P] = useState(-1),
    [locations, setLocations] = useState(FALLBACK_LOCATIONS),
    [envTypes, setEnvTypes] = useState(LOCATION_ENV_TYPES),
    [registryLoaded, setRegistryLoaded] = useState(false),
    [place, L] = useState(0),
    [mode, M] = useState(0),
    [room, setRoom] = useState(null),
    [rooms, setRooms] = useState([]),
    [roomsLoading, setRoomsLoading] = useState(false),
    [joinInput, setJoinInput] = useState(""),
    [pendingRoom, setPendingRoom] = useState(""),
    [roomBusy, setRoomBusy] = useState(""),
    [roomError, setRoomError] = useState(""),
    [roof, R] = useState(0),
    [me, U] = useState(start),
    [wallet, setWallet] = useState({ coins: 0, transactions: [], storage: "" }),
    [prefs, F] = useState(defaults),
    [game, G] = useState(false),
    [watch, W] = useState(false),
    [query, Q] = useState(""),
    [list, B] = useState([]),
    [toast, T] = useState(""),
    [studioTab, setStudioTab] = useState("character"),
    [nameDraft, setNameDraft] = useState("Kite Rookie"),
    [titleDraft, setTitleDraft] = useState(""),
    [profileMsg, setProfileMsg] = useState({ kind: "", text: "" }),
    [saving, setSaving] = useState(false);
  let timeout = useRef();

  function note(s) {
    T(s);
    clearTimeout(timeout.current);
    timeout.current = setTimeout(() => T(""), 2800);
  }

  function applyProfile(data, { drafts = true } = {}) {
    if (!data || typeof data !== "object") return;
    U((prev) => {
      const merged = { ...prev, ...data };
      delete merged.state;
      delete merged.storage;
      merged.style = hydrateStyle(data.style || prev.style);
      return merged;
    });
    if (typeof data.coins === "number") {
      setWallet((w) => ({ ...w, coins: data.coins }));
    }
    if (drafts) {
      if (typeof data.name === "string") setNameDraft(data.name);
      if (typeof data.title === "string") setTitleDraft(data.title);
    }
  }

  function refreshMe() {
    return api()
      .then((data) => {
        if (data?.id) applyProfile(data, { drafts: false });
      })
      .catch(() => {});
  }
  function refreshLeader() {
    return api({ action: "leader" })
      .then((rows) => B(Array.isArray(rows) ? rows : []))
      .catch(() => note("Unable to load scores"));
  }
  function refreshWallet() {
    return api({ action: "wallet" })
      .then((w) => {
        if (!w) return;
        setWallet({
          coins: w.coins || 0,
          transactions: Array.isArray(w.transactions) ? w.transactions : [],
          storage: w.storage || "",
        });
        U((prev) => ({ ...prev, coins: w.coins || 0 }));
      })
      .catch(() => {});
  }
  function refreshRooms() {
    setRoomsLoading(true);
    return api({ action: "rooms" })
      .then((res) => setRooms(Array.isArray(res?.rooms) ? res.rooms : []))
      .catch(() => setRooms([]))
      .finally(() => setRoomsLoading(false));
  }

  function open(i) {
    Q("");
    setRoomError("");
    P(i);
    if (i === 7 && typeof window !== "undefined") {
      // Prefetch 3D engine & Manewada geometry while the user picks their rooftop
      import("./engine").catch(() => {});
      fetch("/manewada.json").catch(() => {});
    }
    if (i === 4) refreshLeader();
    if (i === 8) refreshWallet();
    if (i === 2) refreshRooms();
  }

  useEffect(() => {
    let cancelled = false;
    let saved = defaults;
    try {
      saved = { ...defaults, ...JSON.parse(localStorage.nplPrefs || "{}") };
    } catch {
      saved = defaults;
    }
    // Restore stored prefs and deep-link query params after hydration so the
    // first client render matches the server-rendered landing page.
    const bootFrame = requestAnimationFrame(() => {
      if (cancelled) return;
      F(saved);
      const q = new URLSearchParams(location.search);
      const rc = (q.get("room") || "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 10);
      if (rc) {
        setJoinInput(rc);
        setPendingRoom(rc);
        setRoomBusy("preview");
        P(2);
      } else {
        const pIdx = Number(q.get("place"));
        const mIdx = Number(q.get("mode"));
        if (
          Number.isInteger(pIdx) &&
          pIdx >= 0 &&
          pIdx < FALLBACK_LOCATIONS.length
        )
          L(pIdx);
        if (Number.isInteger(mIdx) && mIdx >= 0 && mIdx < modes.length) M(mIdx);
      }
    });

    // 1. Location registry (built-ins + admin-managed custom locations)
    api({ action: "locations" })
      .then((res) => {
        if (cancelled) return;
        if (Array.isArray(res?.locations) && res.locations.length) {
          setLocations(res.locations);
        }
        if (res?.envTypes && typeof res.envTypes === "object") {
          setEnvTypes(res.envTypes);
        }
        setRegistryLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setRegistryLoaded(true);
      });

    // 2. Guest profile (anonymous httpOnly cookie)
    api()
      .then((data) => {
        if (!cancelled && data?.id) applyProfile(data, { drafts: false });
      })
      .catch(() => {
        if (!cancelled) note("Offline mode — progress will not be saved");
      });

    // 3. Wallet
    api({ action: "wallet" })
      .then((w) => {
        if (cancelled || !w) return;
        setWallet({
          coins: w.coins || 0,
          transactions: Array.isArray(w.transactions) ? w.transactions : [],
          storage: w.storage || "",
        });
        U((prev) => ({ ...prev, coins: w.coins || 0 }));
      })
      .catch(() => {});

    let cancel = (e) => {
      if (e.key === "Escape" && !game) P(-1);
    };
    window.addEventListener("keydown", cancel);
    return () => {
      cancelled = true;
      cancelAnimationFrame(bootFrame);
      window.removeEventListener("keydown", cancel);
    };
    // Boot once on mount; game is read only for the Escape handler closure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Resolve an invite code from the URL into a live room.
  useEffect(() => {
    if (!pendingRoom) return;
    let cancelled = false;
    const q = new URLSearchParams(window.location.search);
    const qLoc = q.get("loc") || undefined;
    const qModeRaw = q.get("mode");
    const qMode =
      qModeRaw !== null && Number.isInteger(Number(qModeRaw))
        ? Number(qModeRaw)
        : undefined;
    api({
      action: "room-preview",
      code: pendingRoom,
      ...(qLoc ? { location: qLoc } : {}),
      ...(qMode !== undefined ? { mode: qMode } : {}),
    })
      .then((res) => {
        if (cancelled) return;
        setPendingRoom("");
        setRoomBusy("");
        if (res?.room?.status === "full") {
          setRoomError(
            "This room is full right now. Ask the host to create a fresh room.",
          );
          P(2);
          return;
        }
        setRoom(res.room);
        setJoinInput(res.room.code);
        P(2);
        note(`Invited to room ${res.room.code}`);
      })
      .catch((e) => {
        if (cancelled) return;
        setPendingRoom("");
        setRoomBusy("");
        setRoomError(e.message || "Room not found. Check the code and retry.");
        P(2);
      });
    return () => {
      cancelled = true;
    };
  }, [pendingRoom]);

  // Live public room list while the Multiplayer panel is open.
  useEffect(() => {
    if (panel !== 2 || game) return;
    const first = setTimeout(refreshRooms, 0);
    const timer = setInterval(refreshRooms, 7000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [panel, game]);

  useEffect(() => {
    sound.configure(prefs);
    localStorage.nplPrefs = JSON.stringify(prefs);
  }, [prefs]);

  function setStyle(v) {
    U({ ...me, style: { ...me.style, ...v } });
  }

  // The active room is the source of truth for location/mode while joined.
  const roomLocIndex = room
    ? locations.findIndex((l) => l.id === room.locationId)
    : -1;
  const roomMissing = !!room && registryLoaded && roomLocIndex < 0;
  const activePlace = room && roomLocIndex >= 0 ? roomLocIndex : place;
  const activeMode = room ? room.mode : mode;
  const currentLoc =
    locations[activePlace] || locations[0] || FALLBACK_LOCATIONS[0];
  const envLabel = (loc) =>
    envTypes[loc?.envType]?.label ||
    LOCATION_ENV_TYPES[loc?.envType]?.label ||
    loc?.envType ||
    "Neighbourhood";
  const style = hydrateStyle(me.style);
  const level = Math.floor((me.points || 0) / 500) + 1;
  const coins = wallet.storage ? wallet.coins : (me.coins ?? 0);
  const inviteUrl =
    room && typeof window !== "undefined"
      ? `${window.location.origin}${room.invitePath || `/?room=${room.code}&loc=${encodeURIComponent(room.locationId)}&mode=${room.mode}`}`
      : "";

  function dropRoom() {
    setRoom(null);
    setRoomError("");
  }

  function leaveRoom() {
    if (room) {
      if (roomLocIndex >= 0) L(roomLocIndex);
      M(room.mode);
    }
    dropRoom();
    api({ action: "leave" }).catch(() => {});
    note("Left the room");
    refreshRooms();
  }

  function chooseLocation(i) {
    if (room && locations[i]?.id !== room.locationId) {
      dropRoom();
      note("Left the room");
    }
    L(i);
  }

  function chooseMode(i) {
    if (room && room.mode !== i) {
      if (roomLocIndex >= 0) L(roomLocIndex);
      dropRoom();
      note("Left the room");
    }
    M(i);
  }

  function copyText(text, okMsg) {
    if (!text) return;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => note(okMsg))
        .catch(() => prompt("Copy", text));
    } else {
      prompt("Copy", text);
    }
  }

  async function createRoom(kind) {
    if (activeMode === 6) {
      setRoomError("Exploration mode has no rooms — pick a battle mode first.");
      return;
    }
    if (room) {
      setRoomError("Leave your current room before creating another.");
      return;
    }
    setRoomBusy(kind);
    setRoomError("");
    try {
      const res = await api({
        action: "room-create",
        kind,
        location: currentLoc.id,
        mode: activeMode,
      });
      if (!res?.room) throw new Error("Room could not be created.");
      setRoom(res.room);
      setJoinInput(res.room.code);
      note(
        `${kind === "private" ? "Private" : "Public"} room ${res.room.code} created`,
      );
      refreshRooms();
    } catch (e) {
      setRoomError(e.message || "Could not create a room right now.");
    } finally {
      setRoomBusy("");
    }
  }

  async function joinByCode(raw) {
    const code = String(raw ?? joinInput)
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 10);
    if (!code) {
      setRoomError("Enter a room code first.");
      return;
    }
    setRoomBusy("join");
    setRoomError("");
    try {
      const res = await api({
        action: "room-preview",
        code,
        location: currentLoc.id,
        mode: activeMode,
      });
      if (!res?.room) throw new Error("Room not found.");
      if (res.room.status === "full") {
        setRoomError(
          `Room ${res.room.code} is full right now (${res.room.activePlayers}/${res.room.maxPlayers}). Ask the host or try another code.`,
        );
        return;
      }
      setRoom(res.room);
      setJoinInput(res.room.code);
      note(`Joined room ${res.room.code} — ${res.room.locationName}`);
    } catch (e) {
      const text =
        e.code === "ROOM_EXPIRED"
          ? "This room code has expired. Ask the host to create a fresh room."
          : e.code === "ROOM_NOT_FOUND"
            ? "No room found with that code. Check the code and try again."
            : e.message || "Could not join that room.";
      setRoomError(text);
    } finally {
      setRoomBusy("");
    }
  }

  async function saveProfile() {
    const v = validateDisplayName(nameDraft);
    if (!v.ok) {
      setProfileMsg({ kind: "error", text: v.reason });
      return;
    }
    setSaving(true);
    setProfileMsg({ kind: "saving", text: "Saving to your guest profile…" });
    try {
      const res = await api({
        action: "save",
        name: v.name,
        title: normalizeTitle(titleDraft),
        style,
      });
      applyProfile(res);
      setProfileMsg({
        kind: "ok",
        text: `Saved — you appear as “${formatDisplayName(res.name, res.title)}”.`,
      });
      refreshWallet();
    } catch (e) {
      setProfileMsg({
        kind: "error",
        text:
          e.code === "DB_UNAVAILABLE"
            ? "Not saved — the progress database is unavailable. Nothing was changed; please retry."
            : e.message || "Could not save profile. Nothing was changed.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function saveStyle() {
    setSaving(true);
    try {
      const res = await api({
        action: "save",
        name: me.name,
        title: me.title || "",
        style,
      });
      applyProfile(res, { drafts: false });
      note("Loadout saved");
    } catch (e) {
      note(
        e.code === "DB_UNAVAILABLE"
          ? "Not saved — database unavailable"
          : "Could not save loadout",
      );
    } finally {
      setSaving(false);
    }
  }

  function tryLandscape() {
    try {
      const coarse = window.matchMedia?.("(pointer: coarse)")?.matches;
      if (coarse && window.innerHeight > window.innerWidth) {
        const req = document.documentElement.requestFullscreen?.();
        if (req?.then) {
          req
            .then(() => screen.orientation?.lock?.("landscape"))
            .catch(() => {});
        }
      }
    } catch {
      // Orientation lock is best-effort; the in-game rotate gate handles the rest.
    }
  }

  function startGame() {
    tryLandscape();
    api({
      action: "save",
      name: me.name,
      title: me.title || "",
      style,
    })
      .then((res) => applyProfile(res, { drafts: false }))
      .catch((e) => {
        if (e.code === "DB_UNAVAILABLE") {
          note("Database offline — this match won't be recorded");
        }
      });
    P(-1);
    G(true);
  }

  function exitSession() {
    G(false);
    try {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      screen.orientation?.unlock?.();
    } catch {
      // ignore browsers without fullscreen/orientation APIs
    }
    api({ action: "leave" })
      .then((res) => {
        if (res?.id) applyProfile(res, { drafts: false });
      })
      .catch(() => {})
      .finally(() => {
        refreshMe();
        refreshWallet();
      });
    sound.pause(false);
  }

  const filteredLocations = (() => {
    const q = query.trim().toLowerCase();
    const list = locations.map((loc, i) => ({ loc, i }));
    if (!q) return list;
    const prefix = q.slice(0, Math.min(6, q.length));
    return list.filter(({ loc }) => {
      const target = `${loc.name} ${loc.landmarkLabel || ""} ${loc.zone || ""} ${envLabel(loc)} ${loc.metro || ""}`.toLowerCase();
      if (target.includes(q)) return true;
      return q.length >= 4 && target.includes(prefix);
    });
  })();

  return (
    <main
      onPointerDown={() => sound.start()}
      onClickCapture={(e) => {
        if (e.target.closest("button")) sound.beep(510, 0.055);
      }}
    >
      {game ? (
        <Session
          {...{
            place: activePlace,
            mode: activeMode,
            roof,
            me,
            prefs,
            watch,
            api,
          }}
          code={room?.code || ""}
          room={room}
          locationId={currentLoc.id}
          locationName={currentLoc.name}
          changePrefs={F}
          onFinish={() => {
            refreshWallet();
            refreshMe();
          }}
          exit={exitSession}
        />
      ) : (
        <>
          <div className="art" />
          <div className="fleets">
            {[0, 1, 2, 3, 4].map((n) => (
              <i key={n} />
            ))}
          </div>
          <header>
            <div className="actions" style={{ marginLeft: "auto" }}>
              <button
                className="money glass"
                title={`League coins • ${formatDisplayName(me.name, me.title)}`}
                onClick={() => open(8)}
              >
                <span>★</span>
                {money(coins)}
              </button>
              <button
                aria-label="Toggle audio"
                className="round glass"
                onClick={() => F({ ...prefs, mute: !prefs.mute })}
              >
                {prefs.mute ? <VolumeX /> : <Volume2 />}
              </button>
              <button
                aria-label="Settings"
                onClick={() => open(6)}
                className="round glass"
              >
                <Settings />
              </button>
            </div>
          </header>
          <div className="menu">
            <Logo />
            <button className="location glass" onClick={() => open(0)}>
              <MapPin fill="#ffcb31" />
              {currentLoc.name}
              <ChevronDown />
            </button>
            <button className="play" onClick={() => open(7)}>
              <Play fill="currentColor" /> PLAY NOW <span>»</span>
            </button>
            <div className="pair">
              <button onClick={() => open(1)}>
                <Gamepad2 />
                {activeMode === 0
                  ? "GAME MODES"
                  : modes[activeMode][0].toUpperCase()}
              </button>
              <button
                onClick={() => {
                  if (!room && mode !== 2) M(2);
                  open(2);
                }}
              >
                <Users />
                MULTIPLAYER
              </button>
            </div>
          </div>
          <nav className="glass">
            {[Shirt, Trophy, BookOpen].map((Icon, i) => (
              <button key={i} onClick={() => open(i + 3)}>
                <Icon />
                {labels[i + 3]}
              </button>
            ))}
            <a
              href="/legal"
              style={{
                padding: "3px 1.2vw",
                fontSize: "clamp(12px, 1vw, 15px)",
                textDecoration: "none",
                borderLeft: "1px solid #ffffff40",
              }}
            >
              Safety &amp; Legal
            </a>
          </nav>
          {panel >= 0 && (
            <div
              className="veil"
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) P(-1);
              }}
            >
              <article>
                <h2>
                  {labels[panel]}
                  <button aria-label="Close" onClick={() => P(-1)}>
                    <X />
                  </button>
                </h2>
                {panel === 0 && (
                  <>
                    <p className="locMeta">
                      <span className="envBadge">{envLabel(currentLoc)}</span>{" "}
                      {currentLoc.landmarkLabel}
                      {currentLoc.metro ? ` • Metro: ${currentLoc.metro}` : ""}
                      {currentLoc.zone ? ` • ${currentLoc.zone} Nagpur` : ""}
                    </p>
                    <label className="search">
                      <Search />
                      <input
                        autoFocus
                        placeholder="Search Nagpur localities & landmarks"
                        value={query}
                        onChange={(e) => Q(e.target.value)}
                      />
                    </label>
                    <div className="scroll">
                      {filteredLocations.length ? (
                        filteredLocations.map(({ loc, i }) => (
                          <Choice
                            key={loc.id}
                            text={loc.name}
                            info={`${envLabel(loc)} • ${loc.landmarkLabel || loc.name}${loc.zone ? " • " + loc.zone : ""}`}
                            selected={activePlace === i}
                            onClick={() => chooseLocation(i)}
                          />
                        ))
                      ) : (
                        <p>No localities found. Try another Nagpur landmark or area.</p>
                      )}
                    </div>
                    <small className="panelNote">
                      {locations.length} playable Nagpur localities. New places
                      added by the league admin appear here automatically, and
                      only locations with a working 3D environment are listed.
                    </small>
                    <button className="primary" onClick={() => open(7)}>
                      Enter neighbourhood
                    </button>
                  </>
                )}
                {panel === 1 &&
                  modes.map(([s, d], i) => (
                    <Choice
                      key={s}
                      text={s}
                      info={d}
                      selected={activeMode === i}
                      onClick={() => {
                        chooseMode(i);
                        open(i === 2 ? 2 : 7);
                      }}
                    />
                  ))}
                {panel === 2 && (
                  <>
                    <h3>
                      {currentLoc.name} • {modes[activeMode][0]}
                    </h3>
                    <p>
                      Create a room and share its code or invite link — or join
                      with a code a friend sent you. Public rooms below are live
                      rooms from real players, never bots.
                    </p>

                    {roomMissing && (
                      <>
                        <p className="formError" role="alert">
                          That room&apos;s location is no longer available.
                          Leave the room and pick another locality.
                        </p>
                        <button type="button" onClick={leaveRoom}>
                          Leave room
                        </button>
                      </>
                    )}
                    {room && !roomMissing && (
                      <div className="roomCard">
                        <div className="roomCardHead">
                          <span className="envBadge">
                            {room.kind === "private" ? "Private room" : "Public room"}
                          </span>
                          <strong className="roomCode">{room.code}</strong>
                        </div>
                        <small>
                          {room.locationName} • {room.modeName} •{" "}
                          {room.activePlayers}/{room.maxPlayers} in room
                        </small>
                        <div className="line">
                          <button
                            type="button"
                            onClick={() =>
                              copyText(room.code, `Room code ${room.code} copied`)
                            }
                          >
                            <Copy size={16} /> Copy code
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              copyText(inviteUrl, "Invite link copied")
                            }
                          >
                            <Link2 size={16} /> Copy invite link
                          </button>
                        </div>
                        <div className="roomInvite" title="Invite link">
                          {inviteUrl}
                        </div>
                        <div className="joinRow" style={{ marginTop: 8 }}>
                          <input
                            placeholder="Your flyer name"
                            aria-label="Your flyer name"
                            value={nameDraft}
                            maxLength={24}
                            onChange={(e) => setNameDraft(e.target.value)}
                          />
                          <button
                            type="button"
                            className="joinBtn"
                            onClick={async () => {
                              const v = validateDisplayName(nameDraft);
                              if (v.ok && v.name !== me.name) {
                                try {
                                  const saved = await api({
                                    action: "save",
                                    name: v.name,
                                    title: normalizeTitle(titleDraft),
                                    style,
                                  });
                                  applyProfile(saved);
                                } catch {
                                  // proceed into match even if save fails
                                }
                              }
                              startGame();
                            }}
                          >
                            Join &amp; Fly
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={leaveRoom}
                        >
                          Leave room
                        </button>
                      </div>
                    )}

                    <div className="line">
                      <button
                        type="button"
                        disabled={!!room || !!roomBusy || activeMode === 6}
                        onClick={() => createRoom("public")}
                      >
                        <Globe size={16} />
                        {roomBusy === "public"
                          ? "Creating…"
                          : "Create public room"}
                      </button>
                      <button
                        type="button"
                        disabled={!!room || !!roomBusy || activeMode === 6}
                        onClick={() => createRoom("private")}
                      >
                        <Lock size={16} />
                        {roomBusy === "private"
                          ? "Creating…"
                          : "Create private room"}
                      </button>
                    </div>
                    {activeMode === 6 && (
                      <p className="panelNote">
                        Exploration mode is single-player. Choose a battle mode
                        to host or join a room.
                      </p>
                    )}
                    {room && (
                      <p className="panelNote">
                        Leave this room before creating another one.
                      </p>
                    )}

                    <h3>Join with code</h3>
                    <div className="joinRow">
                      <input
                        placeholder="6-character room code"
                        aria-label="Room code"
                        value={joinInput}
                        maxLength={10}
                        autoCapitalize="characters"
                        autoCorrect="off"
                        spellCheck={false}
                        onChange={(e) => {
                          setJoinInput(
                            e.target.value
                              .toUpperCase()
                              .replace(/[^A-Z0-9]/g, "")
                              .slice(0, 10),
                          );
                          if (roomError) setRoomError("");
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            joinByCode();
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="joinBtn"
                        disabled={roomBusy === "join" || !joinInput}
                        onClick={() => joinByCode()}
                      >
                        {roomBusy === "join" || roomBusy === "preview"
                          ? "Checking…"
                          : "Join"}
                      </button>
                    </div>
                    {roomError && (
                      <p className="formError" role="alert">
                        {roomError}
                      </p>
                    )}

                    <h3>
                      Public rooms{" "}
                      <button
                        type="button"
                        className="miniBtn"
                        onClick={refreshRooms}
                        title="Refresh public rooms"
                      >
                        <RefreshCw size={13} /> Refresh
                      </button>
                    </h3>
                    {roomsLoading && !rooms.length ? (
                      <p>Loading live rooms…</p>
                    ) : rooms.length ? (
                      rooms.map((r) => (
                        <div
                          className={
                            "rank roomRow" +
                            (room?.code === r.code ? " chosen" : "")
                          }
                          key={r.code}
                        >
                          <span>
                            <b>{r.code}</b> {r.locationName}
                            <small>
                              {r.modeName} • {r.activePlayers}/{r.maxPlayers}{" "}
                              players
                            </small>
                          </span>
                          <button
                            type="button"
                            disabled={
                              r.status === "full" ||
                              room?.code === r.code ||
                              roomBusy === "join"
                            }
                            onClick={() => joinByCode(r.code)}
                          >
                            {room?.code === r.code
                              ? "Joined"
                              : r.status === "full"
                                ? "Full"
                                : "Join"}
                          </button>
                        </div>
                      ))
                    ) : (
                      <p>
                        No live public rooms right now. Create one and share
                        its code!
                      </p>
                    )}

                    <label className="checkLine">
                      <input
                        type="checkbox"
                        checked={watch}
                        onChange={(e) => W(e.target.checked)}
                      />{" "}
                      Spectate only (drone camera)
                    </label>
                    <button
                      className="primary"
                      disabled={roomMissing}
                      onClick={() => open(7)}
                    >
                      {room && !roomMissing
                        ? `Continue with room ${room.code}`
                        : activeMode === 6
                          ? "Explore Nagpur"
                          : "Choose rooftop"}
                    </button>
                  </>
                )}
                {(panel === 3 || panel === 7) && (
                  <>
                    {panel === 7 && (
                      <>
                        <div className="line">
                          <button onClick={() => open(0)}>
                            <MapPin size={16} />
                            {currentLoc.name}
                          </button>
                          <button onClick={() => open(1)}>
                            {modes[activeMode][0]}
                          </button>
                          <button onClick={() => open(2)}>
                            {room
                              ? `${room.kind === "private" ? "Private" : "Public"} ${room.code}`
                              : "Open lobby"}
                          </button>
                        </div>
                        <div className="grid3">
                          {roofs.map((r, i) => (
                            <button
                              className={i === roof ? "chosen" : ""}
                              key={i}
                              onClick={() => R(i)}
                            >
                              <b>0{i + 1}</b>
                              {r[5]}
                              <small>{r[1]} m</small>
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                    <StudioPreview style={style} focus={studioTab} />
                    <div className="line">
                      <button
                        type="button"
                        className={studioTab === "character" ? "chosen" : ""}
                        onClick={() => setStudioTab("character")}
                      >
                        Character Studio (12+)
                      </button>
                      <button
                        type="button"
                        className={studioTab === "kite" ? "chosen" : ""}
                        onClick={() => setStudioTab("kite")}
                      >
                        Kite Studio (24+)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setStyle({
                            characterType: "young_man",
                            female: false,
                            outfit: "kurta",
                            color: 0,
                            skinTone: "#b8764c",
                            hairStyle: "short",
                            hairColor: "#1e1b24",
                            facialHair: "none",
                            glasses: "none",
                            headwear: "none",
                            accessory: "scarf",
                            footwear: "kolhapuri",
                            expression: "smile",
                            kite: 0,
                            silhouette: "traditional",
                            tailStyle: "ribbon",
                            frameStyle: "bamboo",
                            spoolStyle: "classic",
                            threadColor: "ivory",
                            long: false,
                            scarf: false,
                            custom: false,
                            customText: "",
                          });
                          note("Loadout reset to default");
                        }}
                      >
                        Reset
                      </button>
                    </div>
                    {studioTab === "character" ? (
                      <>
                        <h3>Choose Character Model</h3>
                        <div className="grid2" style={{ marginBottom: 12 }}>
                          {CHARACTER_TYPES.map((ct) => (
                            <button
                              key={ct.id}
                              title={ct.info}
                              className={
                                style.characterType === ct.id ? "chosen" : ""
                              }
                              onClick={() =>
                                setStyle({
                                  characterType: ct.id,
                                  female: ct.female,
                                  outfit: ct.defaultOutfit,
                                  headwear: ct.defaultHeadwear || "none",
                                  hairStyle:
                                    ct.defaultHair ||
                                    (ct.female ? "long" : "short"),
                                  long:
                                    ct.defaultHair === "long" ||
                                    ct.defaultHair === "braid",
                                  hairColor:
                                    ct.age === "elder"
                                      ? "#c8ccd4"
                                      : style.hairColor === "#c8ccd4"
                                        ? "#1e1b24"
                                        : style.hairColor,
                                  facialHair: ct.female
                                    ? "none"
                                    : style.facialHair,
                                })
                              }
                            >
                              {ct.label}
                              <small>{ct.info}</small>
                            </button>
                          ))}
                        </div>
                        <h3>Appearance &amp; Wardrobe</h3>
                        <div className="line">
                          Skin{" "}
                          {SKIN_TONES.map((st) => (
                            <button
                              key={st.id}
                              title={st.label}
                              aria-label={`Skin tone ${st.label}`}
                              className={
                                "swatch" +
                                (style.skinTone === st.hex ? " chosen" : "")
                              }
                              style={{ background: st.hex }}
                              onClick={() => setStyle({ skinTone: st.hex })}
                            >
                              {style.skinTone === st.hex ? "✓" : ""}
                            </button>
                          ))}
                        </div>
                        <div className="line">
                          <select
                            aria-label="Outfit"
                            value={style.outfit}
                            onChange={(e) => setStyle({ outfit: e.target.value })}
                          >
                            {OUTFIT_TYPES.map((o) => (
                              <option key={o.id} value={o.id}>
                                Outfit: {o.label}
                              </option>
                            ))}
                          </select>
                          <select
                            aria-label="Hairstyle"
                            value={style.hairStyle}
                            onChange={(e) =>
                              setStyle({
                                hairStyle: e.target.value,
                                long:
                                  e.target.value === "long" ||
                                  e.target.value === "braid",
                              })
                            }
                          >
                            {HAIR_STYLES.map((h) => (
                              <option key={h.id} value={h.id}>
                                Hair: {h.label}
                              </option>
                            ))}
                          </select>
                          <select
                            aria-label="Headwear"
                            value={style.headwear}
                            onChange={(e) => setStyle({ headwear: e.target.value })}
                          >
                            {HEADWEAR_OPTIONS.map((hw) => (
                              <option key={hw.id} value={hw.id}>
                                Headwear: {hw.label}
                              </option>
                            ))}
                          </select>
                          <select
                            aria-label="Facial hair"
                            value={style.facialHair}
                            onChange={(e) =>
                              setStyle({ facialHair: e.target.value })
                            }
                          >
                            {FACIAL_HAIR.map((fh) => (
                              <option key={fh.id} value={fh.id}>
                                Facial hair: {fh.label}
                              </option>
                            ))}
                          </select>
                          <select
                            aria-label="Glasses"
                            value={style.glasses}
                            onChange={(e) => setStyle({ glasses: e.target.value })}
                          >
                            {GLASSES_OPTIONS.map((gl) => (
                              <option key={gl.id} value={gl.id}>
                                Glasses: {gl.label}
                              </option>
                            ))}
                          </select>
                          <select
                            aria-label="Accessory"
                            value={style.accessory}
                            onChange={(e) =>
                              setStyle({
                                accessory: e.target.value,
                                scarf: e.target.value === "none",
                              })
                            }
                          >
                            {ACCESSORIES.map((ac) => (
                              <option key={ac.id} value={ac.id}>
                                Accessory: {ac.label}
                              </option>
                            ))}
                          </select>
                          <select
                            aria-label="Footwear"
                            value={style.footwear}
                            onChange={(e) => setStyle({ footwear: e.target.value })}
                          >
                            {FOOTWEAR_OPTIONS.map((fw) => (
                              <option key={fw.id} value={fw.id}>
                                Footwear: {fw.label}
                              </option>
                            ))}
                          </select>
                          <select
                            aria-label="Expression"
                            value={style.expression}
                            onChange={(e) => setStyle({ expression: e.target.value })}
                          >
                            {EXPRESSIONS.map((ex) => (
                              <option key={ex.id} value={ex.id}>
                                Expression: {ex.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="line">
                          Hair{" "}
                          {HAIR_COLORS.map((hc) => (
                            <button
                              key={hc.id}
                              title={hc.label}
                              aria-label={`Hair colour ${hc.label}`}
                              className={
                                "swatch" +
                                (style.hairColor === hc.hex ? " chosen" : "")
                              }
                              style={{ background: hc.hex }}
                              onClick={() => setStyle({ hairColor: hc.hex })}
                            >
                              {style.hairColor === hc.hex ? "✓" : ""}
                            </button>
                          ))}
                        </div>
                        <div className="line">
                          Kurta{" "}
                          {outfits.map((v, i) => (
                            <button
                              className={
                                "swatch" + (style.color === i ? " chosen" : "")
                              }
                              style={{ background: v }}
                              key={v}
                              aria-label={`Outfit colour ${i + 1}`}
                              onClick={() =>
                                i === 4 && (me.points || 0) < 300
                                  ? note("Unlock at 300 points")
                                  : setStyle({ color: i })
                              }
                            >
                              {style.color === i
                                ? "✓"
                                : i === 4 && (me.points || 0) < 300
                                  ? "🔒"
                                  : ""}
                            </button>
                          ))}
                        </div>
                      </>
                    ) : (
                      <>
                        <h3>Kite</h3>
                        <div className="grid2">
                          {patterns.map((s, i) => (
                            <button
                              className={style.kite === i ? "chosen" : ""}
                              key={s}
                              onClick={() =>
                                i === 3 && (me.points || 0) < 200
                                  ? note("Unlock at 200 points")
                                  : setStyle({ kite: i })
                              }
                            >
                              <i className={"diamond d" + i} />
                              {s}
                              {i === 3 && (me.points || 0) < 200 ? " 🔒" : ""}
                            </button>
                          ))}
                        </div>
                        <details open>
                          <summary
                            style={{
                              cursor: "pointer",
                              margin: "10px 0 8px",
                              color: "#a2eaff",
                            }}
                          >
                            24+ Kite Designs, Devanagari Text &amp; Manjha
                          </summary>
                          <div className="grid2" style={{ marginBottom: 8 }}>
                            {KITE_DESIGNS.map((kd) => (
                              <button
                                key={kd.id}
                                className={
                                  style.kite === kd.id ? "chosen" : ""
                                }
                                onClick={() =>
                                  kd.id === 3 && (me.points || 0) < 200
                                    ? note("Unlock at 200 points")
                                    : setStyle({
                                        kite: kd.id,
                                        silhouette: kd.silhouette,
                                      })
                                }
                              >
                                <span
                                  className="diamond"
                                  style={{
                                    background: `linear-gradient(45deg, ${kd.primary} 50%, ${kd.secondary} 50%)`,
                                  }}
                                />
                                {kd.name}
                              </button>
                            ))}
                          </div>
                          <div className="line">
                            <select
                              aria-label="Kite Silhouette"
                              value={style.silhouette}
                              onChange={(e) =>
                                setStyle({ silhouette: e.target.value })
                              }
                            >
                              {KITE_SILHOUETTES.map((ks) => (
                                <option key={ks.id} value={ks.id}>
                                  Shape: {ks.label}
                                </option>
                              ))}
                            </select>
                            <select
                              aria-label="Tail Style"
                              value={style.tailStyle}
                              onChange={(e) =>
                                setStyle({ tailStyle: e.target.value })
                              }
                            >
                              {TAIL_STYLES.map((ts) => (
                                <option key={ts.id} value={ts.id}>
                                  Tail: {ts.label}
                                </option>
                              ))}
                            </select>
                            <select
                              aria-label="Frame"
                              value={style.frameStyle}
                              onChange={(e) =>
                                setStyle({ frameStyle: e.target.value })
                              }
                            >
                              {FRAME_STYLES.map((fs) => (
                                <option key={fs.id} value={fs.id}>
                                  Frame: {fs.label}
                                </option>
                              ))}
                            </select>
                            <select
                              aria-label="Spool"
                              value={style.spoolStyle}
                              onChange={(e) =>
                                setStyle({ spoolStyle: e.target.value })
                              }
                            >
                              {SPOOL_STYLES.map((sp) => (
                                <option key={sp.id} value={sp.id}>
                                  Spool: {sp.label}
                                </option>
                              ))}
                            </select>
                            <select
                              aria-label="Thread Color"
                              value={style.threadColor}
                              onChange={(e) =>
                                setStyle({ threadColor: e.target.value })
                              }
                            >
                              {THREAD_COLORS.map((tc) => (
                                <option key={tc.id} value={tc.id}>
                                  Thread: {tc.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="line">
                            {KITE_PHRASES.slice(0, 8).map((ph) => (
                              <button
                                type="button"
                                key={ph.id}
                                className={
                                  (style.customText || "") === ph.text
                                    ? "chosen"
                                    : ""
                                }
                                onClick={() =>
                                  setStyle({ customText: ph.text })
                                }
                              >
                                {ph.label}
                              </button>
                            ))}
                          </div>
                          <input
                            placeholder="Custom kite text (Hindi / Marathi / English)"
                            value={style.customText || ""}
                            maxLength={24}
                            onChange={(e) => {
                              const res = moderateText(e.target.value, 24);
                              if (!res.ok) {
                                note(res.reason);
                              } else {
                                setStyle({ customText: e.target.value });
                              }
                            }}
                          />
                        </details>
                      </>
                    )}
                    <div className="line">
                      <label className="checkLine">
                        <input
                          type="checkbox"
                          checked={!!style.custom}
                          onChange={(e) =>
                            setStyle({ custom: e.target.checked })
                          }
                        />{" "}
                        Custom colours
                      </label>
                      {style.custom &&
                        ["paper", "trim"].map((k, i) => (
                          <label key={k} className="checkLine">
                            {k}{" "}
                            <input
                              type="color"
                              style={{ width: 40, height: 28, padding: 2 }}
                              value={
                                style[k] || (i ? "#ffcc12" : "#ff4213")
                              }
                              onChange={(e) =>
                                setStyle({ [k]: e.target.value })
                              }
                            />
                          </label>
                        ))}
                    </div>
                    <button
                      className="primary"
                      disabled={saving}
                      onClick={() => {
                        if (panel === 3) return saveStyle();
                        startGame();
                      }}
                    >
                      {panel === 3
                        ? saving
                          ? "Saving…"
                          : "Save loadout"
                        : watch
                          ? "Spectate"
                          : mode === 6
                            ? "Explore Nagpur"
                            : "Start flying"}
                    </button>
                  </>
                )}
                {panel === 8 && (
                  <>
                    <div className="profileCard">
                      <div className="profileBadge">
                        <Crown size={22} />
                      </div>
                      <div>
                        <strong>{formatDisplayName(me.name, me.title)}</strong>
                        <small>
                          Level {level} • {me.points || 0} league points •{" "}
                          {money(coins)} coins
                        </small>
                      </div>
                    </div>
                    <p>
                      Guest profile saved to this browser&apos;s secure cookie —
                      no login needed. Each cut earns 100 points and 10 coins (a
                      match pays <strong>floor(score ÷ 10)</strong> coins).
                      Level up every 500 points.
                    </p>
                    <label className="fieldLabel">
                      Full name
                      <input
                        value={nameDraft}
                        maxLength={16}
                        placeholder="e.g. Piyush"
                        onChange={(e) => {
                          setNameDraft(e.target.value);
                          if (profileMsg.text)
                            setProfileMsg({ kind: "", text: "" });
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            saveProfile();
                          }
                        }}
                      />
                    </label>
                    <label className="fieldLabel">
                      Title (optional)
                      <select
                        value={titleDraft}
                        onChange={(e) => {
                          setTitleDraft(e.target.value);
                          if (profileMsg.text)
                            setProfileMsg({ kind: "", text: "" });
                        }}
                      >
                        {PLAYER_TITLES.map((t) => (
                          <option key={t.id || "none"} value={t.id}>
                            {t.id ? t.label : "No title"}
                          </option>
                        ))}
                      </select>
                    </label>
                    <p className="profilePreview">
                      Appears in matches, rooms &amp; leaderboards as:{" "}
                      <strong>
                        {formatDisplayName(nameDraft.trim() || "?", titleDraft)}
                      </strong>
                    </p>
                    <small>
                      Titles like Bhau, Kaka, Aunty, Aaji or Ajoba are display
                      titles only — your 3D character stays whatever model you
                      pick in Customise.
                    </small>
                    {profileMsg.text && (
                      <p
                        className={
                          profileMsg.kind === "error"
                            ? "formError"
                            : profileMsg.kind === "ok"
                              ? "formOk"
                              : "formInfo"
                        }
                        role="status"
                      >
                        {profileMsg.text}
                      </p>
                    )}
                    <button
                      className="primary"
                      disabled={saving}
                      onClick={saveProfile}
                    >
                      {saving ? "Saving…" : "Save profile"}
                    </button>

                    <h3>
                      <Wallet size={17} /> Coin wallet
                    </h3>
                    <div className="walletRow">
                      <b>★ {money(coins)} coins</b>
                      <small>
                        {wallet.storage === "postgres"
                          ? "Saved in PostgreSQL — survives refresh & reconnect"
                          : wallet.storage === "memory"
                            ? "Temporary server memory — connect DATABASE_URL to persist"
                            : "Loading wallet…"}
                      </small>
                    </div>
                    {me.stats && (
                      <div className="statRow">
                        <span>
                          <b>{me.stats.matches ?? 0}</b>
                          <small>Matches</small>
                        </span>
                        <span>
                          <b>{me.stats.wins ?? 0}</b>
                          <small>Wins</small>
                        </span>
                        <span>
                          <b>{me.stats.highScore ?? 0}</b>
                          <small>High score</small>
                        </span>
                      </div>
                    )}
                    {wallet.transactions.length ? (
                      wallet.transactions.slice(0, 8).map((tx) => (
                        <div className="rank" key={tx.id}>
                          <span>
                            {tx.reason === "match_reward"
                              ? "Match reward"
                              : tx.reason}
                            <small>
                              {tx.createdAt
                                ? new Date(Number(tx.createdAt)).toLocaleString(
                                    "en-IN",
                                  )
                                : ""}
                            </small>
                          </span>
                          <strong>
                            {tx.amount > 0 ? "+" : ""}
                            {tx.amount} → {tx.balanceAfter}
                          </strong>
                        </div>
                      ))
                    ) : (
                      <p>
                        No coin transactions yet. Finish a timed match to earn
                        coins.
                      </p>
                    )}
                  </>
                )}
                {panel === 4 && (
                  <>
                    <p>All-time league points • All localities</p>
                    {!list.length && (
                      <p>
                        No scores yet. Cut a kite to claim the first spot!
                      </p>
                    )}
                    {list.map((v, i) => (
                      <div className="rank" key={v.id}>
                        <b>#{i + 1}</b>{" "}
                        <span>
                          {v.displayName || v.name}
                          {v.id === me.id ? " (you)" : ""}
                          <small>{money(v.coins ?? 0)} coins</small>
                        </span>
                        <strong>{v.points} pts</strong>
                      </div>
                    ))}
                  </>
                )}
                {panel === 5 && (
                  <>
                    <h3>Rule the rooftops</h3>
                    <p>
                      Steer your kite beside a rival or cross strings. When CUT
                      lights up, hold X. Each cut scores 100 points, and timed
                      matches pay 10 coins per cut. Reel back or change height
                      to escape. A snapped kite returns after 5 seconds.
                    </p>
                    {[
                      ["Walk / run / jump", "WASD / Shift / Space"],
                      ["Look / reset view", "Drag / C"],
                      ["Steer kite", "Arrow keys"],
                      ["Reel in / release", "Q / R"],
                      ["Cut / wave", "X / F"],
                      ["Use rooftop / stairs", "E near objects"],
                      ["Pause / controls", "Esc"],
                    ].map(([a, b]) => (
                      <div className="rank" key={a}>
                        {a}
                        <strong>{b}</strong>
                      </div>
                    ))}
                    <p>
                      Touch: drag the sky to look, left stick to walk, right
                      stick and reel buttons to steer, hold CUT to cut. Play in
                      landscape — portrait shows a rotate-device screen.
                    </p>
                    <p style={{ fontSize: 12, color: "#ffd54f" }}>
                      <strong>Safety Notice:</strong> Nagpur Patang League is
                      digital entertainment. Never fly real kites near electric
                      wires, roads, railways, or unprotected rooftops, and never
                      use glass-coated/metallic manja.
                    </p>
                    <div className="line">
                      <a href="/legal" style={{ fontSize: 13 }}>
                        Terms, Privacy (DPDP) &amp; Community Rules ↗
                      </a>
                      <a href="/admin" style={{ fontSize: 13 }}>
                        Owner Admin ↗
                      </a>
                    </div>
                    <button className="primary" onClick={() => open(7)}>
                      Play now
                    </button>
                  </>
                )}
                {panel === 6 && (
                  <>
                    <h3>Graphics</h3>
                    <div className="line">
                      {["Low", "Balanced", "High"].map((g) => (
                        <button
                          className={prefs.graphics === g ? "chosen" : ""}
                          key={g}
                          onClick={() => F({ ...prefs, graphics: g })}
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                    <AudioPanel prefs={prefs} change={F} />
                  </>
                )}
              </article>
            </div>
          )}
        </>
      )}
      {toast && <output>{toast}</output>}
    </main>
  );
}
