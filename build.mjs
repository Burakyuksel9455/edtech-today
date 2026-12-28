// Reads sources.txt, fetches every source and writes the site into dist/.
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { XMLParser } from "fast-xml-parser";

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@", processEntities: false });
const text = (v) => (v == null ? "" : typeof v === "object" ? text(v["#text"]) : String(v));
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const plain = (s) => s.replace(/<[^>]+>/g, " ").replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(Math.min(parseInt(n, 16), 0x10ffff))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(Number(n), 0x10ffff)))
  .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

async function get(url) {
  const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error(`status ${res.status}`);
  return { body: await res.text(), url: res.url };
}

function parseFeed(xml) {
  const doc = parser.parse(xml);
  if (!doc.rss && !doc.feed && !doc["rdf:RDF"]) throw new Error("not a news feed");
  return list(doc.rss?.channel?.item ?? doc.feed?.entry ?? doc["rdf:RDF"]?.item).map((e) => {
    const links = list(e.link);
    const link = typeof links[0] === "string" ? links[0] : (links.find((l) => !l["@rel"] || l["@rel"] === "alternate") ?? links[0])?.["@href"];
    const url = typeof link === "string" ? plain(link) : "";
    const date = new Date(text(e.pubDate ?? e.published ?? e.updated ?? e["dc:date"]));
    return { title: plain(text(e.title)).slice(0, 300), url: /^https?:\/\//i.test(url) ? url : null, date: Number.isNaN(date.getTime()) ? null : date.toISOString() };
  }).filter((i) => i.title && i.url);
}

// An ordinary website address is accepted: its feed is looked up.
async function readFeed(address) {
  const page = await get(/^https?:\/\//i.test(address) ? address : `https://${address}`);
  try { return parseFeed(page.body); } catch { /* a web page, look for its feed */ }
  const advertised = (page.body.match(/<link\b[^>]*>/gi) ?? [])
    .filter((tag) => /type=["']application\/(rss|atom)\+xml["']/i.test(tag))
    .map((tag) => tag.match(/href=["']([^"']+)["']/i)?.[1])
    .filter((href) => href && !/comment/i.test(href));
  for (const path of [...advertised.slice(0, 3), "feed", "/feed", "/rss.xml", "/feed.xml", "/atom.xml"]) {
    try { return parseFeed((await get(new URL(path.replace(/&amp;/g, "&"), page.url.replace(/\/?$/, "/")).href)).body); } catch { /* try the next one */ }
  }
  throw new Error("no news feed found on that website");
}

let lastResearch = 0;
async function read(address) {
  const linkedin = address.match(/^linkedin:\s*(.+)$/i);
  if (linkedin) {
    const parts = await Promise.all(["pulse", "posts"].map(async (part) => {
      const q = encodeURIComponent(`site:linkedin.com/${part} ${linkedin[1]} when:30d`);
      return parseFeed((await get(`https://news.google.com/rss/search?q=${q}&hl=en-US&gl=US&ceid=US:en`)).body).slice(0, 5);
    }));
    return { topic: "From LinkedIn", items: parts.flat().map((i) => ({ ...i, title: i.title.replace(/ - LinkedIn$/i, "") })) };
  }
  const research = address.match(/^research:\s*(.+)$/i);
  if (research) {
    const wait = lastResearch + 3100 - Date.now();
    lastResearch = Date.now() + Math.max(0, wait);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    const q = /^\(*(all|cat|ti|abs|au):/.test(research[1]) ? research[1] : `all:"${research[1]}"`;
    return { topic: "Research", items: parseFeed((await get(`https://export.arxiv.org/api/query?search_query=${encodeURIComponent(q)}&sortBy=submittedDate&sortOrder=descending&max_results=10`)).body) };
  }
  const repo = address.match(/^(?:https?:\/\/)?github\.com\/([\w.-]+)\/([\w.-]+)\/?$/i);
  if (repo) {
    const items = parseFeed((await get(`https://github.com/${repo[1]}/${repo[2]}/releases.atom`)).body);
    return { topic: "Software updates", items: items.map((i) => ({ ...i, title: `${repo[2]} ${i.title}` })) };
  }
  const topic = /europa\.eu|unesco|oecd|\.gov/i.test(address) ? "Rules and policy" : /godot|unity|xr|game/i.test(address) ? "Games and immersive" : "Learning and EdTech news";
  return { topic, items: await readFeed(address) };
}

const lines = (await readFile("sources.txt", "utf8")).split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
const items = [], failed = [], sources = [], seen = new Set();
for (const line of lines) {
  const [first, ...rest] = line.split("|").map((s) => s.trim());
  const address = rest.join("|") || first;
  const name = first;
  try {
    const result = await read(address);
    const oldest = Date.now() - (result.topic === "Software updates" ? 90 : 30) * 86400_000;
    let added = 0;
    for (const item of result.items.filter((i) => !i.date || Date.parse(i.date) > oldest).sort((a, b) => Date.parse(b.date ?? 0) - Date.parse(a.date ?? 0)).slice(0, 10)) {
      const key = item.title.toLowerCase().replace(/\W+/g, " ");
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({ ...item, source: name, topic: result.topic });
      added++;
    }
    sources.push({ name, address, ok: true });
    console.log(`OK   ${name}: ${added}`);
  } catch (err) {
    failed.push(name);
    sources.push({ name, address, ok: false });
    console.log(`FAIL ${name}: ${err.message}`);
  }
}
if (!items.length) throw new Error("Nothing could be fetched, so the current site is left as it is.");

await mkdir("dist", { recursive: true });
await cp("site", "dist", { recursive: true });
await writeFile("dist/data.json", JSON.stringify({ updated: new Date().toISOString(), failed, sources, items }));
