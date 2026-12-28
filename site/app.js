const $ = (id) => document.getElementById(id);
const store = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
let saved = store("saved", []), hidden = store("hidden", []), data = null, showSaved = false, lastHidden = null;
const open = new Set();
const REPO = "https://api.github.com/repos/Burakyuksel9455/edtech-today";
let token = store("token", ""), limit = store("limit", 10), file = null;
const persist = () => { localStorage.setItem("saved", JSON.stringify(saved)); localStorage.setItem("hidden", JSON.stringify(hidden.slice(-500))); };
const el = (tag, text, attrs = {}) => { const node = document.createElement(tag); if (text) node.textContent = text; for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v); return node; };
const ago = (date) => { const h = Math.max(0, Math.round((Date.now() - Date.parse(date)) / 3600000)); return h < 1 ? "just now" : h < 24 ? h + " h ago" : Math.round(h / 24) + " d ago"; };

// What was on screen last time, so that new headlines can be marked.
let read = store("read", []), notes = store("notes", {}), baseline = null;
const byDate = (a, b) => Date.parse(b.date ?? 0) - Date.parse(a.date ?? 0);
const rank = (a, b) => (b.score ?? 0) - (a.score ?? 0) || byDate(a, b);
const within = (item, days) => !item.date || Date.parse(item.date) > Date.now() - days * 86400000;
const query = () => $("search").value.trim().toLowerCase();
const visible = () => data.items.filter((i) => !hidden.includes(i.url));

// Matching headlines first, at most two per source (one per software project), one topic at a time.
function groups() {
  if (query()) {
    const found = visible().filter((i) => [i.title, i.source, i.summary ?? ""].join(" ").toLowerCase().includes(query())).sort(byDate).slice(0, 50);
    return found.length ? [{ topic: "Results (" + found.length + ")", items: found, more: [] }] : [];
  }
  if (showSaved) return group([...saved].reverse()).map(([topic, items]) => ({ topic, items, more: [] }));
  const fresh = visible().filter((i) => within(i, 14)).sort(byDate);
  const perSource = {}, picked = [];
  const take = (pool) => {
    const queues = group(pool.filter((i) => !picked.includes(i)));
    for (let n = 0; picked.length < limit && queues.some(([, q]) => q.length > n); n++)
      for (const [, q] of queues) {
        const item = q[n];
        if (!item || picked.length >= limit) continue;
        if ((perSource[item.source] ?? 0) >= (item.topic === "Software updates" ? 1 : 2)) continue;
        perSource[item.source] = (perSource[item.source] ?? 0) + 1;
        picked.push(item);
      }
  };
  take(fresh.filter((i) => i.score >= 2)); // a keyword in the headline, or two in the text
  take(fresh.filter((i) => i.score > 0));
  take(fresh);
  const sections = group(picked).map(([topic, items]) => ({ topic, items, more: fresh.filter((i) => i.topic === topic && !items.includes(i)).sort(rank).slice(0, 30) }));
  const used = new Set();
  const top = visible().filter((i) => i.score > 0 && within(i, 7)).sort(rank).filter((i) => !used.has(i.source) && used.add(i.source)).slice(0, 5);
  if (top.length) sections.unshift({ topic: "This week's top " + top.length, items: [], more: top });
  return sections;
}
function group(items) {
  const map = new Map();
  for (const item of items) map.set(item.topic, [...(map.get(item.topic) ?? []), item]);
  return [...map];
}

async function share(title, text, url) {
  try {
    if (navigator.share) await navigator.share({ title, text, url });
    else { await navigator.clipboard.writeText([text, url].filter(Boolean).join("\n")); alert("Copied."); }
  } catch { /* sharing was cancelled */ }
}

