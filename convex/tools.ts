import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import { assertOwnerOrAdmin, requireAdmin, requireAuth } from "./lib/rbac";
import { toolCategoryValidator } from "./schema";

/**
 * PUBLIC endpoint for `/` landing page.
 * Strictly returns ONLY tool name and category — no owner, location, or description.
 */
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db.query("tools").order("desc").take(100);
    return tools.map((tool) => ({
      _id: tool._id,
      name: tool.name,
      category: tool.category,
    }));
  },
});

/**
 * Authenticated catalog for `/tools`.
 */
export const listCatalog = query({
  args: {
    category: v.optional(toolCategoryValidator),
    search: v.optional(v.string()),
    onlyAvailable: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx);

    let tools = args.category
      ? await ctx.db
          .query("tools")
          .withIndex("by_category", (q) => q.eq("category", args.category!))
          .order("desc")
          .collect()
      : await ctx.db.query("tools").order("desc").collect();

    if (args.onlyAvailable) {
      tools = tools.filter((t) => t.isAvailable);
    }

    const q = (args.search ?? "").trim().toLowerCase();
    if (q) {
      tools = tools.filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          t.location.toLowerCase().includes(q)
      );
    }

    const ownerIds = [...new Set(tools.map((t) => t.ownerId))];
    const owners = await Promise.all(ownerIds.map((id) => ctx.db.get(id)));
    const trustedMap = new Map(
      owners
        .filter((o): o is NonNullable<typeof o> => o !== null)
        .map((o) => [o._id, Boolean(o.isTrustedLender)])
    );

    return tools.map((t) => ({
      ...t,
      ownerIsTrustedLender: trustedMap.get(t.ownerId) ?? false,
    }));
  },
});

/**
 * Admin-only view of all tool listings for moderation.
 */
export const listAll = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const tools = await ctx.db.query("tools").order("desc").collect();
    const ownerIds = [...new Set(tools.map((t) => t.ownerId))];
    const owners = await Promise.all(ownerIds.map((id) => ctx.db.get(id)));
    const trustedMap = new Map(
      owners
        .filter((o): o is NonNullable<typeof o> => o !== null)
        .map((o) => [o._id, Boolean(o.isTrustedLender)])
    );

    return tools.map((t) => ({
      ...t,
      ownerIsTrustedLender: trustedMap.get(t.ownerId) ?? false,
    }));
  },
});

/**
 * Tools owned by the signed-in user (`/my-listings`).
 */
export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireAuth(ctx);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .order("desc")
      .collect();

    return tools.map((t) => ({
      ...t,
      ownerIsTrustedLender: Boolean(user.isTrustedLender),
    }));
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    category: toolCategoryValidator,
    description: v.string(),
    condition: v.union(v.literal("new"), v.literal("good"), v.literal("fair")),
    location: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireAuth(ctx);
    const name = args.name.trim();
    const location = args.location.trim();
    if (name.length < 2) {
      throw new ConvexError({
        code: "VALIDATION_ERROR",
        message: "Tool name must be at least 2 characters",
      });
    }
    if (!location) {
      throw new ConvexError({
        code: "VALIDATION_ERROR",
        message: "Pickup location is required",
      });
    }

    const now = Date.now();
    const toolId = await ctx.db.insert("tools", {
      ownerId: user._id,
      ownerClerkId: user.clerkId,
      ownerName: user.name,
      name,
      category: args.category,
      description: args.description.trim(),
      condition: args.condition,
      location,
      isAvailable: true,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.insert("auditLogs", {
      actorId: user._id,
      actorRole: user.role,
      action: "tool.created",
      targetType: "tool",
      targetId: toolId,
      details: JSON.stringify({ name, category: args.category }),
      createdAt: now,
    });

    const eventId = `tool.created:${toolId}:${now}`;
    const payload = JSON.stringify({
      eventId,
      eventType: "tool.created",
      toolId,
      name,
      category: args.category,
      ownerId: user._id,
      ownerName: user.name,
      occurredAt: new Date(now).toISOString(),
    });

    const targetUrl =
      process.env.N8N_WEBHOOK_URL ||
      process.env.NOTIFICATION_MOCK_URL ||
      "http://localhost:3000/api/mock-logger";

    const webhookEventId = await ctx.db.insert("webhookEvents", {
      eventId,
      eventType: "tool.created",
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
      eventType: "tool.created",
      payload,
      targetUrl,
    });

    return toolId;
  },
});

export const update = mutation({
  args: {
    toolId: v.id("tools"),
    name: v.optional(v.string()),
    category: v.optional(toolCategoryValidator),
    description: v.optional(v.string()),
    condition: v.optional(
      v.union(v.literal("new"), v.literal("good"), v.literal("fair"))
    ),
    location: v.optional(v.string()),
    isAvailable: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const user = await requireAuth(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Tool not found" });
    }
    assertOwnerOrAdmin(user, tool.ownerId, "tool");

    const now = Date.now();
    await ctx.db.patch(args.toolId, {
      ...(args.name !== undefined ? { name: args.name.trim() } : {}),
      ...(args.category !== undefined ? { category: args.category } : {}),
      ...(args.description !== undefined
        ? { description: args.description.trim() }
        : {}),
      ...(args.condition !== undefined ? { condition: args.condition } : {}),
      ...(args.location !== undefined
        ? { location: args.location.trim() }
        : {}),
      ...(args.isAvailable !== undefined
        ? { isAvailable: args.isAvailable }
        : {}),
      updatedAt: now,
    });

    await ctx.db.insert("auditLogs", {
      actorId: user._id,
      actorRole: user.role,
      action: "tool.updated",
      targetType: "tool",
      targetId: args.toolId,
      details: JSON.stringify({ isAvailable: args.isAvailable }),
      createdAt: now,
    });

    return await ctx.db.get(args.toolId);
  },
});

export const remove = mutation({
  args: {
    toolId: v.id("tools"),
  },
  handler: async (ctx, args) => {
    const user = await requireAuth(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Tool not found" });
    }
    assertOwnerOrAdmin(user, tool.ownerId, "tool");

    await ctx.db.delete(args.toolId);
    await ctx.db.insert("auditLogs", {
      actorId: user._id,
      actorRole: user.role,
      action: "tool.deleted",
      targetType: "tool",
      targetId: args.toolId,
      details: JSON.stringify({ name: tool.name }),
      createdAt: Date.now(),
    });
  },
});
