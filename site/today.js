// Today: five stories, one at a time, and what the app learns from the choices.
let deck = store("deck", null), dealt = strings(store("dealt", []));
if (isObject(deck)) deck = { ...deck, items: list(deck.items).map(cleanItem).filter(Boolean), done: list(deck.done).filter(isObject) };
else deck = null;

// --- Taste: a weight from -6 to 6 for each source and keyword ---
const TASTE_MAX = 6;
let taste = store("taste", {});
const tidyTaste = (t) => ({ sources: isObject(t?.sources) ? t.sources : {}, words: isObject(t?.words) ? t.words : {} });
taste = tidyTaste(taste);
const weight = (kind, key) => (Object.hasOwn(taste[kind], key) ? Math.max(-TASTE_MAX, Math.min(TASTE_MAX, num(taste[kind][key]))) : 0);
function setWeight(kind, key, value) {
  if (value) taste[kind][key] = value;
  else delete taste[kind][key];
}
// Returns what really changed, so undo can take back exactly that.
function learn(item, keep) {
  const changes = [];
  for (const [kind, key] of [["sources", item.source], ...new Set(item.match)].map((v) => (Array.isArray(v) ? v : ["words", v]))) {
    const before = weight(kind, key), after = Math.max(-TASTE_MAX, Math.min(TASTE_MAX, before + (keep ? 1 : -1)));
    if (after === before) continue;
    setWeight(kind, key, after);
    changes.push([kind, key, after - before]);
  }
  put("taste", taste);
  return changes;
}
function unlearn(changes) {
  for (const [kind, key, delta] of list(changes).filter((c) => Array.isArray(c) && taste[c[0]])) setWeight(kind, key, weight(kind, key) - num(delta));
  put("taste", taste);
}
function resetTaste() {
  const before = { taste, done: deck?.done.map((d) => d.taste) };
  taste = tidyTaste({});
  deck?.done.forEach((d) => { delete d.taste; });
  put("taste", taste); put("deck", deck);
  return () => { taste = before.taste; deck?.done.forEach((d, n) => { if (before.done?.[n]) d.taste = before.done[n]; }); put("taste", taste); put("deck", deck); };
}
function affinity(item) {
  const words = item.match.reduce((sum, w) => sum + weight("words", w), 0) / (item.match.length || 1);
  return (weight("sources", item.source) + words) / 2;
}
function guessFor(item) {
  const lean = Math.max(-1, Math.min(1, affinity(item) / 3));
  if (Math.abs(lean) < 0.15) return { lean: 0, words: "No lean yet. Your call." };
  const reasons = [["sources", item.source], ...item.match.map((w) => ["words", w])].sort((a, b) => (weight(...b) - weight(...a)) * Math.sign(lean));
  return { lean, words: lean > 0 ? "Leans keep. You keep " + reasons[0][1] + "." : "Leans skip. You skip " + reasons[0][1] + "." };
}

// Stories from different sources and topics, keyword matches and summaries first. Releases stay in Browse.
function deal() {
  const pool = visible().filter((i) => within(i, 14) && i.topic !== "Software updates" && !dealt.includes(i.url) && !isSaved(i.url));
  const summaryFirst = (a, b) => Number(!!b.summary) - Number(!!a.summary);
  const byTaste = [...pool].sort((a, b) => summaryFirst(a, b) || (b.score + affinity(b) / 2) - (a.score + affinity(a) / 2) || byDate(a, b));
  const plain = [...pool].sort((a, b) => summaryFirst(a, b) || rank(a, b));
  const picked = [];
  const newSource = (i) => !picked.some((p) => p.source === i.source);
  const newTopic = (i) => !picked.some((p) => p.topic === i.topic);
  // A card should say something, so stories with a summary are used up first.
  const take = (from, count) => {
    for (const fits of [(i) => i.summary && newSource(i) && newTopic(i), (i) => i.summary && newSource(i), (i) => newSource(i) && newTopic(i), () => true])
      for (const item of from) if (picked.length < count && !picked.includes(item) && fits(item)) picked.push(item);
  };
  take(byTaste, 4);
  take(plain, 5); // the last card ignores taste, so the deck does not narrow over time
  return picked;
}

