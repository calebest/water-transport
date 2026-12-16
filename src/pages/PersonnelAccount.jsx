import React, { useState, useEffect, useMemo } from "react";
import { financeService } from "../services/finance";
import { fmt, today } from "../utils/helpers";
import { Modal, StatCard, Badge } from "../components/ui";
import PersonalRecordsTab from "../components/PersonalRecordsTab";

// ─── Helpers ─────────────────────────────────────────────────────────────────
const allocateFifoLedger = (entries) => {
  let te = 0;
  let tp = 0;
  let cb = 0;

  const withBalance = entries.map((entry) => {
    const amt = Number(entry.amount || 0);
    if (entry.type === "earning") {
      te += amt;
      cb += amt;
    } else if (entry.type === "payment") {
      tp += amt;
      cb -= amt;
    }
    return { ...entry, runningBalance: cb };
  });

  let paymentPool = tp;
  const annotatedLedger = withBalance.map((entry) => {
    const amt = Number(entry.amount || 0);
    if (entry.type === "earning") {
      if (paymentPool >= amt) {
        paymentPool -= amt;
        return {
          ...entry,
          settledStatus: "settled",
          settledAmount: amt,
          unpaidAmount: 0,
        };
      } else if (paymentPool > 0) {
        const covered = paymentPool;
        paymentPool = 0;
        return {
          ...entry,
          settledStatus: "partial",
          settledAmount: covered,
          unpaidAmount: amt - covered,
        };
      } else {
        return {
          ...entry,
          settledStatus: "pending",
          settledAmount: 0,
          unpaidAmount: amt,
        };
      }
    }
    return {
      ...entry,
      settledStatus: "settled",
    };
  });

  return { totalEarned: te, totalPaid: tp, currentBalance: cb, annotatedLedger };
};
const isWithinPeriod = (dateStr, period, customStart, customEnd) => {
  if (period === "all" || !dateStr) return true;
  const d = new Date(dateStr);
  const now = new Date();
  if (period === "today") return d.toDateString() === now.toDateString();
  if (period === "week") {
    const start = new Date(now); start.setDate(now.getDate() - now.getDay() + 1); start.setHours(0, 0, 0, 0);
    return d >= start;
  }
  if (period === "month") return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  if (period === "year") return d.getFullYear() === now.getFullYear();
  if (period === "custom" && customStart && customEnd)
    return d >= new Date(customStart) && d <= new Date(customEnd + "T23:59:59");
  return true;
};

