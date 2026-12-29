"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { STATUS_BADGE_CLASSES, formatRelativeTime } from "@/lib/constants";

export default function MyRequestsPage() {
  const me = useQuery(api.users.me);
  const requests = useQuery(api.requests.listMine, me ? {} : "skip");
  const updateStatus = useMutation(api.requests.updateStatus);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My Requests</h1>
        <p className="text-sm text-slate-600">
          Track tools you have asked to borrow and cancel pending requests.
        </p>
      </div>

      {requests === undefined ? (
        <p className="text-sm text-slate-500">Loading requests...</p>
      ) : requests.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          You have not submitted any borrow requests yet.
        </div>
      ) : (
        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {requests.map((req) => (
            <div
              key={req._id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-900">
                    {req.toolName}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${
                      STATUS_BADGE_CLASSES[req.status] ?? ""
                    }`}
                  >
                    {req.status}
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Owner: {req.ownerName} • Dates: {req.startDate} → {req.endDate}
                </p>
                {req.message && (
                  <p className="text-sm text-slate-600">&ldquo;{req.message}&rdquo;</p>
                )}
                {req.lastAutomationAction && req.lastAutomationAt && (
                  <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2 py-0.5 inline-block">
                    {req.lastAutomationAction} {formatRelativeTime(req.lastAutomationAt)}
                  </p>
                )}
              </div>

              {req.status === "pending" && (
                <button
                  type="button"
                  onClick={() =>
                    updateStatus({ requestId: req._id, status: "cancelled" })
                  }
                  className="self-start sm:self-center rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