function decide(keep) {
  const item = deck?.items[deck.done.length];
  if (!item) return;
  const added = keep && !isSaved(item.url);
  deck.done.push({ url: item.url, keep, added, taste: learn(item, keep) });
  if (added) saved = [...saved, item];
  persist();
  put("deck", deck);
  throwCard(keep);
  gauge.point(keep ? 1 : -1);
  $("announce").textContent = (keep ? "Kept. " : "Skipped. ") + (deck.items[deck.done.length]?.title ?? "Done for today.");
  renderCards();
  if (deck.done.length === deck.items.length) $("heading").focus({ preventScroll: true });
}
function undoCard() {
  const last = deck?.done.pop();
  if (!last) return;
  if (last.added) saved = saved.filter((s) => s.url !== last.url);
  unlearn(last.taste);
  persist();
  put("deck", deck);
  renderCards();
  $("announce").textContent = "Undone. " + (deck.items[deck.done.length]?.title ?? "");
}

const gauge = dial();
$("gauge").append(gauge);
let shownCard = null, settleTimer = null;

// The old card leaves as a copy, so the next one is ready at once.
function throwCard(keep) {
  const card = $("stage").querySelector(".deck");
  if (!card || calm() || !card.animate) return;
  const ghost = card.cloneNode(true), from = card.style.transform || "none";
  ghost.classList.add("ghost");
  ghost.inert = true;
  ghost.setAttribute("aria-hidden", "true");
  ghost.style.height = card.offsetHeight + "px";
  $("todayView").append(ghost);
  ghost.animate([{ transform: from, opacity: 1 }, { transform: "translateX(" + (keep ? 115 : -115) + "%) rotate(" + (keep ? 14 : -14) + "deg)", opacity: 0.6 }], { duration: 260, easing: "cubic-bezier(.5,0,.9,.6)" }).onfinish = () => ghost.remove();
}

// Today's deck is dealt once a day, by whichever page needs it first.
function readyDeck() {
  if (!deck || deck.day !== today() || !deck.items.length) {
    const items = deal();
    deck = { day: today(), items, done: [] };
    dealt = [...dealt, ...items.map((i) => i.url)].slice(-300);
    put("deck", deck);
    put("dealt", dealt);
  }
  return deck;
}

function renderCards() {
  if (!data) return;
  readyDeck();
  const at = deck.done.length, item = deck.items[at];
  $("controls").hidden = !item;
  $("undoCard").disabled = !at;
  if (!item) { shownCard = null; swap($("stage"), [doneCard()]); return; }
  const guess = guessFor(item);
  $("guess").textContent = guess.words;
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => gauge.point(guess.lean), shownCard && shownCard !== item.url ? 240 : 0);
  if (shownCard === item.url && $("stage").querySelector(".deck")) return; // a data refresh must not disturb the card in hand
  shownCard = item.url;
  $("stage").replaceChildren(storyCard(item, at));
}

