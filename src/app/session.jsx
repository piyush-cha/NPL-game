import { useEffect, useRef, useState } from "react";
import {
  Camera,
  Pause,
  MessageCircle,
  Scissors,
  Wind,
  Hand,
  MapPin,
  Send,
  MoveUp,
  Copy,
  Maximize2,
  Flag,
  Smartphone,
  RotateCw,
  Wallet,
} from "lucide-react";
import { places, modes, roofs } from "./rules";
import { sound, AudioPanel } from "./sound";
import "./flight.css";

function Stick({ name, onChange }) {
  const [pos, S] = useState([0, 0]);
  const activeId = useRef(null);
  const DEADZONE = 0.14;
  function emit(x, y, run) {
    onChange(x, y, run);
    S([x * 65, y * 65]);
  }
  function reset(e) {
    if (e && activeId.current !== null && e.pointerId !== activeId.current) return;
    activeId.current = null;
    emit(0, 0, false);
  }
  function move(e) {
    if (activeId.current === null || e.pointerId !== activeId.current) return;
    e.stopPropagation();
    let b = e.currentTarget.getBoundingClientRect(),
      x = ((e.clientX - b.left) / b.width) * 2 - 1,
      y = ((e.clientY - b.top) / b.height) * 2 - 1,
      r = Math.hypot(x, y);
    if (r < DEADZONE) {
      emit(0, 0, false);
      return;
    }
    const c = Math.max(1, r);
    emit(x / c, y / c, r > 1);
  }
  return (
    <div
      className="stick"
      onPointerDown={(e) => {
        e.stopPropagation();
        activeId.current = e.pointerId;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // fallback for mobile browsers without reliable pointer capture
        }
        move(e);
      }}
      onPointerMove={move}
      onPointerUp={reset}
      onPointerCancel={reset}
      onLostPointerCapture={reset}
    >
      <b style={{ transform: `translate(${pos[0]}%,${pos[1]}%)` }} />
      {name}
    </div>
  );
}

function playerName(v) {
  return v?.displayName || v?.name || "Player";
}

function fmt(n) {
  return Number(n || 0).toLocaleString("en-IN");
}

function isTouchDevice() {
  try {
    return !!window.matchMedia?.("(pointer: coarse)")?.matches;
  } catch {
    return false;
  }
}

function prefersIOS() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

