import { NextRequest, NextResponse } from "next/server";

interface LogEntry {
  receivedAt: string;
  eventId: string | null;
  eventType: string | null;
  timestamp: string | null;
  signature: string | null;
  body: unknown;
}

// In-memory ring buffer for local dev inspection only.
const recentLogs: LogEntry[] = [];
const MAX_LOGS = 50;

export async function POST(req: NextRequest) {
  let body: unknown = null;
  const raw = await req.text();
  try {
    body = JSON.parse(raw);
  } catch {
    body = { raw };
  }

  const entry: LogEntry = {
    receivedAt: new Date().toISOString(),
    eventId: req.headers.get("x-lendloop-event-id"),
    eventType: req.headers.get("x-lendloop-event-type"),
    timestamp: req.headers.get("x-lendloop-timestamp"),
    signature: req.headers.get("x-lendloop-signature"),
    body,
  };

  recentLogs.unshift(entry);
  if (recentLogs.length > MAX_LOGS) {
    recentLogs.length = MAX_LOGS;
  }

  console.log("[MOCK NOTIFICATION LOGGER]", JSON.stringify(entry, null, 2));

  return NextResponse.json({
    ok: true,
    logged: true,
    receivedAt: entry.receivedAt,
  });
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    count: recentLogs.length,
    logs: recentLogs,
  });
}