function storyCard(item, at) {
  const card = el("article", "", { class: "deck face" });
  const pips = el("div", "", { class: "pips", role: "img", "aria-label": "Story " + (at + 1) + " of " + deck.items.length });
  deck.items.forEach((_, n) => pips.append(el("i", "", { class: n < at ? (deck.done[n].keep ? "kept" : "skipped") : n === at ? "now" : "" })));
  const size = item.title.length > 150 ? "s" : item.title.length > 85 ? "m" : "l";
  card.append(pips, el("small", item.source + (item.date ? ", " + ago(item.date) : "")), el("h2", item.title, { "data-size": size }));
  if (item.summary) card.append(el("p", item.summary, { class: "gist" }));
  if (item.use) card.append(el("p", "", { class: "use" }, el("b", "Use it: "), item.use));
  const foot = el("div", "", { class: "foot" });
  if (item.use || (item.summary?.length ?? 0) > 110) {
    const more = button("More", () => {
      const isOpen = card.classList.toggle("open");
      more.setAttribute("aria-expanded", isOpen);
      more.querySelector("span").textContent = isOpen ? "Less" : item.use ? "How to use it" : "More";
    }, { icon: "more", "aria-expanded": "false", class: "quiet more" });
    if (item.use) more.querySelector("span").textContent = "How to use it";
    foot.append(more);
  }
  foot.append(outLink("Open article", item.url, { class: "quiet" }, icon("out")));
  if (item.deadline && item.deadline.date >= today()) card.append(el("p", "", { class: "due" }, icon("date"), el("span", item.deadline.label + ", " + dayText(item.deadline.date, { day: "numeric", month: "long" }))));
  card.append(foot);
  swipe(card);
  return card;
}

function doneCard() {
  const total = deck.items.length, kept = deck.done.filter((d) => d.keep).length;
  if (!total) return el("div", "", { class: "deck face done" }, el("h2", "Nothing new yet"), el("p", "Your next five arrive with the next update. Older stories are in Browse."), el("a", "Browse all", { class: "button primary", href: "#all" }));
  const next = el("div", "", { class: "next" });
  const go = (href, title, detail, strong) => next.append(el("a", "", { href, class: strong ? "strong" : undefined }, el("b", title), el("span", detail)));
  const questions = quizPool().length, soon = deadlines()[0], ideas = data.ideas.length;
  const quizLink = () => go("#quiz", isFriday() ? "Friday quiz" : "Quiz yourself", plural(questions, "question"), isFriday());
  if (questions && isFriday()) quizLink();
  if (soon) go("#dates", soon.deadline.label, daysLeft(soon.deadline.date));
  if (ideas) go("#ideas", "Collide two stories", plural(ideas, "idea"));
  if (questions && !isFriday()) quizLink();
  if (kept) go("#saved", "What you kept", plural(saved.length, "story").replace("storys", "stories"));
  go("#all", "Browse all", "Search and topics");
  return el("div", "", { class: "deck face done" },
    el("p", "", { class: "tally" }, el("b", String(kept)), el("span", "kept of " + total)),
    el("h2", "Done for today"), el("p", "Five new stories come tomorrow."), next,
    button("Undo last", undoCard, { icon: "undo", class: "quiet" }));
}

// Drag right to keep, left to skip. The needle follows the thumb.
function swipe(card) {
  let start = null, dx = 0;
  const show = () => {
    $("keep").classList.toggle("armed", dx > 90);
    $("skip").classList.toggle("armed", dx < -90);
  };
  const reset = () => { start = null; dx = 0; card.style.transform = ""; card.classList.remove("held"); show(); };
  card.onpointerdown = (e) => { if (e.isPrimary && !e.button && !e.target.closest("a,button")) { start = e.clientX; card.setPointerCapture(e.pointerId); card.classList.add("held"); } };
  card.onpointermove = (e) => {
    if (start === null) return;
    dx = e.clientX - start;
    card.style.transform = "translateX(" + dx + "px) rotate(" + dx / 40 + "deg)";
    gauge.point(dx / 110, true);
    show();
  };
  card.onpointerup = () => {
    if (start === null) return;
    const moved = dx;
    if (Math.abs(moved) > 90) { decide(moved > 0); reset(); }
    else { reset(); gauge.point(guessFor(deck.items[deck.done.length]).lean); }
  };
  card.onpointercancel = () => { reset(); const item = deck.items[deck.done.length]; if (item) gauge.point(guessFor(item).lean); };
}

$("skip").onclick = () => decide(false);
$("keep").onclick = () => decide(true);
$("undoCard").onclick = () => { undoCard(); if ($("undoCard").disabled) $("keep").focus({ preventScroll: true }); };
