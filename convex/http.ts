import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { verifyWebhookSignature } from "./lib/hmac";

const http = httpRouter();

http.route({
  path: "/health",
  method: "GET",
  handler: httpAction(async () => {
    return new Response(
      JSON.stringify({ ok: true, service: "lendloop-convex" }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    );
  }),
});

/**
 * HMAC-verified GET endpoint returning overdue approved loans (minimal fields only).
 * Sign `${timestamp}.` (empty body) with HMAC-SHA256 using WEBHOOK_SIGNING_SECRET.
 */
http.route({
  path: "/webhooks/n8n/overdue",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const signature = request.headers.get("x-lendloop-signature");
    const timestamp = request.headers.get("x-lendloop-timestamp");
    const secret = process.env.WEBHOOK_SIGNING_SECRET ?? "";

    const verification = await verifyWebhookSignature({
      secret,
      timestamp,
      signature,
      rawBody: "",
    });

    if (!verification.ok) {
      return new Response(
        JSON.stringify({ ok: false, error: verification.reason }),
        {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    const asOfDate = new Date().toISOString().slice(0, 10);
    const overdue = await ctx.runQuery(internal.requests.listOverdueMinimal, {
      asOfDate,
    });

    return new Response(
      JSON.stringify({
        ok: true,
        asOfDate,
        count: overdue.length,
        loans: overdue,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    );
  }),
});

http.route({
  path: "/webhooks/n8n/callback",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const rawBody = await request.text();
    const signature = request.headers.get("x-lendloop-signature");
    const timestamp = request.headers.get("x-lendloop-timestamp");
    const secret = process.env.WEBHOOK_SIGNING_SECRET ?? "";

    const verification = await verifyWebhookSignature({
      secret,
      timestamp,
      signature,
      rawBody,
    });

    if (!verification.ok) {
      return new Response(
        JSON.stringify({ ok: false, error: verification.reason }),
        {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    let parsed: {
      idempotencyKey?: string;
      eventId?: string;
      eventType?: string;
      requestId?: string;
      newStatus?: "pending" | "approved" | "declined" | "returned" | "cancelled";
      note?: string;
    };

    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return new Response(
        JSON.stringify({ ok: false, error: "Invalid JSON payload" }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    const idempotencyKey =
      parsed.idempotencyKey ??
      request.headers.get("x-lendloop-event-id") ??
      parsed.eventId;

    if (!idempotencyKey) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: "Missing idempotencyKey or X-LendLoop-Event-Id header",
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    const result = await ctx.runMutation(
      internal.webhooks.processInboundCallback,
      {
        idempotencyKey,
        eventType: parsed.eventType ?? "callback",
        rawBody,
        signature: signature!,
        requestId: parsed.requestId
          ? (parsed.requestId as Id<"borrowRequests">)
          : undefined,
        newStatus: parsed.newStatus,
        note: parsed.note,
      }
    );

    return new Response(JSON.stringify({ ok: true, ...result }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }),
});

export default http;
