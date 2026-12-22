import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { moderateText } from "../../catalog";

export const dynamic = "force-dynamic";

const ALLOWED_CATEGORIES = new Set([
  "offensive_name",
  "abusive_kite",
  "harassment",
  "cheating",
  "impersonation",
  "unsafe_behaviour",
  "other",
]);

const modStore =
  globalThis.__nplModerationStore ??
  (globalThis.__nplModerationStore = {
    reports: [],
    auditLogs: [],
    bannedUserIds: new Map(),
  });

export async function POST(req) {
  if (!req.headers.get("content-type")?.includes("application/json")) {
    return new Response(null, { status: 415 });
  }
  const body = await req.json().catch(() => ({}));
  const category = ALLOWED_CATEGORIES.has(body.category) ? body.category : "other";
  const rawDetails = String(body.details ?? "").trim().slice(0, 300);
  if (rawDetails.length < 4) {
    return NextResponse.json(
      { error: "Please provide at least 4 characters describing the issue." },
      { status: 400 },
    );
  }
  const mod = moderateText(rawDetails, 300);
  const report = {
    id: randomUUID(),
    category,
    targetLabel: String(body.targetLabel ?? "").trim().slice(0, 48) || "unknown",
    details: mod.ok ? mod.text : "[redacted-pii]",
    status: "open",
    resolutionNote: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  modStore.reports.unshift(report);
  if (modStore.reports.length > 500) modStore.reports.pop();

  return NextResponse.json({ ok: true, id: report.id, status: report.status }, { status: 201 });
}