function row(item) {
  const isRead = read.includes(item.url);
  const article = el("article", "", isRead ? { class: "read" } : {});
  const link = el("a", item.title, { href: /^https?:/i.test(item.url) ? item.url : "#", target: "_blank", rel: "noopener noreferrer" });
  link.onclick = () => { if (!read.includes(item.url)) { read = [...read, item.url].slice(-1000); localStorage.setItem("read", JSON.stringify(read)); article.className = "read"; } };
  article.append(link);
  const meta = el("small");
  if (baseline && !baseline.has(item.url) && !isRead) meta.append(el("span", "NEW · ", { class: "tag" }));
  meta.append(item.source + (item.date ? " · " + ago(item.date) : "") + (item.match?.length ? " · " + item.match.join(", ") : ""));
  article.append(meta);
  if (item.summary) article.append(el("p", item.summary));
  if (item.use) article.append(el("p", "Use it: " + item.use, { class: "use" }));
  if (showSaved) {
    const note = el("textarea", "", { rows: 2, placeholder: "My note", "aria-label": "Note for " + item.title });
    note.value = notes[item.url] ?? "";
    note.oninput = () => { notes[item.url] = note.value; localStorage.setItem("notes", JSON.stringify(notes)); };
    article.append(note);
  }
  const actions = el("div");
  const isSaved = saved.some((s) => s.url === item.url);
  const save = el("button", isSaved ? "Saved" : "Save", { "aria-pressed": isSaved });
  save.onclick = () => { saved = isSaved ? saved.filter((s) => s.url !== item.url) : [...saved, item]; persist(); render(); };
  const send = el("button", "Share");
  send.onclick = () => share(item.title, [item.title, notes[item.url]].filter(Boolean).join("\n"), item.url);
  actions.append(save, send);
  if (!showSaved) {
    const hide = el("button", "Not interesting");
    hide.onclick = () => { hidden.push(item.url); lastHidden = item.url; persist(); render(); };
    actions.append(hide);
  }
  article.append(actions);
  return article;
}

function render() {
  if (!data) return;
  const page = location.hash !== "#all"; // the list is only on "Browse all"
  if (!page) $("heading").textContent = showSaved ? "Saved" : "All stories";
  $("savedToggle").textContent = showSaved && !page ? "Back" : "Saved";
  $("undo").hidden = page || !lastHidden || showSaved;
  $("export").hidden = page || !showSaved || !saved.length;
  renderSources();
  renderSettings();
  renderCards();
  const fresh = baseline ? visible().filter((i) => !baseline.has(i.url)).length : 0;
  $("status").textContent = "Updated " + ago(data.updated) + (fresh ? " · " + fresh + " new" : "") + (data.failed.length ? " · could not read: " + data.failed.join(", ") : "");
  const sections = groups().map(({ topic, items, more }) => {
    const section = el("section"), title = el("h2");
    title.append(el("span", topic));
    if (more.length) {
      const button = el("button", open.has(topic) ? "−" : "＋ " + more.length, { "aria-expanded": open.has(topic), "aria-label": (open.has(topic) ? "Show fewer in " : "Show more in ") + topic });
      button.onclick = () => { open.has(topic) ? open.delete(topic) : open.add(topic); render(); };
      title.append(button);
    }
    section.append(title, ...[...items, ...(open.has(topic) ? more : [])].map(row));
    return section;
  });
  $("list").replaceChildren(...(sections.length ? sections : [el("p", query() ? "No headline matches." : showSaved ? "Nothing saved yet." : "Nothing new right now.")]));
}

// --- Today: five stories, one at a time ---
const today = () => new Date().toLocaleDateString("en-CA");
let deck = store("deck", null), dealt = store("dealt", []);

// Stories from different sources and topics, keyword matches and summaries first. Releases stay in Browse all.
function deal() {
  const pool = visible().filter((i) => within(i, 14) && i.topic !== "Software updates" && !dealt.includes(i.url) && !saved.some((s) => s.url === i.url))
    .sort((a, b) => Number(!!b.summary) - Number(!!a.summary) || rank(a, b));
  const picked = [];
  const newSource = (i) => !picked.some((p) => p.source === i.source);
  const newTopic = (i) => !picked.some((p) => p.topic === i.topic);
  // A card should say something, so stories with a summary are used up first.
  for (const fits of [(i) => i.summary && newSource(i) && newTopic(i), (i) => i.summary && newSource(i), (i) => newSource(i) && newTopic(i), () => true])
    for (const item of pool) if (picked.length < 5 && !picked.includes(item) && fits(item)) picked.push(item);
  return picked;
}

