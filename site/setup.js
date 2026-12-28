// Sources, settings and the GitHub connection. The source list is the file sources.txt in the repository.
const REPO = "https://api.github.com/repos/Burakyuksel9455/edtech-today";
let token = text(store("token", "")) ?? "", file = null, editing = false;

async function github(path, options = {}) {
  let res;
  try { res = await fetch(REPO + path, { ...options, cache: "no-store", headers: { accept: "application/vnd.github+json", ...(token && { authorization: "Bearer " + token }) } }); }
  catch { throw new Error("Could not reach GitHub. Check your connection."); }
  if (res.status === 401) throw new Error("GitHub did not accept the token. Connect again in Settings.");
  if (res.status === 403 || res.status === 404) throw new Error("The token is missing a permission. Check the steps in Settings.");
  if (!res.ok) throw new Error("GitHub could not do that (" + res.status + "). Try again.");
  return res.status === 204 ? null : res.json();
}
const decode = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));
const encode = (value) => btoa(Array.from(new TextEncoder().encode(value), (b) => String.fromCharCode(b)).join(""));
const parseLine = (line) => { const [name, ...rest] = line.split("|").map((s) => s.trim()); return { name, address: rest.join("|") || name, line }; };
const isSource = (line) => line.trim() && !line.trim().startsWith("#");

const readRemote = async (path) => { const res = await github("/contents/" + path); return { sha: res.sha, text: decode(res.content) }; };
const writeRemote = (path, sha, content, message) => github("/contents/" + path, { method: "PUT", body: JSON.stringify({ message, sha, content: encode(content) }) });
async function loadFile() {
  file = await readRemote("sources.txt");
  renderSources();
}
async function saveFile(change, message) {
  await loadFile(); // always edit the latest copy
  const content = change(file.text);
  const res = await writeRemote("sources.txt", file.sha, content, message);
  file = { sha: res.content.sha, text: content };
  renderSources();
  watchForUpdate();
}
// A rebuild takes a minute or two, so look for the new news for a while.
let watchTimer = null;
function watchForUpdate() {
  const before = data?.updated;
  let tries = 0;
  clearInterval(watchTimer);
  watchTimer = setInterval(async () => {
    await load();
    const arrived = data?.updated !== before;
    if (arrived) toast("The news is updated.");
    if (arrived || ++tries >= 16) clearInterval(watchTimer);
  }, 15000);
}

function renderSources() {
  const built = data?.sources ?? [];
  const current = file ? file.text.split("\n").filter(isSource).map(parseLine) : built;
  const rows = current.map((source) => {
    const state = built.find((s) => s.name === source.name && s.address === source.address);
    const line = el("div", "", { class: "source" }, el("span", source.name, {}, el("small", !state ? "Waiting for the next update" : state.ok ? "Working" : "Could not be read", { class: state && !state.ok ? "bad" : undefined })));
    if (token) {
      const remove = button("Remove", async () => {
        if (!confirm("Remove " + source.name + "?")) return;
        remove.disabled = true;
        try {
          await saveFile((content) => content.split("\n").filter((l) => l !== source.line && !(isSource(l) && parseLine(l).name === source.name && parseLine(l).address === source.address)).join("\n"), "Remove " + source.name);
          sourceNote("Removed. The news list updates in a minute or two.");
        } catch (err) { sourceNote(err.message); remove.disabled = false; }
      }, { "aria-label": "Remove " + source.name });
      line.append(remove);
    }
    return line;
  });
  swap($("sourceList"), rows.length ? rows : [el("p", "The list appears once the news has loaded.", { class: "note" })]);
}
// The note sits by the form; the toast is seen wherever the list is scrolled.
const sourceNote = (message) => { $("sourceNote").textContent = message; toast(message); };

