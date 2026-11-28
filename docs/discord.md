# Majority Map as a Discord Activity

The Activity is the normal web game opened inside Discord (the Embedded App SDK). Nothing is built separately: the same
site is served at `https://<application id>.discordsays.com`, and when Discord opens it (the address carries `frame_id`,
`instance_id` and `platform`) the game signs the player in with their Discord account.

## How it fits together

- **Sign-in.** The page asks Discord for a login code (`identify` scope only), sends it to `POST /api/accounts/discord`,
  and the server trades it for the player's Discord id and name at Discord itself. The Discord account is a normal
  account (identity provider `discord`): a new one the first time, the same one every time after. The name starts as the
  Discord display name and is the player's to change. Only the Discord user id is stored; the Discord access token is
  handed back to the page for the SDK and never kept.
- **Network.** An Activity can only reach addresses set up as URL mappings. The game's server is mapped under `/mm`; the
  SDK's `patchUrlMappings` rewrites every `fetch` and WebSocket call to it (`apps/web/src/game/discord.tsx`).
- **Fonts and scripts.** Fonts are bundled (`apps/web/src/fonts.css`), not loaded from Google Fonts, and the board draws
  without `eval` (`packages/board`), because Discord's content security policy forbids both.
- **No service worker or push inside Discord** (they only start in a top-level page).

## The voice channel's match

Everyone who opens the Activity in one voice channel session shares Discord's `instance_id`. The host registers the match
they open against it (`PUT /api/discord/instance`, table `discord_instances`); the game then

- takes anyone who opens the Activity straight into that lobby (or back to their seat in a match in play), once per launch,
- shows a card on the main menu with the match (Join, or Watch if it has started without them), refreshed every few seconds,
- hides the invite link inside Discord (it would open outside it); the six-letter code still works for anyone outside.

One live match per session. The host can swap their own waiting lobby for a new one; a match in play, or someone else's lobby,
keeps the channel until it finishes. The address inside Discord is left alone (no `?join=`): its parameters are what Discord
opened the Activity with.

## Developer Portal settings

Application ID: `1575976327570522263` (public; it is the `DISCORD_CLIENT_ID` var in `packages/server/wrangler.toml`).

| Setting | Value |
| --- | --- |
| Activities → Enable Activities | on |
| URL mapping `/` | `majority-map.muhammademadk.workers.dev` (the web site) |
| URL mapping `/mm` | `majority-map-api.muhammademadk.workers.dev` (the API) |
| General Information → Terms of Service URL | `https://majority-map.muhammademadk.workers.dev/terms` |
| General Information → Privacy Policy URL | `https://majority-map.muhammademadk.workers.dev/privacy` |

The `identify` scope needs no Portal setting: the game asks for it from code when it opens (the first time, Discord shows the
player a small Authorize pop-up). Nothing else is requested: no email, servers or friends. If Discord asks for an OAuth2
redirect, add `https://127.0.0.1`.

The client secret (Portal → OAuth2) is a Worker secret, never committed: `wrangler secret put DISCORD_CLIENT_SECRET` (or Cloudflare dashboard →
the Worker → Settings → Variables and Secrets). Without it, `POST /api/accounts/discord` answers 404 `no_discord` and the
game offers "Try again" or "Play without signing in".

## Testing

- `pnpm --filter @majority-map/server test`: the sign-in route against a stand-in Discord.
- `pnpm --filter @majority-map/web e2e e2e/discord.spec.ts`: the game opened the way Discord opens it, using the SDK's own
  stand-in (`DiscordSDKMock`, only on localhost with `mm.discordMock` set), the real server and a stand-in Discord.
- Real Discord: open a voice channel in a test server, start the Activity from the activity picker (apps in development show
  to the team that owns the application).

## Not built yet

Discord avatars in the lobby, rich presence ("Playing Majority Map: turn 7"), and linking a Discord login to an existing web
profile.
