const DEFAULTS = { enabled: true, activeProfileId: null, profiles: [] };

let state;
let saveTimer;

const $ = (sel) => document.querySelector(sel);

function newProfile(name) {
  return { id: crypto.randomUUID(), name, urlFilters: [], headers: [] };
}

function activeProfile() {
  return state.profiles.find((p) => p.id === state.activeProfileId);
}

async function save() {
  clearTimeout(saveTimer);
  await chrome.storage.local.set(state);
}

// Debounced save for free-text typing; background rebuilds rules on each write.
function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 300);
}

document.addEventListener("DOMContentLoaded", async () => {
  state = await chrome.storage.local.get(DEFAULTS);
  if (!state.profiles.length) {
    const p = newProfile("Default");
    state.profiles = [p];
    state.activeProfileId = p.id;
    await save();
  }
  if (!activeProfile()) state.activeProfileId = state.profiles[0].id;

  $("#enabled").addEventListener("change", (e) => {
    state.enabled = e.target.checked;
    save();
  });

  $("#profile-select").addEventListener("change", (e) => {
    state.activeProfileId = e.target.value;
    save();
    render();
  });

  $("#profile-name").addEventListener("input", (e) => {
    activeProfile().name = e.target.value;
    saveSoon();
  });
  $("#profile-name").addEventListener("blur", renderProfileSelect);

  $("#add-profile").addEventListener("click", () => {
    const p = newProfile(`Profile ${state.profiles.length + 1}`);
    state.profiles.push(p);
    state.activeProfileId = p.id;
    save();
    render();
  });

  $("#duplicate-profile").addEventListener("click", () => {
    const src = activeProfile();
    const copy = structuredClone(src);
    copy.id = crypto.randomUUID();
    copy.name = `${src.name} (copy)`;
    state.profiles.push(copy);
    state.activeProfileId = copy.id;
    save();
    render();
  });

  $("#delete-profile").addEventListener("click", () => {
    state.profiles = state.profiles.filter((p) => p.id !== state.activeProfileId);
    if (!state.profiles.length) state.profiles = [newProfile("Default")];
    state.activeProfileId = state.profiles[0].id;
    save();
    render();
  });

  $("#add-header").addEventListener("click", () => {
    activeProfile().headers.push({
      enabled: true, target: "request", op: "set", name: "", value: ""
    });
    save();
    render();
  });

  $("#filters").addEventListener("input", (e) => {
    activeProfile().urlFilters = e.target.value
      .split("\n").map((s) => s.trim()).filter(Boolean);
    saveSoon();
  });

  $("#copy-curl").addEventListener("click", copyCurl);
  $("#export").addEventListener("click", exportProfile);
  $("#import").addEventListener("click", () => $("#import-file").click());
  $("#import-file").addEventListener("change", importProfiles);

  render();
});

function render() {
  $("#enabled").checked = state.enabled;
  renderProfileSelect();
  const profile = activeProfile();
  $("#profile-name").value = profile.name;
  $("#filters").value = (profile.urlFilters || []).join("\n");
  renderHeaders(profile);
}

function renderProfileSelect() {
  const select = $("#profile-select");
  select.replaceChildren(
    ...state.profiles.map((p) => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.name || "(unnamed)";
      opt.selected = p.id === state.activeProfileId;
      return opt;
    })
  );
}

function renderHeaders(profile) {
  const container = $("#headers");
  if (!profile.headers.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "No headers yet. Add one to start hatting requests.";
    container.replaceChildren(empty);
    return;
  }
  container.replaceChildren(...profile.headers.map((h, i) => headerRow(h, i, profile)));
}

function headerRow(h, index, profile) {
  const row = document.createElement("div");
  row.className = "header-row";

  const enabled = document.createElement("input");
  enabled.type = "checkbox";
  enabled.checked = h.enabled;
  enabled.addEventListener("change", () => { h.enabled = enabled.checked; save(); });

  const target = makeSelect([["request", "Request"], ["response", "Response"]], h.target);
  target.addEventListener("change", () => { h.target = target.value; save(); });

  const op = makeSelect([["set", "Set"], ["remove", "Remove"]], h.op);

  const name = document.createElement("input");
  name.placeholder = "Header name";
  name.value = h.name;
  name.addEventListener("input", () => { h.name = name.value; saveSoon(); });

  const value = document.createElement("input");
  value.placeholder = "Value";
  value.value = h.value;
  value.disabled = h.op === "remove";
  value.addEventListener("input", () => { h.value = value.value; saveSoon(); });

  op.addEventListener("change", () => {
    h.op = op.value;
    value.disabled = h.op === "remove";
    save();
  });

  const remove = document.createElement("button");
  remove.className = "remove";
  remove.textContent = "✕";
  remove.title = "Delete header";
  remove.addEventListener("click", () => {
    profile.headers.splice(index, 1);
    save();
    render();
  });

  row.append(enabled, target, op, name, value, remove);
  return row;
}

function makeSelect(options, selected) {
  const select = document.createElement("select");
  for (const [val, label] of options) {
    const opt = document.createElement("option");
    opt.value = val;
    opt.textContent = label;
    opt.selected = val === selected;
    select.append(opt);
  }
  return select;
}

function shellQuote(s) {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

// Builds a curl for the current tab with the active profile's request headers.
// set -> -H 'Name: value'; remove -> -H 'Name:' (curl's unset syntax).
// Response headers are skipped — curl cannot set those.
function buildCurl(url, headers) {
  const parts = ["curl"];
  for (const h of headers) {
    if (!h.enabled || h.target !== "request" || !h.name.trim()) continue;
    const header = h.op === "remove"
      ? `${h.name.trim()}:`
      : `${h.name.trim()}: ${h.value}`;
    parts.push(`-H ${shellQuote(header)}`);
  }
  parts.push(shellQuote(url));
  return parts.join(" ");
}

async function copyCurl() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url && /^https?:/.test(tab.url) ? tab.url : "<URL>";
  await navigator.clipboard.writeText(buildCurl(url, activeProfile().headers));
  const btn = $("#copy-curl");
  btn.textContent = "Copied!";
  setTimeout(() => { btn.textContent = "Copy as curl"; }, 1500);
}

function exportProfile() {
  const p = activeProfile();
  const data = { name: p.name, urlFilters: p.urlFilters, headers: p.headers };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${(p.name || "profile").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

async function importProfiles(e) {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const json = JSON.parse(await file.text());
    // Accept: single profile object, array of profiles, or { profiles: [...] }.
    const items = Array.isArray(json) ? json : json.profiles ?? [json];
    let lastId = null;
    for (const item of items) {
      if (!item || !Array.isArray(item.headers)) throw new Error("missing headers array");
      const p = {
        id: crypto.randomUUID(),
        name: String(item.name || "Imported"),
        urlFilters: Array.isArray(item.urlFilters) ? item.urlFilters.map(String) : [],
        headers: item.headers.map((h) => ({
          enabled: h.enabled !== false,
          target: h.target === "response" ? "response" : "request",
          op: h.op === "remove" ? "remove" : "set",
          name: String(h.name || ""),
          value: String(h.value || "")
        }))
      };
      state.profiles.push(p);
      lastId = p.id;
    }
    if (lastId) state.activeProfileId = lastId;
    await save();
    render();
  } catch (err) {
    $("#import").textContent = `Import failed: ${err.message}`;
    setTimeout(() => { $("#import").textContent = "Import profile(s)"; }, 3000);
  }
}