$("addForm").onsubmit = async (event) => {
  event.preventDefault();
  const form = event.target, note = $("sourceNote");
  if (!token) { note.replaceChildren("First connect to GitHub in ", el("a", "Settings", { href: "#settings" }), ". You only do this once."); return; }
  const value = $("address").value.replace(/[\r\n|]/g, " ").trim(), type = $("type").value;
  if (!value) return;
  const address = type === "github.com/" ? type + value.replace(/^(https?:\/\/)?github\.com\//i, "") : type + value;
  const name = ($("name").value.replace(/[\r\n|]/g, " ").trim() || value.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "")).replace(/^#+\s*/, "") || "Source";
  const submit = form.querySelector("button");
  submit.disabled = true;
  note.textContent = "Saving…";
  try {
    await saveFile((content) => content.trimEnd() + "\n" + name + " | " + address + "\n", "Add " + name);
    form.reset();
    note.textContent = "Added. Its news appears in a minute or two.";
  } catch (err) { note.textContent = err.message; }
  submit.disabled = false;
};

let aiSeen = null;
function renderSettings() {
  $("newsState").textContent = data ? "Updated " + ago(data.updated) + (data.failed.length ? ". Could not read: " + data.failed.join(", ") : "") : "No news loaded yet.";
  $("sourceState").textContent = data?.sources.length ? data.sources.length + " in use" : "Add or remove";
  $("githubState").textContent = token ? "Connected" : "Not connected";
  $("connection").textContent = token ? "Connected. You can add and remove sources." : "Needed once, to add or remove sources from this phone. The token stays on this phone.";
  $("disconnect").hidden = !token;
  if (!editing) $("interests").value = data?.interests ?? "";
  const ai = data?.ai ?? "off";
  $("aiShort").textContent = ai === "on" ? "On" : ai === "off" ? "Off" : "Needs a look";
  $("aiState").textContent = ai === "on" ? "On. New matching headlines get a summary." : ai === "off" ? "Off. Follow the steps to turn it on." : "The last attempt " + ai + ". Check the key, the provider address and the model.";
  if (data && ai !== aiSeen) { $("aiSteps").open = ai !== "on"; aiSeen = ai; }
  $("filtered").textContent = plural(data?.filtered ?? 0, "noisy headline") + " filtered out at the last update.";
  $("limit").value = String(limit);
  $("limitState").textContent = limit + " shown";
  $("unhide").textContent = "Show hidden headlines again (" + hidden.length + ")";
  $("unhide").disabled = !hidden.length;
  renderTaste();
}
function renderTaste() {
  const all = ["words", "sources"].flatMap((kind) => Object.keys(taste[kind]).map((key) => ({ kind, key, value: weight(kind, key) }))).filter((t) => t.value).sort((a, b) => Math.abs(b.value) - Math.abs(a.value) || b.value - a.value);
  $("tasteState").textContent = all.length ? plural(all.length, "signal") : "Nothing yet";
  $("tasteReset").hidden = !all.length;
  swap($("taste"), all.length ? all.slice(0, 14).map(({ kind, key, value }) => {
    const bar = el("i", "", { class: value > 0 ? "plus" : "minus" });
    bar.style.transform = "scaleX(" + Math.abs(value) / TASTE_MAX + ")";
    return el("div", "", { class: "lean" }, el("span", key, {}, el("small", kind === "words" ? "Keyword" : "Source")), el("span", "", { class: "scale", "aria-hidden": "true" }, bar), el("b", (value > 0 ? "+" : "\u2212") + Math.abs(value)));
  }) : [el("p", "Judge a few cards in Today and your leanings show here.")]);
}

$("tasteReset").onclick = () => {
  const undo = resetTaste();
  renderTaste();
  $("tastePanel").querySelector("summary").focus({ preventScroll: true });
  toast("Forgotten. Starting fresh.", () => { undo(); renderTaste(); });
};
$("tokenForm").onsubmit = async (event) => {
  event.preventDefault();
  const form = event.target, before = token;
  token = $("token").value.trim();
  $("connection").textContent = "Connecting…";
  try {
    await loadFile();
    put("token", token);
    form.reset();
    renderSettings();
  } catch (err) { token = before; renderSettings(); $("connection").textContent = err.message; }
};
$("disconnect").onclick = () => { token = ""; file = null; localStorage.removeItem("token"); renderSources(); renderSettings(); };
$("interests").oninput = () => { editing = true; };
$("interestForm").onsubmit = async (event) => {
  event.preventDefault();
  const note = $("interestNote");
  if (!token) { note.textContent = "Connect to GitHub first."; return; }
  note.textContent = "Saving…";
  try {
    const current = await readRemote("interests.txt");
    await writeRemote("interests.txt", current.sha, $("interests").value.trimEnd() + "\n", "Update keywords");
    note.textContent = "Saved. The news is re-sorted in a minute or two.";
    watchForUpdate();
  } catch (err) { note.textContent = err.message; }
};
$("limit").onchange = () => { limit = Number($("limit").value); put("limit", limit); renderSettings(); };
$("unhide").onclick = () => { hidden = []; hideToast(); persist(); renderSettings(); };
$("refresh").onclick = async () => {
  const note = $("settingsNote");
  if (!token) { note.textContent = "Connect to GitHub first."; $("githubPanel").open = true; return; }
  note.textContent = "Starting…";
  try {
    await github("/actions/workflows/update.yml/dispatches", { method: "POST", body: JSON.stringify({ ref: "main" }) });
    note.textContent = "Started. New headlines appear in a minute or two.";
    watchForUpdate();
  } catch (err) { note.textContent = err.message; }
};
