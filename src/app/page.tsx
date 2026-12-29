"use client";

import { useAuth, SignInButton } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import { ArrowRight, ShieldCheck, Wrench } from "lucide-react";
import Link from "next/link";
import { api } from "@convex/_generated/api";

export default function HomePage() {
  const { isSignedIn } = useAuth();
  // Strictly public query: returns ONLY { _id, name, category }
  const publicTools = useQuery(api.tools.listPublic);

  return (
    <div className="space-y-10">
      <section className="rounded-2xl border border-slate-200 bg-white p-8 sm:p-10 shadow-sm">
        <div className="max-w-2xl space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
            <ShieldCheck className="h-3.5 w-3.5" />
            Verified neighborhood tool sharing
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900">
            Borrow the tool you need, lend what sits in your garage.
          </h1>
          <p className="text-base text-slate-600">
            Public browsing shows tool names and categories only. Sign in to
            view availability, pickup details, and request to borrow.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            {isSignedIn ? (
              <Link
                href="/tools"
                className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-amber-600 transition-colors"
              >
                Open full catalog
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <SignInButton mode="modal">
                <button
                  type="button"
                  className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-amber-600 transition-colors cursor-pointer"
                >
                  Sign in to browse & borrow
                  <ArrowRight className="h-4 w-4" />
                </button>
              </SignInButton>
            )}
            <Link
              href="/my-listings"
              className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              List a tool
            </Link>
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">
              Public Tool Directory
            </h2>
            <p className="text-sm text-slate-500">
              Name and category only. Private details stay behind sign-in.
            </p>
          </div>
          <span className="text-xs font-medium text-slate-500">
            {publicTools ? `${publicTools.length} listed` : "Loading..."}
          </span>
        </div>

        {publicTools === undefined ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-20 animate-pulse rounded-xl border border-slate-200 bg-white"
              />
            ))}
          </div>
        ) : publicTools.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <Wrench className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-700">
              No tools listed yet
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Sign in and add your first tool on the My Listings page.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {publicTools.map((tool) => (
              <div
                key={tool._id}
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <span className="font-medium text-slate-900 truncate pr-3">
                  {tool.name}
                </span>
                <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                  {tool.category}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
