import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const userRoleValidator = v.union(v.literal("user"), v.literal("admin"));

export const requestStatusValidator = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("returned"),
  v.literal("cancelled")
);

export const toolCategoryValidator = v.union(
  v.literal("Power Tools"),
  v.literal("Hand Tools"),
  v.literal("Garden"),
  v.literal("Ladders"),
  v.literal("Measurement"),
  v.literal("Automotive"),
  v.literal("Other")
);

export default defineSchema({
  users: defineTable({
    clerkId: v.string(),
    email: v.string(),
    name: v.string(),
    role: userRoleValidator,
    isTrustedLender: v.optional(v.boolean()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_clerkId", ["clerkId"])
    .index("by_email", ["email"]),

  tools: defineTable({
    ownerId: v.id("users"),
    ownerClerkId: v.string(),
    ownerName: v.string(),
    name: v.string(),
    category: toolCategoryValidator,
    description: v.string(),
    condition: v.union(
      v.literal("new"),
      v.literal("good"),
      v.literal("fair")
    ),
    location: v.string(),
    isAvailable: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_owner", ["ownerId"])
    .index("by_category", ["category"])
    .index("by_available", ["isAvailable"]),

  borrowRequests: defineTable({
    toolId: v.id("tools"),
    toolName: v.string(),
    requesterId: v.id("users"),
    requesterClerkId: v.string(),
    requesterName: v.string(),
    ownerId: v.id("users"),
    ownerClerkId: v.string(),
    ownerName: v.string(),
    startDate: v.string(),
    endDate: v.string(),
    message: v.string(),
    status: requestStatusValidator,
    lastAutomationAction: v.optional(v.string()),
    lastAutomationAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_requester", ["requesterId"])
    .index("by_owner", ["ownerId"])
    .index("by_tool", ["toolId"])
    .index("by_status", ["status"]),

  webhookEvents: defineTable({
    eventId: v.string(),
    eventType: v.string(),
    direction: v.union(v.literal("outbound"), v.literal("inbound")),
    targetUrl: v.string(),
    status: v.union(
      v.literal("scheduled"),
      v.literal("sent"),
      v.literal("failed"),
      v.literal("processed"),
      v.literal("duplicate")
    ),
    payload: v.string(),
    signature: v.optional(v.string()),
    attempts: v.number(),
    httpStatus: v.optional(v.number()),
    lastError: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_eventId", ["eventId"])
    .index("by_status", ["status"]),

  processedIdempotencyKeys: defineTable({
    key: v.string(),
    source: v.string(),
    result: v.string(),
    processedAt: v.number(),
  }).index("by_key", ["key"]),

  auditLogs: defineTable({
    actorId: v.optional(v.id("users")),
    actorRole: v.string(),
    action: v.string(),
    targetType: v.string(),
    targetId: v.string(),
    details: v.string(),
    createdAt: v.number(),
  }).index("by_createdAt", ["createdAt"]),
});
