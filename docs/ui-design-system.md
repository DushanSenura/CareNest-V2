# Interface design system

“Calm healthcare workspace”. Shared components are in `packages/ui`; application components in
`apps/web/src/components`.

## Colour

Tokens are CSS variables in [styles.css](../packages/ui/src/styles.css) with light and dark
values: `background`, `surface`, `foreground`, `muted-foreground`, `border`, `primary` (teal),
`success`, `warning`, `danger`, sidebar and chart colours. Components use tokens, never raw
colours. A test enforces the contrast ratios. State is always written in words; colour repeats it.

## Type, space and motion

Inter variable font. Tailwind spacing scale. Cards with rounded corners and light shadows.
Entrance and drawer motion of 200–350 ms, reduced when the system asks. Nothing delays an alert.

## Layout

| Width          | Shell                                                   |
| -------------- | ------------------------------------------------------- |
| Below 1024 px  | Top bar, slide-out drawer, four-item bottom bar by role |
| 1024 px and up | Collapsible sidebar and top bar                         |

Supported from 320 px. No sideways page scrolling; wide tables scroll inside a labelled region.
Touch targets are at least 44 px on touch devices. Safe-area insets are respected.

## Components

| Need                  | Use                                  |
| --------------------- | ------------------------------------ |
| Page heading          | `PageTitle`                          |
| A titled box          | `Panel`                              |
| Searchable paged list | `ResourceList`                       |
| Create or edit        | `EntityDialog`, `RowsDialog`         |
| One-click change      | `ActionButton`                       |
| Loading, empty, error | `Loaded`, `EmptyState`, `ErrorState` |
| Status                | `State`, `Badge`                     |
| Sections of a page    | `Tabs`                               |
| Figures               | `Figures`, `Facts`                   |

Forms validate with the API's own schema. Every action button in a list has a name that identifies
its row.

## Accessibility

Target: WCAG 2.2 AA. Automated axe checks run on every page of every role at 320 px, and on key
pages in both themes. Keyboard users get a skip link, visible focus and arrow-key tabs.

**Automated checks find only some problems.** No screen-reader, voice-control or user testing has
been done, and no conformance is claimed.
