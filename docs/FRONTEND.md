# Web app conventions

## Modules

`src/modules/<name>/index.tsx` default-exports a `ModuleDef` (routes, public routes, navigation) and is
picked up automatically. `locales.ts` default-exports `{ "en-CA", "fr-CA", "es-419" }`; the i18n
namespace is the folder name.

Reuse before writing: `components/` (DataList, PageHeader, FormModal, ConfirmButton, EntitySelect,
CustomFields, Files, States, ExportButton, ThemeToggle, LanguageSelect), `api/hooks.ts`,
`app/auth.tsx`, `lib/format.ts`.

## Design

Theme in `src/theme.ts`, shared with iCTRL: Mantine blue (shade 8 for contrast), Outfit and JetBrains
Mono, navy `#011034` and orange `#FE9703` mark, radius `md`. Navigation: a sidebar on wide screens,
bottom tabs and a drawer on phones. Every screen has loading, empty, error and confirm states; 44px
touch targets; visible focus; works at 320px.

`public/icon.svg` is the only drawing of the mark. After changing it, run
`bun scripts/generate-brand-assets.mjs` to render the PNG icons, the README logo and the banner.

## Theme and language

The theme control (light, system, dark) is Mantine's colour scheme, kept in `localStorage`;
`public/theme-init.js` applies it before the first paint. The language choice is kept as
`wrenchio-language`, falls back to the browser's language, and is sent as `x-locale`.

No literal user-visible text in components, including labels for screen readers. Canadian spelling in
English, Quebec French, Latin American Spanish.
