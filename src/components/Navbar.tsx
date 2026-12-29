"use client";

import { SignInButton, UserButton, useAuth } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import { Wrench } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { api } from "@convex/_generated/api";

const AUTH_NAV_LINKS = [
  { href: "/tools", label: "Tools" },
  { href: "/my-listings", label: "My Listings" },
  { href: "/my-requests", label: "My Requests" },
  { href: "/incoming", label: "Incoming" },
];

export function Navbar() {
  const pathname = usePathname();
  const { isSignedIn } = useAuth();
  const me = useQuery(api.users.me, isSignedIn ? {} : "skip");

  const links = me?.role === "admin"
    ? [...AUTH_NAV_LINKS, { href: "/admin", label: "Admin" }]
    : AUTH_NAV_LINKS;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="flex items-center gap-2 font-bold text-slate-900 tracking-tight"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500 text-white">
              <Wrench className="h-4 w-4" />
            </span>
            <span>LendLoop</span>
          </Link>

          <nav className="hidden md:flex items-center gap-1">
            {links.map((link) => {
              const active = pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                    active
                      ? "bg-amber-50 text-amber-800"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {isSignedIn ? (
            <>
              {me?.role === "admin" && (
                <span className="hidden sm:inline-flex items-center rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-medium text-white">
                  Admin
                </span>
              )}
              <UserButton />
            </>
          ) : (
            <SignInButton mode="modal">
              <button
                type="button"
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Sign in
              </button>
            </SignInButton>
          )}
        </div>
      </div>

      {/* Mobile navigation */}
      <nav className="flex md:hidden items-center gap-1 overflow-x-auto border-t border-slate-100 px-4 py-2">
        {links.map((link) => {
          const active = pathname === link.href;
          return (
            <Link
              key={link.href}
              href={link.href}
              className={`whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium ${
                active
                  ? "bg-amber-50 text-amber-800"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {link.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