// ─── Record Transaction Modal ──────────────────────────────────────────────
function PersonnelTransactionModal({ open, onClose, personnel, onSuccess, initialData = null }) {
  const isEdit = !!initialData;
  const [direction, setDirection] = useState(() => (initialData ? (initialData.type === "earning" ? "IN" : "OUT") : "OUT"));
  const [amount, setAmount] = useState(() => initialData?.amount || "");
  const [date, setDate] = useState(() => initialData?.date || today());
  const [notes, setNotes] = useState(() => initialData?.notes || "");
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!amount || Number(amount) <= 0) return alert("Enter a valid amount.");
    setSaving(true);
    try {
      const type = direction === "IN" ? "earning" : "payment";

      if (isEdit) {
        await financeService.updatePersonnelLedgerEntry(initialData.id, {
          amount, date, notes, type
        });
      } else {
        await financeService.addPersonnelLedgerEntry(personnel.id, amount, { date, notes, type });
      }

      onSuccess?.();
      onClose();
    } catch (e) {
      alert("Error: " + e.message);
    } finally {
      setSaving(false);
    }
  };

  const inp = "w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-100 transition-all";

  return (
    <Modal open={open} onClose={onClose} title="">
      <div className="-mx-5 -mt-5 mb-5 bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-700 px-6 pt-6 pb-5 rounded-t-2xl">
        <h2 className="text-xl font-black text-white">{isEdit ? "Edit Transaction" : "Record Transaction"}</h2>
        <p className="text-blue-200 text-sm mt-0.5">{personnel?.name}</p>
      </div>

      <div className="space-y-5">
        {/* IN / OUT */}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setDirection("OUT")}
            className={`flex-1 rounded-xl border py-3 text-sm font-bold transition-all ${direction === "OUT" ? "border-rose-200 bg-rose-50 text-rose-700 shadow-sm" : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
              }`}
          >
            📉 Payment (Deduct)
          </button>
          <button
            type="button"
            onClick={() => setDirection("IN")}
            className={`flex-1 rounded-xl border py-3 text-sm font-bold transition-all ${direction === "IN" ? "border-emerald-200 bg-emerald-50 text-emerald-700 shadow-sm" : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
              }`}
          >
            📈 Earning (Credit)
          </button>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500">Amount (KES)</label>
            <input type="number" min="1" required className={inp} placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500">Date</label>
            <input type="date" required className={inp} value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500">Notes / Description</label>
          <textarea rows="2" className={inp} placeholder="e.g. Weekly advance, Bonus..." value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>

        <div className="flex gap-3 pt-4 border-t border-slate-100">
          <button onClick={onClose} className="flex-1 rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50 transition-colors">
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving || !amount}
            className={`flex-1 rounded-xl py-2.5 text-sm font-bold text-white shadow-sm transition-all ${saving || !amount ? "bg-slate-300 cursor-not-allowed" : "bg-blue-600 hover:bg-blue-700 shadow-blue-500/30"
              }`}
          >
            {saving ? "Saving..." : isEdit ? "Save Changes" : "Record Transaction"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function AccountSettingsModal({ open, onClose, startDate, setStartDate }) {
  const [tempDate, setTempDate] = useState(startDate);

  return (
    <Modal open={open} onClose={onClose} title="Account Settings">
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-semibold text-slate-700 mb-1">Show transactions starting from</label>
          <input
            type="date"
            value={tempDate}
            onChange={(e) => setTempDate(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 font-semibold text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
          />
          <p className="text-xs text-slate-500 mt-2">Transactions before this date will be hidden, but will still count towards your balance.</p>
        </div>

        <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
          <button onClick={() => { setTempDate(""); setStartDate(""); onClose(); }} className="px-4 py-2 text-sm font-bold text-rose-600 hover:bg-rose-50 rounded-xl">Clear Range</button>
          <div className="flex-1"></div>
          <button onClick={onClose} className="px-4 py-2 text-sm font-bold text-slate-500 hover:bg-slate-100 rounded-xl">Cancel</button>
          <button onClick={() => { setStartDate(tempDate); onClose(); }} className="px-4 py-2 text-sm font-bold text-white bg-slate-800 hover:bg-slate-900 rounded-xl shadow-md">Save Settings</button>
        </div>
      </div>
    </Modal>
  );
}

function ClearUnpaidModal({ open, onClose, personnel, outstandingAmount, unsettledCount, onCleared }) {
  const [date, setDate] = useState(today());
  const [notes, setNotes] = useState("Bulk Settlement — Cleared all unpaid balance");
  const [startFresh, setStartFresh] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleConfirm = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await financeService.settleAllPersonnelBalance(personnel.id, outstandingAmount, { date, notes });
      if (onCleared) onCleared(startFresh ? date : null);
      onClose();
    } catch (err) {
      alert("Failed to clear unpaid balance: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={`Clear All Unpaid — ${personnel?.name || ""}`}>
      <form onSubmit={handleConfirm} className="space-y-4">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 space-y-1">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">Outstanding Balance to Settle</p>
          <p className="text-2xl font-black text-emerald-900">{fmt(outstandingAmount)}</p>
          <p className="text-xs text-emerald-700">
            This will mark {unsettledCount} unsettled {unsettledCount === 1 ? "entry" : "entries"} as paid and bring the balance to KES 0.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Settlement Date</label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Settlement note"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={startFresh}
            onChange={(e) => setStartFresh(e.target.checked)}
            className="h-4 w-4 accent-emerald-600"
          />
          <span>Start fresh from {date} (hide older settled entries; balances remain intact)</span>
        </label>

        <div className="flex gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading}
            className="flex-1 rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white shadow-lg shadow-emerald-600/20 hover:bg-emerald-700 disabled:opacity-60"
          >
            {loading ? "Clearing…" : `Clear ${fmt(outstandingAmount)}`}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default function PersonnelAccountPage({ isAdmin, personnelId, personnelList = [] }) {
  const [ledger, setLedger] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState(null);
  const [expandedTrips, setExpandedTrips] = useState(new Set());

  // Filters
  const [period, setPeriod] = useState(() => localStorage.getItem("wt_personnel_period") || "all");
  const [customStart, setCustomStart] = useState(() => localStorage.getItem("wt_personnel_customStart") || "");
  const [customEnd, setCustomEnd] = useState(() => localStorage.getItem("wt_personnel_customEnd") || "");
  const [selectedPersonnelId, setSelectedPersonnelId] = useState(() => localStorage.getItem("wt_personnel_selectedId") || "");
  const [ledgerStartDates, setLedgerStartDates] = useState(() => {
    try {
      const raw = localStorage.getItem("wt_personnel_startDates");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [viewFilter, setViewFilter] = useState(() => localStorage.getItem("wt_personnel_viewFilter") || "unsettled");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [showOvertime, setShowOvertime] = useState(() => localStorage.getItem("wt_personnel_showOvertime") === "true");
  const [activeTab, setActiveTab] = useState("admin_ledger"); // 'admin_ledger' or 'personal_records'

  const activePersonnelId = isAdmin && personnelList.length > 0
    ? (selectedPersonnelId || personnelId || personnelList.find(p => p.status !== "Inactive")?.id || personnelList[0]?.id)
    : personnelId;

  const ledgerStartDate = (activePersonnelId && ledgerStartDates[activePersonnelId]) || "";
  const setLedgerStartDate = (val) => {
    if (!activePersonnelId) return;
    setLedgerStartDates(prev => ({ ...prev, [activePersonnelId]: val || "" }));
  };

  // Persist filters when they change
  useEffect(() => {
    localStorage.setItem("wt_personnel_period", period);
    localStorage.setItem("wt_personnel_customStart", customStart);
    localStorage.setItem("wt_personnel_customEnd", customEnd);
    localStorage.setItem("wt_personnel_selectedId", selectedPersonnelId);
    localStorage.setItem("wt_personnel_startDates", JSON.stringify(ledgerStartDates));
    localStorage.setItem("wt_personnel_viewFilter", viewFilter);
    localStorage.setItem("wt_personnel_showOvertime", showOvertime);
  }, [period, customStart, customEnd, selectedPersonnelId, ledgerStartDates, viewFilter, showOvertime]);

  const personnel = useMemo(() => personnelList.find(p => p.id === activePersonnelId) || {}, [personnelList, activePersonnelId]);

  useEffect(() => {
    if (!activePersonnelId) return;
    const unsub = financeService.subscribePersonnelLedger(activePersonnelId, setLedger);
    return () => unsub();
  }, [activePersonnelId]);

  const toggleTrip = (id) => {
    setExpandedTrips(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleEdit = (entry) => {
    setEditingEntry(entry);
    setModalOpen(true);
  };

  const handleDelete = async (entry) => {
    if (!window.confirm("Are you sure you want to delete this entry?")) return;
    try {
      await financeService.deletePersonnelLedgerEntry(entry.id);
    } catch (err) {
      alert("Error deleting entry: " + err.message);
    }
  };

  // Filter & Group Ledger
  const {
    totalEarned,
    totalPaid,
    currentBalance,
    filteredGroupedLedger,
    unsettledCount,
    settledCount,
    allCount,
    totalUnsettledAllTime,
    periodStats,
    monthlyBreakdown,
  } = useMemo(() => {
    const { totalEarned: te, totalPaid: tp, currentBalance: cb, annotatedLedger } = allocateFifoLedger(ledger);

    // 3. Filter by period & ledgerStartDate (never hide unsettled/pending earnings behind ledgerStartDate)
    const periodFiltered = annotatedLedger.filter(entry => {
      const isUnsettledEarning = entry.type === "earning" && entry.settledStatus !== "settled";
      if (!isUnsettledEarning && ledgerStartDate && new Date(entry.date) < new Date(ledgerStartDate)) return false;
      return isWithinPeriod(entry.date, period, customStart, customEnd);
    });

    // 4. Group by trip
    const groups = [];
    const tripMap = new Map();

    periodFiltered.forEach(entry => {
      const amt = Number(entry.amount || 0);

      if (entry.type === "payment" || !entry.trip_id) {
        groups.push({
          isGroup: false,
          ...entry,
          settledStatus: entry.settledStatus || "settled",
          unpaidAmount: entry.type === "payment" ? 0 : (entry.unpaidAmount ?? amt),
        });
      } else {
        if (!tripMap.has(entry.trip_id)) {
          const tripName = entry.notes.split(' - ')[0].replace(' Earnings', '').replace(' Expenses Reimbursed', '');
          const newGroup = {
            isGroup: true,
            id: entry.trip_id,
            trip_id: entry.trip_id,
            date: entry.date,
            notes: tripName,
            earnings: 0,
            settledAmount: 0,
            unpaidAmount: 0,
            items: [],
            runningBalance: entry.runningBalance
          };
          tripMap.set(entry.trip_id, newGroup);
          groups.push(newGroup);
        }
        const group = tripMap.get(entry.trip_id);
        group.items.push(entry);
        if (entry.type === "earning") {
          group.earnings += amt;
          group.settledAmount += (entry.settledAmount || 0);
          group.unpaidAmount += (entry.unpaidAmount != null ? entry.unpaidAmount : amt);
        }
        group.runningBalance = entry.runningBalance;
      }
    });

    // Determine group settledStatus
    groups.forEach(g => {
      if (g.isGroup) {
        if (g.unpaidAmount <= 0) {
          g.settledStatus = "settled";
        } else if (g.settledAmount > 0) {
          g.settledStatus = "partial";
        } else {
          g.settledStatus = "pending";
        }
      }
    });

    const totalUnsettled = groups.filter(g => g.settledStatus !== "settled").length;
    const totalSettled = groups.filter(g => g.settledStatus === "settled").length;
    const totalAll = groups.length;
    const totalUnsettledAll = annotatedLedger.filter(e => e.type === "earning" && e.settledStatus !== "settled").length;

    // 5. Compute period stats (paid vs pending trips) & monthly overtime breakdown
    let paidTripsCount = 0;
    let paidTripsAmount = 0;
    let pendingTripsCount = 0;
    let pendingTripsAmount = 0;
    let periodEarned = 0;
    let periodPaid = 0;

    groups.forEach(g => {
      if (g.type === "payment") {
        periodPaid += Number(g.amount || 0);
      } else if (g.isGroup) {
        periodEarned += Number(g.earnings || 0);
        if (g.settledStatus === "settled") {
          paidTripsCount += 1;
          paidTripsAmount += Number(g.earnings || 0);
        } else {
          pendingTripsCount += 1;
          pendingTripsAmount += Number(g.unpaidAmount || 0);
        }
      } else if (g.type === "earning") {
        periodEarned += Number(g.amount || 0);
        if (g.settledStatus === "settled") {
          paidTripsCount += 1;
          paidTripsAmount += Number(g.amount || 0);
        } else {
          pendingTripsCount += 1;
          pendingTripsAmount += Number(g.unpaidAmount || 0);
        }
      }
    });

    // Monthly overtime breakdown across ALL annotated ledger entries (always reconciles with All-Time totals)
    const monthMap = new Map();
    annotatedLedger.forEach(entry => {
      const monthKey = (entry.date || "").slice(0, 7) || "Unknown";
      if (!monthMap.has(monthKey)) {
        monthMap.set(monthKey, {
          monthKey,
          tripIds: new Set(),
          paidTripIds: new Set(),
          pendingTripIds: new Set(),
          earned: 0,
          paid: 0,
          pendingAmount: 0,
        });
      }
      const m = monthMap.get(monthKey);
      const amt = Number(entry.amount || 0);
      if (entry.type === "payment") {
        m.paid += amt;
      } else {
        m.earned += amt;
        m.pendingAmount += Number(entry.unpaidAmount || 0);
        if (entry.trip_id) {
          m.tripIds.add(entry.trip_id);
          if (entry.settledStatus === "settled") m.paidTripIds.add(entry.trip_id);
          else m.pendingTripIds.add(entry.trip_id);
        }
      }
    });

    const monthlyList = Array.from(monthMap.values())
      .sort((a, b) => b.monthKey.localeCompare(a.monthKey))
      .map(m => ({
        monthKey: m.monthKey,
        monthLabel: m.monthKey !== "Unknown"
          ? new Date(`${m.monthKey}-01T00:00:00`).toLocaleDateString("en-US", { month: "short", year: "numeric" })
          : "Unknown",
        tripCount: m.tripIds.size,
        paidTripsCount: Array.from(m.paidTripIds).filter(id => !m.pendingTripIds.has(id)).length,
        pendingTripsCount: m.pendingTripIds.size,
        earned: m.earned,
        paid: m.paid,
        pendingAmount: m.pendingAmount,
      }));

    // 6. Filter by viewFilter (unsettled vs all vs settled) and searchQuery
    let displayGroups = groups;
    if (viewFilter === "unsettled") {
      displayGroups = groups.filter(g => {
        if (g.type === "payment") {
          return cb < 0;
        }
        return g.settledStatus !== "settled";
      });
    } else if (viewFilter === "settled") {
      displayGroups = groups.filter(g => g.settledStatus === "settled");
    }

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      displayGroups = displayGroups.filter(g => {
        const hay = `${g.date || ""} ${g.notes || ""} ${g.items?.map(i => i.notes).join(" ") || ""}`.toLowerCase();
        return hay.includes(q);
      });
    }

    return {
      totalEarned: te,
      totalPaid: tp,
      currentBalance: cb,
      filteredGroupedLedger: displayGroups.reverse(),
      unsettledCount: totalUnsettled,
      settledCount: totalSettled,
      allCount: totalAll,
      totalUnsettledAllTime: totalUnsettledAll,
      periodStats: {
        paidTripsCount,
        paidTripsAmount,
        pendingTripsCount,
        pendingTripsAmount,
        periodEarned,
        periodPaid,
      },
      monthlyBreakdown: monthlyList,
    };
  }, [ledger, period, customStart, customEnd, ledgerStartDate, viewFilter, searchQuery]);

  if (!activePersonnelId) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center bg-white rounded-2xl border border-slate-100 shadow-sm p-8 text-center">
        <div>
          <div className="text-4xl mb-4 text-slate-300">👤</div>
          <h3 className="text-lg font-bold text-slate-700">No Personnel Found</h3>
          <p className="text-sm text-slate-500 mt-1">Please ensure your account is properly linked to a personnel record.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in max-w-5xl mx-auto">
      {/* Header & Tabs */}
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div>
          <h1 className="text-2xl lg:text-3xl font-extrabold text-slate-800 tracking-tight">
            My Account
          </h1>
          {personnel.name && isAdmin && (
            <p className="text-sm font-semibold text-slate-500 mt-1">Viewing ledger for {personnel.name} ({personnel.role})</p>
          )}
        </div>

        {/* Tab Navigation */}
        <div className="flex bg-slate-100 p-1 rounded-xl shadow-inner w-full sm:w-auto">
          <button
            onClick={() => setActiveTab("admin_ledger")}
            className={`flex-1 sm:flex-none px-4 py-2 text-sm font-bold rounded-lg transition-all ${activeTab === "admin_ledger" ? "bg-white text-blue-600 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}
          >
            Admin Ledger
          </button>
          <button
            onClick={() => setActiveTab("personal_records")}
            className={`flex-1 sm:flex-none px-4 py-2 text-sm font-bold rounded-lg transition-all ${activeTab === "personal_records" ? "bg-white text-blue-600 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}
          >
            My Personal Records
          </button>
        </div>
      </div>

      {activeTab === "personal_records" ? (
        <PersonalRecordsTab personnelId={activePersonnelId} personnelName={personnel?.name} />
      ) : (
        <div className="space-y-6">
          {/* Header & Controls */}
          <div className="flex flex-col gap-4 bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-2xl font-black text-slate-800">
                  {isAdmin ? "Personnel Ledger" : `My Account: ${personnel.name || "Personnel"}`}
                </h2>
                <p className="text-slate-500 text-sm mt-1">Earnings, payments, and deductions.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isAdmin && activePersonnelId && currentBalance > 0 && (
                  <button
                    type="button"
                    onClick={() => setClearModalOpen(true)}
                    className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-emerald-600/20 hover:bg-emerald-700 transition-colors cursor-pointer"
                  >
                    Clear All Unpaid ({fmt(currentBalance)})
                  </button>
                )}
                {isAdmin && activePersonnelId && (
                  <button
                    onClick={() => { setEditingEntry(null); setModalOpen(true); }}
                    className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white shadow-lg hover:bg-blue-700 transition-colors cursor-pointer"
                  >
                    Record Transaction
                  </button>
                )}
                <button
                  onClick={() => setSettingsOpen(true)}
                  className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-500 hover:text-slate-800 hover:bg-slate-100 shadow-sm transition-all cursor-pointer"
                  title="Account Settings"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10.343 3.94c.09-.542.56-.94 1.11-.94h1.093c.55 0 1.02.398 1.11.94l.149.894c.07.424.384.764.78.93.398.164.855.142 1.205-.108l.737-.527a1.125 1.125 0 011.45.12l.773.774c.39.389.44 1.002.12 1.45l-.527.737c-.25.35-.272.806-.107 1.204.165.397.505.71.93.78l.893.15c.543.09.94.56.94 1.109v1.094c0 .55-.397 1.02-.94 1.11l-.893.149c-.425.07-.765.383-.93.78-.165.398-.143.854.107 1.204l.527.738c.32.447.269 1.06-.12 1.45l-.774.773a1.125 1.125 0 01-1.449.12l-.738-.527c-.35-.25-.806-.272-1.203-.107-.397.165-.71.505-.781.929l-.149.894c-.09.542-.56.94-1.11.94h-1.094c-.55 0-1.019-.398-1.11-.94l-.148-.894c-.071-.424-.384-.764-.781-.93-.398-.164-.854-.142-1.204.108l-.738.527c-.447.32-1.06.269-1.45-.12l-.773-.774a1.125 1.125 0 01-.12-1.45l.527-.737c.25-.35.273-.806.108-1.204-.165-.397-.505-.71-.93-.78l-.894-.15c-.542-.09-.94-.56-.94-1.109v-1.094c0-.55.398-1.02.94-1.11l.894-.149c.424-.07.765-.383.93-.78.165-.398.143-.854-.107-1.204l-.527-.738a1.125 1.125 0 01.12-1.45l.773-.773a1.125 1.125 0 011.45-.12l.737.527c.35.25.807.272 1.204.107.397-.165.71-.505.78-.929l.15-.894z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
              {/* Personnel Selector */}
              {isAdmin && personnelList.length > 0 && (
                <select
                  value={activePersonnelId || ""}
                  onChange={e => setSelectedPersonnelId(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 shadow-sm"
                >
                  {personnelList.filter(p => p.status !== "Inactive" || p.id === activePersonnelId).map(p => (
                    <option key={p.id} value={p.id}>{p.name} ({p.role})</option>
                  ))}
                </select>
              )}

              {/* Period Filter */}
              <div className="flex flex-wrap items-center gap-1 bg-slate-50 p-1 rounded-xl border border-slate-200 shadow-sm">
                {["all", "today", "week", "month", "custom"].map(p => (
                  <button
                    key={p}
                    onClick={() => setPeriod(p)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${period === p ? "bg-white text-blue-700 shadow-sm ring-1 ring-slate-200/50" : "text-slate-500 hover:text-slate-700 hover:bg-slate-100"
                      }`}
                  >
                    {p.charAt(0).toUpperCase() + p.slice(1)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {settingsOpen && (
            <AccountSettingsModal
              open={settingsOpen}
              onClose={() => setSettingsOpen(false)}
              startDate={ledgerStartDate}
              setStartDate={setLedgerStartDate}
            />
          )}

          {period === "custom" && (
            <div className="flex items-center gap-3 bg-white p-4 rounded-2xl border border-slate-100 shadow-sm w-fit">
              <input type="date" value={customStart} onChange={e => setCustomStart(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-200" />
              <span className="text-slate-400 font-medium">to</span>
              <input type="date" value={customEnd} onChange={e => setCustomEnd(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-200" />
            </div>
          )}

          {ledgerStartDate && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
              <span>
                Showing transactions from <strong>{ledgerStartDate}</strong> onward (earlier entries are hidden).
              </span>
              <button
                type="button"
                onClick={() => setLedgerStartDate("")}
                className="font-bold text-amber-800 underline hover:text-amber-950 cursor-pointer"
              >
                Show All History
              </button>
            </div>
          )}

          {period !== "all" && currentBalance > 0 && unsettledCount === 0 && totalUnsettledAllTime > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-900">
              <span>
                <strong>{fmt(currentBalance)}</strong> unpaid balance is from an earlier period ({totalUnsettledAllTime} unsettled {totalUnsettledAllTime === 1 ? "entry" : "entries"} outside &ldquo;{period}&rdquo;).
              </span>
              <button
                type="button"
                onClick={() => { setPeriod("all"); setViewFilter("unsettled"); }}
                className="font-bold text-blue-700 underline hover:text-blue-950 cursor-pointer"
              >
                View All Unsettled
              </button>
            </div>
          )}

          {/* Stats */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <StatCard label="Total Earned (All Time)" value={fmt(totalEarned)} icon="💰" color="blue" />
            <StatCard label="Total Paid (Settled)" value={fmt(totalPaid)} icon="📉" color="slate" />
            <StatCard
              label={currentBalance <= 0 ? "Account Balance (Fully Settled)" : "Pending to Pay (Outstanding)"}
              value={fmt(currentBalance)}
              icon={currentBalance > 0 ? "⏳" : "✅"}
              color={currentBalance > 0 ? "emerald" : "slate"}
            />
          </div>

          {/* Period Paid vs Pending Summary & Overtime Breakdown */}
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="rounded-xl bg-emerald-50 border border-emerald-100 px-3.5 py-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Paid Trips ({period})</p>
                  <p className="text-sm font-black text-emerald-900">
                    {periodStats.paidTripsCount} {periodStats.paidTripsCount === 1 ? "trip" : "trips"} · {fmt(periodStats.paidTripsAmount)}
                  </p>
                </div>
                <div className="rounded-xl bg-amber-50 border border-amber-100 px-3.5 py-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700">Pending Trips ({period})</p>
                  <p className="text-sm font-black text-amber-900">
                    {periodStats.pendingTripsCount} {periodStats.pendingTripsCount === 1 ? "trip" : "trips"} · {fmt(periodStats.pendingTripsAmount)}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Period Earned / Paid</p>
                  <p className="text-sm font-black text-slate-800">
                    +{fmt(periodStats.periodEarned)} / -{fmt(periodStats.periodPaid)}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowOvertime(v => !v)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                {showOvertime ? "Hide Monthly Breakdown ▲" : `Overtime Breakdown (${monthlyBreakdown.length} mos) ▼`}
              </button>
            </div>

            {showOvertime && (
              <div className="overflow-x-auto rounded-xl border border-slate-100">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="px-4 py-2.5">Month</th>
                      <th className="px-4 py-2.5 text-center">Trips</th>
                      <th className="px-4 py-2.5 text-center">Paid / Pending</th>
                      <th className="px-4 py-2.5 text-right">Earned</th>
                      <th className="px-4 py-2.5 text-right">Paid</th>
                      <th className="px-4 py-2.5 text-right">Pending Unpaid</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {monthlyBreakdown.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-6 text-center text-slate-400">No monthly records yet.</td>
                      </tr>
                    ) : monthlyBreakdown.map(m => (
                      <tr key={m.monthKey} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 font-bold text-slate-800">{m.monthLabel}</td>
                        <td className="px-4 py-2.5 text-center font-semibold text-slate-600">{m.tripCount}</td>
                        <td className="px-4 py-2.5 text-center">
                          <span className="text-emerald-700 font-bold">{m.paidTripsCount} paid</span>
                          <span className="text-slate-300 mx-1">/</span>
                          <span className="text-amber-700 font-bold">{m.pendingTripsCount} pending</span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold text-emerald-600">{fmt(m.earned)}</td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold text-slate-600">{fmt(m.paid)}</td>
                        <td className={`px-4 py-2.5 text-right font-mono font-black ${m.pendingAmount > 0 ? "text-amber-600" : "text-slate-400"}`}>
                          {fmt(m.pendingAmount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Ledger List */}
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/50 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-bold text-slate-800">Transaction History</h3>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-200/70 text-slate-600">
                  {filteredGroupedLedger.length} {filteredGroupedLedger.length === 1 ? "entry" : "entries"}
                </span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search trip #, date, notes…"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 focus:border-blue-500 focus:outline-none w-48"
                />
              </div>

              {/* Status View Toggle */}
              <div className="flex bg-slate-200/60 p-1 rounded-xl shadow-inner text-xs font-bold self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setViewFilter("unsettled")}
                  className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${viewFilter === "unsettled"
                    ? "bg-white text-emerald-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                    }`}
                >
                  <span>⏳ Unsettled Only</span>
                  {unsettledCount > 0 ? (
                    <span className="px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black">
                      {unsettledCount}
                    </span>
                  ) : (
                    <span className="text-emerald-500 font-normal">✓</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setViewFilter("all")}
                  className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${viewFilter === "all"
                    ? "bg-white text-blue-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                    }`}
                >
                  <span>📋 All History</span>
                  <span className="text-[10px] text-slate-400 font-semibold">({allCount})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewFilter("settled")}
                  className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${viewFilter === "settled"
                    ? "bg-white text-slate-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                    }`}
                >
                  <span>✓ Settled Only</span>
                  <span className="text-[10px] text-slate-400 font-semibold">({settledCount})</span>
                </button>
              </div>
            </div>

            {/* Mobile View: Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredGroupedLedger.map((row, idx) => {
                const isSettled = row.settledStatus === "settled";
                const isPartial = row.settledStatus === "partial";
                const isPayment = row.type === "payment";

                if (!row.isGroup) {
                  return (
                    <div key={row.id || idx} className={`p-4 transition-all ${isSettled
                      ? "bg-slate-50/40 opacity-70 hover:opacity-100 border-l-2 border-slate-300"
                      : isPartial
                        ? "bg-amber-50/30 border-l-4 border-amber-400 shadow-sm"
                        : isPayment
                          ? "bg-blue-50/20 border-l-4 border-blue-400 shadow-sm"
                          : "bg-white border-l-4 border-emerald-500 shadow-sm"
                      }`}>
                      <div className="flex items-start justify-between mb-2">
                        <div>
                          <div className="flex items-center gap-1.5 mb-1">
                            <span className="text-xs font-black text-slate-400">{row.date}</span>
                            {isSettled ? (
                              <span className="text-[10px] font-bold text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full">✓ Settled</span>
                            ) : isPartial ? (
                              <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">⏳ Partial ({fmt(row.unpaidAmount)} left)</span>
                            ) : isPayment ? (
                              <span className="text-[10px] font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full">💸 Paid</span>
                            ) : (
                              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">⏳ Unpaid</span>
                            )}
                          </div>
                          <Badge color={row.type === "earning" ? "emerald" : "rose"}>
                            {row.type === "earning" ? "Earning" : "Payment"}
                          </Badge>
                        </div>
                        <div className="text-right">
                          <div className={`font-black ${row.type === "earning" ? "text-emerald-600" : "text-rose-600"}`}>
                            {row.type === "payment" ? "-" : "+"}{fmt(row.amount)}
                          </div>
                          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wide mt-1">Bal: {fmt(row.runningBalance)}</div>
                        </div>
                      </div>
                      <p className="text-sm text-slate-600 mt-2">{row.notes}</p>

                      {isAdmin && (
                        <div className="flex items-center gap-3 mt-3 pt-3 border-t border-slate-50">
                          <button onClick={() => handleEdit(row)} className="text-xs font-bold text-blue-600 px-3 py-1.5 bg-blue-50 rounded-lg">Edit</button>
                          <button onClick={() => handleDelete(row)} className="text-xs font-bold text-rose-600 px-3 py-1.5 bg-rose-50 rounded-lg">Delete</button>
                        </div>
                      )}
                    </div>
                  );
                }

                const isExpanded = expandedTrips.has(row.trip_id);
                return (
                  <div key={row.trip_id} className={`p-4 transition-all ${isSettled
                    ? "bg-slate-50/40 opacity-70 hover:opacity-100 border-l-2 border-slate-300"
                    : isPartial
                      ? "bg-amber-50/30 border-l-4 border-amber-400 shadow-sm"
                      : "bg-white border-l-4 border-emerald-500 shadow-sm"
                    }`}>
                    <div
                      className="flex items-start justify-between cursor-pointer"
                      onClick={() => toggleTrip(row.trip_id)}
                    >
                      <div>
                        <div className="flex items-center gap-1.5 mb-1">
                          <span className="text-xs font-black text-slate-400">{row.date}</span>
                          {isSettled ? (
                            <span className="text-[10px] font-bold text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full">✓ Settled</span>
                          ) : isPartial ? (
                            <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">⏳ Partial ({fmt(row.unpaidAmount)} left)</span>
                          ) : (
                            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">⏳ Unpaid</span>
                          )}
                        </div>
                        <Badge color="purple">Trip Earnings</Badge>
                        <p className="text-sm font-semibold text-slate-800 mt-1">{row.notes}</p>
                      </div>
                      <div className="text-right">
                        <div className="font-black text-emerald-600">+{fmt(row.earnings)}</div>
                        <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wide mt-1">Bal: {fmt(row.runningBalance)}</div>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="mt-3 pl-4 border-l-2 border-slate-200 space-y-3">
                        {row.items.map(item => (
                          <div key={item.id} className="text-xs">
                            <div className="flex justify-between items-center mb-1">
                              <span className="font-bold text-slate-600">{item.notes}</span>
                              <span className="font-bold text-emerald-600">+{fmt(item.amount)}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              {filteredGroupedLedger.length === 0 && (
                <div className="p-8 text-center text-slate-400">
                  {viewFilter === "unsettled" ? (
                    <div>
                      <div className="w-12 h-12 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center text-xl font-bold mx-auto mb-2">
                        ✓
                      </div>
                      <p className="text-sm font-bold text-slate-700">All Caught Up!</p>
                      <p className="text-xs text-slate-500 mt-1">All earnings are settled. No pending payments.</p>
                      <button onClick={() => setViewFilter("all")} className="mt-3 text-xs font-bold text-blue-600 underline">View all history</button>
                    </div>
                  ) : (
                    <p>No transactions found for this period.</p>
                  )}
                </div>
              )}
            </div>

            {/* Desktop View: Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-600">
                <thead className="bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-5 py-3.5">Date</th>
                    <th className="px-5 py-3.5">Status</th>
                    <th className="px-5 py-3.5">Type</th>
                    <th className="px-5 py-3.5">Notes</th>
                    <th className="px-5 py-3.5 text-right">Debit (-)</th>
                    <th className="px-5 py-3.5 text-right">Credit (+)</th>
                    <th className="px-5 py-3.5 text-right">Balance</th>
                    {isAdmin && <th className="px-5 py-3.5 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredGroupedLedger.map((row, idx) => {
                    const isSettled = row.settledStatus === "settled";
                    const isPartial = row.settledStatus === "partial";
                    const isPayment = row.type === "payment";

                    if (!row.isGroup) {
                      return (
                        <tr key={row.id || idx} className={`transition-colors group ${isSettled ? "opacity-65 hover:opacity-100 bg-slate-50/20 hover:bg-slate-50" : "hover:bg-slate-50"
                          }`}>
                          <td className="px-5 py-3.5 whitespace-nowrap font-semibold text-slate-700">{row.date}</td>
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            {isSettled ? (
                              <span className="inline-flex items-center text-[11px] font-bold text-slate-500 bg-slate-100 border border-slate-200 px-2.5 py-0.5 rounded-full">✓ Settled</span>
                            ) : isPartial ? (
                              <span className="inline-flex items-center text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">⏳ Partial ({fmt(row.unpaidAmount)} left)</span>
                            ) : isPayment ? (
                              <span className="inline-flex items-center text-[11px] font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded-full">💸 Paid</span>
                            ) : (
                              <span className="inline-flex items-center text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">⏳ Unpaid</span>
                            )}
                          </td>
                          <td className="px-5 py-3.5">
                            <Badge color={row.type === "earning" ? "emerald" : "rose"}>
                              {row.type === "earning" ? "Earning" : "Payment"}
                            </Badge>
                          </td>
                          <td className="px-5 py-3.5 truncate max-w-[250px]">{row.notes}</td>
                          <td className="px-5 py-3.5 text-right text-rose-500 font-bold">
                            {row.type === "payment" ? fmt(row.amount) : "—"}
                          </td>
                          <td className="px-5 py-3.5 text-right text-emerald-600 font-bold">
                            {row.type === "earning" ? fmt(row.amount) : "—"}
                          </td>
                          <td className="px-5 py-3.5 text-right font-black text-slate-800">{fmt(row.runningBalance)}</td>
                          {isAdmin && (
                            <td className="px-5 py-3.5 text-right">
                              <div className="flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                <button onClick={() => handleEdit(row)} className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors" title="Edit">
                                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                                </button>
                                <button onClick={() => handleDelete(row)} className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors" title="Delete">
                                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    }

                    const isExpanded = expandedTrips.has(row.trip_id);
                    return (
                      <React.Fragment key={row.trip_id}>
                        <tr
                          onClick={() => toggleTrip(row.trip_id)}
                          className={`transition-colors cursor-pointer border-b border-slate-100 ${isSettled ? "opacity-65 hover:opacity-100 bg-slate-50/20 hover:bg-slate-100" : "bg-slate-50/50 hover:bg-slate-100"
                            }`}
                        >
                          <td className="px-5 py-3.5 whitespace-nowrap font-semibold text-slate-700">
                            {row.date}
                          </td>
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            {isSettled ? (
                              <span className="inline-flex items-center text-[11px] font-bold text-slate-500 bg-slate-100 border border-slate-200 px-2.5 py-0.5 rounded-full">✓ Settled</span>
                            ) : isPartial ? (
                              <span className="inline-flex items-center text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">⏳ Partial ({fmt(row.unpaidAmount)} left)</span>
                            ) : (
                              <span className="inline-flex items-center text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">⏳ Unpaid</span>
                            )}
                          </td>
                          <td className="px-5 py-3.5">
                            <Badge color="purple">Trip Earnings</Badge>
                          </td>
                          <td className="px-5 py-3.5 font-bold text-slate-800 flex items-center gap-2">
                            {row.notes}
                            <span className={`text-[10px] bg-slate-200 text-slate-500 rounded-full p-0.5 transition-transform ${isExpanded ? "rotate-180" : ""}`}>
                              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M19 9l-7 7-7-7" /></svg>
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-right text-slate-300 font-medium">—</td>
                          <td className="px-5 py-3.5 text-right text-emerald-600 font-bold">
                            {row.earnings > 0 ? fmt(row.earnings) : "—"}
                          </td>
                          <td className="px-5 py-3.5 text-right font-black text-slate-800">{fmt(row.runningBalance)}</td>
                          {isAdmin && <td className="px-5 py-3.5"></td>}
                        </tr>

                        {isExpanded && row.items.map(item => (
                          <tr key={item.id} className="bg-white text-xs border-b border-slate-50 last:border-b-0">
                            <td className="px-5 py-2 pl-10 text-slate-400 font-medium">{item.date}</td>
                            <td className="px-5 py-2"></td>
                            <td className="px-5 py-2">
                              <span className="px-2 py-0.5 rounded border border-slate-200 text-slate-500 bg-slate-50 font-semibold uppercase tracking-wider">
                                Item
                              </span>
                            </td>
                            <td className="px-5 py-2 text-slate-600 truncate max-w-[250px] font-medium">{item.notes}</td>
                            <td className="px-5 py-2 text-right text-slate-300">—</td>
                            <td className="px-5 py-2 text-right text-emerald-500 font-bold">{fmt(item.amount)}</td>
                            <td className="px-5 py-2 text-right text-slate-300">...</td>
                            {isAdmin && <td className="px-5 py-2"></td>}
                          </tr>
                        ))}
                      </React.Fragment>
                    );
                  })}
                  {filteredGroupedLedger.length === 0 && (
                    <tr>
                      <td colSpan={isAdmin ? 8 : 7} className="px-5 py-12 text-center text-slate-400">
                        {viewFilter === "unsettled" ? (
                          <div>
                            <div className="w-12 h-12 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center text-xl font-bold mx-auto mb-2">
                              ✓
                            </div>
                            <p className="text-base font-bold text-slate-700">All Caught Up!</p>
                            <p className="text-xs text-slate-500 mt-1">All earnings are settled. No pending payments.</p>
                            <button onClick={() => setViewFilter("all")} className="mt-3 text-xs font-bold text-blue-600 underline">View all transaction history</button>
                          </div>
                        ) : (
                          "No transactions found for this period."
                        )}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {modalOpen && (
            <PersonnelTransactionModal
              open={modalOpen}
              onClose={() => { setModalOpen(false); setEditingEntry(null); }}
              personnel={personnel}
              initialData={editingEntry}
            />
          )}

          {clearModalOpen && (
            <ClearUnpaidModal
              open={clearModalOpen}
              onClose={() => setClearModalOpen(false)}
              personnel={personnel}
              outstandingAmount={currentBalance}
              unsettledCount={unsettledCount}
              onCleared={(freshDate) => {
                if (freshDate) setLedgerStartDate(freshDate);
              }}
            />
          )}
        </div>
      )
      }
    </div >
  );
}