export default function Session(options) {
  let { mode, watch, exit, code, place, room } = options;
  const host = useRef();
  // Stable mutable input record shared with the engine. Accessed through
  // getInput() from effects/event handlers only (never read during render).
  const inputRef = useRef(null);
  const landscapeTried = useRef(false);
  function getInput() {
    if (!inputRef.current) {
      inputRef.current = {
        keys: new Set(),
        tap: new Set(),
        dx: 0,
        dy: 0,
        wheel: 0,
        walk: { x: 0, y: 0, run: false },
        steer: { x: 0, y: 0, run: false },
      };
    }
    return inputRef.current;
  }
  const [h, H] = useState(),
    [pause, P] = useState(false),
    [chat, C] = useState(false),
    [msg, M] = useState(""),
    [error, E] = useState(""),
    [copy, Y] = useState("Copy invite link"),
    [leader, setLeader] = useState([]),
    [matchKey, setMatchKey] = useState(0),
    [guideOpen, setGuideOpen] = useState(false),
    [reportOpen, setReportOpen] = useState(false),
    [reportCategory, setReportCategory] = useState("offensive_name"),
    [reportDetails, setReportDetails] = useState(""),
    [reportStatus, setReportStatus] = useState(""),
    [chatMsg, setChatMsg] = useState(""),
    [view, setView] = useState({ touch: false, portrait: false, ready: false }),
    [mountEnabled, setMountEnabled] = useState(false);

  // Portrait gate: phones (coarse pointer) get a rotate-device screen and the
  // 3D engine is only mounted once landscape is ready. Desktops and tablets in
  // landscape are never blocked. If a player rotates back to portrait mid-match
  // the engine stays alive but is paused behind the gate.
  useEffect(() => {
    let frame = 0;
    function detect() {
      const touch = isTouchDevice();
      const portrait = window.innerHeight > window.innerWidth;
      setView((prev) =>
        prev.touch === touch && prev.portrait === portrait && prev.ready
          ? prev
          : { touch, portrait, ready: true },
      );
      if (!touch || !portrait) setMountEnabled(true);
    }
    frame = requestAnimationFrame(detect);
    const onChange = () => detect();
    window.addEventListener("resize", onChange);
    window.addEventListener("orientationchange", onChange);
    try {
      screen.orientation?.addEventListener?.("change", onChange);
    } catch {
      // older browsers: resize listener still covers rotation
    }
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", onChange);
      window.removeEventListener("orientationchange", onChange);
      try {
        screen.orientation?.removeEventListener?.("change", onChange);
      } catch {
        // ignore
      }
    };
  }, []);

  const blocked = view.ready && view.touch && view.portrait;
  const fatal = h?.fatalError || "";

  async function requestLandscape() {
    try {
      if (
        !document.fullscreenElement &&
        document.documentElement.requestFullscreen
      ) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Fullscreen may be blocked outside a user gesture.
    }
    try {
      if (screen.orientation?.lock) {
        await screen.orientation.lock("landscape");
      }
    } catch {
      // Many mobile browsers (notably iOS Safari) restrict orientation.lock
      // without an installed PWA; the rotate gate stays until rotation.
    }
  }

  // Best-effort automatic landscape request while the entry click still holds
  // transient user activation. Never force fullscreen when not allowed.
  useEffect(() => {
    if (!blocked || landscapeTried.current) return;
    landscapeTried.current = true;
    try {
      if (navigator.userActivation?.isActive) requestLandscape();
    } catch {
      // ignore
    }
  }, [blocked]);

  let drone = watch || mode === 6;

  // Merge engine snapshots so partial updates (waiting for frozen result,
  // fatal room error) never wipe the rest of the HUD state.
  const pushH = (patch) => {
    H((prev) => ({ ...(prev || {}), ...patch }));
  };

  useEffect(() => {
    if (h?.cutState === "CUT_SUCCESS") navigator.vibrate?.([40, 30, 60]);
    else if (h?.cutState === "CUT_FAILED") navigator.vibrate?.(35);
  }, [h?.cutState]);

  // When the round ends, refresh the leaderboard + wallet/profile (header).
  const finished = !!h?.finished;
  useEffect(() => {
    if (!finished) return;
    let cancelled = false;
    options
      .api({ action: "leader" })
      .then((rows) => {
        if (!cancelled) setLeader(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {});
    try {
      options.onFinish?.();
    } catch {
      // refreshing the wallet is best-effort; the result screen already shows
      // the server-verified payout from the finish snapshot
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  useEffect(() => {
    if (!mountEnabled) return;
    const input = getInput();
    let gone = false;
    input.done = false;
    input.pause = false;
    sound.setMode("playing");
    let press = (e) => {
        if (e.target.tagName === "INPUT") return;
        if (e.key === "Escape") {
          P((v) => !v);
          return;
        }
        if (!e.repeat) input.tap.add(e.code);
        input.keys.add(e.code);
        if (e.code === "Space" || e.code.startsWith("Arrow"))
          e.preventDefault();
      },
      up = (e) => input.keys.delete(e.code),
      blur = () => {
        input.keys.clear();
        input.tap.clear();
      };
    addEventListener("keydown", press);
    addEventListener("keyup", up);
    addEventListener("blur", blur);
    import("./engine")
      .then((m) => {
        if (!gone) return m.mount(host.current, options, input, pushH);
      })
      .catch((e) => {
        console.error(e);
        E("Could not load 3D. Enable WebGL 2 and reload.");
      });
    return () => {
      gone = true;
      sound.setMode("menu");
      input.done = true;
      input.destroy?.();
      removeEventListener("keydown", press);
      removeEventListener("keyup", up);
      removeEventListener("blur", blur);
    };
    // Engine mounts once per matchKey; `options` is a fresh props object every render
    // and `input` is a stable ref, so re-running on them would restart the match.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchKey, mountEnabled]);

  useEffect(() => {
    const input = getInput();
    input.pause = pause || blocked || !!fatal;
    sound.pause(pause || blocked || !!fatal);
    input.keys.clear();
    input.tap.clear();
  }, [pause, blocked, fatal]);

  const key = (k, text, title) => (
    <button
      type="button"
      title={title || k}
      className={k === "KeyX" ? "cut " + (h?.ready ? "ready" : "") : ""}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.preventDefault();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore if capture unavailable on mobile browser
        }
        const input = getInput();
        input.keys.add(k);
        input.tap.add(k);
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        getInput().keys.delete(k);
      }}
      onPointerCancel={() => getInput().keys.delete(k)}
      onLostPointerCapture={() => getInput().keys.delete(k)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {text}
    </button>
  );

  function copyInvite() {
    const path = room?.invitePath || (code ? `/?room=${code}` : "");
    const full =
      path && typeof window !== "undefined"
        ? `${window.location.origin}${path}`
        : "";
    if (!full) return;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(full)
        .then(() => Y("Copied!"))
        .catch(() => prompt("Room invite link", full));
    } else {
      prompt("Room invite link", full);
    }
  }

  let time = Math.floor(h?.time || 0);
  const locationLabel =
    h?.locationName || options.locationName || places[place]?.[0] || "Nagpur";
  const modeLabel = modes[mode]?.[0] || "Match";
  const showCutBox = !!(h && !h.finished && !drone && mode !== 1);
  const roomLabel = code ? `Room ${code}` : "";

  // Result-screen derivation (server-authoritative fields in the finish
  // snapshot; offline practice only fills these from the local fallback).
  const res = h?.finished ? h.matchResult || null : null;
  const noContest = !!(h?.finished && (h.noContest ?? res?.noContest));
  const tied = !noContest && !!(h?.isTie ?? res?.isTie);
  const won = !noContest && !tied && !!(h?.isWinner ?? res?.youAreWinner);
  const winnerName = h?.finished
    ? res?.winnerName || h?.champ || "No winner"
    : "";
  const coinsEarned = res ? res.yourCoinsEarned || 0 : 0;
  const walletCoins = h?.coins ?? options.me?.coins ?? 0;

  let heading;
  if (!h) heading = "Preparing rooftops…";
  else if (fatal) heading = "Room closed";
  else if (h.finished)
    heading = noContest
      ? "ROUND FINISHED"
      : tied
        ? "MATCH DRAWN"
        : won
          ? "🏆 YOU WON"
          : "YOU LOST";
  else heading = "Flight paused";

  return (
    <div className="world">
      <div
        ref={host}
        className="stage"
        onPointerDown={(e) => {
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // fallback for mobile Safari/Chrome
          }
          const input = getInput();
          input.lookId = e.pointerId;
          input.pointer = [e.clientX, e.clientY];
        }}
        onPointerMove={(e) => {
          const input = getInput();
          if (input.lookId !== e.pointerId || !input.pointer) return;
          input.dx += e.clientX - input.pointer[0];
          input.dy += e.clientY - input.pointer[1];
          input.pointer = [e.clientX, e.clientY];
        }}
        onPointerUp={(e) => {
          const input = getInput();
          if (input.lookId === e.pointerId) {
            input.lookId = null;
            input.pointer = null;
          }
        }}
        onPointerCancel={(e) => {
          const input = getInput();
          if (input.lookId === e.pointerId) {
            input.lookId = null;
            input.pointer = null;
          }
        }}
        onWheel={(e) => {
          getInput().wheel = (getInput().wheel || 0) + Math.sign(e.deltaY) * 18;
        }}
      />
      {h && !h.finished && (
        <>
          <div className="hud tl">
            <div className="slab">
              <MapPin />
              {locationLabel}
              <small>
                {drone
                  ? "Drone • " + (watch ? "Spectator" : "Explore")
                  : roofs[h.roof]?.[5]}
                {" · "}
                {code || "Open room"}
              </small>
            </div>
          </div>
          <div className="hud tc slab">
            {modeLabel} • {Math.floor(time / 60)}:
            {String(time % 60).padStart(2, "0")}
            <small>
              {drone ? (watch ? "Spectating" : "Exploring") : h.score + " pts"} ·{" "}
              {h.online
                ? `${h.count} other player${h.count === 1 ? "" : "s"}`
                : "Connecting…"}
            </small>
          </div>
          <div className="hud tr">
            <button title="Fullscreen / Landscape" onClick={requestLandscape}>
              <Maximize2 />
            </button>
            <button
              title="Report player or kite"
              onClick={() => {
                setReportStatus("");
                setReportOpen(true);
              }}
            >
              <Flag />
            </button>
            <button
              title="How to play & cutting guide"
              onClick={() => setGuideOpen((v) => !v)}
              className={guideOpen ? "on" : ""}
            >
              ?
            </button>
            <button title="Rooftop chat" onClick={() => C(true)}>
              <MessageCircle />
            </button>
            {key("KeyF", <Hand />, "Wave")}
            {key("KeyC", <Camera />, "Camera")}
            <button title="Pause" onClick={() => P(true)}>
              <Pause />
            </button>
          </div>
          {reportOpen && (
            <div
              className="veil"
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) setReportOpen(false);
              }}
            >
              <article>
                <h2>
                  Report Issue / Player
                  <button onClick={() => setReportOpen(false)}>×</button>
                </h2>
                <p>
                  Reports are reviewed privately by the moderation team. Do not
                  include personal contact info.
                </p>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setReportStatus("Sending…");
                    try {
                      const r = await fetch("/api/report", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          category: reportCategory,
                          details: reportDetails,
                          targetLabel: h.peers?.[0]?.name || "room",
                        }),
                      });
                      const data = await r.json();
                      if (!r.ok) throw new Error(data.error || "Failed");
                      setReportDetails("");
                      setReportStatus("Report submitted. Thank you!");
                    } catch (err) {
                      setReportStatus(err.message || "Could not submit report.");
                    }
                  }}
                >
                  <select
                    value={reportCategory}
                    onChange={(e) => setReportCategory(e.target.value)}
                  >
                    <option value="offensive_name">Offensive Name</option>
                    <option value="abusive_kite">
                      Abusive Kite Message / Design
                    </option>
                    <option value="harassment">Harassment</option>
                    <option value="cheating">Cheating / Exploit</option>
                    <option value="impersonation">Impersonation</option>
                    <option value="unsafe_behaviour">
                      Unsafe Real-World Behaviour
                    </option>
                  </select>
                  <input
                    required
                    maxLength={300}
                    placeholder="Describe what happened…"
                    value={reportDetails}
                    onChange={(e) => setReportDetails(e.target.value)}
                  />
                  {reportStatus && (
                    <p style={{ color: "#ffda46" }}>{reportStatus}</p>
                  )}
                  <button className="primary" type="submit">
                    Submit Report
                  </button>
                </form>
              </article>
            </div>
          )}
          {h.labels?.map((v, i) => (
            <div
              key={v.name + "-" + i}
              className="tag"
              style={{ left: v.x + "%", top: v.y + "%" }}
            >
              {v.name}
              {v.msg && <strong>{v.msg}</strong>}
            </div>
          ))}
          {guideOpen && (
            <div className="guidePanel slab">
              <div className="guideHead">
                <strong>Quick Flight &amp; Cut Guide</strong>
                <button
                  type="button"
                  aria-label="Close guide"
                  onClick={() => setGuideOpen(false)}
                >
                  ×
                </button>
              </div>
              <ol>
                <li>
                  <b>Move:</b> WASD / left stick · Shift run · Space jump
                </li>
                <li>
                  <b>Look:</b> Drag sky/rooftop (Free-look mode for full orbit)
                </li>
                <li>
                  <b>Steer kite:</b> Arrow keys / right stick
                </li>
                <li>
                  <b>Reel / Line:</b> Q reel in · R let out · Scroll wheel
                </li>
                <li>
                  <b>Tension:</b> Keep tension above 25% to cut cleanly
                </li>
                <li>
                  <b>Cross threads:</b> Align your ivory line across rival coral
                  line
                </li>
                <li>
                  <b>Cut:</b> Wait for <em>THREAD CONTACT</em>, then <b>HOLD X</b>{" "}
                  until the bar hits 100%
                </li>
              </ol>
            </div>
          )}
          {showCutBox && (
            <div
              className={`cutStatus state-${(h.cutState || "IDLE").toLowerCase()}${h.warning ? " warning" : ""}`}
            >
              <span className="cutBadge">{h.cutBadge}</span>
              {h.cutState === "CUTTING" && (
                <div className="cutBar">
                  <div
                    style={{
                      width: `${Math.round((h.cutProgress || 0) * 100)}%`,
                    }}
                  />
                </div>
              )}
              {(h.notice || h.cutMessage) && (
                <small>{h.notice || h.cutMessage}</small>
              )}
            </div>
          )}
          {!showCutBox && h.notice && (
            <div className="notice">{h.notice}</div>
          )}
          <div className="hud stats slab">
            <Wind /> {(h.wind ?? 0).toFixed(1)} km/h ↗{" "}
            {!drone && (
              <>
                <small>
                  Line {(h.len ?? 0).toFixed()} m • Kite{" "}
                  {(h.distance ?? 0).toFixed()} m
                </small>
                <small>
                  {Number.isFinite(h.closest)
                    ? "Rival " + h.closest.toFixed(1) + " m"
                    : "No rival nearby"}
                </small>
                <small>
                  Tension {Math.round(h.tension ?? 0)}%{" "}
                  {h.tension < 25
                    ? "(Low)"
                    : h.tension > 80
                      ? "(High)"
                      : "(Good)"}
                </small>
                <meter
                  className={
                    h.tension < 25 ? "low" : h.tension > 80 ? "high" : "good"
                  }
                  max={100}
                  value={h.tension ?? 0}
                />
              </>
            )}
            <div className="camSwitch">
              {(
                h.cameraModes || [
                  "third",
                  "freecam",
                  "kite",
                  "combat",
                  "cinematic",
                ]
              ).map((m) => {
                const camLabels = {
                  third: "3P",
                  freecam: "Free",
                  kite: "Kite",
                  combat: "Duel",
                  cinematic: "Cine",
                };
                return (
                  <button
                    key={m}
                    type="button"
                    className={h.cameraMode === m ? "on" : ""}
                    title={h.cameraLabels?.[m] || m}
                    onClick={(e) => {
                      e.stopPropagation();
                      getInput().requestedCameraMode = m;
                    }}
                  >
                    {camLabels[m] || m}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="hud controls">
            <div className="touch">
              <Stick
                name="WALK"
                onChange={(x, y, run) => {
                  const input = getInput();
                  input.walk.x = x;
                  input.walk.y = y;
                  input.walk.run = run;
                }}
              />
              {key("Space", <MoveUp />, "Jump")}
              {!drone && key("KeyE", "Use")}
            </div>
            <div className="hint slab">
              WASD Move · Drag Look · Arrows Steer · Q/R/Wheel Line · E Use · C
              Camera · HOLD X Cut
            </div>
            <div className="rightpad">
              {!drone && (
                <>
                  <div className="touch">
                    <Stick
                      name="STEER"
                      onChange={(x, y, run) => {
                        const input = getInput();
                        input.steer.x = x;
                        input.steer.y = y;
                        input.steer.run = run;
                      }}
                    />
                  </div>
                  <div className="touch stack">
                    {key("KeyQ", "Reel")}
                    {key("KeyR", "Let out")}
                  </div>
                  {mode !== 1 &&
                    key(
                      "KeyX",
                      <>
                        <Scissors />
                        {h.cooldown > 0
                          ? h.cooldown.toFixed(1)
                          : h.cutState === "CUTTING"
                            ? `${Math.round((h.cutProgress || 0) * 100)}%`
                            : "CUT"}
                        <small>{h.ready ? "HOLD X" : "X"}</small>
                      </>,
                    )}
                </>
              )}
              {drone && key("KeyQ", "Down")}
            </div>
          </div>
          <div className="credit">
            {place ? (
              "Modelled neighbourhood"
            ) : (
              <a href="https://openstreetmap.org/copyright" target="_blank">
                © OpenStreetMap contributors • Modelled buildings
              </a>
            )}
          </div>
          {chat && (
            <div className="veil">
              <article>
                <h2>
                  Rooftop chat
                  <button onClick={() => C(false)}>×</button>
                </h2>
                <p>Room messages are visible for 12 seconds.</p>
                {chatMsg && (
                  <div className="rank">
                    You<strong>{chatMsg}</strong>
                  </div>
                )}
                {h.peers?.map((v) => (
                  <div className="rank" key={v.id}>
                    <span>
                      {playerName(v)} {v.state?.watch ? "(spectating)" : ""}
                    </span>
                    <strong>{v.state?.msg || `${v.score || 0} pts`}</strong>
                  </div>
                ))}
                <form
                  className="search"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const text = msg.trim().slice(0, 90);
                    if (!text) return;
                    const input = getInput();
                    input.msg = text;
                    input.msgUntil = Date.now() + 12000;
                    setChatMsg(text);
                    M("");
                    C(false);
                  }}
                >
                  <input
                    autoFocus
                    maxLength={90}
                    value={msg}
                    onChange={(e) => M(e.target.value)}
                    placeholder="Say something…"
                  />
                  <button aria-label="Send chat">
                    <Send />
                  </button>
                </form>
                {code && (
                  <button className="primary" onClick={copyInvite}>
                    <Copy />
                    {copy}
                  </button>
                )}
              </article>
            </div>
          )}
        </>
      )}
      {(!h || pause || h.finished || fatal) && (
        <div className="veil">
          <article className={h?.finished ? "resultCard" : undefined}>
            <h2>{heading}</h2>
            <h3>
              {locationLabel} • {modeLabel}
              {roomLabel ? ` • ${roomLabel}` : ""}
            </h3>
            {!h && !error && <progress />}
            {error && <p>{error}</p>}
            {h && h.finished && (
              <>
                <div
                  className={
                    "resultHero " +
                    (noContest || tied ? "draw" : won ? "win" : "lose")
                  }
                >
                  <strong>
                    {noContest
                      ? "No rival was in this round"
                      : tied
                        ? "Scores are level — no winner"
                        : won
                          ? "You out-flew the lobby"
                          : `${winnerName || "Your rival"} won this round`}
                  </strong>
                  {!noContest && !tied && (
                    <small>{won ? "Winner: you" : `Winner: ${winnerName}`}</small>
                  )}
                </div>
                <div className="resultStats">
                  <span>
                    <small>Your score</small>
                    <b>{h.score} pts</b>
                  </span>
                  <span>
                    <small>Coins earned</small>
                    <b className={coinsEarned > 0 ? "coinGain" : ""}>
                      {res ? `+${fmt(coinsEarned)}` : "+0"} ★
                    </b>
                  </span>
                  <span>
                    <small>Wallet balance</small>
                    <b>{fmt(walletCoins)} ★</b>
                  </span>
                </div>
                <p className="rewardNote">
                  {!res ? (
                    <>
                      Offline practice or server unreachable — this round was not
                      recorded and no coins were awarded.
                    </>
                  ) : (
                    <>
                      <Wallet size={14} /> Result verified by the server
                      {h.storageMode === "postgres"
                        ? " and saved to your guest profile."
                        : " (temporary server storage — connect DATABASE_URL to persist)."}
                    </>
                  )}
                </p>
                {h.ranking?.length > 0 && (
                  <>
                    <h3>Match Standings</h3>
                    <div className="resultStandings">
                      {h.ranking.map((v, i) => (
                        <div
                          className={"rank" + (v.isMe ? " me" : "")}
                          key={v.id || i}
                        >
                          <b>#{i + 1}</b>{" "}
                          <span>
                            {playerName(v)}
                            {v.isMe ? " (you)" : ""}
                            {v.isBot ? <small> Bot</small> : null}
                          </span>
                          <strong>{v.score || 0} pts</strong>
                        </div>
                      ))}
                    </div>
                  </>
                )}
                {leader.length > 0 && (
                  <>
                    <h3>Global Leaderboard (All-Time)</h3>
                    {leader.slice(0, 8).map((v, i) => (
                      <div className="rank" key={"lb-" + v.id}>
                        <b>#{i + 1}</b>{" "}
                        <span>
                          {playerName(v)}
                          {v.id === options.me?.id ? " (you)" : ""}
                        </span>
                        <strong>{v.points} pts</strong>
                      </div>
                    ))}
                  </>
                )}
              </>
            )}
            {h && !h.finished && fatal && (
              <p className="formError" role="alert">
                {fatal}
              </p>
            )}
            {h && !h.finished && !fatal && (
              <>
                <p>
                  WASD walk • Shift run • Space jump • E use stairs near the blue
                  door • F wave • Drag to look • C camera • Arrows steer •
                  Q/R/Wheel reel line • X/Enter cut
                </p>
                <small>
                  Online rounds continue while paused. Inactive flyers leave the
                  room after 5 seconds.
                </small>
                {code && (
                  <div className="line">
                    <button type="button" onClick={copyInvite}>
                      <Copy size={16} /> {copy}
                    </button>
                  </div>
                )}
                <label>
                  <input
                    type="checkbox"
                    checked={options.prefs.mute}
                    onChange={() =>
                      options.changePrefs({
                        ...options.prefs,
                        mute: !options.prefs.mute,
                      })
                    }
                  />{" "}
                  Mute all audio
                </label>
                <AudioPanel
                  prefs={options.prefs}
                  change={options.changePrefs}
                />
                <button className="primary" onClick={() => P(false)}>
                  Resume
                </button>
              </>
            )}
            {h?.finished && !fatal && (
              <button
                className="primary"
                onClick={() => {
                  const input = getInput();
                  input.rematch = true;
                  P(false);
                  setLeader([]);
                  Y("Copy invite link");
                  H(undefined);
                  setMatchKey((k) => k + 1);
                }}
              >
                Play Again
              </button>
            )}
            <button type="button" onClick={exit}>
              Back to menu
            </button>
          </article>
        </div>
      )}
      {blocked && (
        <div
          className="veil rotateGate"
          role="dialog"
          aria-modal="true"
          aria-label="Rotate device to landscape"
        >
          <div className="rotateCard">
            <div className="rotatePhone" aria-hidden="true">
              <Smartphone />
              <RotateCw />
            </div>
            <h2>Rotate to landscape</h2>
            <p>
              Nagpur Patang League is played in landscape so the walk stick,
              camera drag and CUT button all fit without overlap. Turn your
              phone sideways to enter the rooftops.
            </p>
            <button
              type="button"
              className="primary"
              onClick={requestLandscape}
            >
              <RotateCw size={16} /> Lock landscape
            </button>
            {prefersIOS() ? (
              <small>
                On iPhone and iPad Safari, orientation lock is not available to
                web apps — rotate your device manually (lock portrait
                orientation is off) and this screen clears automatically.
              </small>
            ) : (
              <small>
                If auto-rotate is blocked, swipe down and turn on auto-rotate,
                or tap Lock landscape above.
              </small>
            )}
            <button type="button" onClick={exit}>
              Back to menu
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
