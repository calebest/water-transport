import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { tripService } from "./services/trips";
import { locationService } from "./services/locations";
import { vehicleService } from "./services/vehicles";
import { personnelService } from "./services/personnel";
import { maintenanceService } from "./services/maintenance";
import { settingsService } from "./services/settings";
import { complaintService } from "./services/complaints";

import { brokerService } from "./services/brokers";
import { paymentRecordsService } from "./services/paymentRecords";
import { Badge, Modal } from "./components/ui";
import TripReviewModal from "./components/TripReviewModal";
import TripForm from "./components/TripForm";

import LoginPage from "./pages/Login";
import DashboardPage from "./pages/Dashboard";
import TripsPage from "./pages/Trips";
import LocationsPage from "./pages/Locations";
import ReportsPage from "./pages/Reports";
import PaymentRecordsPage from "./pages/PaymentRecords";
import FinancialReconciliationPage from "./pages/FinancialReconciliation";
import { financialDeductionsService } from "./services/financialDeductions";
import { dailyMileageService } from "./services/dailyMileage";
import { getThemeById } from "./utils/dashboardThemes";

import BackupPage from "./pages/Backup";
import UsersPage from "./pages/Users";
import VehiclesPage from "./pages/Vehicles";
import PersonnelPage from "./pages/Personnel";
import BrokerAccountPage from "./pages/BrokerAccount";
import BrokerReconciliationPage from "./pages/BrokerReconciliation";
import PersonnelAccountPage from "./pages/PersonnelAccount";
import MaintenancePage from "./pages/Maintenance";
import SettingsPage from "./pages/Settings";
import BrokersPage from "./pages/Brokers";
import PublicWebsite from "./pages/PublicWebsite";
import WebsiteCMS from "./pages/WebsiteCMS";
import MarketingStudioPage from "./pages/MarketingStudio";
import AIAssistantPage from "./pages/AIAssistant";
import DailyMileagePage from "./pages/DailyMileage";
import ActivityLogsPage from "./pages/ActivityLogs";

import "./App.css";

const NAV_ITEMS = [
  { id: "dashboard", label: "Dashboard", icon: "📊", roleAccess: ["admin", "manager", "owner", "broker", "driver", "conductor"], group: "Dashboard" },
  { id: "ai-assistant", label: "AI Assistant", icon: "🤖", roleAccess: ["admin", "manager", "owner"], group: "Operations" },
  { id: "trips", label: "Trips", icon: "🚛", roleAccess: ["admin", "manager", "owner", "broker", "driver", "conductor"], group: "Operations" },
  { id: "daily-mileage", label: "Daily Mileage", icon: "🛣️", roleAccess: ["admin", "manager", "owner", "driver", "conductor"], group: "Operations" },
  { id: "locations", label: "Locations", icon: "📍", roleAccess: ["admin", "manager", "owner"], group: "Operations" },
  { id: "vehicles", label: "Vehicles", icon: "🚚", roleAccess: ["admin", "manager", "owner", "broker", "driver", "conductor"], group: "Operations" },
  { id: "maintenance", label: "Maintenance", icon: "🔧", roleAccess: ["admin", "manager", "owner", "driver", "conductor"], group: "Operations" },

  { id: "financial-reconciliation", label: "Reconciliation", icon: "⚖️", roleAccess: ["admin", "manager", "owner"], group: "Finance" },
  { id: "payment-records", label: "Payment Records", icon: "💰", roleAccess: ["admin", "manager", "owner"], group: "Finance" },
  { id: "broker-account", label: "Broker Ledger", icon: "🏢", roleAccess: ["admin", "manager", "owner", "broker"], group: "Finance" },
  { id: "broker-reconcile", label: "Close Period", icon: "✔️", roleAccess: ["admin", "manager", "owner"], group: "Finance" },
  { id: "reports", label: "Reports", icon: "📄", roleAccess: ["admin", "manager", "owner", "driver", "conductor"], group: "Finance" },

  { id: "personnel-account", label: "My Account", icon: "💳", roleAccess: ["admin", "manager", "owner", "driver", "conductor"], group: "Team & Contacts" },
  { id: "personnel", label: "Personnel", icon: "👤", adminOnly: true, group: "Team & Contacts" },
  { id: "brokers", label: "Brokers", icon: "🤝", adminOnly: true, group: "Team & Contacts" },
  { id: "users", label: "Users", icon: "👥", mainAdminOnly: true, group: "Team & Contacts" },

  { id: "marketing-studio", label: "Cards & Posters", icon: "📇", roleAccess: ["admin", "manager", "owner"], group: "System" },
  { id: "website-cms", label: "Website CMS", icon: "🌐", mainAdminOnly: true, group: "System" },
  { id: "activity-logs", label: "Change Logs", icon: "📜", mainAdminOnly: true, group: "System" },
  { id: "settings", label: "Settings", icon: "⚙️", mainAdminOnly: true, group: "System" },
  { id: "backup", label: "Backup", icon: "💾", mainAdminOnly: true, group: "System" },
];

