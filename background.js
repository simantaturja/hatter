// Rebuilds declarativeNetRequest dynamic rules whenever stored state changes.
// State shape: { enabled, activeProfileId, profiles: [{ id, name, urlFilters, headers }] }
// Header shape: { enabled, target: "request"|"response", op: "set"|"remove", name, value }

const DEFAULTS = { enabled: true, activeProfileId: null, profiles: [] };

const ALL_RESOURCE_TYPES = [
  "main_frame", "sub_frame", "stylesheet", "script", "image", "font",
  "object", "xmlhttprequest", "ping", "csp_report", "media", "websocket", "other"
];

function buildRules(state) {
  if (!state.enabled) return [];
  const profile = state.profiles.find((p) => p.id === state.activeProfileId);
  if (!profile) return [];

  const filters = (profile.urlFilters || []).map((f) => f.trim()).filter(Boolean);
  // No filters = apply everywhere (one condition without urlFilter).
  const conditions = filters.length
    ? filters.map((f) => ({ urlFilter: f, resourceTypes: ALL_RESOURCE_TYPES }))
    : [{ resourceTypes: ALL_RESOURCE_TYPES }];

  const rules = [];
  let id = 1;
  for (const h of profile.headers || []) {
    if (!h.enabled || !h.name || !h.name.trim()) continue;
    const mod = {
      header: h.name.trim(),
      operation: h.op === "remove" ? "remove" : "set"
    };
    if (mod.operation === "set") mod.value = h.value ?? "";
    const action = { type: "modifyHeaders" };
    if (h.target === "response") action.responseHeaders = [mod];
    else action.requestHeaders = [mod];

    for (const condition of conditions) {
      rules.push({ id: id++, priority: 1, action, condition });
    }
  }
  return rules;
}

async function rebuildRules() {
  const state = await chrome.storage.local.get(DEFAULTS);
  const newRules = buildRules(state);
  const oldRules = await chrome.declarativeNetRequest.getDynamicRules();
  try {
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: oldRules.map((r) => r.id),
      addRules: newRules
    });
    updateBadge(state, newRules.length);
  } catch (e) {
    console.error("Hatter: failed to update rules", e);
    chrome.action.setBadgeText({ text: "!" });
    chrome.action.setBadgeBackgroundColor({ color: "#d93025" });
  }
}

function updateBadge(state, ruleCount) {
  const on = state.enabled && ruleCount > 0;
  chrome.action.setBadgeText({ text: on ? "ON" : "OFF" });
  chrome.action.setBadgeBackgroundColor({ color: on ? "#188038" : "#9aa0a6" });
  const profile = state.profiles.find((p) => p.id === state.activeProfileId);
  chrome.action.setTitle({
    title: profile ? `Hatter — ${profile.name} (${ruleCount} rules)` : "Hatter"
  });
}

chrome.runtime.onInstalled.addListener(async () => {
  const state = await chrome.storage.local.get(DEFAULTS);
  if (!state.profiles.length) {
    const p = { id: crypto.randomUUID(), name: "Default", urlFilters: [], headers: [] };
    await chrome.storage.local.set({ profiles: [p], activeProfileId: p.id, enabled: true });
  }
  rebuildRules();
});

chrome.runtime.onStartup.addListener(rebuildRules);

chrome.storage.onChanged.addListener((_changes, area) => {
  if (area === "local") rebuildRules();
});
