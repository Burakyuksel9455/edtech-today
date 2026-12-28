// Browse all stories, and the stories and ideas that were kept.
const openTopics = new Set(), openRows = new Set();
let keptTab = "stories";
const query = () => $("search").value.trim().toLowerCase();

// Matching headlines first, at most two per source (one per software project), one topic at a time.
function groups() {
  if (query()) {
    const found = visible().filter((i) => [i.title, i.source, i.summary ?? ""].join(" ").toLowerCase().includes(query())).sort(byDate).slice(0, 50);
    return found.length ? [{ topic: plural(found.length, "result"), items: found, more: [] }] : [];
  }
  const fresh = visible().filter((i) => within(i, 14)).sort(byDate);
  const perSource = new Map(), picked = [];
  const take = (pool) => {
    const queues = group(pool.filter((i) => !picked.includes(i)));
    for (let n = 0; picked.length < limit && queues.some(([, q]) => q.length > n); n++)
      for (const [, q] of queues) {
        const item = q[n];
        if (!item || picked.length >= limit) continue;
        if ((perSource.get(item.source) ?? 0) >= (item.topic === "Software updates" ? 1 : 2)) continue;
        perSource.set(item.source, (perSource.get(item.source) ?? 0) + 1);
        picked.push(item);
      }
  };
  take(fresh.filter((i) => i.score >= 2)); // a keyword in the headline, or two in the text
  take(fresh.filter((i) => i.score > 0));
  take(fresh);
  const sections = group(picked).map(([topic, items]) => ({ topic, items, more: fresh.filter((i) => i.topic === topic && !items.includes(i)).sort(rank).slice(0, 30) }));
  const used = new Set();
  const best = visible().filter((i) => i.score > 0 && within(i, 7)).sort(rank).filter((i) => !used.has(i.source) && used.add(i.source)).slice(0, 5);
  if (best.length) sections.unshift({ topic: "This week's top " + best.length, items: best.slice(0, 1), more: best.slice(1), best: true });
  return sections;
}

// One line of news: title first, everything else behind one tap. "scope" keeps the same story apart in two lists.
function row(item, { scope, redraw, kept = false }) {
  const isRead = read.includes(item.url), id = scope + "|" + item.url, isOpen = openRows.has(id);
  const article = el("article", "", { class: isRead ? "row read" : "row" });
  const link = outLink(item.title, item.url, { class: "title" });
  link.onclick = () => {
    if (!isWeb(item.url) || read.includes(item.url)) return;
    read = [...read, item.url].slice(-1000);
    put("read", read);
    article.classList.add("read");
    article.querySelector(".new")?.remove();
  };
  const meta = el("small", "", {}, baseline && !baseline.has(item.url) && !isRead && !kept && el("span", "New", { class: "new" }), item.source + (item.date ? ", " + ago(item.date) : ""));
  const bar = el("div", "", { class: "bar" }, meta);
  if (!kept) bar.append(saveButton(item, id, redraw));
  bar.append(button("", () => { isOpen ? openRows.delete(id) : openRows.add(id); redraw(); }, { k: id + "|more", icon: "more", class: "tool more", "aria-expanded": isOpen, "aria-label": "Details for " + item.title }));
  article.append(link, bar);
  if (kept && notes[item.url] && !isOpen) article.append(el("p", notes[item.url], { class: "noted" }));
  if (isOpen) article.append(details(item, id, redraw, kept));
  return article;
}
function saveButton(item, id, redraw) {
  const on = isSaved(item.url);
  return button("", () => {
    saved = on ? saved.filter((s) => s.url !== item.url) : [...saved, item];
    persist();
    toast(on ? "Removed from Kept." : "Saved to Kept.");
    redraw();
  }, { k: id + "|save", icon: "kept", class: "tool save", "aria-pressed": on, "aria-label": (on ? "Saved: " : "Save: ") + item.title });
}
function details(item, id, redraw, kept) {
  const box = el("div", "", { class: "details" });
  if (item.summary) box.append(el("p", item.summary));
  if (item.use) box.append(el("p", "", { class: "use" }, el("b", "Use it: "), item.use));
  if (item.match.length) box.append(el("p", "Matches " + item.match.join(", "), { class: "note" }));
  if (kept) {
    const note = el("textarea", "", { rows: 3, placeholder: "My note", "aria-label": "Note for " + item.title, "data-k": id + "|note" });
    note.value = typeof notes[item.url] === "string" ? notes[item.url] : "";
    note.oninput = () => { notes[item.url] = note.value; put("notes", notes); };
    box.append(note);
  }
  const actions = el("div", "", { class: "actions" }, button("Share", () => share(item.title, [item.title, notes[item.url]].filter(Boolean).join("\n"), item.url), { k: id + "|share", icon: "share" }));
  if (kept) actions.append(button("Remove", () => {
    const before = saved;
    saved = saved.filter((s) => s.url !== item.url);
    persist();
    redraw();
    toast("Removed from Kept.", () => { saved = before; persist(); redraw(); });
  }, { k: id + "|remove", icon: "cross" }));
  else actions.append(button("Not interesting", () => {
    hidden.push(item.url);
    persist();
    redraw();
    toast("Story hidden.", () => { hidden = hidden.filter((u) => u !== item.url); persist(); redraw(); });
  }, { k: id + "|hide", icon: "cross" }));
  box.append(actions);
  return box;
}

