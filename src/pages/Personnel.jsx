import { useState, useMemo, useEffect } from "react";
import { useAuth } from "../contexts/AuthContext";
import { personnelService } from "../services/personnel";
import { financeService } from "../services/finance";
import { Badge, Modal } from "../components/ui";
import { fmt } from "../utils/helpers";

const ROLES = ["Driver", "Conductor", "Both"];

const summarizePersonLedger = (entries = []) => {
  let totalEarned = 0;
  let totalPaid = 0;
  let running = 0;
  const ledgerWithBalance = entries.map(entry => {
    const amt = Number(entry.amount || 0);
    if (entry.type === "earning") {
      totalEarned += amt;
      running += amt;
    } else if (entry.type === "payment") {
      totalPaid += amt;
      running -= amt;
    }
    return { ...entry, runningBalance: running };
  });
  return { totalEarned, totalPaid, pendingBalance: totalEarned - totalPaid, ledgerWithBalance };
};

export default function PersonnelPage({ personnel, trips }) {
  const { isAdmin } = useAuth();
  const [addOpen, setAddOpen] = useState(false);
  const [editPerson, setEditPerson] = useState(null);
  const [delPerson, setDelPerson] = useState(null);
  const [selected, setSelected] = useState(() => {
    const s = localStorage.getItem("wt_personnel_selected");
    return s ? JSON.parse(s) : null;
  });
  const [filterRole, setFilterRole] = useState(() => localStorage.getItem("wt_personnel_filterRole") || "All");
  const [showInactive, setShowInactive] = useState(() => localStorage.getItem("wt_personnel_showInactive") === "true");
  const [profileTab, setProfileTab] = useState("overview");
  const [personLedger, setPersonLedger] = useState([]);

  const activeSelected = useMemo(
    () => (selected ? (personnel.find(p => p.id === selected.id) || selected) : null),
    [selected, personnel]
  );

  useEffect(() => {
    if (!activeSelected?.id) return;
    const unsub = financeService.subscribePersonnelLedger(activeSelected.id, setPersonLedger);
    return () => unsub();
  }, [activeSelected?.id]);

  useEffect(() => {
    localStorage.setItem("wt_personnel_selected", selected ? JSON.stringify(selected) : "");
    localStorage.setItem("wt_personnel_filterRole", filterRole);
    localStorage.setItem("wt_personnel_showInactive", showInactive);
  }, [selected, filterRole, showInactive]);

  const filtered = useMemo(() =>
    personnel.filter(p => (filterRole === "All" || p.role === filterRole || p.role === "Both") && (showInactive || p.status !== "Inactive")),
    [personnel, filterRole, showInactive]
  );

  // Person profile view
  if (activeSelected) {
    const personTrips = trips
      .filter(t => t.driverId === activeSelected.id || t.conductorId === activeSelected.id)
      .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    const lastTrip = personTrips.length > 0 ? personTrips[0] : null;
    const firstTrip = personTrips.length > 0 ? personTrips[personTrips.length - 1] : null;
    const vehiclesOperated = [...new Set(personTrips.map(t => t.lorry).filter(Boolean))];
    const totalRevenueGenerated = personTrips.reduce((s, t) => s + Number(t.revenue || 0), 0);

    const { totalEarned, totalPaid, pendingBalance, ledgerWithBalance } = summarizePersonLedger(personLedger);

    const joinedDisplay = activeSelected.created_at
      ? new Date(activeSelected.created_at).toLocaleString()
      : (firstTrip?.date ? `${firstTrip.date} (First recorded trip)` : "Not recorded");

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button onClick={() => setSelected(null)} className="inline-flex items-center gap-2 text-sm font-bold text-slate-400 hover:text-emerald-600 transition-colors bg-white px-4 py-2 rounded-xl shadow-sm border border-slate-100 w-fit cursor-pointer">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M10 19l-7-7m0 0l7-7m-7 7h18" /></svg>
            Back to Directory
          </button>

          {isAdmin && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => personnelService.update(activeSelected.id, { ...activeSelected, status: activeSelected.status === "Active" ? "Inactive" : "Active" })}
                className={`rounded-xl px-4 py-2 text-xs font-bold border transition-colors cursor-pointer ${
                  activeSelected.status === "Active"
                    ? "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100"
                    : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                }`}
              >
                {activeSelected.status === "Active" ? "Mark as Inactive" : "Mark as Active"}
              </button>
              <button
                onClick={() => setEditPerson(activeSelected)}
                className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100 transition-colors cursor-pointer"
              >
                Edit Profile
              </button>
            </div>
          )}
        </div>

        {/* Hero Header */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-white via-slate-50 to-emerald-50/70 shadow-sm border border-slate-200 p-6 lg:p-8">
          <div className="absolute -right-20 -top-20 h-64 w-64 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none"></div>
          <div className="absolute -left-20 -bottom-20 h-64 w-64 rounded-full bg-blue-500/10 blur-3xl pointer-events-none"></div>
          
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-center gap-5">
              <div className={`h-20 w-20 rounded-2xl bg-gradient-to-br ${activeSelected.role === "Driver" ? "from-blue-400 to-blue-600" : activeSelected.role === "Conductor" ? "from-amber-400 to-amber-600" : "from-emerald-400 to-emerald-600"} flex items-center justify-center text-3xl font-black text-white shadow-lg border-2 border-white flex-shrink-0`}>
                {activeSelected.name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <h2 className="text-3xl font-black text-slate-900 tracking-tight truncate">{activeSelected.name}</h2>
                <div className="flex flex-wrap items-center gap-2 mt-2">
                  <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${activeSelected.role === "Driver" ? "bg-blue-50 text-blue-700 border border-blue-200" : activeSelected.role === "Conductor" ? "bg-amber-50 text-amber-700 border border-amber-200" : "bg-emerald-50 text-emerald-700 border border-emerald-200"}`}>{activeSelected.role}</span>
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${activeSelected.status === "Active" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-slate-100 text-slate-600 border border-slate-200"}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${activeSelected.status === "Active" ? "bg-emerald-500" : "bg-slate-400"}`}></span>
                    {activeSelected.status}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-2">
                  Joined: <span className="text-slate-800 font-semibold">{joinedDisplay}</span>
                </p>
              </div>
            </div>
            <div className="text-left md:text-right">
              <p className="text-slate-400 text-xs uppercase tracking-wider font-bold">Total Trips Completed</p>
              <p className="text-2xl font-black text-slate-900">{personTrips.length}</p>
              <p className="text-xs text-emerald-600 font-semibold mt-0.5">
                {fmt(totalRevenueGenerated)} revenue generated
              </p>
            </div>
          </div>
        </div>

        {/* Financial Summary KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Total Money Earned</p>
            <p className="text-2xl font-black text-emerald-600 mt-1">{fmt(totalEarned)}</p>
            <p className="text-xs text-slate-400 mt-1">
              {ledgerWithBalance.filter(e => e.type === "earning").length} earning {ledgerWithBalance.filter(e => e.type === "earning").length === 1 ? "entry" : "entries"}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Total Paid / Settled</p>
            <p className="text-2xl font-black text-slate-800 mt-1">{fmt(totalPaid)}</p>
            <p className="text-xs text-slate-400 mt-1">
              {ledgerWithBalance.filter(e => e.type === "payment").length} payment {ledgerWithBalance.filter(e => e.type === "payment").length === 1 ? "record" : "records"}
            </p>
          </div>
          <div className={`rounded-2xl border p-5 shadow-sm ${pendingBalance > 0 ? "border-amber-200 bg-amber-50/40" : "border-slate-100 bg-white"}`}>
            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Pending Balance</p>
            <p className={`text-2xl font-black mt-1 ${pendingBalance > 0 ? "text-amber-700" : "text-emerald-600"}`}>
              {fmt(pendingBalance)}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {pendingBalance > 0 ? "Outstanding to pay" : "Fully settled"}
            </p>
          </div>
        </div>

        {/* Profile Sub-Navigation Tabs */}
        <div className="inline-flex p-1 bg-slate-100 rounded-2xl border border-slate-200/70">
          {[
            { id: "overview", label: "Overview & Details" },
            { id: "earnings", label: `Earnings & Ledger (${ledgerWithBalance.length})` },
            { id: "trips", label: `Trip History (${personTrips.length})` },
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setProfileTab(tab.id)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                profileTab === tab.id
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {profileTab === "overview" && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">Joined Date & Time</p>
                <p className="text-sm font-bold text-slate-800">{joinedDisplay}</p>
              </div>
              <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">Phone Number</p>
                <p className="text-base font-bold text-slate-800 truncate">{activeSelected.phone || "Not provided"}</p>
              </div>
              <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">National ID</p>
                <p className="text-base font-bold text-slate-800 truncate">{activeSelected.idNumber || "Not provided"}</p>
              </div>
              <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">Role / Position</p>
                <p className="text-base font-bold text-slate-800">{activeSelected.role}</p>
              </div>
              <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">Last Active Trip</p>
                <p className="text-base font-bold text-slate-800">{lastTrip ? lastTrip.date : "No trips yet"}</p>
              </div>
              <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">Vehicles Operated</p>
                <p className="text-sm font-bold text-slate-800">
                  {vehiclesOperated.length > 0 ? vehiclesOperated.join(", ") : "None yet"}
                </p>
              </div>
            </div>

            {activeSelected.notes && (
              <div className="rounded-2xl border border-amber-100 bg-amber-50 p-5 shadow-sm">
                <p className="text-xs font-bold uppercase tracking-widest text-amber-600 mb-1">Internal Notes</p>
                <p className="text-sm font-medium text-amber-900 leading-relaxed">{activeSelected.notes}</p>
              </div>
            )}
          </div>
        )}

        {profileTab === "earnings" && (
          <div className="rounded-2xl border border-slate-100 bg-white shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Activity / Notes</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-right">Running Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ledgerWithBalance.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-slate-400">No earnings or payments recorded yet.</td>
                    </tr>
                  ) : [...ledgerWithBalance].reverse().map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-semibold text-slate-700 whitespace-nowrap">{entry.date}</td>
                      <td className="px-4 py-3">
                        <Badge color={entry.type === "earning" ? "green" : "blue"}>
                          {entry.type === "earning" ? "Earned" : "Paid"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{entry.notes || "—"}</td>
                      <td className={`px-4 py-3 text-right font-mono font-bold ${entry.type === "earning" ? "text-emerald-600" : "text-rose-600"}`}>
                        {entry.type === "earning" ? "+" : "-"}{fmt(entry.amount)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-black text-slate-800">{fmt(entry.runningBalance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {profileTab === "trips" && (
          <div className="rounded-2xl border border-slate-100 bg-white shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Trip #</th>
                    <th className="px-4 py-3">Vehicle</th>
                    <th className="px-4 py-3">Location</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3 text-right">Revenue</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {personTrips.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-400">No trips recorded for this individual yet.</td>
                    </tr>
                  ) : personTrips.map((t) => {
                    const roleOnTrip =
                      t.driverId === activeSelected.id && t.conductorId === activeSelected.id
                        ? "Driver & Conductor"
                        : t.driverId === activeSelected.id
                        ? "Driver"
                        : "Conductor";
                    return (
                      <tr key={t.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-semibold text-slate-700 whitespace-nowrap">{t.date}</td>
                        <td className="px-4 py-3 font-mono font-bold text-slate-800">{t.tripNumber || "—"}</td>
                        <td className="px-4 py-3 font-black text-slate-700">{t.lorry}</td>
                        <td className="px-4 py-3 text-slate-600">{t.location}</td>
                        <td className="px-4 py-3">
                          <Badge color={roleOnTrip === "Driver" ? "blue" : "amber"}>{roleOnTrip}</Badge>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700">{fmt(t.revenue)}</td>
                        <td className="px-4 py-3">
                          <Badge color={t.status === "Paid" ? "green" : t.status === "Partial" ? "amber" : "red"}>
                            {t.status || "Pending"}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <Modal open={!!editPerson} onClose={() => setEditPerson(null)} title="Edit Person">
          {editPerson && <PersonnelForm initial={editPerson} onSave={d => personnelService.update(editPerson.id, d)} onCancel={() => setEditPerson(null)} />}
        </Modal>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 lg:p-6 rounded-2xl shadow-[0_2px_10px_-4px_rgba(0,0,0,0.05)] border border-slate-100">
        <div>
          <h2 className="text-2xl font-black text-slate-800 tracking-tight">Personnel Directory</h2>
          <p className="text-sm text-slate-500 mt-1 font-medium">Manage drivers, conductors, and staff.</p>
        </div>
        {isAdmin && (
          <button onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-emerald-600/20 hover:bg-emerald-700 hover:-translate-y-0.5 transition-all">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M12 4v16m8-8H4"/></svg>
            Add Person
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex p-1.5 space-x-1.5 bg-white rounded-2xl border border-slate-200/60 shadow-sm overflow-x-auto hide-scrollbar max-w-full">
          {["All", ...ROLES].map(r => (
            <button key={r} onClick={() => setFilterRole(r)}
              className={`relative px-4 py-2 text-sm font-bold rounded-xl transition-all duration-300 ease-out whitespace-nowrap ${
                filterRole === r 
                  ? "bg-slate-800 text-white shadow-md" 
                  : "text-slate-500 hover:text-slate-800 hover:bg-slate-100"
              }`}>
              {r}
            </button>
          ))}
        </div>
        <button onClick={() => setShowInactive(v => !v)}
          className={`flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold border transition-all ${
            showInactive 
              ? "bg-rose-50 text-rose-700 border-rose-200 shadow-sm" 
              : "bg-white text-slate-500 border-slate-200 hover:bg-slate-50 hover:text-slate-800 shadow-sm"
          }`}>
          <span className={`w-2 h-2 rounded-full ${showInactive ? 'bg-rose-500' : 'bg-slate-300'}`}></span>
          {showInactive ? "Showing Inactive" : "Show Inactive"}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
        {filtered.map(p => {
          const pTrips = trips.filter(t => t.driverId === p.id || t.conductorId === p.id);
          return (
            <div key={p.id}
              className="group rounded-3xl border border-slate-100 bg-white p-6 shadow-[0_2px_10px_-4px_rgba(0,0,0,0.05)] hover:shadow-[0_8px_30px_-8px_rgba(0,0,0,0.12)] hover:-translate-y-1 transition-all duration-300 cursor-pointer flex flex-col h-full"
              onClick={() => setSelected(p)}>
              
              <div className="flex justify-between items-start mb-4">
                <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-emerald-100 to-emerald-50 flex items-center justify-center text-2xl font-black text-emerald-700 shadow-sm border border-emerald-100/50">
                  {p.name.charAt(0)}
                </div>
                {isAdmin && (
                  <div className="flex gap-1 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity" onClick={e => e.stopPropagation()}>
                    <button
                      onClick={() => personnelService.update(p.id, { ...p, status: p.status === "Active" ? "Inactive" : "Active" })}
                      title={p.status === "Active" ? "Mark as Inactive" : "Mark as Active"}
                      className={`p-2 rounded-xl transition-colors ${
                        p.status === "Active" ? "text-slate-400 hover:text-amber-600 hover:bg-amber-50" : "text-slate-400 hover:text-emerald-600 hover:bg-emerald-50"
                      }`}>
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={p.status === "Active" ? "M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" : "M5 13l4 4L19 7"} />
                      </svg>
                    </button>
                    <button onClick={() => setEditPerson(p)} className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-colors" title="Edit Person">
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                    </button>
                    <button onClick={() => setDelPerson(p)} className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors" title="Delete Person">
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                    </button>
                  </div>
                )}
              </div>

              <div className="flex-1">
                <h3 className="text-lg font-black text-slate-800 truncate">{p.name}</h3>
                <div className="flex items-center gap-2 mt-2">
                  <Badge color={p.role === "Driver" ? "blue" : p.role === "Conductor" ? "amber" : "emerald"}>{p.role}</Badge>
                  <span className={`inline-flex items-center gap-1 text-[10px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-full ${p.status === "Active" ? "bg-emerald-50 text-emerald-600" : "bg-slate-100 text-slate-500"}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${p.status === "Active" ? "bg-emerald-500" : "bg-slate-400"}`}></span>
                    {p.status}
                  </span>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-50 flex items-center justify-between text-sm">
                <div className="flex items-center gap-2 text-slate-500 font-medium truncate pr-2">
                  <svg className="w-4 h-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" /></svg>
                  <span className="truncate">{p.phone || "No phone"}</span>
                </div>
                <div className="flex items-center gap-1.5 text-slate-500 font-bold bg-slate-50 px-2.5 py-1 rounded-lg flex-shrink-0">
                  <span className="text-emerald-600">🚛</span> {pTrips.length}
                </div>
              </div>
            </div>
          );
        })}
        {filtered.length === 0 && (
          <div className="col-span-full rounded-3xl border-2 border-dashed border-slate-200 py-20 text-center flex flex-col items-center">
             <span className="text-4xl mb-3 opacity-50">👥</span>
             <h3 className="text-lg font-bold text-slate-600">No personnel found</h3>
             <p className="text-slate-400 text-sm mt-1">Try adjusting your filters or add a new person.</p>
          </div>
        )}
      </div>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Person">
        <PersonnelForm onSave={personnelService.add} onCancel={() => setAddOpen(false)} />
      </Modal>
      <Modal open={!!editPerson} onClose={() => setEditPerson(null)} title="Edit Person">
        {editPerson && <PersonnelForm initial={editPerson} onSave={d => personnelService.update(editPerson.id, d)} onCancel={() => setEditPerson(null)} />}
      </Modal>
      <Modal open={!!delPerson} onClose={() => setDelPerson(null)} title="Delete Person">
        {delPerson && (
          <div className="space-y-4">
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-4">
              <p className="text-sm font-bold text-rose-700 mb-1">⚠️ This action is permanent and cannot be undone.</p>
              <p className="text-sm text-rose-600">Deleting <strong>{delPerson.name}</strong> will:</p>
              <ul className="text-sm text-rose-600 list-disc list-inside mt-1 space-y-0.5">
                <li>Remove all their ledger earnings & payment history</li>

                <li>Unlink them from historical trip records (trips remain, driver/conductor will show as blank)</li>
              </ul>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setDelPerson(null)} className="flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">Cancel</button>
              <button onClick={async () => { await personnelService.delete(delPerson.id); setDelPerson(null); }}
                className="flex-1 rounded-xl bg-rose-600 py-2.5 text-sm font-bold text-white hover:bg-rose-700">Delete Permanently</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function PersonnelForm({ initial, onSave, onCancel }) {
  const [name, setName] = useState(initial?.name || "");
  const [role, setRole] = useState(initial?.role || "Driver");
  const [phone, setPhone] = useState(initial?.phone || "");
  const [idNumber, setIdNumber] = useState(initial?.idNumber || "");
  const [status, setStatus] = useState(initial?.status || "Active");
  const [notes, setNotes] = useState(initial?.notes || "");
  const [saving, setSaving] = useState(false);

  const inp = "w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500";

  const handleSubmit = async () => {
    if (!name.trim()) return alert("Name is required.");
    setSaving(true);
    try { await onSave({ name: name.trim(), role, phone, idNumber, status, notes }); onCancel(); }
    catch (e) { alert(e.message); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-xs font-semibold text-slate-500 mb-1">Full Name *</label>
        <input className={inp} placeholder="e.g. John Doe" value={name} onChange={e => setName(e.target.value)} />
      </div>
      <div className="grid grid-cols-2 gap-3 mobile-form-grid">
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">Role</label>
          <select className={inp} value={role} onChange={e => setRole(e.target.value)}>
            {ROLES.map(r => <option key={r}>{r}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">Status</label>
          <select className={inp} value={status} onChange={e => setStatus(e.target.value)}>
            <option>Active</option><option>Inactive</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">Phone</label>
          <input className={inp} placeholder="e.g. 0712345678" value={phone} onChange={e => setPhone(e.target.value)} />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">ID Number</label>
          <input className={inp} placeholder="National ID" value={idNumber} onChange={e => setIdNumber(e.target.value)} />
        </div>
      </div>
      <div>
        <label className="block text-xs font-semibold text-slate-500 mb-1">Notes</label>
        <textarea className={inp} rows="2" value={notes} onChange={e => setNotes(e.target.value)} />
      </div>
      <div className="flex gap-3 pt-2 mobile-action-stack sm:flex-row">
        <button onClick={onCancel} className="flex-1 rounded-lg border border-slate-200 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">Cancel</button>
        <button onClick={handleSubmit} disabled={saving} className="flex-1 rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
          {saving ? "Saving…" : "Save"}
        </button>
      </div>
    </div>
  );
}
