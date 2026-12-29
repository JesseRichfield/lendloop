import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  getCurrentUser,
  isBootstrapAdminEmail,
  requireAdmin,
} from "./lib/rbac";
import { userRoleValidator } from "./schema";

export const me = query({
  args: {},
  handler: async (ctx) => {
    return await getCurrentUser(ctx);
  },
});

export const syncCurrentUser = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new ConvexError({
        code: "UNAUTHORIZED",
        message: "Sign in required",
      });
    }

    const email = (identity.email ?? "").trim().toLowerCase();
    const name =
      identity.name ??
      identity.nickname ??
      (email ? email.split("@")[0] : "Member");
    const now = Date.now();
    const shouldBootstrapAdmin = email ? isBootstrapAdminEmail(email) : false;

    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .unique();

    if (existing) {
      const nextRole = shouldBootstrapAdmin ? "admin" : existing.role;
      await ctx.db.patch(existing._id, {
        email: email || existing.email,
        name,
        role: nextRole,
        updatedAt: now,
      });
      return { ...existing, email: email || existing.email, name, role: nextRole };
    }

    const userId = await ctx.db.insert("users", {
      clerkId: identity.subject,
      email,
      name,
      role: shouldBootstrapAdmin ? "admin" : "user",
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.insert("auditLogs", {
      actorId: userId,
      actorRole: shouldBootstrapAdmin ? "admin" : "user",
      action: "user.created",
      targetType: "user",
      targetId: userId,
      details: JSON.stringify({ clerkId: identity.subject, email }),
      createdAt: now,
    });

    return await ctx.db.get(userId);
  },
});

export const listUsers = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return await ctx.db.query("users").order("desc").collect();
  },
});

export const setUserRole = mutation({
  args: {
    userId: v.id("users"),
    role: userRoleValidator,
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const target = await ctx.db.get(args.userId);
    if (!target) {
      throw new ConvexError({ code: "NOT_FOUND", message: "User not found" });
    }

    if (target._id === admin._id && args.role !== "admin") {
      throw new ConvexError({
        code: "INVALID_OPERATION",
        message: "Admins cannot demote themselves",
      });
    }

    const now = Date.now();
    await ctx.db.patch(args.userId, {
      role: args.role,
      updatedAt: now,
    });

    await ctx.db.insert("auditLogs", {
      actorId: admin._id,
      actorRole: admin.role,
      action: "user.role_updated",
      targetType: "user",
      targetId: args.userId,
      details: JSON.stringify({ from: target.role, to: args.role }),
      createdAt: now,
    });

    return await ctx.db.get(args.userId);
  },
});

export const setTrustedLender = mutation({
  args: {
    userId: v.id("users"),
    isTrustedLender: v.boolean(),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const target = await ctx.db.get(args.userId);
    if (!target) {
      throw new ConvexError({ code: "NOT_FOUND", message: "User not found" });
    }

    const now = Date.now();
    await ctx.db.patch(args.userId, {
      isTrustedLender: args.isTrustedLender,
      updatedAt: now,
    });

    await ctx.db.insert("auditLogs", {
      actorId: admin._id,
      actorRole: admin.role,
      action: "user.trusted_lender_updated",
      targetType: "user",
      targetId: args.userId,
      details: JSON.stringify({
        from: Boolean(target.isTrustedLender),
        to: args.isTrustedLender,
      }),
      createdAt: now,
    });

    return await ctx.db.get(args.userId);
  },
});
