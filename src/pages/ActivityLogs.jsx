import { useState, useEffect, useMemo } from "react";
import { activityLogService } from "../services/activityLogs";
import { Badge, Modal } from "../components/ui";
import { fmt } from "../utils/helpers";

const ACTION_META = {
  trip_created: { label: "Trip Added", color: "green" },
  trip_updated: { label: "Trip Updated", color: "blue" },
  trip_edit_proposed: { label: "Edit Proposed", color: "amber" },
  trip_approved: { label: "Trip Approved", color: "green" },
  trip_rejected: { label: "Trip Rejected", color: "red" },
  trip_deleted: { label: "Trip Deleted", color: "red" },
  mileage_created: { label: "Mileage Logged", color: "green" },
  mileage_updated: { label: "Mileage Updated", color: "blue" },
};

const FRIENDLY_FIELDS = [
  ["date", "Date"],
  ["mileage_date", "Mileage Date"],
  ["lorry", "Vehicle"],
  ["vehicle_plate", "Vehicle"],
  ["trip_number", "Trip #"],
  ["location", "Location"],
  ["revenue", "Revenue", true],
  ["amount_paid", "Amount Paid", true],
  ["status", "Payment Status"],
  ["approval_status", "Approval Status"],
  ["kilometers_covered", "Kilometers Covered"],
  ["odometer_start", "Odometer Start"],
  ["odometer_end", "Odometer End"],
  ["notes", "Notes"],
];

const formatVal = (val, isMoney = false) => {
  if (val === null || val === undefined || val === "") return "—";
  if (isMoney) return fmt(Number(val) || 0);
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
};

