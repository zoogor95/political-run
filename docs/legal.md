# Terms of Service and Privacy Policy

Both are plain static pages in `apps/web/public/` (`terms.html`, `privacy.html`, styled by `legal.css`), served by the site at
`/terms` and `/privacy` (the site worker, `apps/web/site/worker.ts`, adds the `.html`). They need no JavaScript, so a store or
Discord reviewer can read them as they are.

- The pages are the source. Change the text there, and the "Last updated" date with it.
- `apps/web/src/game/legal.test.ts` fails if a `[placeholder]` is left in either page, if the sections are not numbered 1 to 15, or
  if a page links to somewhere the site doesn't have.
- Where they are linked from: the main menu's foot (Terms, Privacy), and a "By continuing you agree to the Terms and the Privacy
  Policy" line under every button that makes or signs in to an account (back up the profile, sign in, create an account, and
  Discord sign-in). Inside Discord the links open in the player's browser through the SDK.
- Also add the two addresses in the Discord Developer Portal (General Information) and in store listings.

The Privacy Policy describes what the server stores (see `packages/server/migrations`). When a new kind of data is kept (an
email, payment details, analytics), update it first.
