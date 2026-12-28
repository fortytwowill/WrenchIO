# WrenchIO design brief

Checked against `e243736f` on 2026-12-23.

This file owns the look and the usability rules. The theme is `src/theme.ts`; touch and phone rules are in
`src/global.css`; surfaces and motion are in `src/components/surfaces.module.css` and
`src/components/motion.module.css`. Anything not set there is the Mantine 9 default.

## Three words and the audience

Not decided by the owner. Plain, sturdy, quick is Inferred from `src/theme.ts` and `src/global.css`.

The audience is maintenance technicians on phones, sometimes with poor signal, and planners and
administrators on computers.

## References

- iCTRL: the theme is shared so the family of apps looks alike (`src/theme.ts`).
- Waycheck: touch and phone rules (`src/global.css`), and the shade chosen for contrast.
- The mark is on the navy tile shared with Waycheck, SafeOps and iCTRL (`public/icon.svg`).

Outside reference apps: Not decided.

## Colours

The primary colour is Mantine blue, shade 8, in both themes.

| Use | Light | Dark |
| --- | --- | --- |
| Primary (filled buttons, active items) | `#1971c2` | `#1971c2` |
| Primary, hover | `#1864ab` | `#1864ab` |
| Links | `#1971c2` | `#4dabf7` |
| Accent (the mark only) | `#FE9703` | `#FE9703` |
| Brand navy (mark tile, browser bar, install splash) | `#011034` | `#011034` |
| Background | `#ffffff` | `#242424` |
| Fields and default buttons | `#ffffff` | `#2e2e2e` |
| Borders | `#ced4da` | `#424242` |
| Text | `#000000` | `#c9c9c9` |
| Secondary text | `#868e96` | `#828282` |
| Error, filled | `#e03131` | `#e03131` |
| Error, field text | `#fa5252` | `#e03131` |
| Success, filled | `#2f9e44` | `#2f9e44` |
| Offline bar | `#ffec99` with `#141414` text | Same |

Status badges use Mantine's light variant and always carry a text label:

| Record | Colours |
| --- | --- |
| Work order | Open blue, In progress orange, On hold grape, Complete green |
| Request and purchase order | Pending yellow, Approved green, Rejected red |
| Asset | Operational green, Modernization grape, Down and Emergency shutdown red, Standby blue, Inspection scheduled orange, Commissioning gray |

The wordmark gradient runs from `#168CF3` to `#F6821E`; the dark version starts at `#5AADF6`
(`scripts/generate-brand-assets.mjs`). The PDF report uses the company colour from Settings, or `#1f4e79`
(`server/services/work-order-report.ts`). `BRAND_GRADIENT` in `src/theme.ts` holds the same two stops but no
screen uses it.

`public/icon.svg` is the only drawing of the mark. After changing it, run
`bun scripts/generate-brand-assets.mjs` to render the PNG icons, the README logo and the banner. It needs the
Playwright browser.

## Fonts and sizes

Outfit for text and headings, JetBrains Mono for code. Both are self-hosted; system fonts are the fallback.
Headings have weight 600.

| Text | Size |
| --- | --- |
| Extra small | 12px |
| Small | 14px |
| Body | 16px, line height 1.55 |
| Large | 18px |
| Extra large | 20px |
| Page title (`h1` at size `h2`) | 26px |
| Whole-page state title (size `h3`) | 22px |
| Section title (size `h4`) | 18px |

Fields are 16px on touch screens so iOS does not zoom.

## Buttons, fields, cards and menus

- **Buttons.** Filled blue for the main action, `default` (outlined) for others, light red for deleting. One
  main action per screen. Pressing shrinks the button slightly.
- **Fields.** Label above, help text under the label, native `required`. Forms open in a dialog, full screen on phones.
- **Cards.** Radius `md` with a border. Lists are tables on wide screens and cards on phones.
- **Dialogs.** Confirmations without a text field sit on the bottom edge on phones.
- **Menus.** Open at the bottom right of their button.
- **Navigation.** A 240px sidebar from 62em up; below that, bottom tabs and a drawer. The header is 56px high,
  the bottom bar 60px. From 62em up the header also shows the language and theme controls; below that they are
  in the account menu.
- **Icons.** lucide-react, with text or a label for screen readers.

Reuse the shared pieces in `src/components/` before writing a new one.

## Corners and spacing

| Token | Radius | Spacing |
| --- | --- | --- |
| `xs` | 2px | 8px (set by the theme) |
| `sm` | 4px | 12px |
| `md` | 8px, the default | 16px |
| `lg` | 16px | 24px (set by the theme) |
| `xl` | 32px | 32px |

Breakpoints: `xs` 36em, `sm` 48em, `md` 62em, `lg` 75em, `xl` 88em.

## Usability

- Touch targets are at least 44px on touch screens.
- Every page works at 320px wide; the browser tests check this in all three languages (`tests/e2e/app.spec.ts`).
- Colour never carries meaning alone.
- Focus is visible. Controls and icons have labels, in the reader's language.
- Reduced motion is respected: decorative motion stops, state changes stay.
- Light, system or dark is Mantine's colour scheme, kept in `localStorage`. `public/theme-init.js` applies it
  before the first paint.
- No literal text in components. Dates, numbers and money use `src/lib/format.ts`.
- White on the primary blue measures 5.02:1. Secondary text measures 3.32:1 in light and 4.04:1 in dark,
  below the 4.5:1 that WCAG AA asks for normal text (calculated from the hex values above).

## States

Every screen has loading, empty, error and confirm states. What each one shows is in
[FLOW.md](FLOW.md#empty-offline-and-error-screens).

| State | Look |
| --- | --- |
| Loading | Skeleton rows 56px high, radius `md` |
| Empty | Centred icon, grey sentence, optional action |
| Error | Red alert with the reason and Try again |
| Saved | Green notice |
| Refused | Red notice that stays until closed |
| Whole page | The mark at 64px, a title, a sentence and one or two buttons |
| Offline | Yellow bar at the top of the page |

## Open questions

- Which three words does the owner want?
- Are there reference apps outside the family?
- Should secondary text be darkened to reach 4.5:1?
- `BRAND_GRADIENT`, the `glass` surface and several motion classes are not used by any screen. Keep or remove?