function decide(item, keep) {
  deck.done.push({ url: item.url, keep, added: keep && !saved.some((s) => s.url === item.url) });
  if (keep && !saved.some((s) => s.url === item.url)) saved = [...saved, item];
  persist();
  localStorage.setItem("deck", JSON.stringify(deck));
  renderCards();
}
function undoCard() {
  const last = deck.done.pop();
  if (last?.added) saved = saved.filter((s) => s.url !== last.url);
  persist();
  localStorage.setItem("deck", JSON.stringify(deck));
  renderCards();
}

function renderCards() {
  if (!data) return;
  if (!deck || deck.day !== today() || !deck.items.length) {
    const items = deal();
    deck = { day: today(), items, done: [] };
    dealt = [...dealt, ...items.map((i) => i.url)].slice(-300);
    localStorage.setItem("deck", JSON.stringify(deck));
    localStorage.setItem("dealt", JSON.stringify(dealt));
  }
  const item = deck.items[deck.done.length];
  const nodes = [];
  if (item) {
    nodes.push(el("small", (deck.done.length + 1) + " of " + deck.items.length));
    const card = el("article", "", { class: "deck" });
    card.append(el("small", item.source + (item.date ? " · " + ago(item.date) : "")), el("h2", item.title));
    if (item.summary) card.append(el("p", item.summary));
    card.append(el("a", "Open article", { class: "button", href: /^https?:/i.test(item.url) ? item.url : "#", target: "_blank", rel: "noopener noreferrer" }));
    swipe(card, (keep) => decide(item, keep));
    const choices = el("div", "", { class: "choices" });
    const skip = el("button", "Skip"), keep = el("button", "Keep", { class: "primary" });
    skip.onclick = () => decide(item, false);
    keep.onclick = () => decide(item, true);
    choices.append(skip, keep);
    nodes.push(card, choices);
  } else {
    const kept = deck.done.filter((d) => d.keep).length;
    const card = el("div", "", { class: "deck" });
    card.append(el("h2", deck.items.length ? "Done for today" : "Nothing new yet"), el("p", deck.items.length ? "You kept " + kept + " of " + deck.items.length + ". New stories come tomorrow." : "Check back after the next update."));
    nodes.push(card);
  }
  if (deck.done.length) {
    const back = el("button", "Undo last", { class: "wide" });
    back.onclick = undoCard;
    nodes.push(back);
  }
  nodes.push(el("a", "Browse all", { class: "button wide", href: "#all" }));
  $("cards").replaceChildren(...nodes);
}

// Drag right to keep, left to skip.
function swipe(card, done) {
  let start = null, dx = 0;
  const reset = () => { start = null; dx = 0; card.style.transform = ""; };
  card.onpointerdown = (e) => { if (!e.target.closest("a")) { start = e.clientX; card.setPointerCapture(e.pointerId); } };
  card.onpointermove = (e) => { if (start !== null) { dx = e.clientX - start; card.style.transform = "translateX(" + dx + "px) rotate(" + dx / 40 + "deg)"; } };
  card.onpointerup = () => { const moved = dx; reset(); if (Math.abs(moved) > 90) done(moved > 0); };
  card.onpointercancel = reset;
}

async function load() {
  try {
    const res = await fetch("data.json", { cache: "no-cache" });
    if (!res.ok) throw new Error();
    data = await res.json();
    if (!baseline) {
      const seen = store("seen", null);
      baseline = seen ? new Set(seen) : null;
    }
    localStorage.setItem("seen", JSON.stringify(data.items.map((i) => i.url)));
    render();
  } catch { if (!data) $("status").textContent = "Could not load the news. Check your connection and reopen the app."; }
}

