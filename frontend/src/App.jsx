import { useEffect, useState } from "react";
import { api } from "./api.js";
import { applyTheme } from "./theme.js";
import { DEFAULT_LANGUAGE, LanguageProvider, useTranslation } from "./i18n.jsx";
import WeekView from "./components/WeekView.jsx";
import SourceManager from "./components/SourceManager.jsx";
import ExclusionManager from "./components/ExclusionManager.jsx";
import RecipeManager from "./components/RecipeManager.jsx";
import PantryManager from "./components/PantryManager.jsx";
import NietLekkerView from "./components/NietLekkerView.jsx";
import HistoryView from "./components/HistoryView.jsx";
import ShoppingListView from "./components/ShoppingListView.jsx";
import SettingsView from "./components/SettingsView.jsx";

// On a phone the tabs move to a bottom bar: the everyday screens get their
// own button, the rest sit behind "More" (see .bottom-nav in styles.css).
const PRIMARY_TABS = ["week", "shopping-list", "recipes"];

function AppShell() {
  const { t } = useTranslation();
  const [tab, setTab] = useState("week");
  const [moreOpen, setMoreOpen] = useState(false);
  // Shared between Weekmenu and Boodschappenlijst so picking a week in one
  // tab carries over to the other. null = "the actual current week".
  const [weekStartDate, setWeekStartDate] = useState(null);

  const TABS = [
    { key: "week", label: t("tabs.week"), short: t("tabs.weekShort"), icon: "📅" },
    { key: "shopping-list", label: t("tabs.shoppingList"), short: t("tabs.shoppingShort"), icon: "🛒" },
    { key: "history", label: t("tabs.history"), icon: "🕘" },
    { key: "sources", label: t("tabs.sources"), icon: "🌐" },
    { key: "exclusions", label: t("tabs.exclusions"), icon: "🚫" },
    { key: "pantry", label: t("tabs.pantry"), icon: "🧂" },
    { key: "recipes", label: t("tabs.recipes"), icon: "📖" },
    { key: "niet-lekker", label: t("tabs.disliked"), icon: "👎" },
    { key: "settings", label: t("tabs.settings"), icon: "⚙️" },
  ];
  const current = TABS.find((tabDef) => tabDef.key === tab);
  const primaryTabs = PRIMARY_TABS.map((key) => TABS.find((tabDef) => tabDef.key === key));
  const moreTabs = TABS.filter((tabDef) => !PRIMARY_TABS.includes(tabDef.key));
  const inMore = !PRIMARY_TABS.includes(tab);

  const openTab = (key) => {
    setMoreOpen(false);
    if (key !== tab) {
      setTab(key);
      window.scrollTo(0, 0);
    }
  };

  useEffect(() => {
    if (!moreOpen) return undefined;
    const onKey = (e) => e.key === "Escape" && setMoreOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moreOpen]);

  return (
    <div className="app">
      <header className="app-header">
        <h1>
          <span className="desktop-only">{t("app.title")}</span>
          <span className="mobile-only">{current.label}</span>
        </h1>
        <nav className="tabs top-tabs">
          {TABS.map((tabDef) => (
            <button
              key={tabDef.key}
              className={tab === tabDef.key ? "tab active" : "tab"}
              onClick={() => openTab(tabDef.key)}
            >
              {tabDef.label}
            </button>
          ))}
        </nav>
      </header>

      <main>
        {tab === "week" && <WeekView weekStartDate={weekStartDate} onWeekChange={setWeekStartDate} />}
        {tab === "shopping-list" && (
          <ShoppingListView weekStartDate={weekStartDate} onWeekChange={setWeekStartDate} />
        )}
        {tab === "history" && <HistoryView />}
        {tab === "sources" && <SourceManager />}
        {tab === "exclusions" && <ExclusionManager />}
        {tab === "pantry" && <PantryManager />}
        {tab === "recipes" && <RecipeManager />}
        {tab === "niet-lekker" && <NietLekkerView />}
        {tab === "settings" && <SettingsView />}
      </main>

      {moreOpen && (
        <div className="more-sheet-overlay" onClick={() => setMoreOpen(false)}>
          <div className="more-sheet" role="menu" onClick={(e) => e.stopPropagation()}>
            {moreTabs.map((tabDef) => (
              <button
                key={tabDef.key}
                role="menuitem"
                className={tab === tabDef.key ? "more-sheet-item active" : "more-sheet-item"}
                onClick={() => openTab(tabDef.key)}
              >
                <span className="more-sheet-icon" aria-hidden="true">
                  {tabDef.icon}
                </span>
                {tabDef.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <nav className="bottom-nav">
        {primaryTabs.map((tabDef) => (
          <button
            key={tabDef.key}
            className={tab === tabDef.key && !moreOpen ? "bottom-nav-item active" : "bottom-nav-item"}
            onClick={() => openTab(tabDef.key)}
            aria-current={tab === tabDef.key ? "page" : undefined}
          >
            <span className="bottom-nav-icon" aria-hidden="true">
              {tabDef.icon}
            </span>
            {tabDef.short || tabDef.label}
          </button>
        ))}
        <button
          className={moreOpen || inMore ? "bottom-nav-item active" : "bottom-nav-item"}
          onClick={() => setMoreOpen((open) => !open)}
          aria-expanded={moreOpen}
        >
          <span className="bottom-nav-icon" aria-hidden="true">
            {inMore && !moreOpen ? current.icon : "☰"}
          </span>
          {inMore && !moreOpen ? current.label : t("tabs.more")}
        </button>
      </nav>
    </div>
  );
}

export default function App() {
  const [language, setLanguage] = useState(DEFAULT_LANGUAGE);

  useEffect(() => {
    api.getSettings().then((settings) => {
      applyTheme(settings);
      if (settings.language) setLanguage(settings.language);
    }).catch(() => {});
  }, []);

  return (
    <LanguageProvider initialLanguage={language}>
      <AppShell />
    </LanguageProvider>
  );
}
