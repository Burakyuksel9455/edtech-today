// Shared state, storage, safe data reading and small DOM helpers. Loaded first.
const $ = (id) => document.getElementById(id);
const store = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const put = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { toast("This phone is out of storage for the app."); } };

// --- Reading data that may be old, incomplete or malformed ---
const isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v : []);
const strings = (v) => list(v).filter((s) => typeof s === "string" && s.trim());
const text = (v) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const num = (v) => (Number.isFinite(v) ? v : 0);
const isWeb = (url) => typeof url === "string" && /^https?:\/\//i.test(url);
const isDay = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;

function cleanQuiz(quiz) {
  if (!isObject(quiz) || !text(quiz.q) || !Array.isArray(quiz.options) || quiz.options.length !== 3 || strings(quiz.options).length !== 3) return undefined;
  return [0, 1, 2].includes(quiz.answer) ? { q: quiz.q, options: quiz.options, answer: quiz.answer } : undefined;
}
function cleanItem(item) {
  if (!isObject(item) || !text(item.url) || !text(item.title)) return null;
  return {
    ...item,
    source: text(item.source) ?? "Unknown source",
    topic: text(item.topic) ?? "Other",
    date: typeof item.date === "string" && !Number.isNaN(Date.parse(item.date)) ? item.date : undefined,
    score: num(item.score),
    match: strings(item.match),
    summary: text(item.summary),
    use: text(item.use),
    quiz: cleanQuiz(item.quiz),
    deadline: isObject(item.deadline) && isDay(item.deadline.date) ? { date: item.deadline.date, label: text(item.deadline.label) ?? "Deadline" } : undefined,
  };
}
function cleanIdea(idea) {
  if (!isObject(idea) || !(text(idea.title) || text(idea.idea))) return null;
  return { title: text(idea.title) ?? "Untitled idea", idea: text(idea.idea), step: text(idea.step), from: list(idea.from).filter((f) => isObject(f) && text(f.title)).slice(0, 2).map((f) => ({ title: f.title, url: text(f.url) ?? "" })) };
}
function cleanTrends(trends) {
  if (!isObject(trends)) return null;
  const words = list(trends.words).filter((w) => isObject(w) && text(w.word)).map((w) => ({ word: w.word, now: Math.max(0, num(w.now)), before: Math.max(0, num(w.before)) })).filter((w) => w.now || w.before);
  return words.length ? { since: isDay(trends.since) ? trends.since : null, words } : null;
}
function cleanData(raw) {
  if (!isObject(raw) || !Array.isArray(raw.items)) throw new Error("No stories in data.json");
  const clean = (values, fn) => list(values).map(fn).filter(Boolean);
  return {
    updated: text(raw.updated),
    failed: strings(raw.failed),
    sources: clean(raw.sources, (s) => (isObject(s) && text(s.name) ? { name: s.name, address: text(s.address) ?? "", ok: s.ok !== false } : null)),
    filtered: num(raw.filtered),
    ai: text(raw.ai) ?? "off",
    interests: typeof raw.interests === "string" ? raw.interests : "",
    items: clean(raw.items, cleanItem),
    ideas: clean(raw.ideas, cleanIdea),
    trends: cleanTrends(raw.trends),
  };
}

// --- State kept on this phone ---
let data = null, baseline = null; // baseline: what was on screen last time, so new headlines can be marked
let saved = list(store("saved", [])).map(cleanItem).filter(Boolean);
let hidden = strings(store("hidden", []));
let read = strings(store("read", []));
let notes = store("notes", {}); if (!isObject(notes)) notes = {};
let keptIdeas = list(store("ideas", [])).map(cleanIdea).filter(Boolean);
let limit = [10, 15, 20].includes(store("limit", 10)) ? store("limit", 10) : 10;
const persist = () => { put("saved", saved); put("hidden", hidden.slice(-500)); };