export default function ActivityLogsPage({ vehicles = [], globalVehicle = "all", setGlobalVehicle }) {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tableMissing, setTableMissing] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [actionFilter, setActionFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedLog, setSelectedLog] = useState(null);

  useEffect(() => {
    const unsub = activityLogService.subscribe(({ logs: nextLogs, tableMissing: missing, error }) => {
      setLogs(nextLogs || []);
      setTableMissing(Boolean(missing));
      setErrorMsg(error && !missing ? error : "");
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const roles = useMemo(() => {
    const set = new Set(logs.map((l) => l.actor_role).filter(Boolean));
    return Array.from(set).sort();
  }, [logs]);

  const filtered = useMemo(() => {
    return logs.filter((l) => {
      if (globalVehicle !== "all" && l.vehicle_plate !== globalVehicle) return false;
      if (roleFilter !== "all" && l.actor_role !== roleFilter) return false;
      if (actionFilter === "edits" && !["trip_updated", "trip_edit_proposed", "mileage_updated"].includes(l.action)) return false;
      if (actionFilter === "trips" && l.entity_type !== "trip") return false;
      if (actionFilter === "mileage" && l.entity_type !== "daily_mileage") return false;
      if (search) {
        const q = search.toLowerCase();
        const hay = `${l.summary || ""} ${l.actor_name || ""} ${l.vehicle_plate || ""} ${l.action || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, globalVehicle, roleFilter, actionFilter, search]);

  const diffRows = useMemo(() => {
    if (!selectedLog) return [];
    const before = selectedLog.before_data || {};
    const after = selectedLog.after_data || {};
    const rows = [];

    FRIENDLY_FIELDS.forEach(([key, label, isMoney]) => {
      if (key in before || key in after) {
        const bVal = formatVal(before[key], isMoney);
        const aVal = formatVal(after[key], isMoney);
        if (bVal !== aVal || key in after) {
          rows.push({
            label,
            before: bVal,
            after: aVal,
            changed: selectedLog.before_data && bVal !== aVal,
          });
        }
      }
    });

    if (before.expenses || after.expenses) {
      const bExp = JSON.stringify(before.expenses || {});
      const aExp = JSON.stringify(after.expenses || {});
      if (bExp !== aExp) {
        rows.push({
          label: "Expenses",
          before: before.expenses ? JSON.stringify(before.expenses) : "—",
          after: after.expenses ? JSON.stringify(after.expenses) : "—",
          changed: Boolean(selectedLog.before_data),
        });
      }
    }
    return rows;
  }, [selectedLog]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-slate-800">Change & Activity Logs</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Audit trail of trips, edits, approvals, and mileage updates made by staff.
          </p>
        </div>
        {setGlobalVehicle && (
          <select
            value={globalVehicle}
            onChange={(e) => setGlobalVehicle(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 focus:border-emerald-500 focus:outline-none"
          >
            <option value="all">All Vehicles</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.plate}>{v.plate}</option>
            ))}
          </select>
        )}
      </div>

      {tableMissing && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          <p className="font-bold">Audit Log Table Not Provisioned Yet</p>
          <p className="text-xs mt-1">
            Run <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">supabase/activity_logs.sql</code> in the Supabase SQL Editor to enable persistent change history across all users.
          </p>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {errorMsg}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-100 bg-white p-3 shadow-sm">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search user, vehicle, trip #…"
          className="flex-1 min-w-[180px] rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
        />
        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
        >
          <option value="all">All Actions</option>
          <option value="edits">Edits & Proposed Changes</option>
          <option value="trips">Trip Actions</option>
          <option value="mileage">Mileage Actions</option>
        </select>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
        >
          <option value="all">All Roles</option>
          {roles.map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </select>
      </div>

      {/* Logs Table */}
      <div className="table-scroll-container rounded-2xl border border-slate-100 bg-white shadow-sm">
        <table className="w-full min-w-[680px] text-sm">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50">
              {["When", "User", "Action", "Vehicle", "Summary", "Details"].map((h) => (
                <th
                  key={h}
                  className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wider text-slate-400"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} className="py-12 text-center text-slate-400">Loading change logs…</td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-12 text-center text-slate-400">No change logs found</td>
              </tr>
            ) : (
              filtered.map((l) => {
                const meta = ACTION_META[l.action] || { label: l.action, color: "slate" };
                const when = l.created_at ? new Date(l.created_at).toLocaleString() : "—";
                return (
                  <tr key={l.id} className="border-b border-slate-50 hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">{when}</td>
                    <td className="px-4 py-3">
                      <div className="text-xs font-bold text-slate-800">{l.actor_name || "Unknown"}</div>
                      {l.actor_role && <div className="text-[10px] uppercase tracking-wider text-slate-400">{l.actor_role}</div>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge color={meta.color}>{meta.label}</Badge>
                    </td>
                    <td className="px-4 py-3 text-xs font-black text-slate-700 whitespace-nowrap">
                      {l.vehicle_plate || "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 max-w-md">{l.summary}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {(l.before_data || l.after_data) ? (
                        <button
                          type="button"
                          onClick={() => setSelectedLog(l)}
                          className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-emerald-100 hover:text-emerald-700 transition-colors cursor-pointer"
                        >
                          Inspect
                        </button>
                      ) : (
                        <span className="text-xs text-slate-300">—</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Diff / Details Modal */}
      <Modal
        open={!!selectedLog}
        onClose={() => setSelectedLog(null)}
        title="Change Details"
        wide
      >
        {selectedLog && (
          <div className="space-y-4">
            <div className="rounded-xl bg-slate-50 border border-slate-100 p-3 text-xs text-slate-600 space-y-1">
              <div><strong>User:</strong> {selectedLog.actor_name || "Unknown"} ({selectedLog.actor_role || "user"})</div>
              <div><strong>Vehicle:</strong> {selectedLog.vehicle_plate || "—"}</div>
              <div><strong>Summary:</strong> {selectedLog.summary}</div>
              <div><strong>Time:</strong> {selectedLog.created_at ? new Date(selectedLog.created_at).toLocaleString() : "—"}</div>
            </div>

            {diffRows.length > 0 ? (
              <div className="table-scroll-container rounded-xl border border-slate-200">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="px-3 py-2 text-left font-bold text-slate-500">Field</th>
                      {selectedLog.before_data && (
                        <th className="px-3 py-2 text-left font-bold text-slate-500">Before</th>
                      )}
                      <th className="px-3 py-2 text-left font-bold text-slate-500">
                        {selectedLog.before_data ? "After" : "Recorded Value"}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {diffRows.map((r) => (
                      <tr key={r.label} className={`border-b border-slate-100 ${r.changed ? "bg-amber-50/60" : ""}`}>
                        <td className="px-3 py-2 font-semibold text-slate-700">{r.label}</td>
                        {selectedLog.before_data && (
                          <td className="px-3 py-2 text-slate-500 break-all">{r.before}</td>
                        )}
                        <td className={`px-3 py-2 break-all ${r.changed ? "font-bold text-amber-800" : "text-slate-700"}`}>
                          {r.after}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <pre className="max-h-64 overflow-auto rounded-xl bg-slate-900 p-3 text-[11px] text-slate-100">
                {JSON.stringify({ before: selectedLog.before_data, after: selectedLog.after_data }, null, 2)}
              </pre>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
