// Sends the day's five stories to Telegram. Does nothing until both secrets exist.
const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_CHAT_ID: chat } = process.env;
if (!token || !chat) { console.log("Telegram is not set up."); process.exit(0); }
const site = process.env.SITE_URL ?? "https://burakyuksel9455.github.io/edtech-today";
const data = await (await fetch(`${site}/data.json`, { cache: "no-store" })).json();
const fresh = data.items.filter((i) => i.topic !== "Software updates" && i.score > 0 && (!i.date || Date.parse(i.date) > Date.now() - 3 * 86400_000))
  .sort((a, b) => Number(!!b.summary) - Number(!!a.summary) || b.score - a.score || Date.parse(b.date ?? 0) - Date.parse(a.date ?? 0));
const picked = [], used = new Set();
for (const item of fresh) if (picked.length < 5 && !used.has(item.source)) { used.add(item.source); picked.push(item); }
if (!picked.length) { console.log("Nothing new to send."); process.exit(0); }
const text = ["Your five for today", ...picked.map((i, n) => `${n + 1}. ${i.title}\n${i.url}`), `Open the app: ${site}/`].join("\n\n");
const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ chat_id: chat, text: text.slice(0, 4000), link_preview_options: { is_disabled: true } }),
});
// Only the status is printed: the address above contains the token.
if (!res.ok) { console.error(`Telegram answered ${res.status}. Check the token and chat id.`); process.exit(1); }
console.log("Sent.");
