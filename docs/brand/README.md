# Majority Map brand kit

The logo is a map made of seat dots: the dots that carry the majority are gold and form a tick. The landmass is made up
(not any real country), and nothing in it resembles a party symbol. Lettering is Lilita One; the colours are the game's own.

| Colour | Hex | Used for |
| --- | --- | --- |
| Ink | `#2b2440` | outlines, shadows, text |
| Cream | `#fff7e2` | cards, the first word |
| Gold | `#ffd34d` | the second word, the majority dots |
| Water | `#79c9da` | backgrounds (with the `#5fb5c8` dot pattern) |

## Files

| File | What it is |
| --- | --- |
| `lockup.svg`, `logo.png` | Badge, "Majority Map" and the tagline. For light or blue backgrounds (the tagline is ink). |
| `icon.svg` | The rounded badge on its own. |
| `icon-simple.svg` | A bolder cut for 16 to 48 px: the favicon. |
| `icon-bleed.svg` | Full-bleed square, no rounded corners, with room around the map: app stores and Discord. |
| `discord-app-icon-1024.png` | The 1024 px icon for the Discord Developer Portal (General Information → App Icon). |
| `social-card-1200x630.png` | The share image (also served from the site as `icons/social.png`). |
| `make-logo.cjs` | Draws all the SVGs. |

The game serves its icons from `apps/web/public/icons/` (favicon, Apple touch icon, installable-app icons including a maskable
one, and the share image); `index.html` and `manifest.webmanifest` point at them.

## Making them again

The SVGs come from `make-logo.cjs` (see its header for what it needs). The PNGs are those SVGs drawn in a browser at each size,
with the icons on a transparent background except the full-bleed ones.
