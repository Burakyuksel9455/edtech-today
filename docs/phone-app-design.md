# EdTech Today: phone app design

## Requirements

**User.** One learning-technology professional. Opens the installed app each morning on a Samsung Galaxy S21 (360 x 800 CSS px), one-handed, for about two minutes.

**Jobs**

1. Judge: is this story worth keeping?
2. Try: what could I do with it, and by when?
3. Remember: what did I learn this week?

**Constraints**

- Plain HTML, CSS and JavaScript in `github-pages/site/`, with no build step.
- No third-party requests at runtime. The only outside calls are to the GitHub API, after the owner connects a token.
- Works offline with the last data. New data fields may be missing or malformed.
- Choices, notes and the token stay in localStorage on the phone.

**Accessibility**

- Touch targets are at least 44 px. Text contrast is at least 4.5:1.
- Every swipe has a button. Colour is always paired with a word, number, icon or position.
- Focus is visible and survives redraws. Page changes move focus to the page title.
- `prefers-reduced-motion` turns off all motion. Undo messages do not time out.

## Idea

A surveyor's instrument. The yellow case is the background, pale faces are for reading, and a red needle gives the reading. On Today the needle rests where the app expects your choice to land, then follows your thumb as you drag. The same dial shows the quiz score, and the Bench uses a rotary selector.

## Information architecture

| Place | Address | Content |
| --- | --- | --- |
| Today | `#today` | Five cards, then what to do next |
| Browse | `#all` | Search, weekly top five, topics |
| Bench | `#ideas` `#quiz` `#dates` `#radar` | Four tools on one selector |
| Kept | `#saved` | Stories with notes, ideas, export |
| Settings | `#settings` `#sources` | News, taste, keywords, connections (top right) |

The four daily places are in the thumb zone. Settings is rare, so it sits at the top.

## Patterns and why

- **One card at a time.** One decision per screen is quick with one hand. The use tip is behind a tap.
- **Visible prediction.** The needle and one sentence show what the app has learned and why. The user can see and reset every weight in Settings.
- **One card ignores taste.** Four cards follow the weights and the fifth does not, so the deck does not narrow over time.
- **Progressive disclosure.** Browse rows show title, source and age. Summary, sharing and hiding open below.
- **Undo instead of confirmation.** Used for cards, hiding, removing and resetting taste. Removing a source still asks first, because it changes the repository.
- **Change as distance.** Radar rows join last week's count to this week's, so direction and size read before the numbers. With under 14 days of history it shows only current counts.
- **First answers count.** The quiz streak moves only on questions not asked before.
- **Honest limits.** Dates say they are AI-read. Empty pages say what will fill them.

## Design tokens

| Token | Value | Use |
| --- | --- | --- |
| `--case` | `#FFC61A` | Background, highlights on ink |
| `--face` | `#F5F7F0` | Reading surfaces |
| `--well` | `#E5EADF` | Insets |
| `--rule` | `#C9D0C3` | Dividers |
| `--edge` | `#7A7384` | Control borders |
| `--ink` | `#241B2F` | Text, navigation, primary buttons |
| `--muted` | `#5A5166` | Secondary text on faces |
| `--keep` | `#0B5F58` | Keep, rising, right |
| `--needle` | `#BE2A12` | Needle, fading, wrong, soon |

- **Type.** Archivo (variable width) for headings and numbers, condensed for impact. Atkinson Hyperlegible Next for reading, chosen for letters that are hard to confuse. Both are self-hosted under the SIL Open Font License; the licences are in `site/fonts/`.
- **Shape.** Faces 22 px, controls 12 px, knobs round.
- **Space.** 16 px side margin, 32 px between topics.
- **Motion.** 120 to 500 ms, transform and opacity only. The spring is for the needle, the knob and colliding slips.

## Stored on the phone

Existing keys are unchanged: `saved`, `hidden`, `token`, `limit`, `read`, `notes`, `seen`, `deck`, `dealt`. New keys:

- `taste`: `{sources: {name: -6..6}, words: {keyword: -6..6}}`
- `ideas`: kept ideas
- `quiz`: `{best, streak, asked: [url]}`