function renderBrowse() {
  const fresh = baseline ? visible().filter((i) => !baseline.has(i.url)).length : 0;
  $("status").replaceChildren("Updated " + ago(data.updated) + (fresh ? ", " + fresh + " new" : ""));
  if (data.failed.length) $("status").append(el("a", plural(data.failed.length, "source") + " not read", { href: "#sources", "aria-label": "Could not read: " + data.failed.join(", ") }));
  const sections = groups().map(({ topic, items, more, best }) => {
    const isOpen = openTopics.has(topic), shown = [...items, ...(isOpen ? more : [])];
    const head = el("div", "", { class: "head" }, el("h2", topic));
    if (more.length) head.append(button(isOpen ? "Fewer" : more.length + " more", () => { isOpen ? openTopics.delete(topic) : openTopics.add(topic); renderBrowse(); },
      { k: "topic|" + topic, "aria-expanded": isOpen, "aria-label": (isOpen ? "Show fewer in " : "Show " + more.length + " more in ") + topic }));
    const rows = shown.map((item) => row(item, { scope: best ? "best" : "all", redraw: renderBrowse }));
    return el("section", "", { class: best ? "topic best" : "topic" }, head, best ? el("ol", "", {}, ...rows.map((r) => el("li", "", {}, r))) : null, ...(best ? [] : rows));
  });
  swap($("list"), sections.length ? sections : [query() ? empty("No match", "Try a shorter word, or a source name.") : empty("Nothing new right now", "No stories from the last two weeks. Fetch the news again in Settings.", el("a", "Open settings", { class: "button", href: "#settings" }))]);
}

const ideaKey = (idea) => JSON.stringify([idea.title, idea.from.map((f) => f.url)]);
const shareIdea = (idea) => share(idea.title, [idea.title, idea.idea, idea.step && "First step: " + idea.step, ...idea.from.map((f) => "From: " + f.title + (isWeb(f.url) ? " " + f.url : ""))].filter(Boolean).join("\n"));

function renderKept() {
  const stories = keptTab === "stories";
  $("keptStories").textContent = "Stories " + saved.length;
  $("keptIdeas").textContent = "Ideas " + keptIdeas.length;
  $("keptStories").setAttribute("aria-pressed", stories);
  $("keptIdeas").setAttribute("aria-pressed", !stories);
  $("export").hidden = stories ? !saved.length : !keptIdeas.length;
  $("export").textContent = stories ? "Export stories and notes" : "Export ideas";
  if (stories) swap($("kept"), saved.length
    ? group([...saved].reverse()).map(([topic, items]) => el("section", "", { class: "topic" }, el("div", "", { class: "head" }, el("h2", topic)), ...items.map((item) => row(item, { scope: "kept", redraw: renderKept, kept: true }))))
    : [empty("Nothing kept yet", "Swipe a card right in Today, or tap the bookmark in Browse.", el("a", "Go to Today", { class: "button primary", href: "#today" }))]);
  else swap($("kept"), keptIdeas.length ? [...keptIdeas].reverse().map(keptIdea) : [empty("No ideas kept", "The Bench collides two stories into one thing to try.", el("a", "See ideas", { class: "button primary", href: "#ideas" }))]);
}
function keptIdea(idea) {
  const key = ideaKey(idea);
  return el("article", "", { class: "idea-row" }, el("h2", idea.title), idea.idea && el("p", idea.idea), idea.step && el("p", "", { class: "use" }, el("b", "First step: "), idea.step),
    el("div", "", { class: "origins" }, ...idea.from.map((f) => outLink(f.title, f.url))),
    el("div", "", { class: "actions" }, button("Share", () => shareIdea(idea), { k: key + "|share", icon: "share" }), button("Remove", () => {
      const before = keptIdeas;
      keptIdeas = keptIdeas.filter((i) => ideaKey(i) !== key);
      put("ideas", keptIdeas);
      renderKept();
      toast("Idea removed.", () => { keptIdeas = before; put("ideas", keptIdeas); renderKept(); });
    }, { k: key + "|remove", icon: "cross" })));
}

$("search").oninput = () => { if (data) renderBrowse(); };
$("keptStories").onclick = () => { keptTab = "stories"; renderKept(); };
$("keptIdeas").onclick = () => { keptTab = "ideas"; renderKept(); };
$("export").onclick = () => {
  if (keptTab === "stories") share("Saved items", saved.map((s) => "- " + s.title + "\n  " + s.url + (s.summary ? "\n  " + s.summary : "") + (notes[s.url] ? "\n  Note: " + notes[s.url] : "")).join("\n"));
  else share("Kept ideas", keptIdeas.map((i) => "- " + i.title + (i.idea ? "\n  " + i.idea : "") + (i.step ? "\n  First step: " + i.step : "") + i.from.map((f) => "\n  " + f.url).join("")).join("\n"));
};
