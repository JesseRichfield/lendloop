import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import {
  internalAction,
  internalMutation,
  mutation,
  query,
} from "./_generated/server";
import { signWebhookPayload } from "./lib/hmac";
import { requireAdmin } from "./lib/rbac";
import { requestStatusValidator } from "./schema";

export const listEvents = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return await ctx.db.query("webhookEvents").order("desc").take(100);
  },
});

export const listAuditLogs = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return await ctx.db.query("auditLogs").order("desc").take(100);
  },
});

export const retryOutbound = mutation({
  args: { webhookEventId: v.id("webhookEvents") },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const event = await ctx.db.get(args.webhookEventId);
    if (!event) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Webhook event not found",
      });
    }
    if (event.direction !== "outbound") {
      throw new ConvexError({
        code: "INVALID_OPERATION",
        message: "Only outbound webhook events can be retried",
      });
    }

    const currentTargetUrl =
      process.env.N8N_WEBHOOK_URL ||
      process.env.NOTIFICATION_MOCK_URL ||
      event.targetUrl;

    await ctx.db.patch(args.webhookEventId, {
      status: "scheduled",
      targetUrl: currentTargetUrl,
      updatedAt: Date.now(),
    });

    await ctx.scheduler.runAfter(0, internal.webhooks.dispatchOutbound, {
      webhookEventId: event._id,
      eventId: event.eventId,
      eventType: event.eventType,
      payload: event.payload,
      targetUrl: currentTargetUrl,
    });
  },
});

export const recordOutboundAttempt = internalMutation({
  args: {
    webhookEventId: v.id("webhookEvents"),
    status: v.union(v.literal("sent"), v.literal("failed")),
    signature: v.optional(v.string()),
    httpStatus: v.optional(v.number()),
    lastError: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.webhookEventId);
    if (!existing) return;

    await ctx.db.patch(args.webhookEventId, {
      status: args.status,
      signature: args.signature,
      httpStatus: args.httpStatus,
      lastError: args.lastError,
      attempts: existing.attempts + 1,
      updatedAt: Date.now(),
    });
  },
});

/**
 * Scheduled outbound webhook dispatcher.
 * Signs the raw JSON body using HMAC-SHA256 (`X-LendLoop-Signature`).
 */
export const dispatchOutbound = internalAction({
  args: {
    webhookEventId: v.id("webhookEvents"),
    eventId: v.string(),
    eventType: v.string(),
    payload: v.string(),
    targetUrl: v.string(),
  },
  handler: async (ctx, args) => {
    const secret = process.env.WEBHOOK_SIGNING_SECRET ?? "";
    const timestamp = String(Math.floor(Date.now() / 1000));
    let signature: string | undefined;

    try {
      signature = secret
        ? await signWebhookPayload(secret, timestamp, args.payload)
        : undefined;

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "X-LendLoop-Event-Id": args.eventId,
        "X-LendLoop-Event-Type": args.eventType,
        "X-LendLoop-Timestamp": timestamp,
      };
      if (args.targetUrl.includes(".loca.lt")) {
        headers["bypass-tunnel-reminder"] = "true";
      }
      if (signature) {
        headers["X-LendLoop-Signature"] = signature;
      }

      const response = await fetch(args.targetUrl, {
        method: "POST",
        headers,
        body: args.payload,
      });

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        await ctx.runMutation(internal.webhooks.recordOutboundAttempt, {
          webhookEventId: args.webhookEventId,
          status: "failed",
          signature,
          httpStatus: response.status,
          lastError: text.slice(0, 500) || `HTTP ${response.status}`,
        });
        return;
      }

      await ctx.runMutation(internal.webhooks.recordOutboundAttempt, {
        webhookEventId: args.webhookEventId,
        status: "sent",
        signature,
        httpStatus: response.status,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await ctx.runMutation(internal.webhooks.recordOutboundAttempt, {
        webhookEventId: args.webhookEventId,
        status: "failed",
        signature,
        lastError: message.slice(0, 500),
      });
    }
  },
});

/**
 * Idempotent inbound write-back from n8n (called from `convex/http.ts`
 * AFTER HMAC-SHA256 verification succeeds).
 */
export const processInboundCallback = internalMutation({
  args: {
    idempotencyKey: v.string(),
    eventType: v.string(),
    rawBody: v.string(),
    signature: v.string(),
    requestId: v.optional(v.id("borrowRequests")),
    newStatus: v.optional(requestStatusValidator),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();

    // Check idempotency ledger first
    const prior = await ctx.db
      .query("processedIdempotencyKeys")
      .withIndex("by_key", (q) => q.eq("key", args.idempotencyKey))
      .unique();

    if (prior) {
      await ctx.db.insert("webhookEvents", {
        eventId: args.idempotencyKey,
        eventType: args.eventType,
        direction: "inbound",
        targetUrl: "/webhooks/n8n/callback",
        status: "duplicate",
        payload: args.rawBody,
        signature: args.signature,
        attempts: 1,
        httpStatus: 200,
        createdAt: now,
        updatedAt: now,
      });

      return { duplicate: true, priorProcessedAt: prior.processedAt };
    }

    let outcome = "logged";

    if (args.requestId) {
      const req = await ctx.db.get(args.requestId);
      if (req) {
        const actionLabel =
          args.note ||
          (args.eventType === "overdue_reminder_sent"
            ? "Reminder sent"
            : args.newStatus
              ? `Status updated to ${args.newStatus}`
              : args.eventType);

        await ctx.db.patch(args.requestId, {
          ...(args.newStatus ? { status: args.newStatus } : {}),
          lastAutomationAction: actionLabel,
          lastAutomationAt: now,
          updatedAt: now,
        });

        outcome = args.newStatus
          ? `request_updated:${args.newStatus}`
          : "automation_activity_logged";
      } else {
        outcome = "request_not_found";
      }
    }

    await ctx.db.insert("processedIdempotencyKeys", {
      key: args.idempotencyKey,
      source: "n8n_callback",
      result: outcome,
      processedAt: now,
    });

    await ctx.db.insert("webhookEvents", {
      eventId: args.idempotencyKey,
      eventType: args.eventType,
      direction: "inbound",
      targetUrl: "/webhooks/n8n/callback",
      status: "processed",
      payload: args.rawBody,
      signature: args.signature,
      attempts: 1,
      httpStatus: 200,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.insert("auditLogs", {
      actorRole: "system:n8n",
      action: `webhook.inbound.${args.eventType}`,
      targetType: "webhookEvent",
      targetId: args.idempotencyKey,
      details: JSON.stringify({ outcome, note: args.note ?? null }),
      createdAt: now,
    });

    return { duplicate: false, outcome };
  },
});
