"use client";

import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { ConvexReactClient, useMutation } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { api } from "@convex/_generated/api";

function UserSync() {
  const { isSignedIn, userId } = useAuth();
  const syncUser = useMutation(api.users.syncCurrentUser);
  const syncedForRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isSignedIn || !userId) {
      syncedForRef.current = null;
      return;
    }
    if (syncedForRef.current === userId) return;
    syncedForRef.current = userId;
    syncUser().catch((err) => {
      syncedForRef.current = null;
      console.error("[LendLoop] Failed to sync user to Convex:", err);
    });
  }, [isSignedIn, userId, syncUser]);

  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL ?? "";
  const clerkKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";

  const convexClient = useMemo(() => {
    if (!convexUrl || !convexUrl.startsWith("http")) return null;
    return new ConvexReactClient(convexUrl);
  }, [convexUrl]);

  if (!clerkKey || !convexClient) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-lg w-full rounded-2xl border border-amber-200 bg-white p-6 shadow-sm">
          <h1 className="text-xl font-bold text-slate-900">
            LendLoop needs environment keys
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Copy <code className="bg-slate-100 px-1.5 py-0.5 rounded">.env.example</code>{" "}
            to <code className="bg-slate-100 px-1.5 py-0.5 rounded">.env.local</code>{" "}
            and fill in your Clerk and Convex keys, then restart the dev server.
          </p>
          <ul className="mt-4 space-y-1 text-sm text-slate-700 list-disc list-inside">
            <li>
              <code>NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code>:{" "}
              {clerkKey ? "set" : "missing"}
            </li>
            <li>
              <code>NEXT_PUBLIC_CONVEX_URL</code>:{" "}
              {convexClient ? "set" : "missing"}
            </li>
          </ul>
        </div>
      </div>
    );
  }

  return (
    <ClerkProvider publishableKey={clerkKey}>
      <ConvexProviderWithClerk client={convexClient} useAuth={useAuth}>
        <UserSync />
        {children}
      </ConvexProviderWithClerk>
    </ClerkProvider>
  );
}
