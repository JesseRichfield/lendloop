import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { internalQuery, mutation, query } from "./_generated/server";
import { requireAdmin, requireAuth } from "./lib/rbac";
import { requestStatusValidator } from "./schema";

export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireAuth(ctx);
    return await ctx.db
      .query("borrowRequests")
      .withIndex("by_requester", (q) => q.eq("requesterId", user._id))
      .order("desc")
      .collect();
  },
});

export const listIncoming = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireAuth(ctx);
    return await ctx.db
      .query("borrowRequests")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .order("desc")
      .collect();
  },
});

export const listAll = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return await ctx.db.query("borrowRequests").order("desc").collect();
  },
});

/**
 * Internal query for the HMAC-verified GET /webhooks/n8n/overdue endpoint.
 * Strictly returns minimal fields only (no PII, emails, locations, or messages).
 */
export const listOverdueMinimal = internalQuery({
  args: {
    asOfDate: v.string(),
  },
  handler: async (ctx, args) => {
    const approved = await ctx.db
      .query("borrowRequests")
      .withIndex("by_status", (q) => q.eq("status", "approved"))
      .collect();

    return approved
      .filter((req) => req.endDate < args.asOfDate)
      .map((req) => ({
        requestId: req._id,
        toolName: req.toolName,
        endDate: req.endDate,
        status: req.status,
      }));
  },
});

export const create = mutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
    message: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireAuth(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Tool not found" });
    }
    if (!tool.isAvailable) {
      throw new ConvexError({
        code: "UNAVAILABLE",
        message: "This tool is currently unavailable",
      });
    }
    if (tool.ownerId === user._id) {
      throw new ConvexError({
        code: "INVALID_OPERATION",
        message: "You cannot request your own tool",
      });
    }
    if (!args.startDate || !args.endDate || args.endDate < args.startDate) {
      throw new ConvexError({
        code: "VALIDATION_ERROR",
        message: "Please provide a valid date range",
      });
    }

    const now = Date.now();
    const requestId = await ctx.db.insert("borrowRequests", {
      toolId: tool._id,
      toolName: tool.name,
      requesterId: user._id,
      requesterClerkId: user.clerkId,
      requesterName: user.name,
      ownerId: tool.ownerId,
      ownerClerkId: tool.ownerClerkId,
      ownerName: tool.ownerName,
      startDate: args.startDate,
      endDate: args.endDate,
      message: args.message.trim(),
      status: "pending",
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.insert("auditLogs", {
      actorId: user._id,
      actorRole: user.role,
      action: "request.created",
      targetType: "borrowRequest",
      targetId: requestId,
      details: JSON.stringify({ toolId: tool._id, toolName: tool.name }),
      createdAt: now,
    });

    const eventId = `request.created:${requestId}:${now}`;
    const payload = JSON.stringify({
      eventId,
      eventType: "request.created",
      requestId,
      toolId: tool._id,
      toolName: tool.name,
      requesterName: user.name,
      ownerName: tool.ownerName,
      startDate: args.startDate,
      endDate: args.endDate,
      status: "pending",
      occurredAt: new Date(now).toISOString(),
    });

    const targetUrl =
      process.env.N8N_WEBHOOK_URL ||
      process.env.NOTIFICATION_MOCK_URL ||
      "http://localhost:3000/api/mock-logger";

    const webhookEventId = await ctx.db.insert("webhookEvents", {
      eventId,
      eventType: "request.created",
      direction: "outbound",
      targetUrl,
      status: "scheduled",
      payload,
      attempts: 0,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.webhooks.dispatchOutbound, {
      webhookEventId,
      eventId,
      eventType: "request.created",
      payload,
      targetUrl,
    });

    return requestId;
  },
});

export const updateStatus = mutation({
  args: {
    requestId: v.id("borrowRequests"),
    status: requestStatusValidator,
  },
  handler: async (ctx, args) => {
    const user = await requireAuth(ctx);
    const req = await ctx.db.get(args.requestId);
    if (!req) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Borrow request not found",
      });
    }

    const isOwner = req.ownerId === user._id;
    const isRequester = req.requesterId === user._id;
    const isAdmin = user.role === "admin";

    if (args.status === "cancelled") {
      if (!isRequester && !isAdmin) {
        throw new ConvexError({
          code: "FORBIDDEN",
          message: "Only the requester or an admin can cancel a request",
        });
      }
      if (req.status !== "pending") {
        throw new ConvexError({
          code: "INVALID_TRANSITION",
          message: "Only pending requests can be cancelled",
        });
      }
    } else if (args.status === "approved" || args.status === "declined") {
      if (!isOwner && !isAdmin) {
        throw new ConvexError({
          code: "FORBIDDEN",
          message: "Only the tool owner or an admin can approve or decline",
        });
      }
      if (req.status !== "pending") {
        throw new ConvexError({
          code: "INVALID_TRANSITION",
          message: "Only pending requests can be approved or declined",
        });
      }
    } else if (args.status === "returned") {
      if (!isOwner && !isAdmin) {
        throw new ConvexError({
          code: "FORBIDDEN",
          message: "Only the tool owner or an admin can mark as returned",
        });
      }
      if (req.status !== "approved") {
        throw new ConvexError({
          code: "INVALID_TRANSITION",
          message: "Only approved requests can be marked returned",
        });
      }
    } else {
      throw new ConvexError({
        code: "INVALID_TRANSITION",
        message: "Cannot transition request back to pending",
      });
    }

    const now = Date.now();
    await ctx.db.patch(args.requestId, {
      status: args.status,
      updatedAt: now,
    });

    // Sync tool availability on approve/return
    if (args.status === "approved") {
      await ctx.db.patch(req.toolId, { isAvailable: false, updatedAt: now });
    } else if (args.status === "returned") {
      await ctx.db.patch(req.toolId, { isAvailable: true, updatedAt: now });
    }

    await ctx.db.insert("auditLogs", {
      actorId: user._id,
      actorRole: user.role,
      action: "request.status_changed",
      targetType: "borrowRequest",
      targetId: args.requestId,
      details: JSON.stringify({ from: req.status, to: args.status }),
      createdAt: now,
    });

    const eventId = `request.status_changed:${args.requestId}:${args.status}:${now}`;
    const payload = JSON.stringify({
      eventId,
      eventType: "request.status_changed",
      requestId: args.requestId,
      toolName: req.toolName,
      fromStatus: req.status,
      toStatus: args.status,
      actorRole: user.role,
      occurredAt: new Date(now).toISOString(),
    });

    const targetUrl =
      process.env.N8N_WEBHOOK_URL ||
      process.env.NOTIFICATION_MOCK_URL ||
      "http://localhost:3000/api/mock-logger";

    const webhookEventId = await ctx.db.insert("webhookEvents", {
      eventId,
      eventType: "request.status_changed",
      direction: "outbound",
      targetUrl,
      status: "scheduled",
      payload,
      attempts: 0,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.webhooks.dispatchOutbound, {
      webhookEventId,
      eventId,
      eventType: "request.status_changed",
      payload,
      targetUrl,
    });

    return await ctx.db.get(args.requestId);
  },
});