$("savedToggle").onclick = () => {
  if (location.hash !== "#all") { showSaved = true; location.hash = "#all"; return; }
  showSaved = !showSaved;
  render();
};
$("undo").querySelector("button").onclick = () => { hidden = hidden.filter((u) => u !== lastHidden); lastHidden = null; persist(); render(); };
// --- GitHub: the source list is the file sources.txt in the repository ---
async function github(path, options = {}) {
  const res = await fetch(REPO + path, { ...options, cache: "no-store", headers: { accept: "application/vnd.github+json", ...(token && { authorization: "Bearer " + token }) } });
  if (res.status === 401) throw new Error("GitHub did not accept the token. Connect again in Settings.");
  if (res.status === 403 || res.status === 404) throw new Error("The token is missing a permission. Check the steps in Settings.");
  if (!res.ok) throw new Error("GitHub could not do that (" + res.status + "). Try again.");
  return res.status === 204 ? null : res.json();
}
const decode = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));
const encode = (text) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));
const parseLine = (line) => { const [name, ...rest] = line.split("|").map((s) => s.trim()); return { name, address: rest.join("|") || name, line }; };
const isSource = (line) => line.trim() && !line.trim().startsWith("#");

const readRemote = async (path) => { const res = await github("/contents/" + path); return { sha: res.sha, text: decode(res.content) }; };
const writeRemote = (path, sha, text, message) => github("/contents/" + path, { method: "PUT", body: JSON.stringify({ message, sha, content: encode(text) }) });
async function loadFile() {
  file = await readRemote("sources.txt");
  renderSources();
}
async function saveFile(change, message) {
  await loadFile(); // always edit the latest copy
  const text = change(file.text);
  const res = await writeRemote("sources.txt", file.sha, text, message);
  file = { sha: res.content.sha, text };
  renderSources();
  watchForUpdate();
}
// A rebuild takes a minute or two, so look for the new news for a while.
function watchForUpdate() {
  const before = data?.updated;
  let tries = 0;
  const timer = setInterval(async () => { await load(); if (data?.updated !== before || ++tries >= 16) clearInterval(timer); }, 15000);
}

function renderSources() {
  const built = data?.sources ?? [];
  const current = file ? file.text.split("\n").filter(isSource).map(parseLine) : built;
  $("sourceList").replaceChildren(...current.map((source) => {
    const row = el("div", "", { class: "row" }), label = el("span", source.name);
    const state = built.find((s) => s.name === source.name && s.address === source.address);
    label.append(el("small", !state ? "Waiting for the next update" : state.ok ? "Working" : "Could not be read", state && !state.ok ? { class: "bad" } : {}));
    row.append(label);
    if (token) {
      const remove = el("button", "Remove", { "aria-label": "Remove " + source.name });
      remove.onclick = async () => {
        if (!confirm("Remove " + source.name + "?")) return;
        remove.disabled = true;
        try { await saveFile((text) => text.split("\n").filter((l) => l !== source.line && !(isSource(l) && parseLine(l).name === source.name && parseLine(l).address === source.address)).join("\n"), "Remove " + source.name); $("sourceNote").textContent = "Removed. The news list updates in a minute or two."; }
        catch (err) { $("sourceNote").textContent = err.message; remove.disabled = false; }
      };
      row.append(remove);
    }
    return row;
  }));
}