const today = () => new Date().toLocaleDateString("en-CA");
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
const ago = (date) => {
  if (!date || Number.isNaN(Date.parse(date))) return "at an unknown time";
  const h = Math.max(0, Math.round((Date.now() - Date.parse(date)) / 3600000));
  return h < 1 ? "just now" : h < 24 ? h + " h ago" : Math.round(h / 24) + " d ago";
};
const dayText = (day, options) => new Date(day).toLocaleDateString("en-GB", { timeZone: "UTC", ...options });
const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");
const byDate = (a, b) => Date.parse(b.date ?? 0) - Date.parse(a.date ?? 0);
const rank = (a, b) => b.score - a.score || byDate(a, b);
const within = (item, days) => !item.date || Date.parse(item.date) > Date.now() - days * 86400000;
const visible = () => data.items.filter((i) => !hidden.includes(i.url));
const isSaved = (url) => saved.some((s) => s.url === url);
const isFriday = () => new Date().getDay() === 5;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
function group(items) {
  const map = new Map();
  for (const item of items) map.set(item.topic, [...(map.get(item.topic) ?? []), item]);
  return [...map];
}

// --- DOM. Text always goes through textContent. ---
function el(tag, content, attrs = {}, ...children) {
  const node = document.createElement(tag);
  if (content) node.textContent = content;
  for (const [key, value] of Object.entries(attrs)) if (value !== undefined && (value !== false || key.startsWith("aria-"))) node.setAttribute(key, value);
  node.append(...children.filter(Boolean));
  return node;
}
const SVG = "http://www.w3.org/2000/svg";
function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}
const icon = (name) => svg("svg", { "aria-hidden": "true" }, svg("use", { href: "#i-" + name }));
// "k" is a stable key, so keyboard focus survives a redraw.
function button(label, onclick, { k, icon: name, ...attrs } = {}) {
  const node = el("button", "", { type: "button", "data-k": k, ...attrs }, name && icon(name), label && el("span", label));
  node.onclick = onclick;
  return node;
}
// Only web addresses become links; anything else stays plain text.
function outLink(content, url, attrs = {}, ...children) {
  return isWeb(url) ? el("a", content, { ...attrs, href: url, target: "_blank", rel: "noopener noreferrer" }, ...children) : el("span", content, { class: attrs.class }, ...children);
}
function swap(box, nodes) {
  const key = box.contains(document.activeElement) ? document.activeElement.dataset.k : null;
  box.replaceChildren(...nodes.filter(Boolean));
  if (key) [...box.querySelectorAll("[data-k]")].find((n) => n.dataset.k === key)?.focus({ preventScroll: true });
}
const empty = (title, body, action) => el("div", "", { class: "empty" }, el("h2", title), el("p", body), action);

// A half dial from -48 to 48 degrees. Used for choosing cards and for the quiz score.
function dial() {
  const face = svg("svg", { viewBox: "0 0 300 112", class: "gauge", "aria-hidden": "true" });
  for (let angle = -48; angle <= 48; angle += 6) {
    const major = angle % 24 === 0;
    face.append(svg("path", { d: "M150 " + (major ? 20 : 26) + "V38", transform: "rotate(" + angle + " 150 150)", class: (angle > 0 ? "yes" : "no") + (major ? " major" : "") }));
  }
  const needle = svg("path", { d: "M147 150L150 26L153 150Z", class: "needle" });
  face.append(needle);
  face.point = (value, live) => { needle.classList.toggle("live", !!live); needle.style.transform = "rotate(" + Math.max(-1, Math.min(1, value)) * 46 + "deg)"; };
  return face;
}

// --- Messages with undo. An undo stays until it is used, dismissed or you leave the page. ---
let toastTimer = null;
function toast(message, undo) {
  clearTimeout(toastTimer);
  $("toastText").textContent = message;
  $("toastUndo").hidden = !undo;
  $("toastUndo").onclick = () => { hideToast(); undo(); };
  $("toast").hidden = false;
  if (!undo) toastTimer = setTimeout(hideToast, 5000);
}
const hideToast = () => { $("toast").hidden = true; };

async function share(title, body, url) {
  try {
    if (navigator.share) await navigator.share(url ? { title, text: body, url } : { title, text: body });
    else { await navigator.clipboard.writeText([body, url].filter(Boolean).join("\n")); toast("Copied."); }
  } catch (err) { if (err?.name !== "AbortError") toast("Sharing did not work on this device."); }
}
