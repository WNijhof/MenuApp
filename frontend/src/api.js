const BASE = "/api";

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = body.detail || detail;
    } catch {
      // ignore non-JSON error bodies
    }
    throw new Error(detail);
  }
  if (res.status === 204) return null;
  return res.json();
}

export const api = {
  getCurrentMenu: (weekStartDate) =>
    request(weekStartDate ? `/menu/current?week_start_date=${weekStartDate}` : "/menu/current"),
  getMenuHistory: () => request("/menu/history"),
  deleteMenuWeek: (weekStartDate) =>
    request(`/menu/${weekStartDate}`, { method: "DELETE" }),
  getShoppingList: (weekStartDate) =>
    request(
      weekStartDate
        ? `/menu/current/shopping-list?week_start_date=${weekStartDate}`
        : "/menu/current/shopping-list"
    ),
  generateMenu: (courseCounts, weekStartDate) =>
    request("/menu/generate", {
      method: "POST",
      body:
        courseCounts || weekStartDate
          ? JSON.stringify({ course_counts: courseCounts, week_start_date: weekStartDate })
          : undefined,
    }),
  refreshDay: (dayOfWeek, weekStartDate, query) => {
    const params = new URLSearchParams();
    if (weekStartDate) params.set("week_start_date", weekStartDate);
    if (query) params.set("query", query);
    const qs = params.toString();
    return request(`/menu/day/${dayOfWeek}/refresh${qs ? `?${qs}` : ""}`, { method: "POST" });
  },
  getDayCandidate: (dayOfWeek, weekStartDate, avoidIds = []) => {
    const params = new URLSearchParams();
    if (weekStartDate) params.set("week_start_date", weekStartDate);
    if (avoidIds.length) params.set("avoid", avoidIds.join(","));
    const qs = params.toString();
    return request(`/menu/day/${dayOfWeek}/candidate${qs ? `?${qs}` : ""}`);
  },
  setDayRecipe: (dayOfWeek, weekStartDate, recipeId) =>
    request(
      `/menu/day/${dayOfWeek}/recipe${weekStartDate ? `?week_start_date=${weekStartDate}` : ""}`,
      { method: "PUT", body: JSON.stringify({ recipe_id: recipeId }) }
    ),
  getAvgOptions: () => request("/avg/options"),
  setDayAvg: (dayOfWeek, weekStartDate, avg) =>
    request(
      `/menu/day/${dayOfWeek}/avg${weekStartDate ? `?week_start_date=${weekStartDate}` : ""}`,
      { method: "PUT", body: JSON.stringify(avg) }
    ),
  updateDayFlags: (dayOfWeek, weekStartDate, flags) =>
    request(
      `/menu/day/${dayOfWeek}/flags${weekStartDate ? `?week_start_date=${weekStartDate}` : ""}`,
      { method: "PATCH", body: JSON.stringify(flags) }
    ),
  setDayIngredients: (dayOfWeek, weekStartDate, overrides) =>
    request(
      `/menu/day/${dayOfWeek}/ingredients${weekStartDate ? `?week_start_date=${weekStartDate}` : ""}`,
      { method: "PUT", body: JSON.stringify({ overrides }) }
    ),
  setWeekFrozen: (weekStartDate, frozen) =>
    request(`/menu/${weekStartDate}/freeze`, {
      method: "PATCH",
      body: JSON.stringify({ frozen }),
    }),

  getSources: () => request("/sources"),
  createSource: (payload) =>
    request("/sources", { method: "POST", body: JSON.stringify(payload) }),
  updateSource: (id, payload) =>
    request(`/sources/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteSource: (id) => request(`/sources/${id}`, { method: "DELETE" }),
  syncSource: (id) => request(`/sources/${id}/sync`, { method: "POST" }),
  syncAllSources: () => request("/sources/sync-all", { method: "POST" }),

  getRecipes: (filters = {}) => {
    const params = new URLSearchParams();
    if (filters.course) params.set("course", filters.course);
    if (filters.rating) params.set("rating", filters.rating);
    const qs = params.toString();
    return request(qs ? `/recipes?${qs}` : "/recipes");
  },
  searchRecipes: (q, course) => {
    const params = new URLSearchParams({ q });
    if (course) params.set("course", course);
    return request(`/recipes/search?${params.toString()}`);
  },
  addRecipeByUrl: (url) =>
    request("/recipes/add-url", { method: "POST", body: JSON.stringify({ url }) }),
  addManualRecipe: (payload) =>
    request("/recipes/manual", { method: "POST", body: JSON.stringify(payload) }),
  updateManualRecipe: (id, payload) =>
    request(`/recipes/${id}/manual`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteRecipe: (id) => request(`/recipes/${id}`, { method: "DELETE" }),
  rateRecipe: (id, rating) =>
    request(`/recipes/${id}/rating`, { method: "PATCH", body: JSON.stringify({ rating }) }),

  getExclusions: () => request("/exclusions"),
  getTaxonomyCategories: () => request("/exclusions/taxonomy"),
  createExclusion: (term) =>
    request("/exclusions", { method: "POST", body: JSON.stringify({ term }) }),
  deleteExclusion: (id) => request(`/exclusions/${id}`, { method: "DELETE" }),

  getPantryStaples: () => request("/pantry"),
  createPantryStaple: (term) =>
    request("/pantry", { method: "POST", body: JSON.stringify({ term }) }),
  deletePantryStaple: (id) => request(`/pantry/${id}`, { method: "DELETE" }),

  getLeftovers: () => request("/leftovers"),
  createLeftover: (term) =>
    request("/leftovers", { method: "POST", body: JSON.stringify({ term }) }),
  deleteLeftover: (id) => request(`/leftovers/${id}`, { method: "DELETE" }),

  addShoppingListItem: (text) =>
    request("/shopping/extras", { method: "POST", body: JSON.stringify({ text }) }),
  deleteShoppingListExtra: (id) => request(`/shopping/extras/${id}`, { method: "DELETE" }),
  getFrequentItems: () => request("/shopping/frequent"),
  deleteFrequentItem: (id) => request(`/shopping/frequent/${id}`, { method: "DELETE" }),

  getSettings: () => request("/settings"),
  updateSettings: (payload) =>
    request("/settings", { method: "PUT", body: JSON.stringify(payload) }),
};

// Small cached WebP of a recipe's photo (falls back to the original image
// server-side until it has been generated).
export const thumbUrl = (recipe) => `${BASE}/recipes/${recipe.id}/thumb`;

// Where a recipe's title should link to: the scraped page, or - for a
// hand-typed recipe - the optional web link the user saved with it (its
// `url` is only an internal placeholder). null = nothing to link to.
export const recipeLink = (recipe) => (recipe?.is_manual ? recipe.link_url || null : recipe?.url || null);
