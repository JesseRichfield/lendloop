"use client";

import { useMutation, useQuery } from "convex/react";
import { BadgeCheck, RefreshCw, ShieldAlert, Trash2 } from "lucide-react";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import { STATUS_BADGE_CLASSES, formatRelativeTime } from "@/lib/constants";

type Tab = "users" | "listings" | "requests" | "webhooks" | "audit";

export default function AdminPage() {
  const me = useQuery(api.users.me);
  const isAdmin = me?.role === "admin";
  const [tab, setTab] = useState<Tab>("users");

  const users = useQuery(api.users.listUsers, isAdmin ? {} : "skip");
  const listings = useQuery(api.tools.listAll, isAdmin ? {} : "skip");
  const requests = useQuery(api.requests.listAll, isAdmin ? {} : "skip");
  const webhooks = useQuery(api.webhooks.listEvents, isAdmin ? {} : "skip");
  const auditLogs = useQuery(api.webhooks.listAuditLogs, isAdmin ? {} : "skip");

  const setUserRole = useMutation(api.users.setUserRole);
  const setTrustedLender = useMutation(api.users.setTrustedLender);
  const removeTool = useMutation(api.tools.remove);
  const retryOutbound = useMutation(api.webhooks.retryOutbound);

  if (me === undefined) {
    return <p className="text-sm text-slate-500">Checking permissions...</p>;
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-xs">
        <ShieldAlert className="mx-auto h-10 w-10 text-rose-500" />
        <h1 className="mt-3 text-xl font-bold text-slate-900">
          Admin access required
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          This area is protected by server-side RBAC in Convex. Your current
          role is <code className="bg-slate-100 px-1.5 py-0.5 rounded">{me?.role ?? "guest"}</code>.
        </p>
      </div>
    );
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: "users", label: "Users" },
    { id: "listings", label: "Listings" },
    { id: "requests", label: "All Requests" },
    { id: "webhooks", label: "Webhooks" },
    { id: "audit", label: "Audit Logs" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Admin Console</h1>
        <p className="text-sm text-slate-600">
          Manage user roles, monitor borrow requests, and inspect HMAC-signed
          webhook deliveries.
        </p>
      </div>

      <div className="flex gap-2 border-b border-slate-200 overflow-x-auto">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              tab === t.id
                ? "border-amber-500 text-amber-800"
                : "border-transparent text-slate-600 hover:text-slate-900"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "users" && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Trusted Lender</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users?.map((u) => (
                <tr key={u._id}>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {u.name}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{u.email}</td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium capitalize">
                      {u.role}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() =>
                        setTrustedLender({
                          userId: u._id,
                          isTrustedLender: !u.isTrustedLender,
                        })
                      }
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium cursor-pointer ${
                        u.isTrustedLender
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {u.isTrustedLender && <BadgeCheck className="h-3 w-3" />}
                      {u.isTrustedLender ? "Trusted" : "Standard"}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {u._id === me._id ? (
                      <span className="text-xs text-slate-400">You</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setUserRole({
                            userId: u._id,
                            role: u.role === "admin" ? "user" : "admin",
                          })
                        }
                        className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        {u.role === "admin" ? "Demote to user" : "Promote to admin"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "listings" && (
        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {listings?.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No tool listings yet.</p>
          ) : (
            listings?.map((tool) => (
              <div
                key={tool._id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 text-sm"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">
                      {tool.name}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                      {tool.category}
                    </span>
                    {tool.ownerIsTrustedLender && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                        <BadgeCheck className="h-3 w-3" />
                        Trusted Lender
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    Owner: {tool.ownerName} • {tool.location} • Condition:{" "}
                    {tool.condition}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => removeTool({ toolId: tool._id })}
                  className="self-start sm:self-center inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {tab === "requests" && (
        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {requests?.map((req) => (
            <div
              key={req._id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-4 text-sm"
            >
              <div className="space-y-1">
                <span className="font-semibold text-slate-900">
                  {req.toolName}
                </span>
                <p className="text-xs text-slate-500">
                  {req.requesterName} → {req.ownerName} • {req.startDate} to{" "}
                  {req.endDate}
                </p>
                {req.lastAutomationAction && req.lastAutomationAt && (
                  <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2 py-0.5 inline-block">
                    {req.lastAutomationAction}{" "}
                    {formatRelativeTime(req.lastAutomationAt)}
                  </p>
                )}
              </div>
              <span
                className={`self-start sm:self-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${
                  STATUS_BADGE_CLASSES[req.status] ?? ""
                }`}
              >
                {req.status}
              </span>
            </div>
          ))}
        </div>
      )}

      {tab === "webhooks" && (
        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {webhooks?.map((ev) => (
            <div
              key={ev._id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 text-sm"
            >
              <div className="space-y-0.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-mono uppercase">
                    {ev.direction}
                  </span>
                  <span className="font-medium text-slate-900">
                    {ev.eventType}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-xs font-medium ${
                      STATUS_BADGE_CLASSES[ev.status] ?? ""
                    }`}
                  >
                    {ev.status}
                  </span>
                  {ev.httpStatus && (
                    <span className="text-xs text-slate-500">
                      HTTP {ev.httpStatus}
                    </span>
                  )}
                </div>
                <p className="text-xs font-mono text-slate-500 truncate">
                  {ev.eventId}
                </p>
                {ev.lastError && (
                  <p className="text-xs text-rose-600">{ev.lastError}</p>
                )}
              </div>
              {ev.direction === "outbound" && ev.status === "failed" && (
                <button
                  type="button"
                  onClick={() => retryOutbound({ webhookEventId: ev._id })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === "audit" && (
        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {auditLogs?.map((log) => (
            <div key={log._id} className="p-4 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-slate-900">
                  {log.action}
                </span>
                <span className="text-slate-500">
                  {new Date(log.createdAt).toLocaleString()}
                </span>
              </div>
              <p className="text-slate-600">
                role: <span className="font-mono">{log.actorRole}</span> •
                target: <span className="font-mono">{log.targetType}</span>
              </p>
              <p className="font-mono text-slate-500 break-all">
                {log.details}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
