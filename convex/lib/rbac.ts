import { ConvexError } from "convex/values";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";

export type UserRole = "user" | "admin";

type AuthCtx = QueryCtx | MutationCtx;

export async function getCurrentUser(
  ctx: AuthCtx
): Promise<Doc<"users"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;

  return await ctx.db
    .query("users")
    .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
    .unique();
}

export async function requireAuth(ctx: AuthCtx): Promise<Doc<"users">> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new ConvexError({ code: "UNAUTHORIZED", message: "Sign in required" });
  }

  const user = await ctx.db
    .query("users")
    .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
    .unique();

  if (!user) {
    throw new ConvexError({
      code: "USER_NOT_SYNCED",
      message: "User profile not synced yet. Call users.syncCurrentUser first.",
    });
  }

  return user;
}

export async function requireAdmin(ctx: AuthCtx): Promise<Doc<"users">> {
  const user = await requireAuth(ctx);
  if (user.role !== "admin") {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "Admin privileges required",
    });
  }
  return user;
}

export function assertOwnerOrAdmin(
  user: Doc<"users">,
  ownerId: Doc<"users">["_id"],
  resourceLabel = "resource"
): void {
  if (user.role !== "admin" && user._id !== ownerId) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: `Not authorized to modify this ${resourceLabel}`,
    });
  }
}

export function isBootstrapAdminEmail(email: string): boolean {
  const raw = process.env.ADMIN_EMAILS ?? "";
  if (!raw.trim()) return false;
  const normalized = email.trim().toLowerCase();
  return raw
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
    .includes(normalized);
}
