"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

const EMPTY_FORM = {
  id: "",
  name: "",
  lat: "21.1458",
  lng: "79.0882",
  envType: "residential",
  landmarkLabel: "",
  metro: "",
  zone: "Nagpur",
  playable: true,
};

const S = {
  page: {
    minHeight: "100vh",
    background: "#0b1830",
    color: "#fff",
    padding: "28px 20px",
    fontFamily: "Nunito Sans, sans-serif",
  },
  wrap: { maxWidth: 1100, margin: "0 auto" },
  btn: {
    padding: "8px 14px",
    borderRadius: 10,
    background: "#1b3b68",
    border: "1px solid #8bb2e1",
    color: "#fff",
    cursor: "pointer",
    fontWeight: 700,
  },
  card: {
    background: "#112445",
    borderRadius: 14,
    padding: 16,
    border: "1px solid #355480",
  },
  input: {
    width: "100%",
    boxSizing: "border-box",
    padding: "9px 11px",
    borderRadius: 9,
    border: "1px solid #4d74a8",
    background: "#0a1a33",
    color: "#fff",
    fontSize: 14,
  },
  label: { display: "grid", gap: 4, fontSize: 12, color: "#a9c9ea", fontWeight: 700 },
};

export default function AdminDashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [adminKey, setAdminKey] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [formMsg, setFormMsg] = useState({ kind: "", text: "" });
  const [saving, setSaving] = useState(false);

  const request = useCallback(
    async (opts = {}) => {
      const headers = { ...(opts.headers || {}) };
      if (adminKey) headers["x-admin-key"] = adminKey;
      const r = await fetch("/api/admin", { ...opts, headers });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) {
        const err = new Error(json.error || `HTTP ${r.status}`);
        err.code = json.code || "";
        throw err;
      }
      return json;
    },
    [adminKey],
  );

  const load = useCallback(
    async (keyOverride) => {
      setLoading(true);
      setError("");
      try {
        const headers = {};
        const key = typeof keyOverride === "string" ? keyOverride : adminKey;
        if (key) headers["x-admin-key"] = key;
        const r = await fetch("/api/admin", { headers });
        const json = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(json.error || `HTTP ${r.status}`);
        setData(json);
      } catch (e) {
        setData(null);
        setError(e.message || "Access denied");
      } finally {
        setLoading(false);
      }
    },
    [adminKey],
  );

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      let saved = "";
      try {
        saved = window.sessionStorage.getItem("npl_admin_key") || "";
      } catch {
        saved = "";
      }
      if (saved) {
        setAdminKey(saved);
        load(saved);
      }
    });
    return () => {
      active = false;
    };
  }, [load]);

  async function signIn(e) {
    e.preventDefault();
    const key = adminKey.trim();
    if (!key) {
      setError("Enter the LOCATION_ADMIN_KEY configured on the server.");
      return;
    }
    try {
      window.sessionStorage.setItem("npl_admin_key", key);
    } catch {
      // sessionStorage can be unavailable in hardened browsers
    }
    await load(key);
  }

  function editLocation(loc) {
    setForm({
      id: loc.id,
      name: loc.name,
      lat: String(loc.lat),
      lng: String(loc.lng),
      envType: loc.envType,
      landmarkLabel: loc.landmarkLabel || loc.name,
      metro: loc.metro || "",
      zone: loc.zone || "Nagpur",
      playable: loc.playable !== false,
    });
    setFormMsg({ kind: "info", text: `Editing "${loc.name}". Save to update it.` });
  }

  async function saveLocation(e) {
    e.preventDefault();
    setSaving(true);
    setFormMsg({ kind: "", text: "" });
    try {
      const payload = {
        action: "location_save",
        location: {
          id: form.id.trim() || undefined,
          name: form.name,
          lat: Number(form.lat),
          lng: Number(form.lng),
          envType: form.envType,
          landmarkLabel: form.landmarkLabel || form.name,
          metro: form.metro,
          zone: form.zone,
          playable: form.playable,
        },
      };
      const json = await request({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      setData((prev) => (prev ? { ...prev, locations: json.locations } : prev));
      setFormMsg({
        kind: "ok",
        text: `Saved "${json.saved.name}" (${json.saved.id}). It is live in the location picker and 3D world${
          json.saved.playable ? "" : " once re-enabled"
        }.`,
      });
      setForm((f) => ({ ...f, id: json.saved.id }));
    } catch (err) {
      setFormMsg({ kind: "err", text: err.message || "Could not save location." });
    } finally {
      setSaving(false);
    }
  }

  async function deleteLocation(loc) {
    if (!window.confirm(`Delete custom location "${loc.name}"? This cannot be undone.`)) return;
    setSaving(true);
    setFormMsg({ kind: "", text: "" });
    try {
      const json = await request({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "location_delete", targetId: loc.id }),
      });
      setData((prev) => (prev ? { ...prev, locations: json.locations } : prev));
      setFormMsg({ kind: "ok", text: `Deleted "${loc.name}".` });
      if (form.id === loc.id) setForm(EMPTY_FORM);
    } catch (err) {
      setFormMsg({ kind: "err", text: err.message || "Could not delete location." });
    } finally {
      setSaving(false);
    }
  }

  const locations = data?.locations;

  return (
    <div style={S.page}>
      <div style={S.wrap}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12,
            marginBottom: 20,
          }}
        >
          <div>
            <h1 style={{ margin: 0, color: "#ffda46", fontFamily: "Anton, sans-serif", letterSpacing: 1 }}>
              NAGPUR PATANG LEAGUE — OWNER ADMIN
            </h1>
            <small style={{ color: "#9ec5f0" }}>
              Guest-first game • Admin access via server-held key or allowlisted session
            </small>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button type="button" onClick={() => load()} style={S.btn}>
              Refresh
            </button>
            <Link
              href="/"
              style={{
                padding: "8px 14px",
                borderRadius: 10,
                background: "#ffca26",
                color: "#102348",
                fontWeight: 800,
                textDecoration: "none",
              }}
            >
              Back to Game
            </Link>
          </div>
        </div>

        {!data && (
          <form
            onSubmit={signIn}
            style={{
              ...S.card,
              display: "grid",
              gap: 10,
              maxWidth: 560,
              marginBottom: 20,
            }}
          >
            <strong style={{ color: "#a2eaff" }}>Administrator verification</strong>
            <span style={{ fontSize: 13, color: "#cfe3f7" }}>
              Enter the <code>LOCATION_ADMIN_KEY</code> value configured in the server
              environment. It is sent only as a request header and kept in this tab&apos;s
              sessionStorage. If no key is configured, only an allowlisted admin session can
              access this page.
            </span>
            <input
              type="password"
              autoComplete="off"
              placeholder="Admin key"
              value={adminKey}
              onChange={(e) => setAdminKey(e.target.value)}
              style={S.input}
            />
            <button type="submit" style={{ ...S.btn, background: "#ffca26", color: "#102348" }}>
              {loading ? "Verifying…" : "Unlock admin"}
            </button>
          </form>
        )}

        {loading && !data && <p>Verifying administrator access…</p>}
        {error && !data && (
          <div
            style={{
              padding: 20,
              borderRadius: 14,
              background: "#2a1622",
              border: "1px solid #ff6b6b",
              maxWidth: 560,
              marginBottom: 20,
            }}
          >
            <h2 style={{ marginTop: 0, color: "#ff9b9b", fontSize: 18 }}>
              Administrator access required
            </h2>
            <p style={{ margin: "0 0 8px" }}>{error}</p>
            <p style={{ fontSize: 13, color: "#d6e4f5", margin: 0 }}>
              Set a strong <code>LOCATION_ADMIN_KEY</code> (at least 12 characters) in the
              server environment, or sign in with an email listed in <code>ADMIN_EMAILS</code>.
            </p>
          </div>
        )}

        {data && (
          <>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                gap: 12,
                marginBottom: 24,
              }}
            >
              {[
                ["Guest Pilots", data.totalPilots],
                ["Online Players", data.onlineCount],
                ["Active Rooms", data.activeRoomCount],
                ["Recorded Matches", data.recentMatches],
                ["Playable Locations", locations?.playableCount ?? "—"],
                ["Open Reports", data.reports.filter((r) => r.status === "open").length],
              ].map(([label, val]) => (
                <div
                  key={label}
                  style={{
                    background: "#14294d",
                    border: "1px solid #486b9c",
                    borderRadius: 14,
                    padding: 14,
                  }}
                >
                  <div style={{ fontSize: 12, color: "#a2eaff" }}>{label}</div>
                  <div style={{ fontSize: 28, fontWeight: 800, color: "#ffda46" }}>{val}</div>
                </div>
              ))}
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
                gap: 18,
              }}
            >
              <section style={S.card}>
                <h2 style={{ marginTop: 0, color: "#a2eaff", fontSize: 20 }}>
                  Location Management
                </h2>
                <p style={{ fontSize: 13, color: "#cfe3f7", marginTop: 0 }}>
                  Add or edit a Nagpur-area location. Saving writes to PostgreSQL; every
                  playable entry validated by the registry appears automatically in the location
                  picker and renders with the chosen environment builder.
                </p>
                {locations?.error && (
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      background: "#3a1a22",
                      border: "1px solid #ff7d7d",
                      marginBottom: 10,
                      fontSize: 13,
                    }}
                  >
                    {locations.error} Nothing will be saved until the database is reachable.
                  </div>
                )}

                <form onSubmit={saveLocation} style={{ display: "grid", gap: 10 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <label style={S.label}>
                      Name
                      <input
                        style={S.input}
                        required
                        minLength={2}
                        maxLength={48}
                        placeholder="e.g. Wardha Road"
                        value={form.name}
                        onChange={(e) => setForm({ ...form, name: e.target.value })}
                      />
                    </label>
                    <label style={S.label}>
                      Id (slug, optional)
                      <input
                        style={S.input}
                        maxLength={40}
                        placeholder="wardha-road"
                        value={form.id}
                        onChange={(e) => setForm({ ...form, id: e.target.value })}
                      />
                    </label>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1.4fr", gap: 10 }}>
                    <label style={S.label}>
                      Latitude
                      <input
                        style={S.input}
                        required
                        inputMode="decimal"
                        value={form.lat}
                        onChange={(e) => setForm({ ...form, lat: e.target.value })}
                      />
                    </label>
                    <label style={S.label}>
                      Longitude
                      <input
                        style={S.input}
                        required
                        inputMode="decimal"
                        value={form.lng}
                        onChange={(e) => setForm({ ...form, lng: e.target.value })}
                      />
                    </label>
                    <label style={S.label}>
                      Environment
                      <select
                        style={S.input}
                        value={form.envType}
                        onChange={(e) => setForm({ ...form, envType: e.target.value })}
                      >
                        {(locations?.envTypes || []).map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.label} ({t.id})
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr 0.8fr", gap: 10 }}>
                    <label style={S.label}>
                      Landmark label
                      <input
                        style={S.input}
                        maxLength={60}
                        placeholder="Landmark shown in HUD"
                        value={form.landmarkLabel}
                        onChange={(e) => setForm({ ...form, landmarkLabel: e.target.value })}
                      />
                    </label>
                    <label style={S.label}>
                      Nearest metro (optional)
                      <input
                        style={S.input}
                        maxLength={40}
                        placeholder="e.g. Ajni Square"
                        value={form.metro}
                        onChange={(e) => setForm({ ...form, metro: e.target.value })}
                      />
                    </label>
                    <label style={S.label}>
                      Zone
                      <input
                        style={S.input}
                        maxLength={24}
                        value={form.zone}
                        onChange={(e) => setForm({ ...form, zone: e.target.value })}
                      />
                    </label>
                  </div>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={form.playable}
                      onChange={(e) => setForm({ ...form, playable: e.target.checked })}
                    />
                    Playable (visible in the game)
                  </label>
                  {formMsg.text && (
                    <div
                      style={{
                        padding: "9px 12px",
                        borderRadius: 10,
                        fontSize: 13,
                        background:
                          formMsg.kind === "err"
                            ? "#3a1a22"
                            : formMsg.kind === "ok"
                              ? "#123a2a"
                              : "#173458",
                        border: `1px solid ${
                          formMsg.kind === "err"
                            ? "#ff7d7d"
                            : formMsg.kind === "ok"
                              ? "#5fe09a"
                              : "#6ba9e6"
                        }`,
                      }}
                    >
                      {formMsg.text}
                    </div>
                  )}
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      type="submit"
                      disabled={saving}
                      style={{ ...S.btn, background: "#ffca26", color: "#102348" }}
                    >
                      {saving ? "Saving…" : form.id ? "Save changes" : "Add location"}
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        setForm(EMPTY_FORM);
                        setFormMsg({ kind: "", text: "" });
                      }}
                      style={S.btn}
                    >
                      New blank form
                    </button>
                  </div>
                </form>

                <h3 style={{ color: "#a2eaff", margin: "18px 0 6px", fontSize: 15 }}>
                  Custom locations ({locations?.custom?.length || 0})
                </h3>
                {!locations?.custom?.length && (
                  <p style={{ fontSize: 13, color: "#9ec5f0" }}>
                    No custom locations yet — {locations?.builtins?.length || 0} built-in Nagpur
                    localities are active.
                  </p>
                )}
                {(locations?.custom || []).map((loc) => (
                  <div
                    key={loc.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 8,
                      alignItems: "center",
                      padding: "8px 0",
                      borderBottom: "1px solid #ffffff1a",
                      fontSize: 13,
                    }}
                  >
                    <span style={{ minWidth: 0 }}>
                      <strong>{loc.name}</strong>{" "}
                      <small style={{ color: "#9ec5f0" }}>
                        {loc.id} • {loc.envType} • {loc.lat}, {loc.lng}
                      </small>
                      <br />
                      <small style={{ color: loc.playable ? "#8de8b4" : "#ffb0a8" }}>
                        {loc.playable ? "Playable" : "Disabled (hidden from game)"}
                      </small>
                    </span>
                    <span style={{ display: "flex", gap: 6, flex: "none" }}>
                      <button type="button" onClick={() => editLocation(loc)} style={S.btn}>
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteLocation(loc)}
                        style={{ ...S.btn, background: "#5a2230" }}
                      >
                        Delete
                      </button>
                    </span>
                  </div>
                ))}
              </section>

              <section style={S.card}>
                <h2 style={{ marginTop: 0, color: "#a2eaff", fontSize: 20 }}>
                  Top Guest Pilots
                </h2>
                {!data.topPilots?.length && <p>No guest pilots yet.</p>}
                {(data.topPilots || []).map((p, i) => (
                  <div
                    key={p.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 8,
                      padding: "6px 0",
                      borderBottom: "1px solid #ffffff1a",
                      fontSize: 13,
                    }}
                  >
                    <span>
                      #{i + 1} {p.displayName}
                    </span>
                    <strong>
                      {p.points} pts • {p.coins} coins
                    </strong>
                  </div>
                ))}

                <h2 style={{ marginTop: 22, color: "#a2eaff", fontSize: 20 }}>
                  Live Online Players
                </h2>
                {!data.onlinePlayers.length && (
                  <p style={{ fontSize: 13, color: "#9ec5f0" }}>
                    No players active in the last 8 seconds.
                  </p>
                )}
                {data.onlinePlayers.map((p) => (
                  <div
                    key={p.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      padding: "6px 0",
                      borderBottom: "1px solid #ffffff1a",
                      fontSize: 13,
                    }}
                  >
                    <span>
                      {p.name} ({p.room})
                    </span>
                    <strong>{p.score} pts</strong>
                  </div>
                ))}
              </section>

              <section style={S.card}>
                <h2 style={{ marginTop: 0, color: "#a2eaff", fontSize: 20 }}>
                  Moderation Reports Queue
                </h2>
                {!data.reports.length && <p>No reports submitted yet.</p>}
                {data.reports.map((r) => (
                  <div
                    key={r.id}
                    style={{ padding: "8px 0", borderBottom: "1px solid #ffffff1a", fontSize: 13 }}
                  >
                    <div>
                      <strong>
                        [{String(r.status || "").toUpperCase()}] {r.category}
                      </strong>{" "}
                      • target: {r.targetLabel}
                    </div>
                    <div style={{ color: "#d4e3f5" }}>{r.details}</div>
                    {r.status === "open" && (
                      <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              setData(
                                await request({
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ action: "resolve_report", targetId: r.id }),
                                }),
                              );
                            } catch (err) {
                              setError(err.message || "Action failed");
                            }
                          }}
                          style={{ ...S.btn, background: "#1f6f50" }}
                        >
                          Resolve
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              setData(
                                await request({
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ action: "dismiss_report", targetId: r.id }),
                                }),
                              );
                            } catch (err) {
                              setError(err.message || "Action failed");
                            }
                          }}
                          style={{ ...S.btn, background: "#5a4630" }}
                        >
                          Dismiss
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </section>

              <section style={S.card}>
                <h2 style={{ marginTop: 0, color: "#a2eaff", fontSize: 20 }}>
                  Admin Audit Log
                </h2>
                <p style={{ fontSize: 12, color: "#9ec5f0", marginTop: 0 }}>
                  Audit entries are kept in process memory and reset on server restart.
                </p>
                {!data.auditLogs.length && <p>No admin actions recorded yet.</p>}
                {data.auditLogs.map((a) => (
                  <div
                    key={a.id}
                    style={{ padding: "6px 0", borderBottom: "1px solid #ffffff1a", fontSize: 12 }}
                  >
                    <strong>{a.action}</strong> on <code>{a.targetId}</code> by {a.adminEmail}
                    {a.note && <div style={{ color: "#ffd54f" }}>{a.note}</div>}
                  </div>
                ))}
              </section>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