const ROUTE_BY_PATH = NAV_ITEMS.reduce((routes, item) => {
  routes[`/${item.id}`] = item.id;
  return routes;
}, {
  "/": "dashboard",
  "/dashboard": "dashboard",
  "/ai": "ai-assistant",
  "/ai-assistant": "ai-assistant",
  "/bolas": "ai-assistant",
  "/daily-mileage": "daily-mileage",
  "/mileage": "daily-mileage",
  "/website": "website-cms",
  "/branding": "marketing-studio",
  "/cards": "marketing-studio",
  "/posters": "marketing-studio",
  "/activity-logs": "activity-logs",
  "/logs": "activity-logs",
});

const getPageFromPath = () => {
  const normalized = window.location.pathname.replace(/\/+$/, "") || "/";
  return ROUTE_BY_PATH[normalized.toLowerCase()] || "dashboard";
};

const getPathForPage = (page) => (page === "dashboard" ? "/" : `/${page}`);

function Layout({ trips, locations, vehicles, allVehicles = [], personnel, maintenance, settings, complaints, brokers = [], paymentRecords = [], financialDeductions = [], dailyMileage = [], isLinkedInactive = false, refreshTrips, refreshPaymentRecords, refreshFinancialDeductions, refreshDailyMileage }) {
  const { user, profile, logout, isMainAdmin, isManager, isAdmin, isOwner, isPrivileged, personnelId, canAddTrips, userId } = useAuth();
  const [page, setPage] = useState(getPageFromPath);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [reviewTrip, setReviewTrip] = useState(null);
  const [tripEditTrip, setTripEditTrip] = useState(null);
  const [viewingWebsite, setViewingWebsite] = useState(false);

  // System-wide Visual Theme
  const themeKey = settings?.dashboardTheme || (typeof window !== "undefined" ? localStorage.getItem("wt_dashboard_theme") : "glacier") || "glacier";
  const currentTheme = getThemeById(themeKey);
  const shell = currentTheme.shell;

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.setAttribute("data-theme", currentTheme.id);
    }
  }, [currentTheme.id]);

  const [globalVehicle, setGlobalVehicle] = useState(() => {
    return localStorage.getItem("wt_global_vehicle") || "all";
  });
  const handleSetGlobalVehicle = useCallback((v) => {
    setGlobalVehicle(v);
    localStorage.setItem("wt_global_vehicle", v);
  }, []);

  useEffect(() => {
    if (!isMainAdmin && globalVehicle !== "all" && !vehicles.some(v => v.plate === globalVehicle)) {
      handleSetGlobalVehicle("all");
    }
  }, [isMainAdmin, globalVehicle, vehicles, handleSetGlobalVehicle]);

  const navigateToPage = useCallback((nextPage, { replace = false } = {}) => {
    const path = getPathForPage(nextPage);
    setPage(nextPage);
    if (window.location.pathname !== path) {
      window.history[replace ? "replaceState" : "pushState"](null, "", path);
    }
  }, []);

  useEffect(() => {
    const handlePopState = () => setPage(getPageFromPath());
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Count trips pending admin approval
  const pendingCount = isPrivileged
    ? trips.filter(t => t.approvalStatus === "pending" || t.approvalStatus === "pending_edit").length
    : 0;

  // Browser notification when new pending trips arrive
  const prevPendingRef = useRef(pendingCount);
  useEffect(() => {
    if (!isPrivileged) return;
    // Request permission once
    if (Notification.permission === "default") {
      Notification.requestPermission();
    }
    // Fire notification if count increased
    if (pendingCount > prevPendingRef.current && Notification.permission === "granted") {
      const pendingLabel = isAdmin ? "awaiting your approval" : "available to review";
      new Notification("Mount Kenya Water Distributors", {
        body: `${pendingCount} trip${pendingCount > 1 ? "s" : ""} ${pendingLabel}.`,
        icon: "/favicon.svg",
      });
    }
    prevPendingRef.current = pendingCount;
  }, [pendingCount, isPrivileged]);

  // Bolas AI Enabled Status (defaults to true unless disabled in settings or localStorage)
  const isAIEnabled = settings?.enableAIAssistant !== false &&
    (typeof window === "undefined" || localStorage.getItem("wt_enable_ai_assistant") !== "false");

  const navItems = NAV_ITEMS.filter(n => {
    if (n.id === "ai-assistant" && !isAIEnabled) return false;
    if (n.mainAdminOnly) return isMainAdmin;
    if (n.adminOnly) return isAdmin;
    if (n.roleAccess) return n.roleAccess.includes(profile?.role);
    return true;
  });
  const activePage = navItems.some(n => n.id === page) ? page : (navItems[0]?.id || "dashboard");
  const activeNavItem = navItems.find(n => n.id === activePage) || navItems[0];
  const primaryMobileIds = new Set(["dashboard", "trips", "reports", "personnel-account"]);
  const mobileNavItems = navItems.filter(n => primaryMobileIds.has(n.id)).slice(0, 3);
  const hasHiddenActivePage = !mobileNavItems.some(n => n.id === activePage);

  const [openGroups, setOpenGroups] = useState(() => {
    return {
      "Operations": true,
      "Finance": true,
      "Team & Contacts": true,
      "System": false,
    };
  });

  const toggleGroupOpen = useCallback((groupName) => {
    setOpenGroups(prev => ({
      ...prev,
      [groupName]: !prev[groupName]
    }));
  }, []);

  useEffect(() => {
    if (activeNavItem?.group && activeNavItem.group !== "Dashboard") {
      setOpenGroups(prev => prev[activeNavItem.group] ? prev : ({ ...prev, [activeNavItem.group]: true }));
    }
  }, [activeNavItem?.group]);

  const groupedNavItems = useMemo(() => {
    // We want to maintain a specific group order, e.g., Dashboard, Operations, Finance, Team, System
    const order = ["Dashboard", "Operations", "Finance", "Team & Contacts", "System"];
    const groups = navItems.reduce((acc, item) => {
      const g = item.group || "Other";
      if (!acc[g]) acc[g] = [];
      acc[g].push(item);
      return acc;
    }, {});

    // Sort keys based on `order`
    return Object.keys(groups)
      .sort((a, b) => {
        const idxA = order.indexOf(a);
        const idxB = order.indexOf(b);
        if (idxA === -1 && idxB === -1) return 0;
        if (idxA === -1) return 1;
        if (idxB === -1) return -1;
        return idxA - idxB;
      })
      .map(key => ({ group: key, items: groups[key] }));
  }, [navItems]);

  const openTripReview = useCallback((trip, editMode = false) => {
    if (editMode) {
      setTripEditTrip(trip);
      setReviewTrip(null);
      return;
    }
    setReviewTrip(trip);
  }, []);

  const handleMarkTripPaid = useCallback(async (trip) => {
    if (!trip) return;
    await tripService.markPaid(trip.id, Number(trip.revenue || 0), "Paid");
    if (refreshTrips) refreshTrips();
  }, [refreshTrips]);

  const handleApproveTrip = useCallback(async (trip) => {
    if (!trip) return;
    try {
      await tripService.approve(trip.id, trip, {});
      if (refreshTrips) refreshTrips();
      setReviewTrip(null);
    } catch (e) {
      alert("Error approving trip: " + e.message);
    }
  }, [refreshTrips]);

  const handleRejectTrip = useCallback(async (trip, reason) => {
    if (!trip) return;
    try {
      await tripService.reject(trip.id, trip, reason || "Rejected by administrator.");
      if (refreshTrips) refreshTrips();
      setReviewTrip(null);
    } catch (e) {
      alert("Error rejecting trip: " + e.message);
    }
  }, [refreshTrips]);

  const canEditTrip = useCallback((trip) => {
    if (!trip) return false;
    if (isAdmin || isOwner) return true;
    if (canAddTrips) {
      return !trip.approvalStatus || trip.approvalStatus === "approved" || trip.approvalStatus === "pending" || trip.approvalStatus === "rejected";
    }
    return false;
  }, [isAdmin, isOwner, canAddTrips]);

  const handleSaveTripEdit = useCallback(async (form) => {
    if (!tripEditTrip) return;
    await tripService.update(tripEditTrip.id, form, {
      isAdmin,
      directApproval: settings?.directApproval,
      isPending: tripEditTrip?.approvalStatus === "pending" || tripEditTrip?.approvalStatus === "rejected",
    });
    if (refreshTrips) refreshTrips();
  }, [isAdmin, settings?.directApproval, tripEditTrip, refreshTrips]);

  useEffect(() => {
    if (page !== activePage) {
      navigateToPage(activePage, { replace: true });
    }
  }, [activePage, navigateToPage, page]);

  const pages = {
    dashboard: (
      <DashboardPage
        trips={trips}
        vehicles={vehicles}
        settings={settings}
        onOpenTripReview={openTripReview}
        onMarkTripPaid={isAdmin ? handleMarkTripPaid : null}
        onGoToTrips={() => navigateToPage("trips")}
        onGoToPayments={isPrivileged ? () => navigateToPage("payment-records") : null}
        onGoToReconciliation={isPrivileged ? () => navigateToPage("financial-reconciliation") : null}
        onGoToMarketing={isPrivileged ? () => navigateToPage("marketing-studio") : null}
        onGoToSettings={isMainAdmin ? () => navigateToPage("settings") : null}
        onGoToAIAssistant={isPrivileged && isAIEnabled ? () => navigateToPage("ai-assistant") : null}
        globalVehicle={globalVehicle}
        setGlobalVehicle={handleSetGlobalVehicle}
      />
    ),
    "ai-assistant": isAIEnabled ? (
      <AIAssistantPage
        trips={trips}
        vehicles={vehicles}
        paymentRecords={paymentRecords}
        financialDeductions={financialDeductions}
        maintenance={maintenance}
        brokers={brokers}
        personnel={personnel}
        settings={settings}
        onNavigateToSettings={() => navigateToPage("settings")}
      />
    ) : (
      <div className="max-w-2xl mx-auto py-16 px-4 text-center space-y-4">
        <div className="h-16 w-16 mx-auto rounded-3xl bg-slate-100 text-slate-400 flex items-center justify-center text-3xl shadow-xs">
          🤖
        </div>
        <h2 className="text-xl font-bold text-slate-800">Bolas AI is Turned Off</h2>
        <p className="text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
          The AI Assistant has been disabled in System Settings. An administrator or director can turn it back on at any time.
        </p>
        <div className="pt-2 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => navigateToPage("dashboard")}
            className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors cursor-pointer shadow-xs"
          >
            Return to Dashboard
          </button>
          {(isAdmin || isOwner) && (
            <button
              type="button"
              onClick={() => navigateToPage("settings")}
              className="px-4 py-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold hover:bg-indigo-100 transition-colors cursor-pointer"
            >
              Configure in Settings
            </button>
          )}
        </div>
      </div>
    ),
    trips: <TripsPage trips={trips} locations={locations} vehicles={vehicles} personnel={personnel} settings={settings} brokers={brokers} onOpenTripReview={openTripReview} refreshTrips={refreshTrips} globalVehicle={globalVehicle} setGlobalVehicle={handleSetGlobalVehicle} />,
    "daily-mileage": (
      <DailyMileagePage
        vehicles={vehicles}
        mileageRecords={dailyMileage}
        refreshMileage={refreshDailyMileage}
      />
    ),
    locations: <LocationsPage locations={locations} />,
    vehicles: <VehiclesPage vehicles={vehicles} trips={trips} locations={locations} personnel={personnel} brokers={brokers} settings={settings} onOpenTripReview={openTripReview} />,
    personnel: <PersonnelPage personnel={personnel} trips={trips} />,
    "financial-reconciliation": (
      <FinancialReconciliationPage
        trips={trips}
        vehicles={vehicles}
        globalVehicle={globalVehicle}
        setGlobalVehicle={handleSetGlobalVehicle}
        paymentRecords={paymentRecords}
        financialDeductions={financialDeductions}
        refreshFinancialDeductions={refreshFinancialDeductions}
        refreshPaymentRecords={refreshPaymentRecords}
        onNavigateToPayments={() => navigateToPage("payment-records")}
      />
    ),
    "payment-records": <PaymentRecordsPage paymentRecords={paymentRecords} refreshPaymentRecords={refreshPaymentRecords} />,
    "broker-account": <BrokerAccountPage isAdmin={isAdmin} isMainAdmin={isMainAdmin} brokers={brokers} vehicles={vehicles} trips={trips} globalVehicle={globalVehicle} setGlobalVehicle={handleSetGlobalVehicle} linkedBrokerId={personnelId} />,
    "broker-reconcile": <BrokerReconciliationPage brokers={brokers} />,
    "personnel-account": <PersonnelAccountPage isAdmin={isAdmin} personnelId={personnelId} personnelList={personnel} />,
    maintenance: <MaintenancePage maintenance={maintenance} vehicles={vehicles} />,
    reports: <ReportsPage trips={trips} vehicles={vehicles} complaints={complaints} globalVehicle={globalVehicle} setGlobalVehicle={handleSetGlobalVehicle} />,
    backup: <BackupPage trips={trips} locations={locations} vehicles={vehicles} personnel={personnel} maintenance={maintenance} complaints={complaints} settings={settings} paymentRecords={paymentRecords} financialDeductions={financialDeductions} />,
    settings: <SettingsPage settings={settings} onNavigateToMarketing={() => navigateToPage("marketing-studio")} onNavigateToDashboard={() => navigateToPage("dashboard")} onNavigateToAI={() => navigateToPage("ai-assistant")} />,
    "marketing-studio": <MarketingStudioPage onNavigateToWebsite={() => setViewingWebsite(true)} />,
    users: <UsersPage personnel={personnel} brokers={brokers} vehicles={allVehicles} />,
    brokers: <BrokersPage brokers={brokers} />,
    "activity-logs": <ActivityLogsPage vehicles={allVehicles} globalVehicle={globalVehicle} setGlobalVehicle={handleSetGlobalVehicle} />,
    "website-cms": <WebsiteCMS onPreviewWebsite={() => setViewingWebsite(true)} />
  };

  if (viewingWebsite) {
    return (
      <PublicWebsite
        user={user}
        onReturnToDashboard={() => setViewingWebsite(false)}
      />
    );
  }

  return (
    <div className={`min-h-screen w-full min-w-0 overflow-x-clip flex transition-colors duration-300 ${shell.appBg}`}>
      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-slate-900/50 z-30 lg:hidden transition-opacity"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar / Drawer */}
      <aside className={`fixed inset-y-0 left-0 z-40 w-64 max-w-[85vw] ${shell.sidebarBg} transform transition-transform duration-300 ease-in-out lg:translate-x-0 ${mobileMenuOpen ? "translate-x-0" : "-translate-x-full"} flex flex-col`}>
        <div className={`p-5 ${shell.sidebarHeaderBorder}`}>
          <div className="flex items-center gap-3">
            <div className={`h-10 w-10 rounded-xl ${shell.logoBg} flex items-center justify-center text-xl`}>🚛</div>
            <div>
              <p className="text-xs font-black text-slate-800 leading-tight">Mount Kenya Water Distributors</p>
              <p className={`text-xs ${shell.logoSub || "text-slate-400"}`}>Manager</p>
            </div>
          </div>
          <div className="mt-4">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5 block">Active Vehicle</label>
            <div className="relative">
              <select
                value={globalVehicle}
                onChange={(e) => handleSetGlobalVehicle(e.target.value)}
                className={`w-full appearance-none rounded-xl bg-slate-50 border border-slate-200 pl-3 pr-8 py-2 text-sm font-bold text-slate-700 focus:outline-none ${shell.selectFocus} transition-all`}
              >
                <option value="all">All Vehicles</option>
                {vehicles?.map(v => <option key={v.id} value={v.plate}>{v.plate}</option>)}
              </select>
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-400">
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" /></svg>
              </div>
            </div>
          </div>
          <div className="mt-3">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setViewingWebsite(true);
              }}
              className={`w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl ${shell.websiteBtn} text-xs font-bold transition-all cursor-pointer`}
            >
              <span>🌐</span>
              <span>View Public Website</span>
            </button>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto p-3 space-y-3 scrollbar-thin">
          {/* Dashboard (Standalone Primary Link) */}
          <button
            type="button"
            onClick={() => {
              navigateToPage("dashboard");
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-bold transition-all cursor-pointer ${activePage === "dashboard"
              ? shell.navActive
              : `text-slate-600 ${shell.navInactiveHover}`
              }`}
          >
            <span className={activePage === "dashboard" ? shell.navActiveIcon : "text-slate-400 text-lg"}>📊</span>
            <span className="flex-1 text-left tracking-wide">Dashboard</span>
          </button>

          {/* Categorized Sections with Direct 1-Click Access to Every Single Page */}
          {groupedNavItems
            .filter(({ group }) => group !== "Dashboard")
            .map(({ group, items }) => {
              const isOpen = openGroups[group] !== false;
              const groupIcons = {
                "Operations": "🚛",
                "Finance": "💵",
                "Team & Contacts": "👥",
                "System": "⚙️"
              };
              const icon = groupIcons[group] || "📁";
              const groupPending = items.reduce((sum, it) => sum + (it.id === "trips" ? pendingCount : 0), 0);

              return (
                <div key={group} className="space-y-1">
                  {/* Category Header with Toggle Chevron */}
                  <button
                    type="button"
                    onClick={() => toggleGroupOpen(group)}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100/60 transition-colors cursor-pointer group select-none"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-sm opacity-80">{icon}</span>
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 group-hover:text-slate-800">
                        {group}
                      </span>
                      {groupPending > 0 && !isOpen && (
                        <span className="inline-flex items-center justify-center h-4 min-w-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-black">
                          {groupPending}
                        </span>
                      )}
                    </div>
                    <svg
                      className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${isOpen ? "rotate-90" : ""}`}
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5l7 7-7 7" />
                    </svg>
                  </button>

                  {/* Section Page Links */}
                  {isOpen && (
                    <div className="space-y-0.5 pl-1.5 border-l-2 border-slate-100 ml-3">
                      {items.map(item => {
                        const isActive = activePage === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              navigateToPage(item.id);
                              setMobileMenuOpen(false);
                            }}
                            className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${isActive
                              ? shell.navActive
                              : `text-slate-600 ${shell.navInactiveHover}`
                              }`}
                          >
                            <span className={isActive ? shell.navActiveIcon : "text-slate-400 text-base shrink-0"}>{item.icon}</span>
                            <span className="flex-1 text-left truncate">{item.label}</span>
                            {item.id === "trips" && pendingCount > 0 && (
                              <span className={`inline-flex items-center justify-center h-4.5 min-w-4.5 px-1 rounded-full text-[10px] font-black shadow-xs ${isActive ? "bg-white text-rose-600" : "bg-rose-500 text-white"
                                }`}>
                                {pendingCount}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
        </nav>
        <div className="p-4 border-t border-slate-100">
          <div className="flex items-center gap-3 mb-3">
            <div className={`h-8 w-8 rounded-full ${shell.avatarBg} flex items-center justify-center text-sm font-bold`}>
              {profile?.name?.charAt(0) || "?"}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-700 truncate">{profile?.name}</p>
              <p className="text-[10px] text-slate-400 truncate mb-1">{user?.email}</p>
              <Badge color={isMainAdmin ? "green" : isManager ? "purple" : isOwner ? "blue" : "slate"}>{profile?.role}</Badge>
            </div>
          </div>
          <button onClick={logout}
            className="w-full rounded-xl border border-slate-200 py-2 text-xs font-bold text-slate-500 hover:bg-slate-50 hover:text-rose-600 transition-colors">
            Sign Out
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 lg:ml-64 flex flex-col min-h-screen">
        <header className={`lg:hidden sticky top-0 z-20 flex flex-col min-w-0 ${shell.mobileHeaderBg}`}>
          <div className="flex min-w-0 items-center justify-between px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <button onClick={() => setMobileMenuOpen(true)} className="p-1 -ml-1 text-slate-500 hover:text-slate-800 focus:outline-none">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
              <div className="min-w-0">
                <div className="min-w-0 flex items-center gap-2">
                  <span className="text-xl">🚛</span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-black leading-tight text-slate-800">Mount Kenya Water Distributors</p>
                    <p className="truncate text-[11px] text-slate-500">{activeNavItem?.label || "Dashboard"}</p>
                  </div>
                </div>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Badge color={isMainAdmin ? "green" : isManager ? "purple" : isOwner ? "blue" : "slate"}>{profile?.role}</Badge>
              {pendingCount > 0 && (
                <span className="inline-flex items-center justify-center h-5 min-w-5 px-1 rounded-full bg-rose-500 text-white text-xs font-black">
                  {pendingCount}
                </span>
              )}
            </div>
          </div>
          <div className={`px-4 pb-3 border-t pt-2 flex items-center gap-3 ${shell.mobileVehicleBar}`}>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap">Vehicle</span>
            <div className="relative flex-1">
              <select
                value={globalVehicle}
                onChange={(e) => handleSetGlobalVehicle(e.target.value)}
                className={`w-full appearance-none rounded-lg bg-white border border-slate-200 pl-3 pr-8 py-1.5 text-xs font-bold text-slate-700 focus:outline-none ${shell.selectFocus} transition-all shadow-sm`}
              >
                <option value="all">All Vehicles</option>
                {vehicles?.map(v => <option key={v.id} value={v.plate}>{v.plate}</option>)}
              </select>
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-400">
                <svg className="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" /></svg>
              </div>
            </div>
          </div>
        </header>

        {/* Modern Sub-Nav Tabs */}
        {activeNavItem && activeNavItem.group !== "Dashboard" && (
          <div className={`${shell.subnavContainer} w-full shadow-[0_4px_20px_-10px_rgba(0,0,0,0.05)] sticky top-[68px] lg:top-0 z-10 transition-all`}>
            <div className="max-w-5xl mx-auto px-4 lg:px-8 py-2.5 lg:py-3">
              <div className="flex items-center gap-2 overflow-x-auto hide-scrollbar">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-400 hidden sm:inline-flex items-center gap-1.5 shrink-0 pr-1">
                  <span>{activeNavItem.group}</span>
                  <span className="text-slate-300">/</span>
                </span>
                <div className={`inline-flex p-1 space-x-1.5 ${shell.subnavTabBox} rounded-2xl shrink-0`}>
                  {groupedNavItems.find(g => g.group === activeNavItem.group)?.items.map(n => {
                    const isActive = activePage === n.id;
                    return (
                      <button
                        key={n.id}
                        onClick={() => navigateToPage(n.id)}
                        className={`relative flex items-center gap-2 whitespace-nowrap px-3.5 py-1.5 text-xs sm:text-sm font-bold rounded-xl transition-all duration-200 ease-out cursor-pointer ${isActive
                          ? shell.subnavActive
                          : "text-slate-500 hover:text-slate-800 hover:bg-slate-200/50"
                          }`}
                      >
                        <span className={`transition-transform duration-200 ${isActive ? 'scale-105 opacity-100' : 'opacity-70 grayscale'}`}>{n.icon}</span>
                        <span>{n.label}</span>
                        {n.id === "trips" && pendingCount > 0 && (
                          <span className={`ml-1 inline-flex items-center justify-center h-4.5 min-w-4.5 px-1.5 rounded-full text-[10px] font-black shadow-sm transition-all ${isActive ? shell.subnavBadge : "bg-rose-500 text-white shadow-rose-500/30"
                            }`}>
                            {pendingCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        <main className="flex-1 min-w-0 w-full p-3 lg:p-8 pb-24 lg:pb-8">
          <div className="w-full min-w-0 max-w-5xl mx-auto">
            {!isMainAdmin && !personnelId ? (
              <div className="max-w-lg mx-auto my-12 rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm space-y-3">
                <div className="h-14 w-14 mx-auto rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center text-2xl">
                  🔗
                </div>
                <h2 className="text-lg font-black text-slate-800">Profile Not Linked Yet</h2>
                <p className="text-sm text-slate-500 leading-relaxed">
                  Your account has not been linked to a profile yet. All information and records are hidden until an administrator links your profile.
                </p>
              </div>
            ) : isLinkedInactive ? (
              <div className="max-w-lg mx-auto my-12 rounded-3xl border border-amber-200 bg-white p-8 text-center shadow-sm space-y-3">
                <div className="h-14 w-14 mx-auto rounded-2xl bg-amber-50 text-amber-500 flex items-center justify-center text-2xl">
                  ⏸️
                </div>
                <h2 className="text-lg font-black text-slate-800">Profile Temporarily Inactive</h2>
                <p className="text-sm text-slate-500 leading-relaxed">
                  Your personnel profile is currently marked as Inactive. System information is temporarily hidden until an administrator marks your profile Active again.
                </p>
              </div>
            ) : (
              pages[activePage] || pages.dashboard
            )}
          </div>
        </main>

        <TripReviewModal
          open={!!reviewTrip}
          trip={reviewTrip}
          onClose={() => setReviewTrip(null)}
          onMarkPaid={isAdmin ? handleMarkTripPaid : undefined}
          onEditTrip={canEditTrip(reviewTrip) ? (trip) => openTripReview(trip, true) : undefined}
          onDuplicate={(trip) => {
            setReviewTrip(null);
            navigateToPage("trips");
            setTimeout(() => {
              window.dispatchEvent(new CustomEvent("trips:duplicate", { detail: trip }));
            }, 60);
          }}
          onApprove={isAdmin ? handleApproveTrip : undefined}
          onReject={isAdmin ? handleRejectTrip : undefined}
          brokers={brokers}
        />

        <Modal
          open={!!tripEditTrip}
          onClose={() => setTripEditTrip(null)}
          title={
            isAdmin
              ? "Edit Trip"
              : tripEditTrip?.approvalStatus === "rejected"
                ? "Resubmit Trip (Rejected — Edit & Resubmit)"
                : tripEditTrip?.approvalStatus === "pending"
                  ? "Edit Pending Trip"
                  : "Propose Trip Edit"
          }
          wide
        >
          {tripEditTrip && (
            <TripForm
              initial={tripEditTrip}
              locations={locations}
              personnel={personnel}
              brokers={brokers}
              vehicles={vehicles}
              settings={settings}
              onSave={handleSaveTripEdit}
              onCancel={() => setTripEditTrip(null)}
            />
          )}
        </Modal>

        <nav className="mobile-bottom-nav lg:hidden">
          <div className="grid grid-cols-4 gap-1">
            {mobileNavItems.map(item => (
              <button
                key={item.id}
                onClick={() => navigateToPage(item.id)}
                className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-[10px] font-bold transition-colors ${activePage === item.id ? shell.mobileActiveText : "text-slate-500"}`}
                aria-current={activePage === item.id ? "page" : undefined}
              >
                <span className={`flex h-9 w-9 items-center justify-center rounded-full text-base transition-colors ${activePage === item.id ? shell.mobileActiveIconBg : "bg-slate-100 text-slate-500"}`}>
                  {item.icon}
                </span>
                <span className="truncate leading-none">{item.label}</span>
              </button>
            ))}
            <button
              onClick={() => setMobileMenuOpen(true)}
              className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-[10px] font-bold transition-colors ${hasHiddenActivePage ? shell.mobileActiveText : "text-slate-500"}`}
              aria-label="Open more navigation"
            >
              <span className={`flex h-9 w-9 items-center justify-center rounded-full text-base transition-colors ${hasHiddenActivePage ? shell.mobileActiveIconBg : "bg-slate-100 text-slate-500"}`}>
                ☰
              </span>
              <span className="truncate leading-none">More</span>
            </button>
          </div>
        </nav>

        {/* Footer */}
        <footer className="hidden lg:block border-t border-slate-100 px-8 py-3 text-center text-[11px] text-slate-400">
          Designed by{" "}
          <span className={`font-semibold ${shell.footerText}`}>Cyber Vision Lab</span>
        </footer>
      </div>
    </div>
  );
}

function AppInner() {
  const { user, loading, isMainAdmin, isPrivileged, isDriver, isConductor, personnelId, assignedVehicleIds } = useAuth();
  const [rawTrips, setRawTrips] = useState([]);
  const [locations, setLocations] = useState([]);
  const [rawVehicles, setRawVehicles] = useState([]);
  const [personnel, setPersonnel] = useState([]);
  const [maintenance, setMaintenance] = useState([]);
  const [settings, setSettings] = useState({ directApproval: false });
  const [complaints, setComplaints] = useState([]);
  const [brokers, setBrokers] = useState([]);
  const [paymentRecords, setPaymentRecords] = useState([]);
  const [financialDeductions, setFinancialDeductions] = useState([]);
  const [dailyMileage, setDailyMileage] = useState([]);

  // Manual refresh — called right after add/delete/approve so UI updates instantly
  const refreshTrips = useCallback(async () => {
    const data = await tripService.fetchAll();
    setRawTrips(data);
  }, []);

  const refreshPaymentRecords = useCallback(async () => {
    const data = await paymentRecordsService.fetchAll();
    setPaymentRecords(data);
  }, []);

  const refreshFinancialDeductions = useCallback(async () => {
    const data = await financialDeductionsService.fetchAll();
    setFinancialDeductions(data);
  }, []);

  const refreshDailyMileage = useCallback(async () => {
    const data = await dailyMileageService.fetchAll();
    setDailyMileage(data);
  }, []);

  useEffect(() => {
    if (!user) {
      setRawTrips([]);
      setLocations([]);
      setRawVehicles([]);
      setPersonnel([]);
      setMaintenance([]);
      setSettings({ directApproval: false });
      setComplaints([]);
      setBrokers([]);
      setPaymentRecords([]);
      setFinancialDeductions([]);
      setDailyMileage([]);
      return;
    }

    const unsubTrips = tripService.subscribe(setRawTrips, refreshTrips);
    const unsubLocs = locationService.subscribe(setLocations);
    const unsubVehs = vehicleService.subscribe(setRawVehicles);
    const unsubPersonnel = personnelService.subscribe(setPersonnel);
    const unsubMaintenance = maintenanceService.subscribe(setMaintenance);
    const unsubSettings = settingsService.subscribe(setSettings);
    const unsubComplaints = complaintService.subscribe(setComplaints);
    const unsubBrokers = brokerService.subscribeBrokers(setBrokers);
    const unsubPayments = paymentRecordsService.subscribe(setPaymentRecords);
    const unsubDeductions = financialDeductionsService.subscribe(setFinancialDeductions);
    const unsubMileage = dailyMileageService.subscribe(setDailyMileage);

    return () => {
      unsubTrips();
      unsubLocs();
      unsubVehs();
      unsubPersonnel();
      unsubMaintenance();
      if (unsubSettings) unsubSettings();
      if (unsubComplaints) unsubComplaints();
      if (unsubBrokers) unsubBrokers();
      if (unsubPayments) unsubPayments();
      if (unsubDeductions) unsubDeductions();
      if (unsubMileage) unsubMileage();
    };
  }, [user, refreshTrips, refreshPaymentRecords, refreshFinancialDeductions, refreshDailyMileage]);

  const linkedPersonnelRecord = useMemo(
    () => (personnelId ? personnel.find(p => p.id === personnelId) : null),
    [personnel, personnelId]
  );
  const isLinkedInactive = !isMainAdmin && linkedPersonnelRecord?.status === "Inactive";
  const needsProfileLink = (!isMainAdmin && !personnelId) || isLinkedInactive;

  // Data Isolation for non-main-admins (restricted to vehicles assigned by main admin, and blank until profile is linked)
  const vehicles = useMemo(() => {
    if (!user || needsProfileLink) return [];
    if (isMainAdmin) return rawVehicles;
    const allowedIds = new Set(assignedVehicleIds);
    return rawVehicles.filter(v => allowedIds.has(v.id));
  }, [rawVehicles, isMainAdmin, assignedVehicleIds, needsProfileLink]);

  const assignedPlates = useMemo(() => new Set(vehicles.map(v => v.plate)), [vehicles]);

  const trips = useMemo(() => {
    if (!user || needsProfileLink) return [];
    if (isMainAdmin) return rawTrips;
    const vehicleScoped = rawTrips.filter(t => assignedPlates.has(t.lorry));
    if (isPrivileged || isDriver || isConductor) return vehicleScoped;
    const currentUserId = user?.id || user?.uid;
    return vehicleScoped.filter(t =>
      t.driverId === personnelId ||
      t.conductorId === personnelId ||
      (currentUserId && t.submittedBy === currentUserId)
    );
  }, [rawTrips, isMainAdmin, isPrivileged, isDriver, isConductor, assignedPlates, personnelId, user?.id, user?.uid, needsProfileLink]);

  const scopedMaintenance = useMemo(() => {
    if (!user || needsProfileLink) return [];
    if (isMainAdmin) return maintenance;
    return maintenance.filter(m => assignedPlates.has(m.lorry));
  }, [maintenance, isMainAdmin, assignedPlates, needsProfileLink]);

  const scopedDailyMileage = useMemo(() => {
    if (!user || needsProfileLink) return [];
    if (isMainAdmin) return dailyMileage;
    const allowedIds = new Set(assignedVehicleIds);
    return dailyMileage.filter(m =>
      assignedPlates.has(m.vehicle_plate) ||
      (m.vehicle_id && allowedIds.has(m.vehicle_id))
    );
  }, [dailyMileage, isMainAdmin, assignedPlates, assignedVehicleIds, needsProfileLink]);

  const scopedLocations = needsProfileLink ? [] : locations;
  const scopedPersonnel = needsProfileLink ? [] : personnel;
  const scopedBrokers = needsProfileLink ? [] : brokers;

  const [viewMode, setViewMode] = useState(() => {
    const p = window.location.pathname.toLowerCase().replace(/\/+$/, "");
    if (p === "/login") return "login";
    return "website";
  });

  if (loading) return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center">
      <div className="text-center">
        <div className="text-5xl mb-4">🚛</div>
        <p className="text-slate-500 font-semibold">Loading…</p>
      </div>
    </div>
  );

  if (!user) {
    if (viewMode === "login") {
      return <LoginPage onBackToWebsite={() => setViewMode("website")} />;
    }
    return <PublicWebsite onOpenLogin={() => setViewMode("login")} user={null} />;
  }

  return <Layout trips={trips} locations={scopedLocations} vehicles={vehicles} allVehicles={rawVehicles} personnel={scopedPersonnel} maintenance={scopedMaintenance} settings={settings} complaints={complaints} brokers={scopedBrokers} paymentRecords={needsProfileLink ? [] : paymentRecords} financialDeductions={needsProfileLink ? [] : financialDeductions} dailyMileage={scopedDailyMileage} isLinkedInactive={isLinkedInactive} refreshTrips={refreshTrips} refreshPaymentRecords={refreshPaymentRecords} refreshFinancialDeductions={refreshFinancialDeductions} refreshDailyMileage={refreshDailyMileage} />;
}

export default function App() {
  return (
    <AuthProvider>
      <AppInner />
    </AuthProvider>
  );
}