$("addForm").onsubmit = async (event) => {
  event.preventDefault();
  const note = $("sourceNote");
  if (!token) { note.textContent = "First connect to GitHub in Settings. You only do this once."; return; }
  const value = $("address").value.replace(/[\r\n|]/g, " ").trim(), type = $("type").value;
  const address = type === "github.com/" ? type + value.replace(/^(https?:\/\/)?github\.com\//i, "") : type + value;
  const name = ($("name").value.replace(/[\r\n|]/g, " ").trim() || value.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "")).replace(/^#+\s*/, "") || "Source";
  const button = event.target.querySelector("button");
  button.disabled = true;
  note.textContent = "Saving…";
  try {
    await saveFile((text) => text.trimEnd() + "\n" + name + " | " + address + "\n", "Add " + name);
    event.target.reset();
    note.textContent = "Added. Its news appears in a minute or two.";
  } catch (err) { note.textContent = err.message; }
  button.disabled = false;
};

function renderSettings() {
  $("connection").textContent = token ? "Connected. You can add and remove sources." : "Needed once, to add or remove sources from this phone. The token stays on this phone.";
  $("disconnect").hidden = !token;
  if (!editing) $("interests").value = data?.interests ?? "";
  const ai = data?.ai ?? "off";
  $("aiState").textContent = ai === "on" ? "On. New matching headlines get a summary." : ai === "off" ? "Off." : "The last attempt " + ai + ". Check the key.";
  $("settingsNote").dataset.filtered = data?.filtered ?? 0;
  $("filtered").textContent = (data?.filtered ?? 0) + " noisy headlines were filtered out at the last update.";
  $("limit").value = String(limit);
  $("unhide").textContent = "Show hidden headlines again (" + hidden.length + ")";
  $("unhide").disabled = !hidden.length;
}
$("tokenForm").onsubmit = async (event) => {
  event.preventDefault();
  token = $("token").value.trim();
  try {
    await loadFile();
    localStorage.setItem("token", JSON.stringify(token));
    event.target.reset();
    renderSettings();
  } catch (err) { token = ""; renderSettings(); $("connection").textContent = err.message; }
};
let editing = false;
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
$("search").oninput = () => render();
$("export").onclick = () => {
  const text = saved.map((s) => "- " + s.title + "\n  " + s.url + (s.summary ? "\n  " + s.summary : "") + (notes[s.url] ? "\n  Note: " + notes[s.url] : "")).join("\n");
  share("Saved items", text);
};
$("disconnect").onclick = () => { token = ""; file = null; localStorage.removeItem("token"); render(); };
$("limit").onchange = () => { limit = Number($("limit").value); localStorage.setItem("limit", JSON.stringify(limit)); render(); };
$("unhide").onclick = () => { hidden = []; lastHidden = null; persist(); render(); };
$("refresh").onclick = async () => {
  const note = $("settingsNote");
  if (!token) { note.textContent = "Connect to GitHub first."; return; }
  try {
    await github("/actions/workflows/update.yml/dispatches", { method: "POST", body: JSON.stringify({ ref: "main" }) });
    note.textContent = "Started. New headlines appear in a minute or two.";
    watchForUpdate();
  } catch (err) { note.textContent = err.message; }
};

function route() {
  const page = ["#sources", "#settings", "#all"].includes(location.hash) ? location.hash.slice(1) : "today";
  if (page === "today") showSaved = false;
  $("list").hidden = $("status").hidden = $("search").hidden = page !== "all";
  $("savedToggle").hidden = page !== "today" && page !== "all";
  $("cards").hidden = page !== "today";
  $("export").hidden = page !== "all" || !showSaved || !saved.length;
  $("sourcesView").hidden = page !== "sources";
  $("settingsView").hidden = page !== "settings";
  $("heading").textContent = page === "sources" ? "Sources" : page === "settings" ? "Settings" : page === "today" ? "Today" : showSaved ? "Saved" : "All stories";
  $("undo").hidden = page !== "all" || !lastHidden || showSaved;
  document.querySelectorAll("nav a").forEach((a) => a.toggleAttribute("aria-current", a.hash === "#" + (page === "all" ? "today" : page)));
  render();
  renderSettings();
  if (page === "sources" && token) loadFile().catch((err) => { $("sourceNote").textContent = err.message; });
  window.scrollTo(0, 0);
}
addEventListener("hashchange", route);
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
load();
route();
