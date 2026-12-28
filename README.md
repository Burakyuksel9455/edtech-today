# EdTech Today

Learning technology news on your phone. GitHub refreshes it about every four hours.

- **Add or remove a source:** use the Sources tab (connect once in Settings with a GitHub token), or edit `sources.txt`.
- **Refresh now:** Actions → Update news → Run workflow.
- GitHub pauses scheduled runs after 60 days with no changes to the repository. If the news stops updating, open Actions and turn the workflow back on.

- **Keywords:** `interests.txt` (or Settings in the app) decides what is shown first and what is hidden.
- **AI summaries:** add a repository secret named `AI_API_KEY`. Optional variables: `AI_MODEL`, `AI_BASE_URL`.

Saved items, notes and read marks are kept only on your phone.
- **Morning message:** add the secrets `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`. It is sent about 08:00 Istanbul time.
- **Design notes:** `docs/phone-app-design.md`.
