// The Bench: four tools on one selector. Ideas, quiz, dates and radar.
const TOOLS = { dates: -120, ideas: -60, quiz: 60, radar: 120 }; // knob angle for each tool

function renderBench(tool) {
  $("selectorKnob").style.transform = "rotate(" + TOOLS[tool] + "deg)";
  document.querySelectorAll(".selector a").forEach((a) => a.hash === "#" + tool ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  $("ideasCount").textContent = data.ideas.length ? plural(data.ideas.length, "idea") : "None yet";
  $("quizCount").textContent = isFriday() ? "It's Friday" : quizPool().length ? plural(quizPool().length, "question") : "None yet";
  $("datesCount").textContent = deadlines().length ? deadlines().length + " coming up" : "None yet";
  $("radarCount").textContent = data.trends ? plural(data.trends.words.length, "word") : "No data yet";
  ({ ideas: renderIdeas, quiz: renderQuiz, dates: renderDates, radar: renderRadar })[tool]();
}

// --- Idea collider ---
let ideaAt = 0, ideaShown = null;
function renderIdeas() {
  const ideas = data.ideas;
  if (!ideas.length) return swap($("bench"), [empty("No collisions yet", "When AI is on, each update can join two stories into one idea to try. Look again after the next update.", keptIdeas.length ? el("a", "See kept ideas", { class: "button", href: "#saved" }) : null)]);
  ideaAt %= ideas.length;
  const idea = ideas[ideaAt], key = ideaKey(idea), kept = keptIdeas.some((i) => ideaKey(i) === key);
  const slips = el("div", "", { class: "slips" }, ...idea.from.map((f) => outLink(f.title, f.url, { class: "slip" })));
  const box = el("article", "", { class: ideaShown === key ? "collider" : "collider fresh" }, slips,
    el("div", "", { class: "result" }, el("h2", idea.title), idea.idea && el("p", idea.idea), idea.step && el("p", "", { class: "step" }, el("b", "First step"), idea.step)));
  ideaShown = key;
  const actions = el("div", "", { class: "dock" },
    button(kept ? "Kept" : "Keep", () => {
      keptIdeas = kept ? keptIdeas.filter((i) => ideaKey(i) !== key) : [...keptIdeas, idea];
      put("ideas", keptIdeas);
      toast(kept ? "Idea removed from Kept." : "Idea saved to Kept.");
      renderIdeas();
    }, { k: "idea-keep", icon: "kept", class: "save", "aria-pressed": kept }),
    button("Share", () => shareIdea(idea), { k: "idea-share", icon: "share" }),
    ideas.length > 1 && button("Next idea", () => { ideaAt++; renderIdeas(); scrollTo(0, 0); }, { k: "idea-next", class: "primary" }));
  swap($("bench"), [el("p", (ideaAt + 1) + " of " + ideas.length, { class: "count", role: "status" }), box, actions]);
}

// --- Dates ---
function deadlines() {
  const seen = new Set();
  return [...visible(), ...saved].filter((i) => i.deadline && i.deadline.date >= today() && !seen.has(i.url) && seen.add(i.url)).sort((a, b) => a.deadline.date.localeCompare(b.deadline.date));
}
function daysLeft(day) {
  const n = daysBetween(today(), day);
  return n === 0 ? "Today" : n === 1 ? "Tomorrow" : n + " days left";
}
function calendarUrl(item) {
  const compact = (day) => day.replaceAll("-", "");
  const end = new Date(Date.parse(item.deadline.date) + 86400000).toISOString().slice(0, 10); // all-day events end on the next day
  return "https://calendar.google.com/calendar/render?" + new URLSearchParams({ action: "TEMPLATE", text: item.deadline.label, dates: compact(item.deadline.date) + "/" + compact(end), details: item.title + "\n" + item.url + "\nDate read by AI. Check it at the source." });
}
function renderDates() {
  const items = deadlines();
  if (!items.length) return swap($("bench"), [empty("No dates ahead", "Calls, webinars and deadlines found in your stories will line up here, soonest first.")]);
  swap($("bench"), [el("p", "AI reads these dates from the articles. Check each one at the source.", { class: "note lead" }),
    el("ol", "", { class: "dates" }, ...items.map((item) => el("li", "", { class: daysBetween(today(), item.deadline.date) <= 7 ? "soon" : undefined },
      el("time", "", { datetime: item.deadline.date }, el("b", dayText(item.deadline.date, { day: "numeric" })), dayText(item.deadline.date, { month: "short" })),
      el("div", "", {}, el("strong", daysLeft(item.deadline.date)), el("h2", item.deadline.label), outLink(item.title, item.url, { class: "origin" }),
        outLink("Add to calendar", calendarUrl(item), { class: "button", "aria-label": "Add to calendar: " + item.deadline.label }, icon("date"))))))]);
}

// --- Quiz ---
let quiz = null, quizLog = store("quiz", {});
quizLog = { best: num(quizLog?.best), streak: num(quizLog?.streak), asked: strings(quizLog?.asked) };
// Kept and saved stories first, then today's cards. Questions already asked come last.
function quizPool() {
  readyDeck();
  const current = new Map(data.items.map((i) => [i.url, i])), pool = new Map();
  const add = (url, snapshot) => { const item = current.get(url)?.quiz ? current.get(url) : snapshot; if (item?.quiz && !pool.has(url)) pool.set(url, item); };
  [...saved].reverse().forEach((s) => add(s.url, s));
  deck.done.filter((d) => d.keep).forEach((d) => add(d.url, deck.items.find((i) => i.url === d.url)));
  deck.items.forEach((i) => add(i.url, i));
  return [...pool.values()].sort((a, b) => Number(quizLog.asked.includes(a.url)) - Number(quizLog.asked.includes(b.url))).slice(0, 5);
}
const shuffle = (values) => { const out = [...values]; for (let n = out.length - 1; n > 0; n--) { const m = Math.floor(Math.random() * (n + 1)); [out[n], out[m]] = [out[m], out[n]]; } return out; };
function startQuiz() {
  quiz = { at: 0, right: 0, picked: null, questions: quizPool().map((item) => ({ item, repeat: quizLog.asked.includes(item.url), order: shuffle([0, 1, 2]) })) };
  renderQuiz();
  $("bench").querySelector("h2")?.focus({ preventScroll: true });
}
function answer(option) {
  if (quiz.picked !== null) return;
  const { item, repeat } = quiz.questions[quiz.at], right = option === item.quiz.answer;
  quiz.picked = option;
  if (right) quiz.right++;
  if (!repeat) { // a repeated question is practice and does not move the streak
    quizLog.streak = right ? quizLog.streak + 1 : 0;
    quizLog.best = Math.max(quizLog.best, quizLog.streak);
    quizLog.asked = [...quizLog.asked, item.url].slice(-300);
    put("quiz", quizLog);
  }
  renderQuiz();
  $("bench").querySelector("#quizNext").focus({ preventScroll: true });
}
function renderQuiz() {
  const streaks = () => el("p", "Streak " + quizLog.streak + ", best " + quizLog.best, { class: "note streak" });
  if (!quiz) {
    const n = quizPool().length;
    if (!n) return swap($("bench"), [empty("No questions yet", "Questions come with newly summarised stories. Keep a few this week and they turn up here.", el("a", "Go to Today", { class: "button primary", href: "#today" }))]);
    return swap($("bench"), [el("div", "", { class: isFriday() ? "quiz-start friday" : "quiz-start" }, el("h2", isFriday() ? "It's Friday. What stuck?" : "What stuck this week?"), el("p", plural(n, "question") + " from stories you kept or saw today."), button("Start", startQuiz, { class: "primary wide" }), streaks())]);
  }
  const total = quiz.questions.length;
  if (quiz.at >= total) {
    const face = dial();
    face.point(-1);
    requestAnimationFrame(() => requestAnimationFrame(() => face.point((quiz ? quiz.right / total : 0) * 2 - 1)));
    const verdict = quiz.right === total ? "All of it stuck" : quiz.right * 2 >= total ? "Most of it stuck" : "Worth another read";
    return swap($("bench"), [el("div", "", { class: "score" }, face, el("p", "", { class: "tally" }, el("b", String(quiz.right)), el("span", "of " + total)), el("h2", quiz.right === 0 ? "None of it stuck" : verdict, { tabindex: "-1" }), streaks(), button("Go again", startQuiz, { class: "wide" }), el("a", "Back to Kept", { class: "button wide", href: "#saved" }))]);
  }
  const { item, repeat, order } = quiz.questions[quiz.at], picked = quiz.picked, done = picked !== null;
  const nodes = [el("p", "Question " + (quiz.at + 1) + " of " + total + (repeat ? ", practice" : ""), { class: "count" }), el("h2", item.quiz.q, { class: "question", tabindex: "-1" }),
    el("div", "", { class: "options" }, ...order.map((option) => {
      const state = !done ? "" : option === item.quiz.answer ? "right" : option === picked ? "wrong" : "rest";
      return button(item.quiz.options[option], () => answer(option), { class: "option " + state, disabled: done ? "" : undefined, icon: state === "right" ? "check" : state === "wrong" ? "cross" : undefined });
    })), el("p", done ? (picked === item.quiz.answer ? "Right." : "Not quite. It was: " + item.quiz.options[item.quiz.answer]) : "", { class: "verdict", role: "status" })];
  if (done) nodes.push(outLink(item.title, item.url, { class: "origin" }), button(quiz.at + 1 < total ? "Next question" : "See score", () => {
    quiz.at++;
    quiz.picked = null;
    renderQuiz();
    $("bench").querySelector("h2").focus({ preventScroll: true });
    scrollTo(0, 0);
  }, { id: "quizNext", class: "primary wide" }));
  swap($("bench"), [el("article", "", { class: "quiz" }, ...nodes)]);
}

// --- Radar: stories per keyword, last 7 days against the 7 before ---
let openWord = null, allWords = false;
function renderRadar() {
  const trends = data.trends;
  if (!trends) return swap($("bench"), [empty("The radar is warming up", "It counts how often your keywords appear each week. Counts show up after the next update.")]);
  const age = trends.since ? daysBetween(trends.since, today()) : 0, building = age < 14;
  const biggest = Math.max(1, ...trends.words.flatMap((w) => (building ? [w.now] : [w.now, w.before])));
  const change = (w) => w.now - w.before, sets = [];
  if (building) sets.push(["Last 7 days", trends.words.filter((w) => w.now).sort((a, b) => b.now - a.now), "level"]);
  else sets.push(["Rising", trends.words.filter((w) => change(w) > 0).sort((a, b) => change(b) - change(a)), "up"], ["Fading", trends.words.filter((w) => change(w) < 0).sort((a, b) => change(a) - change(b)), "down"], ["Steady", trends.words.filter((w) => !change(w)).sort((a, b) => b.now - a.now), "level"]);
  const cap = building ? 12 : 6, longer = sets.some(([, words]) => words.length > cap);
  const nodes = [building
    ? el("p", "History is still building. Rises and falls appear " + (trends.since ? "from " + new Date(Date.parse(trends.since) + 14 * 86400000).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }) : "after two weeks") + ".", { class: "note lead" })
    : el("p", "", { class: "legend note" }, el("i", "", { class: "was" }), "week before", el("i", "", { class: "is" }), "last 7 days")];
  for (const [title, words, kind] of sets) if (words.length) nodes.push(el("section", "", { class: "trend " + kind }, el("h2", title), ...words.slice(0, allWords ? undefined : cap).flatMap((w) => wordRow(w, biggest, building))));
  if (nodes.length === 1) nodes.push(empty("Quiet week", "None of your keywords appeared in the last 7 days."));
  if (longer) nodes.push(button(allWords ? "Show fewer words" : "Show all words", () => { allWords = !allWords; renderRadar(); }, { k: "words-all", class: "wide" }));
  swap($("bench"), nodes);
}
function wordRow(w, biggest, building) {
  const isOpen = openWord === w.word, x = (n) => (n / biggest) * 100 + "%", delta = w.now - w.before;
  const track = el("span", "", { class: "track", "aria-hidden": "true" });
  const low = building ? 0 : Math.min(w.now, w.before), high = building ? w.now : Math.max(w.now, w.before);
  const line = el("i", "", { class: "line" });
  line.style.left = x(low);
  line.style.width = ((high - low) / biggest) * 100 + "%";
  if (!building && delta < 0) line.style.transformOrigin = "right";
  track.append(line);
  if (!building) { const was = el("i", "", { class: "was" }); was.style.left = x(w.before); track.append(was); }
  const is = el("i", "", { class: "is" });
  is.style.left = x(w.now);
  track.append(is);
  const spoken = w.word + ": " + plural(w.now, "mention") + " in the last 7 days" + (building ? "" : ", " + w.before + " in the week before") + ". Show stories.";
  const head = button("", () => { openWord = isOpen ? null : w.word; renderRadar(); }, { k: "word|" + w.word, class: "word", "aria-expanded": isOpen, "aria-label": spoken });
  head.append(el("span", w.word, { class: "name" }), track, el("span", building ? String(w.now) : delta > 0 ? "+" + delta : delta < 0 ? "\u2212" + -delta : String(w.now), { class: "delta" }));
  if (!isOpen) return [head];
  const items = visible().filter((i) => i.match.some((m) => m.toLowerCase() === w.word.toLowerCase())).sort(byDate).slice(0, 20);
  return [head, el("div", "", { class: "word-stories" }, ...(items.length ? items.map((item) => row(item, { scope: "radar", redraw: renderRadar })) : [el("p", "Its stories are no longer in the current list.", { class: "note" })]))];
}
