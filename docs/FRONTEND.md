# Web app conventions

## Modules

`src/modules/<name>/index.tsx` default-exports a `ModuleDef` (routes, public routes, navigation) and is
picked up automatically. `locales.ts` default-exports `{ "en-CA", "fr-CA", "es-419" }`; the i18n
namespace is the folder name.

Reuse before writing: `components/` (DataList, PageHeader, FormModal, ConfirmButton, EntitySelect,
CustomFields, Files, States, ExportButton, ThemeToggle, LanguageSelect), `api/hooks.ts`,
`app/auth.tsx`, `lib/format.ts`.

## Design

Colours, type, spacing, navigation, states, usability rules and the brand asset script are in
[DESIGN-BRIEF.md](planning/DESIGN-BRIEF.md). Screens and routes are in [FLOW.md](planning/FLOW.md).

## Theme and language

The theme control (light, system, dark) is Mantine's colour scheme, kept in `localStorage`;
`public/theme-init.js` applies it before the first paint. The language choice is kept as
`wrenchio-language`, falls back to the browser's language, and is sent as `x-locale`.

No literal user-visible text in components, including labels for screen readers. Canadian spelling in
English, Quebec French, Latin American Spanish.
