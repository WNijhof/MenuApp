import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { applyTheme, DEFAULT_ACCENT_COLOR, DEFAULT_BACKGROUND_COLOR } from "../theme.js";
import { SUPPORTED_LANGUAGES, useTranslation } from "../i18n.jsx";

const DAYS_PER_WEEK = 7;
// A color picker fires a change for every step of a drag; wait for the
// pick to settle before saving it.
const COLOR_SAVE_DELAY_MS = 400;

export default function SettingsView() {
  const { t, language, setLanguage } = useTranslation();
  const [counts, setCounts] = useState({ hoofdgerecht: 5, voorgerecht: 0, nagerecht: 0 });
  const [colors, setColors] = useState({ background_color: null, accent_color: null });
  const [selectedLanguage, setSelectedLanguage] = useState(language);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(null);
  // Colors and language show the moment they're picked, so they're saved
  // right away too (a Save button far below them was easy to miss, and the
  // old color came back on the next visit). Status of that: { section,
  // state: "saving" | "saved" | "error", message }.
  const [prefsStatus, setPrefsStatus] = useState(null);
  const pendingPrefs = useRef({});
  const prefsTimer = useRef(null);
  const prefsSection = useRef(null);
  const prefsQueue = useRef(Promise.resolve());
  const prefsSeq = useRef(0);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const settings = await api.getSettings();
        setCounts({
          hoofdgerecht: settings.default_hoofdgerecht,
          voorgerecht: settings.default_voorgerecht,
          nagerecht: settings.default_nagerecht,
        });
        setColors({
          background_color: settings.background_color,
          accent_color: settings.accent_color,
        });
        setSelectedLanguage(settings.language);
      } catch (e) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const flushPrefs = useCallback(() => {
    clearTimeout(prefsTimer.current);
    prefsTimer.current = null;
    const patch = pendingPrefs.current;
    if (Object.keys(patch).length === 0) return;
    pendingPrefs.current = {};
    const section = prefsSection.current;
    const seq = ++prefsSeq.current;
    // One request at a time, so a quick second pick can't be overtaken by
    // the first and leave the older color stored.
    const request = prefsQueue.current.then(() => api.updateSettings(patch));
    prefsQueue.current = request.catch(() => {});
    request.then(
      () => {
        if (seq === prefsSeq.current) setPrefsStatus({ section, state: "saved" });
      },
      (e) => setPrefsStatus({ section, state: "error", message: e.message })
    );
  }, []);

  // Leaving Settings mid-pick still saves it.
  useEffect(() => flushPrefs, [flushPrefs]);

  const savePrefs = (section, patch, delay = 0) => {
    pendingPrefs.current = { ...pendingPrefs.current, ...patch };
    prefsSection.current = section;
    setPrefsStatus({ section, state: "saving" });
    clearTimeout(prefsTimer.current);
    prefsTimer.current = setTimeout(flushPrefs, delay);
  };

  const total = counts.hoofdgerecht + counts.voorgerecht + counts.nagerecht;
  const valid = total <= DAYS_PER_WEEK;

  const handleChange = (course, value) => {
    const n = Math.max(0, parseInt(value, 10) || 0);
    setCounts((prev) => ({ ...prev, [course]: n }));
    setSaved(false);
  };

  const handleColorChange = (field, value) => {
    const updated = { ...colors, [field]: value };
    setColors(updated);
    applyTheme(updated);
    savePrefs("colors", { [field]: value }, COLOR_SAVE_DELAY_MS);
  };

  const handleResetColors = () => {
    const updated = { background_color: null, accent_color: null };
    setColors(updated);
    applyTheme(updated);
    savePrefs("colors", updated);
  };

  const handleLanguageChange = (value) => {
    setSelectedLanguage(value);
    setLanguage(value);
    savePrefs("language", { language: value });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!valid) return;
    setSaving(true);
    setError(null);
    try {
      await api.updateSettings({
        default_hoofdgerecht: counts.hoofdgerecht,
        default_voorgerecht: counts.voorgerecht,
        default_nagerecht: counts.nagerecht,
      });
      setSaved(true);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const renderPrefsStatus = (section) => {
    if (prefsStatus?.section !== section) return null;
    if (prefsStatus.state === "error") return <p className="error-text">{prefsStatus.message}</p>;
    return (
      <p className="help-text" role="status">
        {prefsStatus.state === "saving" ? t("common.busy") : t("common.saved")}
      </p>
    );
  };

  if (loading) return <p className="status-text">{t("settings.loading")}</p>;

  return (
    <div>
      <p className="help-text">{t("settings.courseCountsHelp")}</p>

      {error && <p className="error-text">{error}</p>}

      <form onSubmit={handleSave}>
        <div className="toolbar course-count-toolbar">
          <label>
            {t("course.mains")}:{" "}
            <input
              type="number"
              min="0"
              max={DAYS_PER_WEEK}
              value={counts.hoofdgerecht}
              onChange={(e) => handleChange("hoofdgerecht", e.target.value)}
            />
          </label>
          <label>
            {t("course.starters")}:{" "}
            <input
              type="number"
              min="0"
              max={DAYS_PER_WEEK}
              value={counts.voorgerecht}
              onChange={(e) => handleChange("voorgerecht", e.target.value)}
            />
          </label>
          <label>
            {t("course.desserts")}:{" "}
            <input
              type="number"
              min="0"
              max={DAYS_PER_WEEK}
              value={counts.nagerecht}
              onChange={(e) => handleChange("nagerecht", e.target.value)}
            />
          </label>
        </div>
        {!valid && (
          <p className="error-text">{t("course.countTooHigh", { max: DAYS_PER_WEEK, count: total })}</p>
        )}

        <button type="submit" disabled={saving || !valid} style={{ marginTop: "1rem" }}>
          {saving ? t("common.busy") : saved ? t("common.saved") : t("common.save")}
        </button>
      </form>

      <h3>{t("settings.colorsHeading")}</h3>
      <p className="help-text">{t("settings.colorsHelp")}</p>
      <div className="toolbar course-count-toolbar">
        <label>
          {t("settings.backgroundColorLabel")}{" "}
          <input
            type="color"
            value={colors.background_color || DEFAULT_BACKGROUND_COLOR}
            onChange={(e) => handleColorChange("background_color", e.target.value)}
          />
        </label>
        <label>
          {t("settings.accentColorLabel")}{" "}
          <input
            type="color"
            value={colors.accent_color || DEFAULT_ACCENT_COLOR}
            onChange={(e) => handleColorChange("accent_color", e.target.value)}
          />
        </label>
        <button type="button" onClick={handleResetColors}>
          {t("settings.resetColors")}
        </button>
      </div>
      {renderPrefsStatus("colors")}

      <h3>{t("settings.languageHeading")}</h3>
      <p className="help-text">{t("settings.languageHelp")}</p>
      <div className="toolbar course-count-toolbar">
        <label>
          {t("settings.languageLabel")}{" "}
          <select value={selectedLanguage} onChange={(e) => handleLanguageChange(e.target.value)}>
            {SUPPORTED_LANGUAGES.map((code) => (
              <option key={code} value={code}>
                {code === "en" ? t("settings.languageEnglish") : t("settings.languageDutch")}
              </option>
            ))}
          </select>
        </label>
      </div>
      {renderPrefsStatus("language")}
    </div>
  );
}
