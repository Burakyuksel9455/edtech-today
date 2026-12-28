const $ = (id) => document.getElementById(id);
const store = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
let saved = store("saved", []), hidden = store("hidden", []), data = null, showSaved = false, lastHidden = null;
const open = new Set();
const persist = () => { localStorage.setItem("saved", JSON.stringify(saved)); localStorage.setItem("hidden", JSON.stringify(hidden.slice(-500))); };
const el = (tag, text, attrs = {}) => { const node = document.createElement(tag); if (text) node.textContent = text; for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v); return node; };
const ago = (date) => { const h = Math.max(0, Math.round((Date.now() - Date.parse(date)) / 3600000)); return h < 1 ? "just now" : h < 24 ? h + " h ago" : Math.round(h / 24) + " d ago"; };

// Ten items, at most two from one source, taking one from each topic in turn.
function groups() {
  if (showSaved) return group([...saved].reverse()).map(([topic, items]) => ({ topic, items, more: [] }));
  const since = Date.now() - 14 * 86400000;
  const fresh = data.items.filter((i) => !hidden.includes(i.url) && (!i.date || Date.parse(i.date) > since))
    .sort((a, b) => Date.parse(b.date ?? 0) - Date.parse(a.date ?? 0));
  const perSource = {}, queues = group(fresh.filter((i) => (perSource[i.source] = (perSource[i.source] ?? 0) + 1) <= 2)), picked = [];
  for (let n = 0; picked.length < 10 && queues.some(([, q]) => q.length > n); n++)
    for (const [, q] of queues) if (q[n] && picked.length < 10) picked.push(q[n]);
  return group(picked).map(([topic, items]) => ({ topic, items, more: fresh.filter((i) => i.topic === topic && !items.includes(i)).slice(0, 30) }));
}
function group(items) {
  const map = new Map();
  for (const item of items) map.set(item.topic, [...(map.get(item.topic) ?? []), item]);
  return [...map];
}

function row(item) {
  const article = el("article");
  article.append(el("a", item.title, { href: /^https?:/i.test(item.url) ? item.url : "#", target: "_blank", rel: "noopener noreferrer" }));
  article.append(el("small", item.source + (item.date ? " · " + ago(item.date) : "")));
  const actions = el("div");
  const isSaved = saved.some((s) => s.url === item.url);
  const save = el("button", isSaved ? "Saved" : "Save", { "aria-pressed": isSaved });
  save.onclick = () => { saved = isSaved ? saved.filter((s) => s.url !== item.url) : [...saved, item]; persist(); render(); };
  actions.append(save);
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
  $("heading").textContent = showSaved ? "Saved" : "Today";
  $("savedToggle").textContent = showSaved ? "Back" : "Saved";
  $("undo").hidden = !lastHidden || showSaved;
  $("status").textContent = "Updated " + ago(data.updated) + (data.failed.length ? " · could not read: " + data.failed.join(", ") : "");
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
  $("list").replaceChildren(...(sections.length ? sections : [el("p", showSaved ? "Nothing saved yet." : "Nothing new right now.")]));
}

async function load() {
  try {
    const res = await fetch("data.json", { cache: "no-cache" });
    if (!res.ok) throw new Error();
    data = await res.json();
    render();
  } catch { if (!data) $("status").textContent = "Could not load the news. Check your connection and reopen the app."; }
}

$("savedToggle").onclick = () => { showSaved = !showSaved; render(); };
$("undo").querySelector("button").onclick = () => { hidden = hidden.filter((u) => u !== lastHidden); lastHidden = null; persist(); render(); };
// On GitHub Pages the address tells us which repository holds the source list.
if (location.hostname.endsWith(".github.io")) {
  $("sources").href = "https://github.com/" + location.hostname.split(".")[0] + "/" + location.pathname.split("/")[1] + "/edit/main/sources.txt";
  $("sources").hidden = false;
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
load();
