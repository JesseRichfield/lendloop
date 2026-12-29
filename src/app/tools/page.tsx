"use client";

import { useMutation, useQuery } from "convex/react";
import { BadgeCheck, MapPin, Search, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { TOOL_CATEGORIES, type ToolCategory } from "@/lib/constants";

export default function ToolsPage() {
  const me = useQuery(api.users.me);
  const [category, setCategory] = useState<ToolCategory | "">("");
  const [search, setSearch] = useState("");
  const [onlyAvailable, setOnlyAvailable] = useState(false);

  const tools = useQuery(
    api.tools.listCatalog,
    me
      ? {
          category: category || undefined,
          search: search || undefined,
          onlyAvailable,
        }
      : "skip"
  );

  const createRequest = useMutation(api.requests.create);

  const [selectedToolId, setSelectedToolId] = useState<Id<"tools"> | null>(
    null
  );
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const selectedTool = tools?.find((t) => t._id === selectedToolId) ?? null;

  async function handleSubmitRequest(e: FormEvent) {
    e.preventDefault();
    if (!selectedToolId) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await createRequest({
        toolId: selectedToolId,
        startDate,
        endDate,
        message,
      });
      setFeedback({ type: "ok", text: "Borrow request sent." });
      setSelectedToolId(null);
      setStartDate("");
      setEndDate("");
      setMessage("");
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to submit request.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Tool Catalog</h1>
        <p className="text-sm text-slate-600">
          Browse verified tools from your community and request to borrow.
        </p>
      </div>

      {feedback && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search tools, descriptions, or location..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm focus:border-amber-500 focus:outline-none"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as ToolCategory | "")}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:border-amber-500 focus:outline-none"
        >
          <option value="">All categories</option>
          {TOOL_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-700 px-2">
          <input
            type="checkbox"
            checked={onlyAvailable}
            onChange={(e) => setOnlyAvailable(e.target.checked)}
            className="rounded border-slate-300"
          />
          Available only
        </label>
      </div>

      {tools === undefined ? (
        <p className="text-sm text-slate-500">Loading catalog...</p>
      ) : tools.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          No tools match your filters.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map((tool) => {
            const isOwn = me && tool.ownerId === me._id;
            return (
              <div
                key={tool._id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-semibold text-slate-900">
                      {tool.name}
                    </h2>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                        tool.isAvailable
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {tool.isAvailable ? "Available" : "Lent out"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                      {tool.category}
                    </span>
                    <span className="capitalize">Condition: {tool.condition}</span>
                  </div>
                  <p className="text-sm text-slate-600 line-clamp-3">
                    {tool.description || "No description provided."}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 pt-1">
                    <MapPin className="h-3.5 w-3.5" />
                    <span>{tool.location}</span>
                    <span>•</span>
                    <span>Owner: {tool.ownerName}</span>
                    {tool.ownerIsTrustedLender && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                        <BadgeCheck className="h-3 w-3" />
                        Trusted Lender
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100">
                  {isOwn ? (
                    <span className="text-xs font-medium text-slate-400">
                      Your listing
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={!tool.isAvailable}
                      onClick={() => setSelectedToolId(tool._id)}
                      className="w-full rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      {tool.isAvailable ? "Request to borrow" : "Unavailable"}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selectedTool && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">
                Request {selectedTool.name}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedToolId(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitRequest} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Start date
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    End date
                  </label>
                  <input
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Message to {selectedTool.ownerName}
                </label>
                <textarea
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Let the owner know what you need it for and pickup timing..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedToolId(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-600 disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? "Sending..." : "Send request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
