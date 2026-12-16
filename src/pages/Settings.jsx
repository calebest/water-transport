import { useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { settingsService } from "../services/settings";
import { DASHBOARD_THEMES } from "../utils/dashboardThemes";
import {
  getStoredApiKey,
  setStoredApiKey,
  getStoredModel,
  setStoredModel,
  testGeminiConnection
} from "../services/ai/geminiClient";

export default function SettingsPage({
  settings,
  onNavigateToMarketing,
  onNavigateToDashboard,
  onNavigateToAI
}) {
  const { isAdmin, isOwner } = useAuth();
  const [saving, setSaving] = useState(false);
  const [themeToast, setThemeToast] = useState("");

  // AI Assistant State
  const [geminiKey, setGeminiKey] = useState(() => getStoredApiKey());
  const [geminiModel, setGeminiModel] = useState(() => getStoredModel());
  const [testingKey, setTestingKey] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [keyToast, setKeyToast] = useState("");

  // AI Assistant Master Toggle
  const aiEnabledSetting = settings?.enableAIAssistant !== false &&
    (typeof window === "undefined" || localStorage.getItem("wt_enable_ai_assistant") !== "false");
  const [aiEnabledOverride, setAiEnabledOverride] = useState(null);
  const localAIEnabled = aiEnabledOverride ?? aiEnabledSetting;

  const toggleAIAssistant = async () => {
    if ((!isAdmin && !isOwner) || saving) return;
    const nextVal = !localAIEnabled;
    setAiEnabledOverride(nextVal);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("wt_enable_ai_assistant", String(nextVal));
      } catch { /* ignore storage errors */ }
    }
    setKeyToast(nextVal ? "Bolas AI enabled across the system!" : "Bolas AI turned off across the system.");
    setTimeout(() => setKeyToast(""), 3500);

    try {
      await settingsService.update({ enableAIAssistant: nextVal });
    } catch (err) {
      console.warn("Could not sync AI setting to database:", err);
    }
  };

  const directApproval = !!settings?.directApproval;
  const [dieselPriceDraft, setDieselPriceDraft] = useState(null);
  const dieselPrice = dieselPriceDraft ?? (
    settings?.dieselPricePerLitre !== undefined && settings?.dieselPricePerLitre !== null
      ? String(settings.dieselPricePerLitre)
      : ""
  );
  const [dieselToast, setDieselToast] = useState("");

  const handleSaveDieselPrice = async () => {
    if (!isAdmin || saving) return;
    setSaving(true);
    try {
      const numeric = dieselPrice === "" ? 0 : Math.max(0, Number(dieselPrice) || 0);
      await settingsService.update({ dieselPricePerLitre: numeric });
      setDieselToast("Diesel price per litre updated!");
      setTimeout(() => setDieselToast(""), 3500);
    } catch (e) {
      console.error(e);
      alert("Failed to update diesel price");
    } finally {
      setSaving(false);
    }
  };

  const currentThemeId = settings?.dashboardTheme || (typeof window !== "undefined" ? localStorage.getItem("wt_dashboard_theme") : "glacier") || "glacier";
  const [activeThemeId, setActiveThemeId] = useState(currentThemeId);

  const handleSaveGeminiKey = () => {
    setStoredApiKey(geminiKey);
    setKeyToast("Gemini API key saved successfully!");
    setTimeout(() => setKeyToast(""), 3500);
  };

  const handleTestConnection = async () => {
    setTestingKey(true);
    setTestResult(null);
    try {
      const res = await testGeminiConnection(geminiKey, geminiModel);
      setTestResult(res);
    } catch (err) {
      setTestResult({ ok: false, error: err.message || "Failed to reach Gemini" });
    } finally {
      setTestingKey(false);
    }
  };

  const handleModelChange = (m) => {
    setGeminiModel(m);
    setStoredModel(m);
  };

  const toggleDirectApproval = async () => {
    if (!isAdmin || saving) return;
    setSaving(true);
    try {
      await settingsService.update({ directApproval: !directApproval });
    } catch (e) {
      console.error(e);
      alert("Failed to update settings");
    } finally {
      setSaving(false);
    }
  };

  const handleSelectTheme = async (themeId) => {
    setActiveThemeId(themeId);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("wt_dashboard_theme", themeId);
      } catch { /* ignore storage errors */ }
    }

    const selectedTheme = DASHBOARD_THEMES.find(t => t.id === themeId);
    setThemeToast(`Active theme set to "${selectedTheme?.name || themeId}"!`);
    setTimeout(() => setThemeToast(""), 4000);

    if (isAdmin || isOwner) {
      try {
        await settingsService.update({ dashboardTheme: themeId });
      } catch (err) {
        console.warn("Could not sync theme to database:", err);
      }
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-black text-slate-800 tracking-tight">System Settings & Customization</h2>
          <p className="mt-1 text-sm text-slate-500">
            Configure system approvals, customize your visual dashboard theme, and manage business marketing assets.
          </p>
        </div>
      </div>

      {/* Toast Notification when Theme Changes */}
      {themeToast && (
        <div className="flex items-center justify-between p-4 rounded-2xl bg-sky-50 border border-sky-200 text-sky-950 shadow-sm animate-fade-in">
          <div className="flex items-center gap-2.5">
            <span className="text-lg">🎨</span>
            <span className="text-xs sm:text-sm font-bold">{themeToast}</span>
          </div>
          {onNavigateToDashboard && (
            <button
              type="button"
              onClick={onNavigateToDashboard}
              className="px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer shrink-0"
            >
              View on Dashboard →
            </button>
          )}
        </div>
      )}

      {/* ── SECTION 1: DASHBOARD COLOR & APPEARANCE THEMES ── */}
      <div className="rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-7 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-lg">🎨</span>
              <h3 className="text-base font-bold text-slate-900">Dashboard Color & Appearance Theme</h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Choose your favorite visual style for the operations dashboard. Option 1 (Alpine Glacier) is active by default.
            </p>
          </div>
          {onNavigateToDashboard && (
            <button
              type="button"
              onClick={onNavigateToDashboard}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-600 hover:text-sky-700 cursor-pointer self-start sm:self-auto"
            >
              <span>Preview Dashboard</span>
              <span>→</span>
            </button>
          )}
        </div>

        {/* 4 Theme Options Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {DASHBOARD_THEMES.map((theme) => {
            const isSelected = activeThemeId === theme.id;
            return (
              <div
                key={theme.id}
                role="button"
                tabIndex={0}
                onClick={() => handleSelectTheme(theme.id)}
                className={`p-4 sm:p-5 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between text-left relative overflow-hidden group ${isSelected
                    ? "border-sky-500 bg-sky-50/40 shadow-md ring-2 ring-sky-500/20"
                    : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50 shadow-2xs"
                  }`}
              >
                <div>
                  {/* Swatches preview ribbon */}
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-1.5">
                      {theme.swatches.map((color, i) => (
                        <span
                          key={i}
                          className="w-5 h-5 rounded-full border border-black/10 shadow-2xs"
                          style={{ backgroundColor: color }}
                        />
                      ))}
                    </div>
                    {theme.isDefault ? (
                      <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200">
                        Default
                      </span>
                    ) : theme.id === "executive-dark" ? (
                      <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-800 text-slate-200">
                        Dark Mode
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                        Light Mode
                      </span>
                    )}
                  </div>

                  {/* Title & Tagline */}
                  <h4 className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-sky-950">
                    {theme.name}
                  </h4>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    {theme.vibe}
                  </p>
                </div>

                {/* Bottom Action / Active Badge */}
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-[11px] text-slate-400 font-medium">
                    {isSelected ? "Currently Active" : "Click to activate"}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectTheme(theme.id);
                    }}
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${isSelected
                        ? "bg-sky-600 text-white shadow-xs"
                        : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                      }`}
                  >
                    {isSelected ? "✓ Active" : "Select Theme"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── SECTION 2: MARKETING & PROMOTIONAL ASSETS ── */}
      {onNavigateToMarketing && (
        <div className="rounded-3xl border border-sky-100 bg-gradient-to-br from-sky-50/70 via-blue-50/40 to-white p-6 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="h-12 w-12 rounded-2xl bg-sky-600 text-white flex items-center justify-center text-2xl shadow-md shrink-0">
                📇
              </div>
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest text-sky-700 block">
                  Branding & Marketing Studio
                </span>
                <h3 className="text-base font-bold text-slate-800 mt-0.5">
                  Business Card & Promotional Poster Generator
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 mt-1 max-w-xl">
                  Create beautiful, fully customized business cards (with 8-card A4 print sheets, passport photos, and QR codes) and promotional posters for Mount Kenya Water Distributors.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onNavigateToMarketing}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-bold rounded-xl shadow-sm shadow-sky-600/30 transition-all hover:scale-[1.02] cursor-pointer shrink-0"
            >
              <span>Open Studio</span>
              <span>→</span>
            </button>
          </div>
        </div>
      )}

      {/* ── SECTION 3: BOLAS AI ASSISTANT & GOOGLE GEMINI CONFIGURATION ── */}
      <div className={`rounded-3xl border bg-white p-6 sm:p-7 shadow-sm space-y-5 transition-all ${localAIEnabled ? "border-indigo-200/90" : "border-slate-200"
        }`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-slate-100">
          <div className="flex items-start gap-3">
            <div className={`h-11 w-11 rounded-2xl flex items-center justify-center text-xl shadow-xs shrink-0 transition-colors ${localAIEnabled
                ? "bg-gradient-to-br from-indigo-600 to-sky-600 text-white"
                : "bg-slate-100 text-slate-400"
              }`}>
              🤖
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-900">Bolas AI Assistant</h3>
                <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border ${localAIEnabled
                    ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                    : "bg-slate-100 text-slate-600 border-slate-200"
                  }`}>
                  {localAIEnabled ? "Active" : "Turned Off"}
                </span>
                {localAIEnabled && (
                  <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200 hidden sm:inline-block">
                    Free Tier
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5 max-w-xl">
                Operations & financial intelligence assistant grounded in your live Supabase ledger. Toggle off to remove Bolas AI from the sidebar and operations dock.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 self-end sm:self-center shrink-0">
            <span className="text-xs font-bold text-slate-600">
              {localAIEnabled ? "AI Active" : "AI Disabled"}
            </span>
            <button
              type="button"
              onClick={toggleAIAssistant}
              disabled={(!isAdmin && !isOwner) || saving}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer ${localAIEnabled ? "bg-indigo-600" : "bg-slate-300"
                }`}
              aria-pressed={localAIEnabled}
              aria-label="Toggle Bolas AI Assistant"
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform shadow-xs ${localAIEnabled ? "translate-x-6" : "translate-x-1"
                  }`}
              />
            </button>

            {localAIEnabled && onNavigateToAI && (
              <button
                type="button"
                onClick={onNavigateToAI}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer ml-1"
              >
                <span>Open Assistant</span>
                <span>→</span>
              </button>
            )}
          </div>
        </div>

        {keyToast && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center gap-2">
            <span>✓</span>
            <span>{keyToast}</span>
          </div>
        )}

        {!localAIEnabled ? (
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs text-slate-600 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="text-xl">⏸️</span>
              <div>
                <p className="font-bold text-slate-800">Bolas AI is currently turned off</p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  The AI Assistant sidebar item and dashboard shortcut are hidden from all users. Flip the toggle switch above to reactivate.
                </p>
              </div>
            </div>
            {(!isAdmin && !isOwner) && (
              <span className="text-[10px] text-slate-400 font-semibold">Admin only</span>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Google Gemini API Key (Stored securely in local environment)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="password"
                  value={geminiKey}
                  onChange={(e) => setGeminiKey(e.target.value)}
                  placeholder="AIzaSy..."
                  className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none text-xs font-mono transition-all"
                />
                <button
                  type="button"
                  onClick={handleSaveGeminiKey}
                  className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-all cursor-pointer shadow-xs shrink-0"
                >
                  Save Key
                </button>
                <button
                  type="button"
                  onClick={handleTestConnection}
                  disabled={testingKey || !geminiKey}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition-all cursor-pointer border border-slate-200 disabled:opacity-50 shrink-0"
                >
                  {testingKey ? "Testing..." : "Test Connection"}
                </button>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Get a free API key at <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer" className="text-indigo-600 underline font-semibold hover:text-indigo-800">aistudio.google.com/app/apikey</a>. Free tier limits: 15 Requests/Min, 1,500 Requests/Day.
              </p>
            </div>

            {testResult && (
              <div className={`p-3.5 rounded-2xl border text-xs flex items-center justify-between ${testResult.ok
                  ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : "bg-rose-50 border-rose-200 text-rose-900"
                }`}>
                <div className="flex items-center gap-2">
                  <span>{testResult.ok ? "✅" : "⚠️"}</span>
                  <div>
                    <p className="font-bold">{testResult.ok ? "Connection Successful!" : "Connection Failed"}</p>
                    <p className="text-[11px] opacity-90">{testResult.ok ? `Active model: ${testResult.model}. Gemini replied successfully.` : testResult.error}</p>
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  AI Intelligence Model
                </label>
                <select
                  value={geminiModel}
                  onChange={(e) => handleModelChange(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none"
                >
                  <option value="gemini-3.8-flash">gemini-3.8-flash (Recommended · Latest Google Free Tier)</option>
                  <option value="gemini-2.5-flash">gemini-2.5-flash (Standard Flash)</option>
                  <option value="gemini-1.5-flash">gemini-1.5-flash (Legacy Fallback)</option>
                </select>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex flex-col justify-center">
                <span className="font-bold text-slate-800">🛡️ Financial Ledger Grounding</span>
                <span>All numbers are computed on-device from your Supabase records before passing to the model. Bolas never hallucinates financial figures.</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── SECTION 4: DIESEL PRICE PER LITRE ── */}
      <div className="rounded-3xl border border-amber-200/80 bg-gradient-to-br from-amber-50/60 via-white to-orange-50/30 p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-widest text-amber-600">Fuel Rate</p>
            <h3 className="mt-1 text-base font-bold text-slate-800">Diesel Price per Litre (KES / L)</h3>
            <p className="mt-1 text-sm text-slate-500">
              Referenced by the Add Trip form to automatically calculate litres used from the diesel amount entered.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="relative w-36">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">KES</span>
              <input
                type="number"
                step="0.01"
                min="0"
                disabled={!isAdmin || saving}
                value={dieselPrice}
                onChange={(e) => setDieselPriceDraft(e.target.value)}
                placeholder="e.g. 175"
                className="w-full rounded-xl border border-amber-300 bg-white pl-11 pr-7 py-2 text-sm font-mono font-black text-slate-800 focus:border-amber-500 focus:outline-none disabled:bg-slate-50"
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">/L</span>
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={handleSaveDieselPrice}
                disabled={saving}
                className="rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60 cursor-pointer"
              >
                {saving ? "Saving…" : "Update"}
              </button>
            )}
          </div>
        </div>
        {dieselToast && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700">
            ✅ {dieselToast}
          </div>
        )}
        {Number(dieselPrice) > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-amber-100 text-xs text-slate-600">
            <span className="font-semibold text-amber-900">Quick Reference:</span>
            {[2000, 5000, 10000].map((sample) => (
              <span key={sample} className="rounded-lg bg-white border border-amber-200 px-2.5 py-1 font-mono text-[11px] font-bold text-slate-700">
                KES {sample.toLocaleString()} = {(sample / Number(dieselPrice)).toFixed(2)} L
              </span>
            ))}
          </div>
        )}
      </div>

      {/* ── SECTION 5: SYSTEM APPROVALS ── */}
      <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400">Trip Approvals</p>
            <h3 className="mt-1 text-base font-bold text-slate-800">Direct Approval Workflow</h3>
            <p className="mt-1 text-sm text-slate-500">
              When enabled, new trip submissions and dispatcher edits are approved immediately into the financial ledger.
            </p>
          </div>
          <button
            type="button"
            onClick={toggleDirectApproval}
            disabled={!isAdmin || saving}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 ${directApproval ? "bg-emerald-500" : "bg-slate-300"}`}
            aria-pressed={directApproval}
            aria-label="Toggle direct approval"
          >
            <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${directApproval ? "translate-x-6" : "translate-x-1"}`} />
          </button>
        </div>

        <div className="mt-5 rounded-2xl bg-slate-50 p-4 text-sm text-slate-600 border border-slate-100">
          <p className="font-semibold text-slate-700">Current Approval Mode</p>
          <p className="mt-0.5 text-xs">
            Direct approval is currently <span className="font-bold text-slate-800">{directApproval ? "enabled (Auto-approve on entry)" : "disabled (Manual review required)"}</span>.
          </p>
          {!isAdmin && (
            <p className="mt-2 text-xs text-slate-400">
              Only administrator or director accounts can modify approval settings.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
