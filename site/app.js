// Loading and navigation. Loaded last.
const VIEWS = { today: "todayView", all: "allView", ideas: "benchView", quiz: "benchView", dates: "benchView", radar: "benchView", saved: "savedView", sources: "sourcesView", settings: "settingsView" };
const pageNow = () => (Object.hasOwn(VIEWS, location.hash.slice(1)) ? location.hash.slice(1) : "today");
let failed = false;

function render() {
  const page = pageNow(), needsData = !["saved", "settings", "sources"].includes(page), waiting = needsData && !data;
  $("boot").hidden = !waiting;
  $("bootWait").hidden = failed;
  $("bootFail").hidden = !failed;
  document.querySelectorAll("[data-view]").forEach((view) => { view.hidden = waiting || view.id !== VIEWS[page]; });
  const tab = page in TOOLS ? "bench" : page;
  document.querySelectorAll("#tabs a").forEach((a) => a.dataset.tab === tab ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  document.querySelector("[data-tab=bench]").classList.toggle("friday", isFriday());
  document.body.dataset.page = tab;
  $("heading").textContent = { today: new Date().toLocaleDateString("en-GB", { weekday: "long" }), all: "Browse", bench: "Bench", saved: "Kept", sources: "Sources", settings: "Settings" }[tab];
  $("setupLink").toggleAttribute("aria-current", tab === "settings" || tab === "sources");
  if (waiting) return;
  if (page === "today") renderCards();
  if (page === "all") renderBrowse();
  if (page === "saved") renderKept();
  if (page in TOOLS) renderBench(page);
  if (page === "sources") renderSources();
  if (page === "settings") renderSettings();
}

async function load() {
  try {
    const res = await fetch("data.json", { cache: "no-cache" });
    if (!res.ok) throw new Error("data.json " + res.status);
    data = cleanData(await res.json());
    if (!baseline) {
      const seen = store("seen", null);
      baseline = Array.isArray(seen) ? new Set(seen) : null;
    }
    put("seen", data.items.map((i) => i.url));
  } catch (err) {
    console.warn("Could not load the news", err);
    if (data) return; // keep showing what we have
    failed = true;
  }
  if (document.activeElement?.tagName !== "TEXTAREA") render(); // do not redraw under a note being written
}

function route() {
  const page = pageNow();
  hideToast();
  if (page !== "quiz" && quiz && quiz.at >= quiz.questions.length) quiz = null; // a finished quiz starts fresh next time
  if (page in TOOLS) document.querySelector("[data-tab=bench]").href = "#" + page;
  render();
  if (page === "sources" && token) loadFile().catch((err) => { $("sourceNote").textContent = err.message; });
  scrollTo(0, 0);
}

if (isFriday()) document.querySelector("[data-tab=bench]").href = "#quiz";
$("retry").onclick = () => { failed = false; render(); load(); };
addEventListener("hashchange", () => { route(); $("heading").focus({ preventScroll: true }); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
load();
route();
