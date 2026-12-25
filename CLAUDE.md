# web-application

Angular frontend for the Smart Home Automation System. **This is the one repository where
Claude has full implementation autonomy** — the user is a backend (Java/Spring) developer
and relies on the rules below for consistency. Follow them strictly; when a new
architectural decision is needed, propose it in the PR description rather than silently
inventing a pattern.

The plan this application is built from lives in Jira (HAS project, tasks labelled
`frontend`). Start from the task; it carries the decisions the owner made.

## Stack

- Angular 22, standalone components, **zoneless** change detection, signals
- TypeScript strict, SCSS, Angular Material components dressed in the **"Zorza" look** (owner's
  choice, 2026-10-07, HAS-208: a deep page glowing in the colours of the season, cards of frosted
  glass, a colour per domain of the house, the navigation in a panel on the left — not Angular
  Material's own Material 3 and no longer MUI), light + dark following the system — see "Theme"
  below
- Plus Jakarta Sans and Material Symbols are **self-hosted**
  (`@fontsource-variable/plus-jakarta-sans`, `@material-symbols/font-400`) — the application runs
  on a LAN and its CSP allows this origin only, so nothing may be loaded from a CDN. The font
  faces are declared in `_zorza.scss` (latin and latin-ext only), not through the package's
  stylesheet, which would ship Cyrillic and Vietnamese files too
- Two languages, switched at runtime: Transloco (`@jsverse/transloco`), English by default,
  Polish on choice — see "Languages" below
- Unit tests: Vitest (`ng test`); browser tests: Playwright (`e2e/`); no SSR
- Runtime: static files in an `nginx-unprivileged` image

## Architecture rules

Folder layout (feature-based):

```
src/app/
  core/           # singletons: API client, polling, config, layout shell, i18n, time, build info
  shared/         # reusable presentational components, pipes, pure helpers
  data-access/    # one injectable class per backend domain (heating, water, boiler, …)
  features/       # routed features, lazy-loaded: overview, about, …
  i18n/           # the texts: en.ts (source of the keys), pl.ts
src/theme/        # the theme: _zorza.scss (the look), _seasons.scss (the colours)
src/mocks/        # mock API: fixtures and handlers, never part of a production bundle
src/testing/      # helpers for unit tests (i18n, a polled resource set by hand)
e2e/              # Playwright tests
```

- **Data access**: components NEVER use `HttpClient` or `ApiClient` directly. Every backend
  domain gets a class in `data-access/` (`HeatingApi`), which calls `ApiClient` with paths
  relative to the gateway base path (`/heating`, not `/home/heating`).
- **Polling**: a value that has to stay fresh is exposed as `watchX(): PollingResource<T>`,
  built with `pollingResource()` (`core/api/polling-resource.ts`). The caller invokes it in a
  field initialiser, so the polling lives exactly as long as the component. It pauses while the
  tab is hidden, and with `whileShown` (HAS-642, a signal - the `inView()` of `shared/in-view/`) while what it feeds is
  not on the screen: coming back asks at once only when the answer is older than the interval or failed.
  `pollingResource` is the only place that knows the transport — a switch to SSE
  replaces that function and nothing else.
- **Every polled view shows its freshness**: `<app-data-freshness>` with the resource's
  `lastUpdated` and `stale`. A value without its age reads as current when the backend has been
  down for an hour. On an error the last value stays on screen, marked stale, next to the
  message - `<app-api-error-strip [error]="resource.error()" />` (`shared/api-error/`), the one
  way a failed call is told inside a card. **One resource, one card**: two values of the same
  call share a card, or its freshness and its failure are told twice. **The one exception is the
  owner's** (2026-10-10, HAS-201): the tank and the circulation of the hot water come from one
  call and have a card each - so each of the two tells the freshness, the age of the reading
  and the failure of that call, because a card has to be true read by itself. The freshness is
  that of the *call*: where the answer
  carries no time of its own (`water/status/temperature`), say so in the data-access class.
- **A change of the house has no optimistic state** (HAS-196, the heating switch): the
  data-access class returns the polled resource together with the way to change it
  (`HeatingApi.watchSwitch()`: `turn()`, `switching`, `switchFailure`). The change is sent, then
  the state is **read again** (`await resource.refresh()`, which resolves when that call has
  answered) and only that answer moves what is on screen - also after a change that failed or
  got no answer, which may have been carried out all the same. The answer of the `POST` itself
  is not used. A failed change is told in the card (`<app-api-error-strip [summary]>`), next to
  the state the service gives. A write on its way is never aborted with its component. Three
  things the review of it found, each with a test: a change that got **no answer** (`network`)
  is not "could not be switched" - it may have been carried out, so it is worded as such and
  the notice goes once the house is in the state asked for; **what depends on the changed
  state is asked again too** (the page refreshes "rooms are being heated" when the switch has
  been read back); and `refresh()` lets go of whoever waits when the owner of the resource is
  destroyed.
- **A control that changes the house asks first, in a window over the page - never inside a card**
  (owner, 2026-11-09, HAS-402: a question in the card changed its size). The question is
  `ConfirmDialog` (`shared/confirm-dialog/`, `CONFIRM_DIALOG_SIZE`, `autoFocus: 'first-tabbable'`):
  an icon and a title, the question, the safe answer focused (`cdkFocusInitial`) and the command;
  it answers `true` for the command only - the safe answer, Escape and a click outside are no. Its
  content never scrolls (one or two lines, room enough for them). **Every window of the application
  stands over a page darkened and blurred** (`.cdk-overlay-dark-backdrop` in `src/styles.scss`: 55 %
  black, a 6 px blur), so it plainly is above everything and a click outside reads as closing it -
  a new window is a `MatDialog` and gets that backdrop by itself; never a backdrop of its own. The
  question goes away **for good** when the state it was asked in goes (an effect closes the window
  with no answer - the hot-water valve and the softener; a hidden question came back by itself with
  the next change), and the control that opened it is disabled while it is open. **The questions
  still inside a card** (the editors, the removals, the power cycle of the air conditioners) **move into the
  window with the next task that touches them** - the heating switch moved with HAS-438 (`HeatingSwitch`, testId
  `heating-switch-question`, its button in the bottom right corner of the card). **The owner's exceptions send at once,
  with no question** (frequent and reversible): the lights, the blinds, the gates, the start of the circulation pump and
  the power of the televisions and the Denon (HAS-580, owner 2026-12-07), the confirmation of the waste put out and its
  undo (HAS-627, owner 2026-12-22). A template
  reference must not carry the name of a method the template calls (`#cancel` next to
  `cancel()` does not compile).
- **A report somebody can change the question of carries its question** (HAS-203, presence):
  the resource of a report for a period or a person answers `Answered<Q, T>` - the answer with
  the query it was asked for (`PresenceApi.watchHouse(() => range())`). The resource asks again
  when the query changes, but until the new answer arrives it still holds the old one; the view
  shows a value only while `answered.query === query()`. Without it the days of one resident
  stand under the name of another for the length of a call. **The failure and the freshness
  are not tagged**, so the resource also says which question its last call - answered or
  failed - was for (`settledFor`): until that is the question on screen the card shows a
  progress bar and nothing else, not the error of the question asked before. The query has to
  be a signal with an `equal`, so that the same question is the same object.
- **A missing list is not an empty list.** A report without its periods (`intervals` absent, a
  stretch without `occupied`) gives days drawn as *not known*, hatched from end to end - an
  empty list is what says "none". The same for the name a screen reader hears for a bar: it
  says which part of the day was observed, and which period is still going on.
- **A control that shows a value must not read it back as a choice.** The date field shows the
  period on screen; the calendar closing without a pick left those two dates in the field, and
  taking them for a pick turned "7 days" into seven fixed dates that no longer moved on at
  midnight (found in review). Compare with what is shown before calling it chosen.
- **Only what was observed is drawn.** The reports of `presence-service` say from when to when
  their history covers the period (`observedFrom`, `observedUntil`). A day outside it gets no
  row, the part of a day outside it is hatched, and the page says in words where the history
  begins - never "away" or "empty" for time nobody looked at. (Time the detection was down *in
  the middle* of the history reads as empty in the answer itself; the page says that too.)
- **The service worker never sees a backend call**: `ApiClient` sends `ngsw-bypass` with every
  request. Never call the backend around `ApiClient`, and never add a data group to
  `ngsw-config.json` - see "Installed application" below.
- **Whether the house can be reached is one fact**, `ConnectionStore.offline()`
  (`core/api/connection-store.ts`), told by `ApiClient` from how every call ends, and shown by the
  shell as a banner. A view still shows its own error next to its data; it does not build a
  second "offline" state of its own.
- **Timeouts**: `ApiClient` fails a call that gets no answer within `requestTimeoutMs` (10 s) as a
  `network` error and aborts it. A request that is accepted and never answered is the outage that
  otherwise looks like "still loading" forever.
- **Errors**: every failed call is an `ApiError` (`core/api/api-error.ts`) with a `kind`
  (`network`, `server`, `client`, `invalid-response`, `unexpected`), the status and the backend
  messages with their `code`. Branch on `code` (`error.hasCode('…')`), never on message text.
  Turn it into a sentence with `describeApiError` (it returns a text to translate); what a failing
  service (5xx) says about itself never goes on screen.
- **Date-times from the backend are house wall-clock times** (`LocalDateTime`, no offset). Never
  `new Date(text)` and never Angular's `date` pipe on them — both shift the value into the
  browser zone. Display with the `houseDateTime` pipe. Computing the *age* of such a value needs
  the zone of the house (an offset has to come from somewhere): `houseInstant`
  (`core/time/house-date-time.ts`, the zone is `APP_CONFIG.houseTimeZone`), tested around both
  DST changes. In a template use the `houseAge` pipe ("3 min ago"); do not write a second
  conversion.
- **The API types are promises, not checks**: `ApiClient.get<T>` validates nothing. Model a field
  as optional wherever the backend may omit it (`@JsonInclude(NON_NULL)` is common there), and
  take the shape from a real answer of the gateway, not from the Java class name (the Java field
  `isWorking` of `boiler-service` is `working` in the JSON). **What the answer does not say is
  shown as unknown, never as the falsy value**: a device without `working` is "no status yet",
  not "off" (`toDeviceView`); a temperature that is not a finite number is "nothing measured
  yet" - and that includes whatever is *derived* from such a field one element further on (the
  pipe behind a pump of unknown state). A 200 without a body arrives as `null`:
  model it (`PollingResource<T | null>`) and decide what the page shows for it.
- **Routes**: lazy-loaded with `loadComponent`, each with a `title` — the **key** of its text,
  not the text. **No route may start with `home`** — the ingress sends `/home` to the API gateway
  (a test pins this). A new destination goes into `NAV_ITEMS` (`core/layout/navigation.ts`, label
  as a key) together with its route. **The order is the priority on a phone**: its bottom bar has
  five places, and with more entries than that it shows the first four and "More" for the rest
  (`splitForBottomBar`; owner's choice, 2026-10-08) - so what is opened daily goes first, the
  settings and the build last. The owner's order (2026-10-17, HAS-232): Overview, My room,
  Weather, Rooms, then the rest; since HAS-438 (owner 2026-11-13) the rooms stand just above the devices. A page
  behind "More" marks the button as the open entry.
  **A resident has at most five entries** (HAS-438, owner 2026-11-13): My room, Appliances, Requests,
  Settings, and House heating with its permission - all on the bottom bar, no "More". A page offered to
  members goes after the appliances, so the first places of the administrator stay as they are. (The gate of
  HAS-454 made it six, the media page of HAS-517 seven for a member with both permissions: the bar of a phone
  then shows four and "More". Since HAS-627 every resident has at least six - the waste page stands after the requests, so
  behind "More" with the settings.)
- **Layout**: the shell renders both navigations and CSS shows one (side list from 840 px, bottom
  bar below). Use the `--mat-sys-*` variables for every colour and font — never a literal — so
  themes can change them. Global building blocks (`.page-header`, `.message-page`) are in
  `src/styles.scss`.
- **The cards of one row are of one height, always** (owner, 2026-11-29, HAS-527): a card beside a taller one
  stretches to it. A card that is a component of its own in a grid needs `:host { display: block }` and its
  `app-domain-tile` at `height: 100%` (the reserve and the load shedding cards of the energy page) - the host is inline
  by default and the card stays as tall as its content. **A list that grows is the newest five, five more with every
  "Show more"** (the count and the button at the right under the list - the outages and the charges of the energy page,
  the timeline of the gate page with twenty), so a card never runs a row long.
- **No page can be dragged sideways on a phone, and a frame that scrolls sideways is positioned** (HAS-616, owner
  2026-12-20): a table or a chart wider than its card scrolls in a frame of its own (`overflow-x: auto`), and that
  frame carries `position: relative`. `.visually-hidden` is `position: absolute`: inside a frame that is not its
  containing block it neither scrolls nor is clipped with the content, stays at the far end of it and widens the page -
  the hidden header of the last column of the Tauron meter table let the Energy page pan by 107 px at 390 px. **The page
  scrolls in `main.shell__content`, not in the document**, so a test of `document.documentElement.scrollWidth` alone
  cannot see it; `e2e/sideways.spec.ts` measures both on every page at the width of a phone - **a new route goes into
  its list**.
- **Profiles, no login** — see "Profiles" below. A feature learns who uses the application
  from `ProfileStore.profile()` (name, role, rooms) and from nowhere else.
- **Who may open a page is `data.access` of its route** (`core/profile/access.ts`): `member`
  for every household member, `anyone` / `chooser` for the pages around the profiles — and
  **a route that says nothing is the administrator's alone**, so a new page is closed to
  residents until somebody decides otherwise. Its `NAV_ITEMS` entry carries the same value (a
  test compares them), and `app.routes.spec.ts` lists every page open to others: add to that
  list deliberately. **A page may also ask for a permission of the registry** (HAS-438):
  `data.permission` of the route and `permission` of its entry (a test compares them too) - `redirectFor`
  sends anybody without it to their room, the administrator included; one page does so far, House heating.
  **A page of the administrator may be opened by a permission** (HAS-517): `data.openedBy` of the route and `openedBy`
  of its entry (a test compares them) - the administrator always reaches it, a member granted the permission too, and
  sees there only what the permission is for; one page does so, Media (`amplifier_unlock`). **The backend blocks
  nothing by a role or a permission** (owner, 2026-11-27, `working-rules.md`): what a profile may do is decided here.
- **The browser's storage goes through `core/storage/browser-storage.ts`** (`readText` /
  `writeText` / `readJson` / `writeJson` / `watchKey`), never through `localStorage` directly:
  it throws in private mode, holds whatever an older version wrote, and changes under the page
  from another tab. A store keeps its key and the check of what came back (`readJson` answers
  `unknown`; `isRecord` from `core/util/is-record.ts` is the first step of that check).
- **State**: signals. Component-local state stays in the component; cross-feature state
  lives in small injectable stores (`core/` or the owning feature).
- Modern Angular only: `input()`/`output()`/`inject()`, built-in control flow
  (`@if`/`@for`), `ChangeDetectionStrategy.OnPush`, no NgModules, no constructor injection,
  no `any`. Files and classes carry no `.component` / `.service` suffix (`shell.ts`, `Shell`).
- Desktop-first layouts, but every view must remain usable on a phone (390 px wide).
- **The rooms of the heating page** (HAS-198, `features/heating/rooms` and `floors.ts`; the
  reading of a room, the words for a heater and the week of a heater are shared with "My room",
  in `shared/room-heating/`: `room-views.ts`, `heater-labels.ts`, `heater-week`) are read from `GET /heating/rooms` of `heating-service` 1.8.0, whose rule is
  that a missing field means "not known". `toRoomViews` keeps that rule field by field
  (`working`, `inSchedule`, a temperature, a list of heaters, a list of schedules are each
  `undefined` when absent) and the template has a text for every one of them - a new field of
  that answer gets the same treatment before it gets a place on the card. Five things to keep:
  the target is the service's `scheduledTemperature`, **never computed here from `schedules`**
  (the browser's clock is not the house's, and the rule of when a period is on is the
  service's); `inSchedule` is worded "Calls for heat" (My room alone since HAS-642), because it is not "a period is on"; a
  period that cannot be drawn is **counted** (`unreadablePeriods`), a cooling one included; a
  room unknown to `FLOORS` goes to "Other" instead of vanishing; and the week is placed
  with `houseWeekMinute` - the day and minute of the house. The card and the week set
  `preserveWhitespaces`: their rows are pieces of text side by side, and a unit test read
  "heatingCalls for heat" without it.
- **The layout of the heating page** (owner, 2026-10-21, HAS-266; the rooms and the window of a schedule anew 2026-12-25,
  HAS-642): a row of four cards of one size in the middle of the page - the switch, the heating of the rooms, the floor pump
  and the temperature sensors - and the rooms under it. The sensors card only says how many are silent, with a red
  `SignalLight` (`shared/signal-light/`, the light of the overview too) by its title; **the table is in a window**
  (`SensorsDialog`, "Details"), which follows the call of the page. What the owner set for the rooms, each easy to undo by
  accident:
  - **"Rooms at a glance"** (`rooms-strip`): a tile per room by floor - the only place that names the floors -, its
    temperature and the icon of its state in the colour of the state, **the card only as wide as its tiles** and in the
    middle. The freshness and the failure of the one call, the legend and "the heating is switched off" are told there, once.
    A tile leads to the card of its room and puts the focus on its name (`RoomCard.reveal`).
  - **The cards are one grid, never a grid per floor** (`rooms.html`: a floor that ends mid-row left a gap): four a row from
    2000 px, three from 1500, two from 900, one below. **Every card is of one size** (`room-card`): every line is always
    rendered, empty or not, the heaters keep the lines of the room with the most (`--heater-lines`) and the chart its place
    from the start. **Not on the card**: the age of the reading and when a heater last reported - the window tells them.
  - **One switch chooses the period of every chart**, with the legend and the note of the dashed line once beside it
    (`sharedPeriod` of `RoomHistory`). Each history is a call of its own, so **a card asks only once it has been on the screen
    and while it is** (`seen`, `shown`); a browser test scrolls a card into view before it looks for its chart.
  - **The window of a schedule** (`RoomScheduleDialog`: the heaters with their weeks **and the editor of their periods** -
    HAS-357, below -, the history of the room; the room as a signal over the polled rooms) is panels in two columns from
    1000 px, as tall as its content - it scrolls only when the screen is too low. The parts of two heaters start at one
    height (so the "Add" of the editor stands beside its title, never under the list), and **the history takes the place the
    shorter list leaves** (`historyPlace`). **The window returns to its height after a cancelled form**: a chart with `fill`
    has `contain: size` (`history-chart.scss`, every such chart), or the drawing would hold its parent open. The content of
    the window is `position: relative` for its `.visually-hidden` words (HAS-616).
  - **The week of a heater** (`HeaterWeek`) is drawn there - rows of one height, the temperature in the bar, the warmer the
    stronger, at most 44 % (`week-bar` of `check:contrast`) -, the periods in words for a screen reader; the row of today
    on My room keeps its words.
  - In a browser test a room is `[data-room="…"]` for its card and `[data-strip-room="…"]` for its tile, both in
    `getByTestId('rooms')`: the sensor table in its window carries `data-room` too, and `data-heating-state` is on both, so a
    count of a state is twice the rooms.
- **The state of the heating of a room** (HAS-353, `shared/room-heating/room-state.ts`, pinned by its
  spec): `roomState(room, systemOn)` - the first that holds of `systemOff`, `held`, `heating`,
  `reached` (as warm as asked even while a heater has no status - HAS-440, owner 2026-11-15: the radiator of
  sanctum, left to its air conditioner, reports nothing), `unknown`, `waiting`, `outside`; `noHeater` apart. What to keep:
  - **"A schedule covers the room" is `target` (`scheduledTemperature`) being there**, never
    `inSchedule` - the service sets that only below the target, so it cannot tell "warm enough" from
    "no schedule now"; never worked out from the schedules either. The light by the name says the
    same (`scheduleLed`); the period in its tooltip (`currentWindow`) is the clock of the house, for
    the tooltip only.
  - **The colour is never the only sign**: a word and an icon per state, the edge and the icon in
    `--app-room-<state>` (`$room-states` in `_seasons.scss`), the word in the text colour. The
    distance to the target is a line under the figure (`data-distance`, `near` within 0.5 °C), not
    the colour of the text.
  - **The switch of the house comes first**: the heating page passes it (`systemOn` of `Rooms`);
    My room does not read it (only `HouseHeating` may), so it passes `undefined` and a room tells
    its own state. Missing is never off: `undefined` is not `false`.
  - **The heaters of a card are a subgrid of four columns** (owner, HAS-353): the kind, the flame of a
    heater that works (an empty cell otherwise), the name, the state - so names and states
    stand in line; a sentence instead of the heaters spans the four.
  - The mock house has a room per state at Thursday 14:30 (`cinema` warm enough, `tobi` waiting).
- **The editor of the periods of a heater** (HAS-357, `features/heating/schedule-editor/`, in the
  window of a room on the heating page - the administrator's; `heating-service` 1.14.0, HAS-356):
  `HeaterScheduleEditor` per radiator or floor heater whose answer has a list. What to keep:
  - **`heating-schedule-rules.ts` is a copy of `ScheduleRules` of `heating-service`** - at least one
    day, `HH:mm`, the start before the end (never across midnight), 5-30 °C in steps of 0.5, no overlap
    with another period of the same heater on a day in common, **a switched-off one included**, touching
    allowed. Its test runs the cases of the service's test; **a rule changed there is changed here**.
    `scheduleProblem` checks a whole body for the mock API. A temperature takes a comma.
  - **The heater view carries two lists** (`toRoomViews`): `periods` - only the periods that are on,
    what the week, the history line and the tooltip draw (a switched-off one never heats) - and
    `entries` - every readable one with its `id` and `enabled`, the list of the editor. Missing
    `enabled` is on (a service before 1.13.0 could not switch one off); a period without an `id` is
    listed and offers no change.
  - **No optimistic state**: a write, then `rooms.refresh()` (the dialog's `readBack`), and only that
    answer moves the list; the switch of a period does not flip itself (`disableToggleValue`). One write
    at a time, one form or question open at a time; a write is never aborted with the window. A write
    without an answer "may have been made"; `NOT_FOUND_SCHEDULE` on a removal counts as removed; a
    period gone with the read-back takes its form and its question with it (an effect, not a computed).
  - The codes `INVALID_SCHEDULE`, `NOT_FOUND_SCHEDULE`, `NOT_FOUND_HEATER`, `NOT_FOUND_ROOM` have texts
    in `heating-errors.ts` (its test lists them); the English reason of `INVALID_SCHEDULE` never
    reaches the screen.
  - The mock periods (`heating.fixtures.ts`) are a store with ids - the office has a Saturday period
    switched off - written by the four mock endpoints and refused with the service's codes;
    `resetHeating()` resets them too.
- **"My room" is a list of capability cards** (HAS-202, `features/my-room/`). The page renders
  `ROOM_CAPABILITIES` (`capabilities.ts`) for the room on screen and knows none of the cards by
  name; heating (`RoomHeating`) is the first. **A new thing a room can show or do is an entry
  there** - a component with one required input, `room` - never a change of the page, and
  never a placeholder for a service that does not exist yet. Four things to keep:
  **a card is made anew for every room** (`@for (room of shown(); track room)` over a list of
  one), so whatever it polls is for one room for as long as it lives and no answer stands under
  the name of another - which is why `HeatingApi.watchRoom` needs no tagged answers, unlike the
  reports of the presence page; **the rooms come from the registry and the data from the
  heating service**, so a room the service does not have (404 with the code `NOT_FOUND_ROOM`)
  is told in words and wins over the last answer the resource still holds, while a 404 without
  the code stays a failure; **the choice of a room that is gone is forgotten in an effect**, not
  hidden by a computed (hidden, it pulled the page back by itself when the room returned -
  found in review, the lesson of the heating switch again); and **nothing about a room can be
  pressed but its blinds, its lights, its air conditioner and the mute of its smoke detectors** (owner, 2026-10-18,
  HAS-254; HAS-268; HAS-394; HAS-469) - `my-room.spec` lists every control there is, the blind controls and their pause
  switch by name, `room-aircon.spec` those of a unit, `room-safety.spec` the mute of a detector, and a new one fails
  that test on purpose. The cards, in the order of `ROOM_CAPABILITIES` (owner 2026-11-13, HAS-438; the air conditioning after the blinds since HAS-439, owner 2026-11-15: the lights, the blinds, the air conditioning, the smoke detectors since HAS-469, the heating, the sensors): heating (with the windows of the room and the hold of its
  heating, as on the heating page), **lights** (`RoomLights`, HAS-268 - below), **blinds**
  (`RoomBlinds`, `GET /blinds/rooms/{room}`) and **sensors** (`RoomSensors`, HAS-369 - since HAS-438 in the look of an air conditioner: the occupancy a strip tinted
  while occupied, dashed while not known, every sensor in a frame of its own: the motion and
  presence sensors of `GET /device/registry?room=` and what they sense from
  `GET /light/rooms/{room}/occupancy` of `light-service` every 10 s - answered for every room of the
  house, one without lights too). The registry says which sensors the room has, the occupancy the
  room (occupied / empty / not known, since, motion now or the last one, lux or the word of the light)
  and per sensor, joined by id, when it was last heard and `reachable: false`; a sensor the answer
  does not name is "not reported by the lights service", never silent, and every sensor is "not
  known yet" until the first answer. Two calls on one card, each with its freshness and its failure
  (an error strip only while there is one - an empty strip took a gap of the grid). The service
  reports motion per room, not per sensor, so "motion now" is on the room line. **A card of a
  room without such devices is not drawn** - neither while the first answer is on its way; a
  failure before any answer is drawn, since nobody knows then whether the room has any. The
  sensors card is **the one read of the device registry outside the administration**: the answer
  holds the addresses of those devices, the page shows names and kinds only (documented at
  `DeviceRegistryApi.watchRoom`). No schedules here: they are the administrator's, on the blinds
  page.
  **The lights card** (HAS-268, `RoomLights`): `GET /light/rooms/{room}` every 10 s (the lights
  with the occupancy of the room, as the rooms view and the lights page read them) and
  `GET /light/rooms/{room}/rules` every minute. A line per light is the shared `LightControl`
  (`shared/lights/light-control`): on and off, the brightness of a dimmer, the colour of an rgbw
  light (white only when the light reported a white channel) - the controls of the window of the
  lights page too, since HAS-267 (one copy). **The look of an air conditioner** (HAS-438, owner 2026-11-13): the
  state a strip tinted with `--app-domain-light` while on; on / off one bar of the global `.segments`, the state
  reported pressed (`aria-pressed`, neither while not known) - **on My room the strip and the bar in one row** (HAS-439,
  owner 2026-11-15: `inline` of `LightControl`, the strip filling the row up to the bar, one width whatever it says;
  the window of the lights page keeps two rows); **the brightness on a slider sent with "Send"** (the
  global `.send-row`, 1-100 - owner 2026-11-13: a step of 10 % per press sent a command per step, tried and turned
  down); the colour sliders kept, "Set the colour" on their right, level with the middle one (the card stays low); "All off" and the switch of the resident buttons of `.segments` too - everything in
  the middle of the card. "All off" is `POST /light/rooms/{room}?turn=off`, shown only once the lights are known
  - a failure before any answer leaves nothing to press. The rule of the room is `ruleSummary` of
  the lights page, and **the switch of the resident** (`PUT .../rules/resident-enabled`) is the one
  thing a resident changes about it: a button pressed while it is on (a `mat-slide-toggle` before HAS-438), which shows
  `enabledByResident` as stored and reads the rule back after the write - a failed write leaves it
  where the service has it; a rule answered without the field gets no switch, only "not known"
  (missing is never read as on or off). The colour chosen on the sliders of `LightControl` is a
  `linkedSignal` of the colour the light reported: a colour set by a rule or another hand is never
  shown as chosen. Two 404s with a code are answers, not failures: `NOT_FOUND_LIGHT`
  (a room command for a room without lights; an empty list is the same) hides the card,
  `NOT_FOUND_RULE` says "No rule" and offers no switch. Every command goes through
  `lightReadBack` (the two reads, for an Eaton light). `profile-pages.spec` lets the two reads of
  `/home/light/rooms/` through, like those of the blinds and the registry. **The page holds the cards of a
  room and nothing else** (HAS-438, owner 2026-11-13): the appliances and the chores, the requests, the
  notifications of this device and the switch of the house are the household's and have pages of their own -
  `AppliancesPage` (`/appliances`), `RequestsPage` (`/requests`), the settings, `HouseHeatingPage`
  (`/house-heating`, `features/house-heating/`). **The switch of the heating of the whole house is for a member
  with the permission `heating_switch` alone** (owner, 2026-10-09): its tab asks for the permission, and the page
  still renders `HouseHeating` under `hasPermission(profile, 'heating_switch')` - a component of its own, so the
  state of the switch is not even asked for without it. Not the role decides - the administrator has no such tab.
  A unit test that renders the pages through the real routes (`profile-pages.spec`) lets their reads pass, `GET`
  only: nobody there but the one test of House heating has the permission, so a call to the switch of the house
  fails every other.
- **The administration of the household** (HAS-204, `features/household/`, the administrator's)
  is the one view that reads the whole registry and the one that changes it. **The layout of the
  blinds page since HAS-266** (owner, 2026-10-21): "Add a member" in the header, the registry call
  told in `SourcesStrip`, the notes of an empty or unreadable registry under it, the member cards of
  a row of one height with their personal link at the bottom - no card of the registry any more, and
  the form of a new member in a window (`AddMemberDialog`), so the cards never move. What to keep:
  - **A change is a method of the resource, and resolves with how it ended**
    (`HouseholdRegistry`, `ChangeOutcome`): the calls go **one after the other** - every write
    of the registry stores the whole row, so two for one member can undo each other - the
    registry is read again, and only then the change is over. A second change asked for
    meanwhile is refused without a call (`changing`). An edit sends only what `before` shows as
    changed, the name last: until then the member answers to the name the card is tracked by,
    so a change that stops halfway leaves its failure on a card that still exists.
  - **A card must not `emit` after a change**: the change may have removed the card (a member
    removed, renamed), and an output of a destroyed component throws. What has to follow every
    change is the one argument of `watchRegistry(afterChange)` - one place, so a change added
    later cannot be left out of it.
  - **After every change the profiles are asked for again** - a role, the rooms, a permission
    or the profile itself of the person on the page is what was just changed. With
    `ProfileStore.refreshAfterChange()`, not `refresh()`: that one shares a call already under
    way, whose answer may have left the registry before the change (found in review).
  - **The attempt after one that failed sends the whole form** (the third argument of
    `HouseholdRegistry.update`, `MemberCard.attemptFailed`): a change that stops halfway has
    written its first calls, and what the registry kept is not known for certain - the read
    after it can fail too, and a call without an answer can be carried out after that read.
    Measured by the member on the card, a room added by the failed attempt and taken back in
    the form stayed in the registry, on a card that closed as saved (0.13.0 did that; found in
    the second review). A first attempt is measured by the member on the card; the flag stays
    until a save is carried out, also across a form closed and opened again. Accepted by the
    owner (2026-10-09): the registry is never changed from this page and from another tool at
    the same time, so nothing here guards a form against a second writer.
  - **A control keeps the verdict of its last change**: a validator that reads the registry is
    not run again when the registry changes. A form calls `updateValueAndValidity()` on its
    controls before it sends (found in review).
  - **A name spelled anew is the same member** (`borys` to `Borys`): the link and the profile
    find a member whatever the case - `ProfileStore` reconciles by `sameName` since this task -
    so only the presence history, kept under the name as written, stays behind; the form has a
    warning of its own for that. The language the member chose is kept under the name too, so
    `LanguageStore` moves it to the new spelling - told that two owners are one member by
    `SAME_LANGUAGE_OWNER`, which `app.config.ts` binds to `sameName`: the i18n itself still
    knows nothing about names.
  - **The member of the active profile cannot be renamed, demoted, switched off or removed
    there**: each would take the profile the browser remembers, or close the page to its user.
    That, too, is the interface being careful, not a rule the registry knows.
  - **The form checks before it sends** (`member-rules.ts`, a copy of the bounds of
    `smart-home-sdk` and of the unique constraints of `database-service`) - also *which* of two
    things clashed, where the registry has one code for both (`HOUSEHOLD_CONFLICT`: the name or
    the phone; `DEVICE_EXIST`: the MAC or the name of the device). What people write
    differently and mean the same is rewritten, not refused: spaces in a phone number, capitals
    and dashes in a MAC address.
  - **A refusal with a code reads in the language of the interface**
    (`household-errors.ts`, passed to the strip as `describeWith`); the test there lists the
    codes of the registry, so a new one fails it. A refusal without a code (Bean Validation) is
    shown as the service worded it.
  - **What the registry holds is never dropped by an edit**: a room, a role or a permission
    this version does not know (`registry-values.ts` is a copy of the SDK's enums, and may lag)
    is shown as it comes and sent back with the rest.
  - **A new name is a new person to everything keyed by the name**: the personal link, the icon
    on the phone, the presence history of `presence-service`. The form says so before saving.
  - **The personal link is built from the address the page is served at** (`location.origin`),
    never from a constant - that address is private. Its QR code (`shared/qr-code`, the encoder
    is `uqr`) is black on white in every theme, the one place with literal colours; a unit test
    reads the drawn code back with a QR reader (`jsqr`, a devDependency).
- **The administration of the devices** (HAS-231, `features/devices/`, the administrator's)
  is the household page over again for the device registry of `database-service`, and follows
  its rules - no optimistic state, a change resolves with how it ended, a card emits nothing
  after one, a refusal with a code reads in the language of the interface
  (`device-errors.ts`, whose test lists the codes of the registry). What is its own:
  - **The changes of a registry are made in one place**, `registryChanges`
    (`core/api/registry-changes.ts`): one at a time, the calls of one after the other, the
    registry read again before the change is over, `afterChange` whatever the outcome. Both
    registries use it; a third one does too. `ChangeOutcome` lives there.
  - **A `PUT` sends the whole device** (`DeviceRegistry.replace`): the registry has no partial
    update and what is left out is gone. So what the device holds and this version does not
    know - at the top, and inside the binding it keeps - is sent back with the form
    (`replaced` in `device-registry-api.ts`). A new field of `SmartDevice` or of a binding
    goes into `KNOWN_FIELDS` / `KNOWN_BINDING_FIELDS` the moment the form sets it: left out
    of the list, a value the form cleared is sent back as the registry had it.
  - **A form nothing was changed in makes no call** (`sameDevice`); a field added to the form
    is added there, or its change alone is never saved.
  - **The kind decides what the form asks for** (`bindingsOf`, `vendorsOf` in
    `device-rules.ts` - a copy of `DeviceRules` of `database-service`, like the bounds copied
    from `smart-home-sdk`): the bindings on offer follow the kind, the vendor follows the
    binding, and two effects put the form back on a possible choice when the kind or the
    binding changes. So the form cannot produce what the registry refuses as `INVALID_DEVICE`;
    a rule added to the registry is added there. The kind of a registered device is disabled:
    the registry refuses another.
  - **A signal a validator reads is declared before the control** (`generation` before
    `deviceId`): a `FormControl` runs its validators the moment it is made, and a field
    initialiser below it does not exist yet - "this.generation is not a function", in the
    browser only, since no unit test rendered the form before the browser test did.
  - **Which binding is taken is found when the form is sent** (`bindingTaken`, the four unique
    indexes of the registry), against **every entry the registry answered** (`entries`), also
    one the page cannot show. It is a strip in the form, not the error of one control: a
    channel is taken together with an address.
  - **A room is a card of one size, a floor a row of them; the devices are in a window**
    (owner, 2026-10-17, HAS-290 - the cards of the first version grew with their lists and
    looked untidy). `RoomCard` counts the devices of its room by kind - the seven kinds of
    `LISTED_KINDS`, "none" included, and one row `other` for the weather station, the Bluetooth
    gateways and a kind this version does not know (owner) - so every card says the same rows;
    its title, subtitle and rows are one line each (ellipsis). No badge on it - the colour of the
    domain runs along the top edge - and 12 px sides: the width is a share of the row
    (`clamp(150px, (100% - 72px) / 7, 230px)`), seven rooms of a floor on one line at 1440 px
    (154 px each, checked in both languages), a row that does not fill the page in its middle.
  - **The floors of `FLOORS` are the floors of the house plus `circulation`** (owner, 2026-10-17):
    the kitchen and the boiler room on the ground floor; the halls and the stairs a group of their
    own, "Circulation" / "Komunikacja". The list is `shared/floors/floors.ts` (labels `floors.*`),
    read by the heating, the devices, the rooms and the blinds. **Every room of the house has a card**, an
    empty one too (`groupByFloor` takes `ROOM_NAMES`): there is no global "add a device" any
    more - "Add" of a card is where a device is added to that room.
  - **The window of a room** (`RoomDialog`, the dialog of Material - themed in `_zorza.scss`,
    opaque `surface-container-high` like a menu) has one size for every room
    (`ROOM_DIALOG_SIZE`) and holds `RoomDevices` - the list, the forms and the questions, as the
    cards had them. It is given **signals** (`group`, `all`), not values: it follows the
    registry, so a device moved to another room leaves it. "Add" of the card opens it with the
    form open (`startAdding`, scrolled to); "Details" with the list, whose own "Add a device
    here" opens the form. A unit test finds the window outside the fixture (`document`), a
    `MatSelect` in it through `getDebugNode`, and turns the animations off
    (`MATERIAL_ANIMATIONS`); a browser test that takes a picture of it waits until
    `document.getAnimations()` is empty - it fades in.
  - **One thing at a time in a window**: while a form or a question is open in it, the buttons of
    its other rows are disabled. A change made from one of them ends in `panel.set(VIEW)` or in
    `failure` - it would close the form with what was typed into it, or put its failure into a
    form that never made it (found in review).
  - **What the answer does not say**: a device without a name, a kind or a binding has words
    for each; one without `enabled` is neither "not used" nor offered the button that changes it; an entry
    without an id gets no row and is counted in the registry strip. **A channel, a point or a
    generation is a translation parameter only when it is a number** (`numberOf`) - anything
    else is printed as it came.
  - **An Eaton device is the Eaton configuration** `amx-service` is answered from: the form of
    one says what a change does, and the question before removing one says what the house
    loses. Keep both when the page changes.
  - **The room and the kind are Material's select** (`mat-select`, themed in `_zorza.scss` with
    `select-overrides` and `option-overrides`; its list has the corners of the menu through
    the one selector no variable reaches). The first version used the `<select>` of the browser
    inside the form field, to save a component - the owner turned it down at once (2026-10-13):
    **a control drawn by the system does not belong in this interface**, and the same goes for
    a hint: `matTooltip`, never the `title` attribute (the button of a row here, the bars of the
    presence page) - **always with `matTooltipTouchGestures="off"`**: left on, the tooltip sets
    `touch-action: none` on its element on a phone, and a swipe that starts on a bar no longer
    scrolls the page (found in review). A browser test chooses with a click on the `combobox` and on the `option`
    (the list opens over the page, outside the form); a unit test opens the `MatSelect` and
    takes the option (`choose` in `devices.spec`), and gives the select a turn (`await
    settled()`) before it reads what the field shows.
  - **The window sensors of blinds** (HAS-290, `openingSensors`, `smart-home-sdk` 1.11.0): a
    `mat-select multiple` of the opening sensors of the registry (`others`), by room and name; an
    id the blinds hold that the registry does not is kept as an option of its own, so a save
    never drops it unseen. `openingSensors` is in `KNOWN_FIELDS` - cleared in the form, it is
    not sent back - and in `sameDevice`. A sensor that blinds still name is not offered for
    removal (`blindsUsing`): the registry refuses it with `DEVICE_CONFLICT`, whose text names
    both causes. The schedules are shown on the blinds page (HAS-252: `per blind`, `window`,
    `windowClosed`, `nextDay`) and written by the editor of HAS-253, which has the empty-window
    text of `INVALID_SCHEDULE`.
  - **An address is typed on the text keypad**: `inputmode="decimal"` gives a phone set to
    Polish a comma and no dot.
  - **The photo of the view is a room with the devices of the registry in it** - a blind, lamps,
    wall switches and a push button, a thermostat, motion, presence, opening and temperature
    sensors, a Bluetooth gateway, a weather station outside (`devices`, from ChatGPT since HAS-266,
    prompt in `public/backgrounds/README.md`, tones `41-255`). A lit lamp shade near the top or
    under a card fails the text of the dark scheme: the prompt keeps the lamps at mid height.
- **The rooms of the house** (HAS-232, `features/rooms/`, the administrator's; owner 2026-10-17; photo `rooms` since HAS-266 - an upstairs hall with open doors, tones `42-255`)
  is the devices page read the other way round: every room floor by floor (`groupByFloor` of the
  devices page), a card of one size per room (`RoomTile`, the width of the devices card) with one
  line for each of the owner's rows - temperature first, heating, lights, blinds, motion,
  presence, openings, other (`rowOf`: a kind of no row of its own, and one this version does not
  know, is `other`) - and a window with the devices of the room (`RoomDetail`). What to keep:
  - **Four calls, told once**: the registry, the rooms of the heating, the blinds and the lights - each with
    its freshness and failure in the strip at the top, never on a room card.
    `toRoomOverview` puts them together per room; what a service did not answer is "not known".
    A switched-off device is left out (no service uses it).
  - **The row of a blind is `BlindControl`** (`shared/blinds/blind-control`, since HAS-254 shared
    with the blinds card of "My room"): its position, window, open / stop / close, the position,
    the pause - the rules below hold for both places. **The look of an air conditioner** (HAS-438, owner
    2026-11-13): open / stop / close one bar of buttons drawn as the toggle group of the modes (`.segments` - commands,
    nothing stays pressed), **the position on a slider of 10 % steps sent with "Send"** (`.send-row`; a step per
    press was tried and turned down by the owner - a command per step), the pause a button in the look of quiet /
    turbo / sleep (`aria-pressed`), everything in the middle of the frame.
  - **Controls for the lights and the blinds only** (owner): the heating is shown, and set on the
    heating page only - nothing in the window leads there (owner, 2026-10-18). **No question before a command** (owner, 2026-10-17 - frequent and
    reversible; the rule of the question stays for the switch of the heating of the whole house).
  - **No optimistic state**: a command to a blind is followed by a read of the blinds
    (`refreshBlinds`), and only that answer moves the screen; one command per device at a time.
    **The pause does not press itself**: its button is pressed while the service says
    `schedulePausedSince` - found in review, a failed pause had left the slide toggle of Material (before HAS-438) on.
  - **The lights are `light-service`'s** (HAS-292, `LightApi` in `data-access/light/`, >= 0.6.0):
    every light, Eaton and Shelly alike, is switched by its registry id - `POST /light/{id}?turn=`,
    a dimmer or an rgbw light `/brightness?value=1..100` - always with `source=dashboard`, which the
    rules engine of the service reads as a change by hand and answers with a manual hold. The
    dashboard never calls `amx-service` for a light: its old `/amx/lights/{point}` path is gone
    (it answered 404 from 2.0.0 on - the bug of HAS-292). The state is `GET /light`, a fourth
    source of the page: a bulb is lit when `on` is `true`, plain when `false`, faint when the
    service says nothing; the window adds the brightness while on, `reachable: false`, and
    `heldUntil` ("the rules of the room leave it alone until"). A command is followed by a read of
    the lights (`refreshLights`), as for a blind - no optimistic state, no "Sent". **And once more
    `LIGHTS_READ_AGAIN_AFTER_MS` (2.5 s) later** (HAS-293): an Eaton light reports its new state
    through `amx-service` about a second after the 202, so the first read still answers the state
    before (found live on 0.24.0). The command - and its buttons - is over with the first read;
    the second is a timer the page clears when it is gone. The mock Eaton light reports a second
    late too, so the browser test of the dimmer passes only with the second read. A registry light
    the service answered without (it skips one without `lightKind`) has no controls and says why
    (`unknownToService`); while the service has not answered, the controls stay. The codes of the
    commands have texts in `shared/lights/light-errors.ts` (test lists them), the rules' codes
    (`INVALID_RULE`, `NOT_FOUND_RULE`) too since their editor (HAS-267). The
    colour of an rgbw light is set on the lights page and on My room (HAS-266, HAS-268). The two reads after a command
    are `lightReadBack` (`shared/lights/light-read-back.ts`) since HAS-266, shared with the lights page.
  - **The pause of the schedules of a blind** (`blinds-service`, `PUT` / `DELETE
    /blinds/{id}/schedule-pause`) ends by itself with the next run it prevents. **The schedules
    themselves are not shown here** (owner, 2026-10-18): they, and the lights, get pages of their
    own in the menu; `GET /blinds/{id}/schedules` of `blinds-service` is there for that page.
  - **What the owner reads in a room** (2026-10-18): the presence row is the **presence sensors**
    of the room - what they sense, kept by no service yet, so each is a faint icon - never who of
    the household is at home (that is the presence page); the row of the window and door sensors
    is "Openings" / "Otwarcia"; a bulb per light and a position per blind, **the door first, then
    the windows by name** (`doorsFirst`); in the window a device is named without its room and
    its kind (`shortName`: "Office door blinds" in the office is "Door"). The word "Sent" of a
    light has its place reserved (`min-width`), so it moves no button when it appears.
  - **0 °C is a reading**: a number is tested with `!== undefined`, never with `@if (x; as y)`
    (found in review).
  - **The heating page tells the windows of a room** (`window` of `GET /heating/rooms`,
    `heating-service` 1.10.0; `toWindowView` in `shared/room-heating/room-views.ts`): open with
    since when, closed, a sensor not heard of - and the hold of its heating as a badge. A room
    without a sensor says nothing; a state this version does not know is "not heard of", never
    closed. The values are those of the window of a blind, the same words in both places.
  - **The dashboard writes to the house in eight places now**: the heating switch, the two
    registries, and - from this view - the blinds and the lights (through `light-service` since HAS-292);
    the sixth is the periods of the heaters (HAS-357, the window of a room on the heating page); the seventh and the
    eighth are the command of the water valve and the bills of the waterworks (HAS-323, the water page); the ninth the
    start of the circulation pump (HAS-406, the water page); the eleventh the commands of the air conditioners (HAS-394, My room - every member, the units of the rooms of
    their profile; HAS-395 adds their rules, the filter cleaned and the power cycle of the indoor plug on the page of
    the units); the tenth the household requests (HAS-411, My room - every
    member writes for anybody, ticks off and removes on their own list); and since HAS-454 the gates - "Open the
    gate" of the driveway gate and the pulse of a garage gate, both at once with no question and the member of the
    profile, a pulse never disabled after a press (the gate page of every member); and since HAS-469 the fire
    detectors - the mute and the self test of a detector after a question (the safety page; the mute also on the
    banner for the administrator and on My room for every member in the rooms of their profile) and the switches of
    the reactions to an alarm (the safety page); and since HAS-517 the unlock of the amplifier (`POST
    /home/media/amplifier/unlock?source=dashboard&member=`, after a question, the media page - the administrator, and a member with
    `amplifier_unlock`); and since HAS-580 the power of the televisions and of the Denon AV receiver (`POST
    /home/media/televisions/{id}/power` and `/home/media/amplifiers/{id}/power`, `?state=on|off&source=dashboard&member=`,
    at once with no question, the media page - the administrator); and since HAS-599 the end of a session of the sauna
    (`POST /home/sauna/session/end?source=dashboard&member=`, after a question) and its lights (on / off of each, both off -
    at once with no question), and the preheat plug of the vestibule (`POST /home/sauna/preheat?state=on|off&source=
    dashboard&member=`, on after a question, off at once) with the switch of its automation (`PUT
    /home/sauna/preheat/automation`), the Sauna page - the administrator; and since HAS-627 the confirmation that the waste is
    out and its undo (`PUT` / `DELETE /home/household/waste/collections/{date}/put-out`, at once with no question) - the
    strip of the shell for the recipients of the reminders, the undo on the waste page for every member; and since HAS-628 the corrections of the waste
    schedule (`PUT` / `DELETE /home/household/waste/collections/{date}`, a day set in a form, a removal after a question) and
    the recipients of the reminders (`PUT /home/household/waste/recipients`), the waste page - the administrator. (The blinds page adds the
    switch of a schedule of the blinds, and its editor - HAS-253 - makes, changes and removes
    the schedules.)
- **The blinds** (HAS-252, `features/blinds/`, the administrator's; route `/blinds`, after the
  rooms in the menu, domain colour `blinds`, photo `blinds` - from ChatGPT since HAS-266, tones `36-245`; "Rolety" in Polish, as everywhere
  else in the application) is every blind of `blinds-service`, its schedules - **the one place of
  the application that shows them** (owner, 2026-10-18) - and the holidays they count. **The
  layout is the owner's** (2026-10-18, after a first version of cards of every size): at the top
  the holidays and the whole house side by side; under them the floors as on the devices page,
  only the rooms that have blinds; the schedules of a room only in a window, from its card. What
  to keep:
  - **Three calls, told once** in `SourcesStrip` (`shared/sources-strip`, the strip of the room
    view, shared since this task): `GET /blinds`, the schedules and the calendar. **The schedules
    are one resource** (`BlindsApi.watchSchedules`): the list, then `/schedules/{id}/today` of
    each, one after the other; the day of one schedule that failed is `todayError` of that entry,
    told on its card - the card then shows the rule as stored (a room target as "every blind of"
    the room).
  - **A room card of one size** (`BlindRoomCard`, 300 px): a line per blind (name, position,
    open / stop / close), for as many lines as the room with the most blinds has (the page sets
    `--blind-lines`); **one line reserved for what the last command came to** - a failure or what
    a command skipped, cut with an ellipsis, whole in its tooltip - so nothing makes a card taller;
    the room commands and the button of its schedules at the bottom. A paused blind and one that is
    not reachable are an icon with a tooltip; when it moved and who moved it is the tooltip of its
    position. A blind with `positioning` sends itself to a position from a menu of 0 / 25 / 50 /
    75 / 100 % - no slider, which would not fit a line.
  - **The whole house** has no command in the service: the page sends the command of every room
    with blinds, one after the other (`moveHouse`); a room whose call failed is told by its name,
    the blinds a room skipped by theirs.
  - **The window of a room** (`RoomSchedules`, given signals like the window of the room view): the
    pause of each blind of the room at the top, then a `ScheduleCard` per schedule that moves a
    blind of the room (`schedulesOf`: what the engine moves today, else the targets as stored),
    listing only the blinds of that room, named without the room.
  - **Commands go through `DeviceCommands`** (`core/api/device-commands.ts`, shared with the
    window of the room view): the page holds one for the blinds, one for the rooms and one for the
    house, and gives them to every card and window - one command per blind at a time whichever
    sends it, a room waits for its blinds and they for it, the house for everything (found in
    review). The device is read again before the outcome is told, nothing optimistic. A room
    command answers with the blinds it skipped and why (`failed` with a code) - **that** part of
    the answer is told, as what the command came to (`answer` of the state), never as a state.
  - **No switch flips itself** (`disableToggleValue`): the pause of a blind and the switch of a
    schedule (`/schedules/{id}/enable|disable`) move only when the read-back says so.
  - **Every value of the service is its word** (`blind-labels.ts`): a source, a day type, a
    decision, an outcome, a metric this version does not know is printed as it came, never read as
    one it knows. **The times of a window are the service's text**, never a translation parameter
    (`windowEndText` puts them next to the words). The codes of `BlindsError` have texts in
    `blinds-errors.ts`, whose test lists them - a new code fails it. The words of the controls of
    a blind are the group `blindControl`, read by the room view too.
  - **The state of a blind is the word of `BlindState`** - `open`, `closed`, `opening`, `closing`,
    `stopped` (`BLIND_STATES` in `shared/blinds/blind-position.ts`, pinned by a test). 0.21.0 read
    `opened`, which the service never sends, and an open Eaton blind - no position - showed "not
    known" (found on the live page after the Shelly rollers were registered).
  - **The holidays are read only** (owner, 2026-10-18: "a day off is only a statutory holiday"): the
    days off of the next 60 days from Monday to Friday (`holidaysOf`, by the date, never by the
    reason); a weekend is not listed. Nothing here adds or removes a day of the household.
  - **Not here until `blinds-service` has them** (owner, 2026-10-18): the protection against wind
    and frost (HAS-249: `watchProtection`, the banner and its clear button) and whether a move was
    confirmed (HAS-250: `lastCommandConfirmed`). `reachable: false` is marked; a missing
    `reachable` is not, never "unreachable".
- **The lights** (HAS-266, `features/lights/`, the administrator's; route `/lights`, after the blinds
  in the menu, domain colour `light`, photo `lights` - tones narrowed to `45-220`) is every light of `light-service`, the occupancy
  of its rooms, their rules and the empty house - the layout of the blinds page. What to keep:
  - **Three calls, told once** in `SourcesStrip`: `GET /light` (the lights **and the occupancy of
    each room** - one answer, so `/rooms/{room}/occupancy` is not called), `GET /light/rules` and
    `GET /light/empty-house`. The runs of the engine are a fourth call, made by the window of a room
    for that room (`watchRuns`, the last 24 hours of the house by `historyRange('day')`), with its
    own freshness and failure in the window.
  - **A room card of one size per floor** (`LightRoomCard`, 300 px): the occupancy under the name, a
    line per light, a line reserved for what the last command came to, a line for the rule, "All
    off" and "Details". The page sets `--light-lines` **per floor** - the most lights of a room of
    that floor: per house, the seven lights of the sanctum made every card seven lines tall (found on
    the live page).
  - **No switch on a light**: a toggle would show a light the service says nothing of as off. The
    state is the bulb and its word (`stateOf`, `LIGHT_STATE_LABELS` in `shared/lights/light-labels.ts`),
    the commands are two buttons; the brightness is told while the light is on.
  - **The occupancy is the service's**: `occupied` true / false, otherwise "not known" - a room with
    motion sensors only is never empty; `lux` is a number only when it is one (`isLux`, 0 is a
    reading). The whole-house card counts on / off / not known and names the rooms a presence sensor
    says somebody is in.
  - **The window of a room** (`LightRoomWindow`, the size of the rooms window): every light as the
    shared `LightControl` of My room (since HAS-267) - when it changed and by whom, the manual hold, a
    brightness on a slider with "Send" for a light that dims, and for an rgbw light sliders of red, green, blue -
    **white only when the light reported `color.white`** (a Gen2 RGBW in the profile rgb refuses
    white with `UNSUPPORTED_CAPABILITY`; the device tells, not the registry). A colour starts from what
    the light reported, white for one not heard of. Then the sensors, the rule as stored with the link
    to its editor ("Change the rule" / "Write a rule"; the window **closes itself on
    `NavigationStart`**), and the runs (`RuleRuns`, shared with the editor). Its light commands wait
    for a command of the whole room (`roomBusy`, found in review) as the card's do.
  - **Commands through `DeviceCommands`**: one per light and per room at a time; a room command
    answers with the lights it could not switch (`failed`), told as "Not switched: n - names", never
    as a state. Every command is followed by `lightReadBack`.
  - **The rules are written by their editor** (HAS-267, below), never on the card; **a missing answer
    of the rules is "Rules not known", never "No rule"**. The resident's switch off is a mark on the card.
  - **The empty house** card: the state of the house, whether the service acts (`active`) or from
    when (`actingFrom`), the night, the phase and what the simulation lights (or would light - a
    preview while somebody is home); **an empty `lit` is "nothing"**, tested against `undefined`
    (found by a test: `@if (x; as y)` hid it).
  - Every value of the service is its word (`light-labels.ts`): a source, a reason, a phase, a word of
    a Shelly device (`HTTP_in`) this version does not know is printed as it came.
- **The editor of the rule of a room** (HAS-267, `features/lights/rule-editor/`, the administrator's):
  a page, `/lights/rooms/{room}/rules` - one address per room, read once; the way in is the window of
  the room on the lights page. Auto-off (switch, delay), motion-on (switch, "only below" lux, off
  after, the periods), the manual hold, the switch of the resident and the runs of 24 hours. What to
  keep:
  - **`room-rule-rules.ts` is a copy of `RoomRuleRules` of `light-service`** - delays and hold 1-180
    min, lux 1-100 000, 12 periods, brightness 1-100, rgb and white 0-255, the overlap of periods
    (from included, to not; across midnight two pieces; the same from and to the whole day), motion-on
    needs a period - and its room half (`roomProblem`, the order of `checkRoom`): a light, **a room on
    Eaton PIRs only gets no rule** (told at the top before anything is entered), a non-Eaton sensor for
    auto-off, a non-Eaton motion sensor for motion-on, a light that dims for a brightness, an rgbw
    light for a colour or a white. Its test pins the numbers; **a rule changed there is changed here**.
    `INVALID_RULE` carries its reason in `details`, which never reaches the screen, so every rule is
    checked here first; a refusal still says "for a reason this page could not check".
  - **What the rule can rely on is the device registry of the room** (`DeviceRegistryApi.watchRoom`,
    every minute, its freshness on the page) - the service judges a rule by the same registry: lights
    with a `lightKind`, presence and motion sensors, an Eaton one by `vendor` or its `eaton` binding.
    The answer of `light-service` has no vendor of a sensor, so it is not read here. While the registry
    is not known, the room half is not checked (the service still is). A colour and a white are offered
    only for a room with an rgbw light - or a period that already has one.
  - **A save sends the rule whole and reads it back** (`PUT` replaces it; a delay of a rule that is
    off is sent when given, left out when empty), then fills the form from what the service stored;
    the answer of the `PUT` is not used. A failed save keeps the form; one without an answer may have
    been carried out. Removing asks in place, Cancel focused; `NOT_FOUND_RULE` on a removal counts as
    removed; both lead back to `/lights`. A room without a rule (`NOT_FOUND_RULE` on the first read) is
    a new rule, never a failure.
  - **The switch of the resident is not part of a save** (the service keeps it): it is My room's
    switch, sent at once and read back without filling the form again (what was typed stays). Shown
    only for a stored rule; a rule without `enabledByResident` says "not known".
  - An `rgb` this version cannot read is named on its row and stops the save until a colour or none
    is chosen - nothing is sent back unseen. The colour is the browser's colour field (`#rrggbb`).
  - What the form breaks as a whole (overlap, no period, the room) is told after the first save
    attempt and follows every change after it (`revision`, bumped by the events of the form).
- **The editor of a schedule of the blinds** (HAS-253, `features/blinds/schedule-editor/`, the
  administrator's): a page, `/blinds/schedules/new` (`?room=` starts with every blind of that
  room) and `/blinds/schedules/{id}` - two routes, so the router never reuses the page for another
  id and the id is read once. Ways in: "New schedule" of the blinds page, "New schedule for this
  room" and "Change" in the window of a room, which **closes itself on `NavigationStart`** (a
  dialog stays over the next page otherwise). What to keep:
  - **`schedule-rules.ts` is a copy of `ScheduleRules` of `blinds-service`** - the numbers
    (3-60 characters, offset +-180, hold 0-120, 30 targets, 10 conditions) and the ranges of the
    metrics are pinned by its test; **a rule changed there is changed here**. Every rule is checked
    field by field before anything is sent; `scheduleProblem` checks a whole body for the mock
    API, which refuses what the service refuses. A threshold takes a comma, an offset a plus.
    **A threshold must be crossable** (HAS-294): the service compares strictly, so `lt` at the
    least of a range and `gt` at the most are refused (`thresholdNeverBelow` / `-Above`, with
    the threshold that can be met); a change of the operator checks the threshold again
    (`ConditionForm.setOperator`). The hint is `reachableRange` - the range moved in by the
    `step` the station reports by (`1 … 200 000 lx` for `lt`); Material shows the error in its
    place.
  - **A save sends the schedule whole and reads it back** (`PUT` replaces it, `enabled`
    included); the form is filled from what the service stored. Of the answer of a `POST` only
    the id is used - the page moves to the new address and reads it there. A failed save keeps
    the form as entered; one without an answer says it may have been carried out; an empty read
    after a save is a failed read-back, never "not known". Removing asks in place, Cancel focused;
    `NOT_FOUND_SCHEDULE` on a removal counts as removed.
  - **Nothing is sent back unseen**: a target the blinds do not know stays chosen as an option of
    its own ("Blind 99"; before the blinds answered, "not named yet", never "unknown"), and a day
    type, kind of an end, metric or action this version does not offer is named on the page and
    stops the save until chosen anew.
  - **The blinds to choose from are read once** (`BlindsApi.readBlinds`) - names, not state; only
    the line of today is polled (`watchToday`, every minute, with its freshness).
  - The form does not use `preserveWhitespaces`: it breaks the projection of `mat-error` (NG8011).
    "Saved" goes with the first click or key in the form after it.
  - In a browser test the mock house starts anew with every load of a page: after a write, leave
    the page by its links, not `page.goto`. The toggles of one choice are `radio`s.
- **A history is a chart of what the service stored** (HAS-201, `shared/history-chart/`,
  used by the hot water and by the open room of the heating page). What to keep:
  - **The page asks with `from` / `to` and never chooses the bucket** - the services do, and say
    so in `bucketSeconds`. The ranges come from `historyRange` (`core/time/history-range.ts`):
    the last 24 hours start on a **full hour** of the house, 7 and 30 days on a **midnight**,
    because the services align their buckets to the clock of the house and a range that starts
    inside one gets a first point before its axis. Wall-clock arithmetic only - a day is 24
    hours there, also on the two nights the clocks change.
  - **A line stays whole, an outage stays visible** (owner, 2026-11-03, HAS-375 - it replaced the
    break at every missing bucket of HAS-201, which split the weather after a database outage into
    islands and drew a battery thermometer as dots). `toLine` draws a silence up to the chart's
    `solidGapSeconds` through as the line it is - by default two buckets (`solidGapOf`), for the
    rooms of the heating at least `ROOM_QUIET_SECONDS` (3 h: a Plus H&T or a BLU H&T reports on a
    change only, and its last reading holds), for a plug its 90 s - and puts a `null` in the middle
    of a longer one. The library still never connects a `null` (`connectNulls: false`): a gap is
    bridged by **a series of its own** (`bridgesOf`, id `<key>-gaps`) - thin, faint, **dotted**, since
    the dashed line of a room is its schedule - after every line, so a line keeps the index of its
    place; it has no legend entry (`legend.data`), no symbols and no row in the tooltip. Inside a gap
    the tooltip says "no readings" with the readings on both sides (`gapAround`, `gapSpan`), never a
    value made up between them, and prints no time of its own (the middle of a gap is no moment of
    the data); the lowest and the highest count readings only. The bridges are drawing only, so
    `HistoryChart` tells a screen reader how many gaps its lines have (`history.gaps`, a
    `.visually-hidden` line next to the picture). A schedule and bars get no bridge.
    **The 3 h hold for every room** (owner, 2026-11-03), also for one on an Eaton sensor that
    reports every few minutes: its outage of up to 3 h is drawn solid, accepted - do not re-raise.
  - **A history is a `queryResource`** (`core/api/query-resource.ts`, the rule of the presence
    reports): the answer carries the range it is for, and the view shows it only while that is
    the answer of the **period** on screen (`shownHistory`) - until then a progress bar, not
    the day under "7 days". One resource is for one room: the panel of a room is made anew for
    another.
  - **Another period is another question; the clock moving on is not.** The range also changes
    by itself, at every full hour and at midnight. Then the chart of the hour before stays, on
    the axis of *its* answer (`shown.axis`, not the range now asked for), until the new answer
    arrives - and stays when that one call fails. Blanking it there took the chart away once an
    hour, and for minutes after a failed call (found in review).
  - **The content of `HistoryFrame` is a template** (`<ng-template>` inside the tag). Plain
    content is created by Angular the moment the frame is, shown or not - a chart was made, and
    drawn into nothing, behind every progress bar (found by a test). The same holds for any
    wrapper that shows its content only sometimes.
  - **The library is behind one door**, `ChartEngine`, which imports `echarts-kit.ts` with
    `import()` - nothing else may import `echarts`, or it lands in the first download (the chunk
    is 534 kB). A unit test provides `provideChartTesting()` (`src/testing/chart.ts`) and reads
    the drawing the library was handed; the DOM of the tests cannot draw. Drawn as **SVG**: a
    browser test can read the legend and the axis as text. **The download can fail** (the house
    out of reach, a file of a version a deploy replaced): the chart says so in place of the
    picture and asks again when its lines change, which every poll does.
  - **A drawing holds colours, not variables.** `HistoryChart` reads `--app-chart-1` ... `-7`
    and the text colours back from the page (an element given the colour, `getComputedStyle`)
    after the render, and draws again when the season, the scheme or the language changes. A
    new colour of a chart goes through `readColors`, never as a literal.
  - **The times are the wall clock of the house on the UTC timeline** (`wallClockOf`,
    `useUTC: true`, formatters with `timeZone: 'UTC'`) - the rule of `formatHouseDateTime`.
    Never `new Date(text)` on a point.
  - **The tooltip is HTML** - the one place of the application that builds markup by hand. A
    name that goes into it is escaped (`escapeHtml`), and only names of our own making go in:
    never a room or member name without it. **A line of steps is read off in the tooltip, not
    taken from the library** (`valueAt`): it has points at its edges only, and ECharts lists a
    line only where the pointer is near one of its points.
  - **What a chart is given must be the same object while it says the same** - the rooms are
    read anew every 30 s, and a list of schedules made anew each time had the chart drawn again
    every half minute (`Rooms.schedulesOf` keeps it by its content).
  - **No words inside the picture where a line can cross them** (the label of the band was
    crossed by the line of the tank, and moved under the chart). What the chart shows is also
    said next to it in numbers - the lowest and the highest value of each line - which is what
    a screen reader gets; the picture itself is `role="img"` with a name.
  - **The schedule line of a room is today's schedule** (`scheduleLine`), named "current
    schedule" with a note under the chart (owner, 2026-10-09): the target of a past day is
    stored nowhere. It is drawing, like the week of a heater - the target *now* stays the
    service's `scheduledTemperature`. A schedule alone is no history: without a reading the
    frame says "no reading", it does not draw the dashed line by itself.
- **The age of the hot-water reading is `measuredAt`, not the freshness of the call** (HAS-201):
  `water-service` repeats its last row while the sensor is silent. Older than
  `HOT_WATER_READING_OUT_OF_DATE_MS` (6 minutes, two missed polls - a copy of the interval of
  the service, like the 38 / 42 band) the line is a warning. An answer without the field shows
  nothing about the age; it is never made up from the time of the call. The page and the tile
  of the overview read the answer with one function (`toWaterReading`, `isOutOfDate` in
  `data-access/water/water-reading.ts`). Known limit, as for every age here: it is counted by
  the clock of the browser, so one that is minutes off sees the warning early or late.
- **The water page is the water of the house** (HAS-322, `/water`, "Water" / "Woda", the administrator's like the
  whole page; owner 2026-11-05): the valve of the garage (`GET /water/valve`) and the consumption
  (`GET /water/consumption`) above the hot water, which stays as it was under its own heading. What is easy to break:
  - **The valve** is read once by `toValveView` (`features/hot-water/water-views.ts`) for the page and the overview
    tile. A field the answer leaves out is "not known" - never closed, never 0 (`water-service` leaves out what was
    not reported within 5 minutes). Its age is `measuredAt` - the newest report - out of date past
    `VALVE_OUT_OF_DATE_MS` (3 minutes: two reads of the minute of `ValveReconciliation` missed - **a copy** of that
    interval, change both).
  - **The lamp of the valve** (HAS-620, owner 2026-12-21: a closed valve has to be plain at a glance): a round lamp at
    the end of the line of its state (`valve__lamp`, `aria-hidden` - the words say it) - lit in the colour of the water
    while open, red with a glow that breathes while closed (still under `prefers-reduced-motion`), a hollow ring while
    the state is not known.
  - **The pressure history** (HAS-620, `water-service` >= 0.20.0, `GET /water/pressure/history?from=&to=`,
    `PressureHistory` of `pressure-history.ts`): the first card of the row of the histories, the periods and the gaps
    of every history (HAS-375 - a bucket the service leaves out is a gap, never 0; the history begins with the deploy of
    0.20.0, before it a period is "no reading"). The average of a bucket is the line, its `min` - `max` **a band** -
    `spread` of `HistoryChart` (`ChartSpread`, `toSpread`; two stacked series after every line and bridge: the lowest
    drawn as nothing, the distance up to the highest shaded; one legend entry, both ends in the tooltip, broken where
    the line has a gap). The bound of the no-mains alarm is a dashed red line across the axis at `NO_MAINS_BELOW_BAR`
    (1.0 bar) - **a copy** of `water.alarm.pressure-low-below` (100 kPa), change both. Under the chart the range of
    the average and of the readings. A `water-service` below 0.20.0 answers 404, told in the card; the mock answers it
    with `localStorage['mock-water-pressure']` = `old`.
  - **The consumption** asks a range and a day (`at` = the first day of the range, so stepping inside a range asks
    nothing new): a day in hours, a week (Monday to Sunday, as the service) and a month in days, a year in months.
    The buckets drawn are every bucket of `from` - `to` of the answer (`bucketStarts`, on the wall clock); **a bucket
    the answer has no point for has no bar** - the service did not watch the counter - and a bucket without water is
    0. Litres for a day, a week and a month, m³ for a year (`unitOf`). A total the answer leaves out is not known.
  - The codes it words: `NOT_FOUND_VALVE`, `REGISTRY_UNAVAILABLE`, `INVALID_RANGE` (`water-errors.ts`) - a new code of
    `water-service` the page meets needs a text there.
  - `HistoryFrame` is generic over its periods since HAS-322 (`presets` and `labels`): the consumption offers a year,
    which a history does not.
  - The overview tile "Water" (`tile-valve`, next to the hot water) is two calls - the valve and the water of today -
    the second told in `tileFailures`.
  - **The layout** (owner, 2026-11-05, reworked 2026-11-09 with HAS-402), in a page of 1800 px: a row of six cards of
    one size - the valve, the water used, the tank, the demand, the circulation, the alerts of the softener - (two a row
    from 640 px, three from 900 px, six from 1400 px); a row of three charts - the consumption, the water per day of
    the softener, its salt - (`.row`, three from 1100 px); the softener card as wide; the row of the histories - the
    pressure of the valve, the history of the tank and the history of the circulation, a card each (`.row` since
    HAS-620, three from 1100 px; the last two one call, `WaterHistory` with `line`); the circulation runs; the bills at the bottom. What the owner set on the live page, each easy to undo by accident:
    - **The cards of a row are of one height and the charts of a row on one line**: the chart of each card of the second
      row sits at the bottom of its card (`margin-top: auto`) over a foot of one height (`.chart__foot`, 36 px).
    - **Nothing moves while another period or day is asked for**: `HistoryFrame` puts what stands under its periods in a
      `.frame__body` as tall as `--app-frame-body-min-height`, which the consumption (324 px: the chart, its foot and the
      space between) and the history (320 px: the chart, the numbers and the note of the band) set - a card that shrank
      to its progress bar moved its row and every row under it. A taller chart or foot changes that number too.
    - **The commands of a card in its bottom right corner** (`margin-top: auto`, `justify-content: flex-end`): the valve,
      the circulation and the regeneration of the softener, 13 px from the right and 17 px from the bottom.
    - **A value in `on-surface`, its name in `on-surface-variant`** in the rows of the cards of the first row.
    - **A card that says less than its height**: the rows of the water used in its middle, spaced 10 px and raised a few
      pixels (`.tile__content--middle`); the state of the heating of the water centred across, on the line of the state
      of the valve (`.tile__content--centre`) - centred in the height it stood apart from the title.
    - **The band of the tank in one line**: "Heated below 38 °C, up to 42 °C." with a no-break space between a number
      and its unit (written ` ` in the texts, never the bare character).
    **The water used is a card of its own**
    (owner, HAS-323): today, this week, this month and this year (`watchConsumptionTotals`: four calls one after the
    other every 5 minutes, read as one, `at` left out so the service counts from its own today) and the counter of
    the valve - the counter alone says little (owner).
  - **The command of the valve** (HAS-323, `water-service` >= 0.12.0) - the one write that cuts the water of the
    whole house: the button offers the change of the state (both while it is not known), **always after a question**
    that says so - `ConfirmDialog` over the page (`askValve`, testId `valve-question`), "Cancel" focused;
    `POST /water/valve?state=&source=dashboard` sent once, the valve read again
    `VALVE_READ_AFTER_MS` (2.5 s) later whatever the command came to (an unanswered one may have been carried out),
    and `lastCommandConfirmed: false` told on the card. A question with nothing left to ask closes its window by itself
    (the valve reached that state, or is not known any more) - the rule of the heating switch.
  - **The bills** (HAS-323, `water-bills.ts`, `water-service` >= 0.9.0): newest first, measured and difference left
    out as "not measured" / "not known" when the service leaves them out; the difference coloured by its size
    (within 3 % plain, within 10 % outlined, more on the strip of an error). The form is **a copy of `BillRules`**
    (`bill-rules.ts`: both days, in order, from 2000, not past today; volumes at least 0, three decimals; the amount
    two; the note 500 characters; an overlap - a shared day, both ends included - with the bills it shows): a rule
    changed in `water-service` is changed there. The pattern of the heating schedule editor: one write at a time,
    then the bills read again, a bill already gone counts as removed. The days are chosen on the calendar.
  - **Heating going on stands out** (owner, 2026-11-05): "heating needed" on a strip tinted with
    `--app-domain-heating` and its flame in that colour; the words stay `on-surface`, so the contrast the check
    knows holds - the colour is the strip and the icon.
  - **The gauge of the tank runs 20 - 80 °C** (owner, 2026-11-05: cold after a weekend away, up to 80 °C on a hot
    summer day): the ends of the scale at its ends and the band named once, under its middle - its two ends would
    stand on each other on a scale of 60 degrees.
  - **The circulation pump** (HAS-406, `water-service` >= 0.13.0; `circulation-views.ts`, `circulation-runs.ts`): the
    circulation card reads `GET /water/circulation` every 10 s - **its own call since this task**, so the owner's rule of
    the two hot-water cards of one call no longer covers it: the tank card alone reads `/water/status/temperature` (the
    overview tile still reads the circulation temperature from there). The service leaves the whole read out once it
    is older than a minute: the pump is then "not known", never stopped. A pump on without `trigger` was not started by
    the service (the scene of the Shelly cloud, until HAS-405). **"Start circulation" asks nothing** (owner,
    2026-11-06 - a run of 3 minutes that stops by itself): `POST /water/circulation?source=dashboard` sent once, the
    pump and the runs read again `CIRCULATION_READ_AFTER_MS` (2.5 s) later whatever the start came to; disabled while
    the pump runs. `TANK_COLD` and the pump's own words for `DEVICE_FAILED` (shared with the valve in the service) are
    `describeCirculationError`. **The runs of today are a wide card of their own** under the history (`CirculationRuns`,
    `GET /water/circulation/runs` for midnight to midnight of the house, tagged with its day so yesterday never stands
    under "today"); the page owns the resource and hands it in. A trigger or an end this version does not know is printed
    as it came. The mock pump (`water.fixtures.ts`) runs 3 minutes after a start and ends by its limit; one run of the
    morning is there from the start.
  - **The water softener** (HAS-402, epic HAS-396, `water-service` >= 0.15.0 for the state, 0.16.0 its history, 0.17.0
    the alerts, 0.18.0 the regeneration, 0.19.0 the live flow; `data-access/water/softener-api.ts`, `softener-views.ts`,
    `softener-card`, `softener-history` - `SoftenerSalt` and `SoftenerDays` -, `softener-alerts`): the alerts are the sixth
    card of the first row, the salt and the water per day two cards of the second, the softener card a row of its own.
    What is easy to break:
    - **The card is three columns of one height, no empty space** (owner, 2026-11-09): the salt (the age of the reading at
      its bottom, the rest spread between its parts), the water (the live flow a panel that takes what is left of the
      column), the regeneration (its rows, the hardness - a setting the regeneration depends on -, the flags, the
      commands in the bottom right corner). A part added to a column is weighed against the other two.
    - **Read once by `toSoftenerView`** for the card and the overview tile: a field the answer leaves out is not known,
      **a flag never clear** (a dashed chip "not known"), a day that is no `YYYY-MM-DD` and a time that is no date-time of
      the house not known. The age is `measuredAt`, out of date past `SOFTENER_OUT_OF_DATE_MS` (10 minutes: two reads of
      the five minutes of the service missed - **a copy** of `water.softener.cloud.interval`) or when the service says
      `stale`. The words of the cloud for the regeneration: `none`, `scheduled`, `regenerating` (and two guesses for a
      running one - the words of a regeneration going on were not seen yet, 2026-11-09); another word is printed as it came.
    - **The salt gauge is the gauge of the tank** (`TemperatureGauge` has a `unit` since this task): 0 - 100 %, the band
      20 - 100 % (`SALT_LOW_PERCENT`, the level the iQua application colours); below it a warning in **amber**
      (owner, 2026-11-09: the salt is no fault) - `--app-warning-container` / `--app-on-warning-container` of
      `_seasons.scss`, a pair of `check:contrast`; the chip `lowSalt` and the salt alert of the cloud the same. The salt
      is counted down by the softener from what was entered, not measured.
    - **The hardness in mg/l CaCO₃, the gpg of the device in a tooltip** (the owner reads 205 PPM in the iQua application;
      the assumption of the task, to confirm with the owner on the page).
    - **The regeneration** (`POST` / `DELETE /water/softener/regeneration`): "Regenerate now" and "tonight" while none
      is planned, "now" and the cancel while one is scheduled, nothing while one goes on; **always after a question** -
      `ConfirmDialog` over the page (`ask`, testId `softener-question`), "Keep as it is" focused, the window closed with no
      answer when its command is no longer offered; sent once, the
      softener read again `SOFTENER_READ_AFTER_MS` (2.5 s) later whatever it came to. The new state reaches the page only
      with the next read of the service (5 minutes) - the card keeps polling every 30 s.
    - **The live flow** (`PUT` / `DELETE /water/softener/live`): a switch that is the page's alone - on, it opens the
      stream and renews it every `SOFTENER_LIVE_RENEW_MS` (4 minutes, a minute before the 5 of `water.softener.live-for` -
      **a copy**) and reads the softener every 5 s; off, or the page left, closes it. A failed open (`LIVE_THROTTLED`) is
      told and the switch goes off - nothing to close. The switch, the flow and how live it is are a panel of their own
      (`softener-live-panel`), tinted in the colour of the water while the stream is open (owner, 2026-11-09); without
      the stream it says the flow is the last value of the cloud.
    - **The history is two cards of two calls each** (an exception to "one resource, one card", as the tile of the water):
      the salt of 90 days (`lastDays`, ending with the midnight after today; the service gives a bucket of a day) with the
      regenerations of those days as **marks** - `HistoryChart` has a `marks` input since this task (`markLine` of the first
      line, thin dashed, no words in the picture, `MarkLineComponent` in `echarts-kit`); a row is stored on a change only,
      so the salt line is drawn through every day without a point. The litres per day of **this month** through the
      softener (`/softener/days`) beside the water meter (`/consumption?range=month`, m³ x 1000); a day not read has no
      bar. The freshness is the first call's, a failure of either told in the card.
    - **The alerts of the cloud** (`/water/softener/alerts`): a card of the first row, **only the alerts not read in
      the iQua application** (HAS-412, owner 2026-11-10 - `read !== true`, an alert without `read` is shown; reading
      it in the application reaches the card within the 5-minute cache of water-service), at most
      `SOFTENER_ALERTS_SHOWN` (4), newest first as the service sends them, the other unread counted, coloured by the
      level the cloud gives (`alertLevelOf`: critical on the strip of an error, the salt in amber, a warning outlined,
      the rest plain); title and message are the cloud's English words, as it sent them. None unread: "No new alerts"
      with the date of the newest alert the cloud keeps; none at all: the cloud keeps none. No "new" marker - every
      alert listed is unread.
    - The codes it words: `SOFTENER_UNAVAILABLE`, `SOFTENER_COMMAND_FAILED`, `REGENERATION_IN_PROGRESS`,
      `COMMAND_TOO_SOON`, `LIVE_THROTTLED` (`water-errors.ts`). The overview tile "Water" has the salt and the days it
      lasts as a third call, its failure in `tileFailures`. The mock softener (`softener.fixtures.ts`): 15 % salt (low - the amber warning), 31 days
      of the salt going down, five regenerations, two alerts, the regeneration and the live stream as the service answers.
- **A problem on a tile of the overview is the blinking light by its title, never a red line or a row of names** (owner,
  2026-11-24, HAS-504): `signal` of `DomainTile`, the words in its tooltip and its name - the silent sensors of the heating,
  a unit of the air conditioning that does not answer, a lost grid or a grid frequency off its band (the lost grid first),
  an alarm or a detector in trouble. The tile keeps its counts and states; the details are the page's.
- **The overview is one tile per call** (HAS-201, `features/overview/`): `DomainTile`
  (`shared/domain-tile/`, shared with the weather page since HAS-241, the styles of its content
  in `_tile-content.scss`, which the page that projects them `@use`s) tells
  the bar, the freshness and the failure of its resource, the content says what the answer
  holds, the title is the link to the dashboard. A tile reuses the reading of its dashboard
  (`toRoomViews`, `toSensorRows`, `toDeviceView`) and claims no more than it: `heating` is
  `undefined`, not 0, while no relay has answered; a member never checked is "not observed",
  not away; a last check of the detection older than `PRESENCE_CHECK_IS_LATE_AFTER_MS` is
  flagged, as on the presence page; the coldest and the warmest room are of the house - the
  rooms of the floor "outside" (`FLOORS`) are counted and left out of the two - each with the
  age of its reading, because the service keeps the last one of a sensor that fell silent. The
  blinds tile (HAS-254, `summariseBlinds`) counts open, closed, moving and not known - with a
  position 0 is closed and more is open; `stopped` without a position is not known - and reads
  `/blinds` once a minute, not at the 10 s of the blinds page. The lights tile (HAS-268,
  `tile-light`, domain `light`) counts on, off and not known (`countStates` of the lights page over
  `/light` once a minute) and names the rooms with a light on - **joined in TypeScript**, a
  template `@for` with a comma printed a space before it under `preserveWhitespaces` - and tells
  the empty house (`/light/empty-house`: empty, occupied or not known, acted on or watched only)
  as a second call of the tile, its failure in the `tileFailures` slot of `DomainTile`, apart from
  the lights. Its Polish rows say "Świecą się" / "Zgaszone", not "Włączone": the screenshots find
  the heating state by that word, and a second one broke them. **A new tile is a new resource** - two values of two calls in one tile would tell
  one failure for both. **The one exception is the heating tile** (owner, 2026-10-21, HAS-266):
  one tile "Heating system" (`tile-heating`, `HeatingApi.watchStatus`) with the state of the
  system and since when, the rooms (count, heated now, coldest, warmest - four aligned columns) and a
  red light blinking next to the title for silent sensors (`signal` of `DomainTile`, its words in the
  tooltip and the `aria-label`, steady under reduced motion) - three calls; it tells the freshness of the state and an error strip
  for each of the three, and names no sensor (the heating page does). **The overview changes
  nothing in the house**: the switch of the heating is on the heating page only, and the former
  tiles "Rooms" and "Temperature sensors" are gone (the first led to the heating page under the
  name of the rooms view). An input of a component must not be called `title`: written as a plain
  attribute it is also the tooltip of the element (`heading` there). A unit test that renders
  the overview through the real routes lets its reads through with `isOverviewRead` (the energy tile four of them, HAS-341, HAS-373;
  the air conditioning tile two, HAS-394; the salt of the softener on the water tile, HAS-402; the waste collections,
  HAS-627 - a read of the shell too, `SHELL_READS`), and the lists of the
  list of the requests by name (`OVERVIEW_REQUESTS`, the tile "Requests" of HAS-438: how many wait for the member of the
  profile, the first three named - one call; what the member wrote for the others stays on the requests page, which
  reads every other member's list, too many calls for a count on a tile)
  (`src/testing/overview-reads.ts`) - add a read there together with its tile.
- **The air conditioners** (HAS-394, `AirconApi` in `data-access/aircon/`, `aircon-service` >= 0.5.0; epic HAS-376):
  the card `RoomAircon` of My room - a capability of a room, `GET /aircon/rooms/{room}` every 10 s, **no card for a
  room without a unit** (the 404 `NOT_FOUND_ROOM`, an empty list) nor while the first answer is on its way - and the
  tile `tile-aircon` of the overview (`GET /aircon` and `/aircon/automation` once a minute, the second told in
  `tileFailures`; units on by room with their mode, a unit that does not answer the blinking light by the title (HAS-504,
  owner 2026-11-24 - no row of its own), what the empty house or a lost grid
  switched off; its title leads to the page of the units since HAS-431 - the tile came before the page and led nowhere). What to keep:
  - **One unit is `AirconControl`** (`shared/aircon/`, for the page of the units of HAS-395 too). **The state is read at a
    glance** (owner, 2026-11-08, on the iPhone: on or off was not to be told): a strip under the name - tinted with
    `--app-domain-aircon` and the icon of the mode while on, an outline while off, dashed while not known, always with
    the word - and on / off as a toggle group whose selected toggle is the reported power (neither for a unit not read;
    their role is `radio`). Then the mode
    (a toggle group - an icon and its word on a wide card, the icon alone below 400 px in English (measured on a phone of 440 px, HAS-438) and 510 px in Polish,
    the word kept for a screen reader and in the tooltip), the target by a degree, the fan by a step beside it in the same row (HAS-438, owner 2026-11-13: auto, then low to high; a speed this version does not know offers no step), quiet /
    turbo / sleep - since HAS-438 (owner 2026-11-13: the slide toggles did not belong) a toggle group in the look of
    the modes (`multiple`, an icon and a word, the words go below 300 px), each pressed while the unit reports it on; a
    press sets the toggle back at once (`flipBoost`), so only the read-back moves it. The modes, the row of the target and the fan and
    quiet / turbo / sleep stand in the middle of the frame (owner 2026-11-13). **A unit without `power` is not known**: no settings
    are offered, never "off".
  - **`aircon-command-rules.ts` is a copy of `CommandRules` of `aircon-service`** - 16-30 °C, cooling never below
    22 °C (judged when the command sets the mode or the target), turbo and quiet not in `dry` or `fan`; its test runs the
    cases of the service; **a rule changed there is changed here**. A command it refuses is not sent, the reason is told;
    the minus stops at the lowest target of the mode, and choosing cooling below 22 °C sends 22 °C with the mode.
  - **No optimistic state**: `DeviceCommands` per unit, then `airconReadBack` - a read at once and one 2.5 s later
    (the service confirms by its own read 2 s after the 202). A command without an answer may have been carried out.
  - The codes `NOT_FOUND_AIRCON`, `INVALID_COMMAND`, `DEVICE_FAILED`, `REGISTRY_UNAVAILABLE` have texts in
    `aircon-labels.ts` (its test lists them); a mode or a fan speed this version does not know is printed as it came.
  - **The air conditioner is a third control of a room** (HAS-394: every member controls the unit of their room, like the
    lights and the blinds) - `room-aircon.spec` names its controls; `profile-pages.spec` lets `/home/aircon/rooms/` through.
  - The mock units (`aircon.fixtures.ts`): the office cools at 23 °C (the compressor running, the minimum restored once),
    the bedroom is off and held by its open window, the unit of tobi does not answer, the sanctum heats; a command
    changes the next read and is refused as the service refuses it; `resetAircon()`.
- **The page of the air conditioners** (HAS-395, `features/aircon/`, the administrator's; route `/aircon` after the energy
  in the menu, photo `aircon` - a home office with a split unit, tones `0-235`; `aircon-service` >= 0.10.0, the filters from
  0.11.0). What to keep:
  - **Four calls, told once** in `SourcesStrip`: the units (every 10 s here - the page commands them, `watchUnits(10_000)`),
    the rules, the plugs and the power cycle. The draw of each plug (`AirconPowerChart`, `watchPowerSamples`, a
    `queryResource`) and the changes of a unit (`AirconRuns`, `watchRuns`, made only while open) have a call each and
    tell it on their card. The units in the order of `FLOORS`; a room by its identifier.
  - **The five units in one row, every row of the cards level** (owner, 2026-11-08: no card taller than another, no button
    lower than its neighbour's): the columns follow the width of the page (container queries: 1 / 2 / 3 / 5), and every
    card takes fourteen rows of the grid of the page through subgrids down to its content - the header, the seven rows of
    `AirconControl` with `level` (name, state, notes as one group, modes, settings, switches, a failure), the words and the
    button of the filter and of the rule as rows of their own, the changes, what is open. **No `container-type` on anything
    in that chain** - its layout containment turns the subgrid off (found on this page): the modes are measured by
    `.modes-box`. Below 240 px the five modes share the width of the card (the one selector into a toggle of Material,
    `::ng-deep` in that container query).
  - **A card per unit** (`AirconUnitCard`): `AirconControl` of My room, the filter, the rule, the changes - **one thing open
    at a time** (`panel`). The rule is `undefined` while the rules are not known ("not known", no editor), `null` for a unit
    without one ("No rule").
  - **`aircon-rule-rules.ts` is a copy of `RuleRules` of `aircon-service`** - the threshold 20-30 °C by 0.5, the hysteresis
    0.5-3 by 0.5, the target 22-30 whole, never above the threshold; its test runs the cases of the service; **a rule
    changed there is changed here**. A rule is sent whole (`PUT` replaces it), a field takes a comma.
  - **Every write reads back what it changed and closes its form only when taken** (`AirconUnitCard.write`: `DeviceCommands`
    sets the outcome after the read-back, so the card learns it from the call itself) - a refused one keeps what was
    typed, next to the reason. `NOT_FOUND_RULE` on a removal counts as removed. A unit command reads the units and the
    power cycle (whether it is allowed depends on the units); a power cycle reads the cycle, the plugs and the units.
  - **The power cycle is offered only while the service allows it** (`allowed` of `GET /aircon/power-cycle`), after a
    question; its `reason` is the service's English, printed as it came (a literal). The question goes for good once
    it is no longer allowed (an effect). It names the member of the profile (`?member=`).
  - **The safe answer takes the focus** (`#safeAnswer`, `afterNextRender`): `cdkFocusInitial` works only in a dialog.
  - **Copied facts**: `COMPRESSOR_STANDBY_WATTS` (20 W, `aircon.plugs.standby-watts`), the buckets of 5 minutes of the
    samples (up to two days, so `POWER_PRESETS` are 24 and 48 hours).
  - The codes `INVALID_RULE`, `NOT_FOUND_RULE`, `AIRCON_RUNNING`, `POWER_CYCLE_IN_PROGRESS`, `INVALID_RANGE`,
    `NOT_FOUND_PLUG` have texts in `aircon-labels.ts`; a source of a change or a result of a cycle this version does not
    know is printed as it came (`sourceText`, `cycleResultText`).
  - The mock (`aircon.fixtures.ts`): the sanctum keeps its room below 25 °C with the frost protection on, the office has a
    rule that does not keep it cool; the power cycle is refused while an indoor unit is on and done at once otherwise;
    the plugs draw by the units that are on; the samples have a gap of an hour.
- **The media page** (HAS-517, epic HAS-508, `features/media/`, route `/media` - "Media" / "Multimedia"; owner
  2026-11-27: a page of its own built as House heating, named after `media-service`, whose televisions and other audio
  and video equipment are to come to it; photo `media` - a living room full of audio and video equipment, tones
  `26-255`; from `media-service` >= 0.2.0 behind the gateway >= 0.14.0). What to keep:
  - **The administrator's page, opened by `amplifier_unlock`** (owner, 2026-11-27 - the pattern of the heating: the
    administrator has all of it, a resident one thing): no `data.access` (the administrator's by default) and `data.openedBy` of the route,
    `openedBy` of its entry (after House heating). The administrator sees every card whatever the permissions; a member
    granted the permission sees the unlock alone - a card added later for the administrator is rendered for the role.
    media-service >= 0.3.0 checks no role and no permission (0.2.0 answered `403 NOT_PERMITTED` to an administrator
    without it).
  - **The unlock** (`AmplifierUnlock`, in the look of `HeatingSwitch` - the badge, the measures, the command in the
    bottom right corner): "Unlock the amplifier" asks first (`ConfirmDialog`, testId `amplifier-question`, "Do not
    unlock" focused), then `MediaApi.unlockAmplifier` sends the `POST` once with the member of the profile - a
    question asked for one member is never sent for another the profile changed to meanwhile. One `DeviceCommands`
    key: the button is disabled (`disabledInteractive`) while the question is open and the unlock on its way.
    **The place of the outcome is reserved** (`.amplifier__outcome`, 80 px, 96 px below 600 px - owner, 2026-11-27: the
    card grew when an unlock was told): the longest outcome measured in Polish; a longer text changes the numbers.
  - **The outcome is the answer of the `POST` itself** - a documented exception to "the answer of a write is never
    used": the amplifier has no state anyone can read (HAS-515), so nothing is polled or read back. 202 is "it took
    the file"; no answer "may have been carried out". **The outcome is told for a minute** (`AMPLIFIER_OUTCOME_SHOWN_MS`, by
    the shared `Ticker`) with the time it was pressed, then the card is as before the press (owner, 2026-11-27: a
    "took the file" left there would mislead the next unlock). **Never a status, a detection or an automatic unlock.**
  - The codes of `AmplifierError` (`AMPLIFIER_REFUSED`, `AMPLIFIER_UNAVAILABLE`, `AMPLIFIER_TIMEOUT`, `UNLOCK_IN_PROGRESS`,
    `UNKNOWN_MEMBER`, `REGISTRY_UNAVAILABLE`) have texts in `AMPLIFIER_ERROR_TEXTS` (its spec lists them).
  - Mock (`media.fixtures.ts`): Celina holds `amplifier_unlock`, Aurelia reaches the page by her role; the service's
    checks of the source and the member; `localStorage['mock-amplifier']` = `off` | `refused` | `slow` | `busy` answers 503 / 502 / 504 /
    409 with its code.
  - **The televisions** (HAS-536, epic HAS-531; `media-service` >= 0.10.0, HAS-535; `MediaApi.watchTelevisions` /
    `watchTelevisionSessions` / `watchTelevisionDays`): **the administrator's alone** (owner, the preview) - the page
    renders `TelevisionCards` under `administrator()`, so a member with `amplifier_unlock` never even asks for them.
    What the owner set on the preview, each easy to undo by accident:
    - **A row is a room** (`MediaRoom`): a narrow card on the left with the room written upwards (`writing-mode`,
      the identifier of the registry as everywhere), the cards of the room beside it - no heading over a row. **The
      amplifier is the row `cinema`** (media-service names no room of it; the page sets it).
    - **No room in a card**: "LG television" / "Telewizor LG", its chart "LG television chart" / "Wykres telewizora LG"
      - televisions, never monitors; the amplifier is "Harman Kardon amplifier" / "Wzmacniacz Harman Kardon".
    - **The chart is a card of its own** (`TelevisionDaysCard`) beside the card of its television (`TelevisionCard`).
    - **The sessions of both cards start at one height**: the card always has three lines of facts - on today, the
      input (on: the input or "not known"; off or not known: "-") and the last answer - whatever it says (e2e pins it).
    - **One call, a card per television - an exception to "one resource, one card" the owner accepted with the look**:
      `GET /media/televisions` every 30 s is held by `TelevisionCards` and given to every card, each telling its
      freshness and its failure (the rule of the two hot-water cards: a card has to be true read by itself). Until the
      first answer one card "Televisions" with a progress bar; a failure before any answer (the 404 of a service older
      than 0.10.0) is told there and the amplifier works.
    - **Missing is never off** (`television-views.ts`): a state left out is "not known" with no since; the input only
      while on (`HDMI_2` is "HDMI 2", an application id as it came); a vendor this version does not know as it came; a
      day the service does not list is no bar, a missing list of sessions "not known", not "none".
    - **The sessions**: a `queryResource` per card, 7 or 30 days (`TELEVISION_PRESETS`, shared with the chart), asked
      as dates of the house both included (`usageDays`: a history range ends at the midnight after its last day); the
      newest five, five more with every "Show more", the one going on "still on". The codes `UNKNOWN_TELEVISION` and
      `INVALID_PERIOD` are worded in `TELEVISION_ERROR_TEXTS` (its spec lists them).
    - **The television rule of the treadmill is a card of its own** (`TreadmillRule`, HAS-539, media-service >= 0.9.0;
      owner on the preview: a separate card in the row of the LG, never inside the card of the LG; **the last card of
      that row** since HAS-541). `TelevisionCards` holds `GET /media/treadmill` every 15 s and puts the card after the
      cards of the use of the treadmill in the row of the television `TREADMILL_TELEVISION_ID` (1 - a copy of
      `media.treadmill.television`). It tells why the
      television is on (the phase: idle by its switch, waking, switching input, following, input failed; a phase this
      version does not know as it came), the switch-on of the plug and when the television goes off - **and that the
      plug of the treadmill goes off right after it** (HAS-585, media-service >= 0.11.0: the off-time line and the
      explanation say so, and the phase `switching plug off` - the television off, the plug next - has a lead of its
      own with the switch-on of the plug and no off time; against an older service the phase never comes). **No text
      names the minutes**: how long the belt may stand is a setting of the service. Then the switch
      `PUT /media/treadmill/automation {"enabled"}` - sent once, read back, never flipped by itself
      (`disableToggleValue`); no rule in the answer (a service before 0.9.0) is "not known" with no switch.
      `INVALID_AUTOMATION` is worded in `TREADMILL_ERROR_TEXTS`, a write without an answer "may have been carried out".
    - **The use of the treadmill** (HAS-541, media-service >= 0.8.0, HAS-540): two cards after the chart of the LG -
      `TreadmillUsage` ("Treadmill use", in the look of the card of a television: running / belt stopped / plug off /
      not known - never off for a reading that did not answer - with the start of the session in progress, today, the
      draw, the last reading; given the read of `TelevisionCards`, so it tells its freshness and failure too; then the
      sessions of `GET /media/treadmill/sessions`, 7 or 30 days, the newest five, each with its length and energy -
      "–" for an energy left out) and `TreadmillDaysCard` ("Treadmill chart": the minutes of every day of
      `GET /media/treadmill/days`, a day not listed no bar, **the energy of a day a line of the tooltip** - `notes` of
      `BarsChart`, opt-in, escaped - and under it the time, the energy and the sessions of the period, each "not known"
      when no day says it). A session belongs to the day it started on (never split at midnight). An energy is "85 Wh"
      below a kilowatt-hour and "1.24 kWh" from it, the number in the language of the interface (`energyText`).
    - **Every card of a room in one row, the rows centred** (owner, the preview of HAS-541 - it replaced the shared
      columns of HAS-539): `MediaRoom` puts its cards in the global `.card-row` (wrapping, centred), so sanctum and
      cinema stand in the middle of their rows; from a container of 1300 px it sets `--app-card-basis` (a variable of
      `.card-row`, 360 px by default - every other page unchanged) to 240 px, so the five cards of the bedroom fit one
      line; below that they wrap, centred. `TreadmillRule` keeps the narrow card (`max-width: 360px`). **The chart reaches
      the bottom of its card**: `fill` of `HistoryFrame` and `BarsChart` (opt-in, the other charts keep their fixed
      height) stretches the plot to the height of the row.
    - Mock (`media.fixtures.ts`): the LG of the bedroom on for 65 min on HDMI 2, the Samsung of sanctum off for two
      hours, 40 days of sessions from a routine (split at midnight for the days); `localStorage['mock-televisions']` =
      `old` (the 404 of a service before 0.10.0, Spring's body without a code) | `unknown` (no state, last answer 12 min
      ago); `no-readings` is the service just started. The treadmill (`localStorage['mock-treadmill']`): following by
      default (the switch is kept by the mock until a reload), `idle` | `waking` | `input-failed` | `plug-off` (the
      television off, the plug next) | `old` (no rule) | `unknown` (no reading of the plug). Its sessions (HAS-541): a
      morning run on two days of three and now and then an evening walk, 40 days, today the run of 61 min that ended 4
      minutes ago (`waking` adds one going on); `localStorage['mock-treadmill-usage']` = `no-energy` (no energy in any
      session or day) | `empty` (no session).
    - **The power of the televisions and of the Denon** (HAS-580, media-service >= 0.13.0; owner 2026-12-07: on and off
      on the LG, the Samsung and the Denon, the input of the LG left out, the Harman Kardon without power). One component,
      `MediaPower`: on / off one bar of the global `.segments` (the look of a light), the state the service reports pressed
      (`aria-pressed`, neither while not known), its frame an `outline` (`outline-offset: -1px`), painted over the buttons and
      never cut by the `overflow` of the bar - at a fraction of a pixel the border lost its bottom edge under a pressed
      button, and a frame of `::after` its top edge to the clip of the overflow (both on the Denon card). **Sent at once, with no question** (owner,
      2026-12-07 - **an exception to "a control that changes the house asks first"**, as the lights: frequent and
      reversible), once, with the member of the profile; one command at a time (`DeviceCommands`), then the device read
      again - only that read moves the bar. Under the bar a place reserved for the outcome (40 px): "sent" for
      `POWER_SENT_SHOWN_MS` (a minute; for a television it says the state comes with the next reading - the service reads
      every 30 s, so the new state can take up to a minute), a failure until the next command - **except one that may
      have been carried out** (no answer, `TELEVISION_TIMEOUT`, `AMPLIFIER_TIMEOUT`), which goes once the device reads as
      asked. The codes are `TELEVISION_POWER_ERROR_TEXTS` and `AMPLIFIER_POWER_ERROR_TEXTS` (`power-labels.ts`, its spec
      lists them). In the card of a television it is the projected content between the facts and the sessions;
      `TreadmillUsage` has `.power-space` (86 px, its height with no outcome - a change of the measures there is a change
      here; e2e pins the level of the sessions). **The Denon is a card of its own** (`AmplifierCard`, "Denon receiver" /
      "Amplituner Denon") after the televisions of sanctum (`AMPLIFIER_ROOMS` by vendor - media-service names no room):
      `GET /media/amplifiers` every 15 s (the service asks the receiver on every call), held by `TelevisionCards`, whose
      rows merge the rooms of the televisions with the amplifiers; until the first answer the card waits in sanctum with
      a progress bar, and the 404 of a service older than 0.13.0 is told there. Mock: `localStorage['mock-television-power']`
      = `off` | `refused` | `pairing` | `slow` | `wake`, `mock-amplifiers` = `old` | `unknown`, `mock-amplifier-power` =
      `off` | `refused` | `slow`; a command changes the next read until a reload.
- **The Sauna page** (HAS-599, epic HAS-588, `features/sauna/`, route `/sauna` - "Sauna" in both languages; the
  administrator's alone (owner, 2026-12-08: no `data.access`), after Media in the menu; domain colour of the heating -
  the sauna is a fire of its own; photo `sauna` - the cabin of a wood-fired sauna with its vestibule, tones `46-255`;
  `SaunaApi` in `data-access/sauna/`; from `sauna-service` >= 0.2.0 (the state and the history) and >= 0.3.0 (the
  sessions, the statistics and the end by hand), >= 0.5.0 (the preheat plug), >= 0.6.0 (its automation) and >= 0.10.0
  (the vestibule thermometer) behind the gateway >= 0.15.0). What the owner set on the preview, each
  easy to undo by accident:
  - **The layout** (owner, 2026-12-11 - it replaced the narrow column beside the chart of 2026-12-10): a page of 1800 px
    **centred** (`margin-inline: auto` - the first version stuck to the left on a wide screen); the top row three cards
    of one width and height - the cabin, the light, the preheat; the chart under them across the page at its fixed
    height (280 px); the bottom row the sessions (3) and the statistics (2); one column below 1100 px. **The cards of
    the top row are low** (the owner: much empty space moved the page down): the cabin and the preheat put their facts
    beside the state in two columns (a container query - one column on a narrow card), and **the commands of every card
    stand in its bottom right corner at one height** - `mat-card-content` of `sauna-card.scss` is a column that fills
    the card; the read error strip of the light and the preheat is rendered only while there is one (an empty strip is a
    flex item, and its gap lifted the commands 10 px off the corner); the list of the lights keeps `align-content: start`
    (stretched, it spread Main and Cooling apart). **Since HAS-603** (owner on the preview, 2026-12-21) the card of the
    cabin is "Cabin and vestibule" and the three cards stay of one width; the error strips of the cabin are rendered only
    while there is one too, and the preheat puts its state and its commands side by side from 280 px, its facts (the draw, why,
    the ends) just above the line of its automation (`.facts--low`) - the row is as tall as the cabin card.
  - **One card per call**: the cabin (`GET /sauna` every 15 s - **and the preheat card reads the same call**, an exception
    to "one resource, one card" the owner accepted with the look of 2026-12-11: each of the two tells its freshness and
    its failure), the light (`GET /light/rooms/sauna` of light-service
    every 10 s), the chart (`/sauna/temperature/history`, a `queryResource`), the sessions (`/sauna/sessions` of the
    last 365 days up to the midnight after today, held by the page - the chart and the cabin read them too) and the
    statistics (`/sauna/statistics` every minute).
  - **The cabin**: the phase - not lit / heating / ready, a word of a newer service "not known" - with its since (not
    lit: the end of the last session), the temperature with the age of its reading and "(out of date)" for `stale` or a
    reading older than the service allows, the start and the peak of an open session. **Missing is never zero**: no
    temperature is "no reading", no answer is "not known". **"End the session" only while a session is open**, after a
    question (`ConfirmDialog`, testId `sauna-end-question`, "Keep it going" focused) - `POST /sauna/session/end?source=
    dashboard&member=` once, with the member of the profile; the sauna and the sessions read again; the question goes
    for good when the session ends by itself, and is never sent for another member the profile changed to.
  - **The vestibule** (HAS-603, sauna-service >= 0.10.0; owner on the preview 2026-12-21 - in the card of the cabin, not
    in the preheat card): the phase of the session with its start, forecast and peak **in one line above two halves of
    one shape** - the cabin and the vestibule, each its name, its temperature and the age of its reading - so the two
    temperatures stand level (a line between them, side by side from 340 px, one under the other below). `vestibule` of
    `GET /sauna` read by `toVestibuleView`: no `vestibule` (not read since the start of the service, or a service before
    0.10.0) is "No reading yet", never zero; "(out of date)" for `stale` (5 minutes without a packet, judged by the
    service). Information only: nothing acts on it. Its history (`/sauna/vestibule/temperature/history`) is not drawn
    yet. Mock: `localStorage['mock-vestibule']` = `stale` | `none`; 9.9 °C, 17.6 °C while the mock preheat is on.
  - **The light of the sauna** (owner, 2026-12-10): **two columns** - the lights on the left (a round swatch of the
    colour the light reported, **only while it is on**, a dashed ring otherwise; the name, the state, and on / off as a
    bar of `.segments` with the reported state pressed, neither while not known), **"Turn both off" on the right, in
    the bottom right corner** (`POST /light/rooms/sauna?turn=off`, shown once the lights are known); one column on a
    card below 480 px (the narrow column of the page: the button under the list). **Sent at once, with no question**
    (the owner's exception for the lights), read back by `lightReadBack`; a light a room command could not switch is
    named. The colour and the brightness stay on the lights page.
  - **The chart**: Session / 24 hours / 7 days; "Session" is the open session or the last one, from a quarter of an
    hour before its start to a quarter of an hour after its end (an open one up to the next 10 minutes of the clock), with
    marks at the start and at ready. A silence up to 11 minutes is drawn through (`SAUNA_SOLID_GAP_SECONDS`).
  - **The sessions**: the newest **ten**, ten more with every "Show more" (owner, 2026-12-10 - an exception to the five
    of the other lists: the card as tall as the statistics, "Show more" at its bottom): the start, ready after, the peak,
    the end with what ended it (`dashboard`, `lights`, `door`, `cooled`, `abandoned`; a word this version does not know
    as it came) and its length; "still going", "never ready".
  - **The statistics**: the total of every session and **the months of half a year** (`SAUNA_MONTHS_SHOWN` 6, owner
    2026-12-10 - the service answers every month since the first session; the older counted under the table, and in the
    total).
  - **The preheat of the vestibule** (`SaunaPreheatCard`, `toPreheatView` in `sauna-preheat-views.ts`; the plug of
    HAS-595, its automation HAS-596): the output of the plug with the since of the open preheat, its draw, why it is on
    (by hand / with the session, a word of a newer service as it came), when a preheat by hand ends and when the timer
    of the plug switches it off. **Missing is never off**: a plug not reachable - or a reachable one without `on` - is
    "not known", with no draw or timer. On and off are `MediaPower` of the media page (its `confirm` and
    `reserveOutcome` since this task): **on after a question** (`ConfirmDialog`, testId `preheat-question`, "Leave it
    off" focused - a heater of the vestibule; none when the plug already reads on), **off at once** - the safe direction,
    as offered to the owner with the look; sent once with the member of the profile, the sauna read again; the question
    goes for good once the plug reads on. No place reserved under the bar (owner, 2026-12-11: the card grows while an
    outcome is told). Under a line, a row of its own: the switch "Preheat with the session" (`PUT
    /sauna/preheat/automation`, sent once, read back, `disableToggleValue`), what it does, and **the trial mode** while
    `automatic` is false (`sauna.preheat.automatic` of the manifest; production until HAS-613 switched it on on
    2026-12-20 - it only logs); no `automation` (a
    service before 0.6.0) is a note with no switch.
  - **The camera of the sauna** (HAS-600, the relay HAS-598; owner on the preview 2026-12-13): the shared `CameraRow`
    with `SAUNA_CAMERAS` (the place `sauna`, 16:9, its main stream enlarged) in a middle row beside the chart (3 : 2,
    the columns of the bottom row; one column below 1100 px), the card as tall as the chart (`.camera-row` fills a
    stretched host). **The camera is on a socket of its own since HAS-613** (owner, 2026-12-20): the page reads it
    whatever the preheat plug does - the `off` of the camera views and `camera.offWithPreheat` of HAS-600, the camera
    told off with the plug, were removed with it. Nothing of the player is the page's own.
  - **The forecast of the readiness** (HAS-602, sauna-service >= 0.8.0): `session.readyForecastAt` while heating is a fact of the
    cabin, "Ready - about 18:46" / "Gotowa - około 18:46" (`houseDateTime`, the date only on another day). The service answers it
    only while the rise is steady and leaves it out otherwise - so a missing forecast is no fact at all, never "not known"
    and never worked out here. The mock `heating` carries one from 20 C on.
  - **The tile of the overview** (HAS-604, owner 2026-12-11: a shortcut to the sauna as for every other domain;
    `tile-sauna`, after the boiler room, domain colour of the heating): `GET /sauna` every 30 s - one call - read by the
    views of the page (`toSaunaStateView`, `toPreheatView`): the phase with since when for an open session, the cabin
    (quiet while `stale`, "No reading yet" with no temperature - never zero), the preheat of the vestibule (no row
    against a service without the plug, "not known" for a plug that does not answer - never off) and the age of the
    reading, red while out of date. It presses nothing; `overview-reads.ts` has `/home/sauna`.
  - **The source `sauna` of a light** (HAS-604, light-service >= 0.16.0): sauna-service colouring the lights 127 and 128
    is worded "by the sauna" / "przez saunę" in `lightSourceText` (the tooltip of the state on the lights page, the
    window of a room and My room) - an automatic source of light-service, like `rule`: no manual hold.
  - **The heating views no longer show the sauna** (`ROOMS_OUTSIDE_HEATING`, `isHeatingRoom` in
    `shared/room-heating/room-views.ts`): the rooms of the heating page, its sensors and the overview leave it out - it leaves
    heating-service with HAS-601. The rooms page and the lights page keep it (its cabin probe is a temperature of the
    room there; review of HAS-599).
  - The codes `INVALID_RANGE`, `NO_SESSION`, `UNKNOWN_MEMBER`, `REGISTRY_UNAVAILABLE`, `INVALID_STATE`,
    `PREHEAT_UNREACHABLE`, `INVALID_AUTOMATION` have texts in `SAUNA_ERROR_TEXTS`
    (its spec lists them).
  - **Mock** (`sauna.fixtures.ts`, invented): lit 80 minutes ago and ready after 50, evenings of the eight months before
    (one abandoned, one ended from the dashboard), the cabin warming and cooling by a model; `localStorage['mock-sauna']`
    = `idle` | `heating` | `stale` | `no-readings` | `old` (the 404 of a service before 0.2.0); the end by hand checks the
    member and answers `409 NO_SESSION` without a session. The mock lights have the two LEDs of the sauna (127 lit
    orange, 128 off). The preheat follows the mock session with its automation (on, 2 kW) until a command by hand;
    `localStorage['mock-preheat']` = `dry-run` (`automatic` false) | `unreachable` | `refused` (503
    `PREHEAT_UNREACHABLE`) | `old` (no automation - a service before 0.6.0) | `none` (no plug - before 0.5.0).
- **The gate page** (HAS-454, `features/gate/`, route `/gate` of every member - owner 2026-11-19: a page in the menu
  of everyone right after My room, not a card on My room, whose cards belong to the room; the target of the push of a
  ring; from `gate-service` >= 0.10.0). Three calls in the strip of sources (`GET /gate`, `/gate/garage` every 5 s,
  `/gate/garage/alerts` every 30 s - `GateApi`), the timeline a `queryResource` of its own (`GET /gate/events`, 7
  or 30 days through `historyPeriod` and `HistoryFrame`). What to keep:
  - **Both writes are sent at once, with no question, the member of the profile with them** (owner, 2026-11-16 for
    the driveway gate, 2026-11-18 for a garage gate) - `POST /gate/open` and `/gate/garage/{id}/pulse`, each with
    `source=dashboard`; one `DeviceCommands` of the page (the driveway gate by its name, a garage gate by its id),
    read back at once and `GATE_READ_AGAIN_AFTER_MS` (5 s) later (`gateReadBack`: the sensor of a garage gate tells
    the move about 4 s after the pulse). **The button of a garage gate is never disabled after a press**: a second
    press stops the gate half-way; it is disabled only without a profile.
  - **One button per garage gate whose label follows the state** (`GARAGE_BUTTON_LABELS`): Open when closed, Close when
    open, Run the gate when not known; **a state the gate does not send, or a word this version does not know, is not
    known** (`garageStateOf`), never closed. "Open for" is counted by the clock of the page from `since`.
  - **The look of the cards** (owner, 2026-11-25, with HAS-499): "Open the gate" in the bottom right corner of the
    driveway card (`.driveway` a column, `.actions` with `margin-top: auto`), the outcome of the press above it so the
    button never moves; an alert is "WARNING – <gate>" on one line and its words with "open since" on the next, in
    the shape of a garage gate row.
  - **The alarms are judged by the service** (`GET /gate/garage/alerts`, the episodes of HAS-475): nothing here judges
    a gate from its state - the thresholds stay in `gate-service`.
  - **The timeline shows the newest twenty, twenty more with every "Show more"** (owner, 2026-11-19: a month is
    hundreds of items), back to twenty with another period (`linkedSignal`); one grid for the whole list
    (`subgrid`), so the time, the words and who pressed start at one line in every row (the owner on the preview).
    The names of a gate and of a member are printed beside the words (`eventLine`), never inside a translation.
  - **The tile of the overview** (`tile-gate`, two calls - `/gate/garage` and `/gate` every 30 s): the driveway gate
    with a state (HAS-555) and every garage gate a row of three columns shared by the tile - the name, how long an open gate stands open, the state at the right
    edge, the column as wide as the longest word of a state, so the time never moves (the owner on the preview); the
    last opening of the driveway gate quieter at the bottom of the tile (`domain-tile--column`, `margin-top: auto`).
  - **A wall panel** (HAS-482, epic HAS-479, `gate-service` >= 0.11.0; the words since HAS-499, epic HAS-497 - the
    entrance panel at the door and the hall panel upstairs open under one source, owner 2026-11-24): the source `panel`
    is "from a wall panel" / "z panelu ściennego" in the last opening (`openingSourceText`) and "Driveway gate opened
    from a wall panel" on the timeline (`commandKey`, no member - as the screen); the Polish screen is "z panelu w domu"
    there too since, so the two panels are never one word. A source this version does not know is printed as it came.
  - **The domain colour `gate`** (the slate of anthracite steel, `--app-domain-gate`) and the photo `gate` (the front of
    a house with its sliding gate and two garage doors, tones `50-255`). The error codes of `GateError` are worded in
    `GATE_ERROR_TEXTS` (its spec lists them).
  - **The opening sensors of a gate in the devices form** (HAS-471): `carriesOpeningSensors` - blinds and a gate, a copy
    of `checkOpeningSensors` of `DeviceRules` of `database-service` 0.27.0, changed on both sides together;
    `openingSensorUsers` keeps a sensor a gate names from being removed.
  - **The state of the driveway gate** (HAS-555, epic HAS-548; `gate.state` / `since` of `GET /gate`, gate-service
    >= 0.14.0, `lastCommandConfirmed` >= 0.15.0, the history >= 0.15.0, the alarm >= 0.16.0): read once by
    `drivewayStateOf` - **`undefined` when the answer has no state** (a gate without a sensor, an older service), so
    the card shows no strip and the tile no row, never closed; otherwise open / closed / not known as a garage gate
    (`garageStateOf`). On the card a strip at the top (`.gate-state`, an icon and its word: tinted with the colour of the
    gates while open, outlined while closed, dashed while not known) - "Open for 25 min", "Closed since …", "Not known";
    the button stays "Open the gate" (owner, the preview 2026-12-02). "The gate did not react - its sensor did not see it
    move" under the outcome of the press while `lastCommandConfirmed` is `false`. **Its alarm comes in
    `/gate/garage/alerts`** (`long` at the level alarm) and is named by the service, or "Driveway gate" when it leaves the
    name out (the `driveway` input of `GateAlerts`, the id of `GET /gate`); an opening reads the alarms back too. **On
    the timeline** a change of kind `driveway` is "**Driveway gate** Opened" / "Closed after 2 min" - the gate in bold
    in the place of a garage gate's name (`EventLine.driveway`), so it stands apart from the command "Driveway gate
    opened". **On the tile** the driveway gate is the first row, in the columns of the garage gates (`gateRows`,
    testId `gate-driveway`), shown once the garage gates answered (the call of the tile). "Open for" of every gate is
    `openedFor` of `gate-labels.ts`.
  - **Mock** (`gate.fixtures.ts`): invented names - the garage gates "Left" (closed) and "Right" (open for 35 min, its
    warning), a month of visits; an opening within 15 s is refused `OPEN_TOO_SOON`, a pulse moves the gate at once;
    `resetGate()`. The driveway gate is closed since the opening of three hours ago and an opening moves it as a
    step-by-step gate (a closed one opens, an open one closes, its sensor at once); `localStorage['mock-driveway']` =
    `open` (25 min, with its alarm) | `unknown` | `unconfirmed` (`lastCommandConfirmed: false`) | `none` (no state - an
    older gate-service).
- **The cameras** (HAS-611, epic HAS-608; `shared/camera/`, shared by the gate page and the Sauna page, HAS-600): the camera
  relay of `deployment-tools` (HAS-610, go2rtc and nginx) serves fixed paths per place on the host of the dashboard -
  `/camera/<place>/frame.jpg`, `/live` (the MSE WebSocket of the sub stream), `/live-main` (not the front camera: its
  main stream is H.265), `/hls/stream.m3u8`. **A camera is known here by its place alone** (`CAMERA_PLACES`: its name,
  its ratio - 4:3, the front camera 8:3 - and whether the relay serves its main stream); no address, model or MAC of a
  camera is in this repository. What to keep:
  - **One door, `CAMERA_TRANSPORT`** (`camera-transport.ts`), as `PUSH_PLATFORM`: the frame is a `fetch` of the relay
    (`no-store`, the header `ngsw-bypass`, an answer that is not an image - the index.html or an error page of a missing
    relay - is a failure) shown as a `blob:`; the stream is our own player of the MSE protocol of go2rtc
    (`mse-player.ts` - chosen over go2rtc's `video-rtc.js`: no WebRTC, MJPEG or audio needed, typed and tested; the client
    sends `{"type":"mse","value":"<codecs>"}` once the socket is open and the source ready, then appends the fMP4
    segments one at a time and keeps the video within 1.5 s of the live edge), a `ManagedMediaSource` given as
    `srcObject` on an iPhone (iOS 17.1+), the HLS of the relay where MSE is missing. Nothing comes from a CDN.
  - **The stream lives only while it is watched** (`CameraView`): it stops when the picture leaves the screen
    (`IntersectionObserver`), the tab is hidden, the view is destroyed or the enlarged window opens, and on a phone when
    another camera starts (`CameraStreams`, one stream at a time below 840 px). The relay sees the WebSocket close - in
    the access log of ingress-nginx, the relay itself logs no access.
  - **On a desktop the live picture starts by itself while it is seen** (owner, 2026-12-13, the `autoplay` of the cards):
    only while the frames come (a camera that gives no frame is told in words, never tried as a stream), again when the
    picture comes back into view or the enlarged window closes, once more 30 s after a failure; a tap that stops it holds
    it until the picture leaves the screen. On a phone a tap starts it.
  - **Missing is never a picture**: a frame is read at once and every 10 s while seen and no stream plays, bounded by
    8 s; a frame older than 30 s is taken away; a stream that does not move within 12 s did not start, one whose picture
    stands still for 10 s broke off - each told in words ("No picture from the camera", "The live picture did not start",
    "... broke off") with the time of the last frame by the clock of the page. No spinner without a bound.
  - **The look** (owner, the preview 2026-12-13): on a desktop a card per camera in one row (`CameraRow`), each card
    growing by the ratio of its camera from a basis of its chrome (`--camera-card-chrome`, 34 px: the padding and the
    edges), so every picture is of one height and the front panorama twice as wide; on a phone one card "Cameras" with
    a choice of the camera. One button over the whole picture (a tap plays, a tap stops), "Live" in the top left corner
    while it plays, "Frame of 13:24:09" and "enlarge" under it; the enlarged window (`CameraDialog`) plays the main
    stream (the front camera its sub stream) as large as the screen allows in the ratio of the camera.
  - **A row of one camera** is one card under its name with no choice on a phone. (A camera known to be without power,
    `off` of HAS-600, went with HAS-613: no camera depends on a plug of the house any more.)
  - **The gate page shows gate, garage, front and driveway** (`GATE_CAMERAS`) for every member, between the cards of
    the gates and the timeline, in the colour of the gates.
  - **No route may start with `/camera`** (`app.routes.spec`), `/camera/**` is out of `navigationUrls` and of every asset
    group (`check:bundle`), nginx answers `/camera/**` with a 404 when the ingress does not send it to the relay, and the
    CSP has `media-src 'self' blob:` and `img-src ... blob:` (`connect-src 'self'` covers `wss:` of the host).
  - **Mock** (`src/mocks/mock-camera.ts`, through `mockApiProviders`): a frame drawn in the page per camera and a moving
    canvas played through `captureStream`; `localStorage['mock-camera']` = `silent` (the garage and the sauna cameras fail after 3.5 s; the sauna one is drawn as a cabin)
    | `relay-missing` (every camera fails at once) | `no-live` (frames, no stream ever moves). A unit test takes
    `fakeCameraTransport()` of `src/testing/fake-camera.ts`; a picture below the fold reads nothing, so a browser test
    scrolls the cameras into view first.
- **The fire detectors are one resource for the whole application** (HAS-469, epic HAS-455; `SafetyStore` in
  `data-access/safety/`, `GET /safety` of `safety-service` every 30 s - the pattern of `ApplianceStore`): the banner of
  the shell, the tile of the overview, the card of My room and the safety page read the same `safety`, so an alarm is
  never told in one place and not in another. Created by `Notices` in an effect only once `ProfileStore.profile()`
  exists; the technical monitor (`GET /safety/status`) is `SafetyStatusStore`, made by `Notices` only once the profile
  is the administrator's (and by the safety page) - known limit: once made it polls until a reload, also after a
  demotion (the banner then shows nothing of it). What to keep:
  - **Missing is never all right** (`shared/safety/safety-labels.ts`, pinned by its spec): every flag of a detector is
    `{ value, since }` and either may be left out - `flagOf` answers `yes` / `no` / `unknown`. The state
    (`detectorStateOf`) is the first that holds of alarm, muted, offline; **all right only when the answer says so of
    the alarm, the base and the mute alike**, "not known" otherwise. The colour is never the only sign
    (`DetectorState`: a word and an icon on a strip - the alarm `error-container`, muted and offline the amber
    `warning-container`, all right `primary-container`, not known dashed - pairs `check:contrast` knows). The battery,
    the end of life, a fault and the self test each say "not known" for a flag left out.
  - **The banner** (`core/layout/notices.ts`, `notice--fire`): one red strip per detector whose `alarm.value` is true,
    for every member with a profile - the room and the name of the registry printed beside "Fire alarm", never inside
    a translation; "muted" once it is. **No close**: it goes when the service no longer reports the alarm. **Mute for
    the administrator alone**, never disabled (a press while a question or the command is on its way is ignored). A
    silent base (`bases[].silent` of the monitor) is an amber strip for the administrator alone. Nothing while the
    call fails. No `role` - the pages ask for *the* `alert`.
  - **Every command asks first** (`safetyQuestion()` in `shared/safety/safety-question.ts`, `ConfirmDialog`, the safe
    answer focused): one question per place, closed for good when what it was asked in is gone (the detector left the
    answer, the alarm of the banner is over). **The dialog is loaded with the first question** (`import()`): the
    banner is in the shell, the first download of every page, and Material's dialog there cost 40 kB. A unit test
    waits for the window with `vi.waitFor`. The buttons that open it are `disabledInteractive` while it is open.
  - **No optimistic state**: `SafetyStore.send(id, command)` - one `DeviceCommands` keyed `<command>-<id>` for the
    banner, My room and the page alike - reads the detectors at once and `SAFETY_READ_AGAIN_AFTER_MS` (2.5 s) later; the
    answer of the `POST` is never used. A command without an answer "may have been carried out"; `lastCommandConfirmed:
    false` of the read is "The base did not confirm the last command".
  - **The card of My room** (`RoomSafety`, a capability with the input `room`) filters the store by `room` - no call
    of its own; no card for a room without a detector nor while the first answer is on its way; a failure before any
    answer is drawn. The mute is the fourth control of a room (`room-safety.spec`, `my-room.spec`, the e2e of Borys).
  - **Mute is offered only while the detector is in alarm** (HAS-464, `canMute` - `alarm.value` true, never a flag
    left out - and not while it is muted already, as the banner): the first real try on 2026-11-21 showed the base takes a mute of a quiet detector and does nothing, and
    `safety-service` >= 0.4.1 refuses it (`409 NOTHING_TO_MUTE`). The question of a mute closes for good when the
    alarm is over (My room and the page; the banner goes with the alarm). The self test is offered always. The mock:
    `mock-fire` = `on` the kitchen, `loft` the loft of Borys, whose e2e mutes it.
  - **The tile** (`tile-safety`, `summariseSafety`): the count and the detectors not fully known; **an alarm or a
    detector in trouble is the blinking light by the title** (owner, 2026-11-24 - the overview tells the state, the safety
    page the details): "Fire alarm: <names>" first, else "A detector needs a look: <names>" in its tooltip and its name
    (the names joined in TypeScript, beside the translated words, never inside them). It presses nothing. `overview-reads.ts` has `/home/safety` in the overview and, with `/home/safety/status`, in the shell reads.
  - The codes `NOT_FOUND_DETECTOR`, `COMMAND_TOO_SOON`, `INVALID_AUTOMATION`, `REGISTRY_UNAVAILABLE`, `NOT_FOUND_ROOM`,
    `INVALID_RANGE`, `COMMAND_NOT_SENT`, `NOTHING_TO_MUTE` (HAS-464) have texts in `SAFETY_ERROR_TEXTS` (its spec lists them); `SourcesStrip` takes `describeWith`
    since this task, for the 503 `REGISTRY_UNAVAILABLE` of the store.
  - **A minute to wait goes with its minute** (HAS-464 - "wait a minute" stood on a card for hours): `DeviceCommands` dates
    every outcome (`at`), and `shownFailureOf` drops a `COMMAND_TOO_SOON` `SAFETY_COMMAND_EVERY_MS` (60 s, a copy of the one
    command per detector a minute of `safety-service` - change both together) after it, by the `Ticker`; every other failure
    of a command stays until the next one - on the safety page, My room and the banner alike.
- **The safety page** (HAS-469, `features/safety/`, the administrator's; route `/safety` after the air conditioning,
  domain colour `safety`; the photo `safety` - a warm hall and living room the owner generated, tones 40-245 for the
  contrast of its glass, see `public/backgrounds/README.md`). Two
  calls in the strip of sources (the store and the monitor); the switches, the alarms and the reactions a call each,
  told on their card. What to keep:
  - **The detectors by floor and room** (`detectorsByFloor`: `FLOORS`, an unknown room and a detector without one in
    the last group), **a card of one size per detector** (`grid-auto-rows: 1fr` per floor, every line always
    rendered): the state, the four flags, last heard, model, firmware, the notes, Mute and Self test in the bottom
    right corner.
  - **The base** (`baseViews`): the bases of the monitor joined by serial with the network of `GET /safety`; the bases
    of `GET /safety` alone while the monitor has not answered (a service before 0.3.0).
  - **The switches of the reactions** (`SafetyAutomation`): offered only while all three are known booleans - the `PUT`
    replaces them all, so a value left out would be sent back made up; a change sends the whole body with one switch
    turned, one at a time, then reads back; **no switch flips itself** (`disableToggleValue`). No question before a
    switch (the task names none).
  - **The alarms and the reactions sent**: a `queryResource` each, 7 or 30 days (`SAFETY_PRESETS` - the service
    answers at most 30; the month of `historyRange` is exactly 30 days), `HistoryFrame` with `empty` false and a "none"
    line of their own. The target and the outcome of a run are the service's words, printed as they come.
  - **The contracts** (built against them; against an older service the card shows the 404 and the rest works): HAS-464
    (`safety-service` 0.4.0, deployed 2026-11-21; 0.4.1 the refusal of a mute) - `POST /safety/{id}/mute?source=dashboard`
    and `/safety/{id}/self-test?source=dashboard` answering 202, `404 NOT_FOUND_DETECTOR`, `409 NOTHING_TO_MUTE` (a mute
    of a detector not in alarm), `429 COMMAND_TOO_SOON` (one command per detector a minute), `502 COMMAND_NOT_SENT`, and `lastCommandConfirmed?: boolean` on a detector (false when the base did not
    confirm the last command within 60 s, left out with no command); HAS-468 (0.5.0) - `GET /safety/automation`
    answering `{ lightsOn?, blindsUp?, airconOff? }` (all false by default), `PUT` with the whole body (`400
    INVALID_AUTOMATION`), `GET /safety/automation/runs?from=&to=` (at most 30 days) answering
    `[{ episode?, reaction? ("lightsOn" | "blindsUp" | "airconOff"), target?, sentAt?, outcome? }]`.
  - **Mock** (`safety.fixtures.ts`, invented base `SBS50ABCDEF01`): the kitchen (71, the detector of the mock registry)
    and the office all right, the living room muted, the loft low on battery (the card of Borys), the bedroom off the
    base, the hall up never heard (every flag left out), a CO detector of the boiler room not confirmed;
    `localStorage['mock-fire'] = 'on'` puts the kitchen in alarm, `localStorage['mock-safety-base'] = 'silent'` makes
    the base silent; a mute or a self test changes the next read and a second command within a minute is
    `COMMAND_TOO_SOON`; the switches are stored whole; `no-readings` answers the detectors with what the registry gives
    alone; `resetSafety()`. The detectors 72-77 are not in the mock registry - the devices page still counts 33.
- **The appliances are one resource for the whole application** (HAS-282, `ApplianceStore` in
  `data-access/appliance/`, `GET /appliance` of `appliance-service` every 30 s): the notice of the
  shell, the card of My room and the tile of the overview read the same `watchAppliances()`, so
  they never tell two answers side by side. What to keep:
  - **The notice is the shell's** (`core/layout/notices.ts`): a strip per appliance that is
    `finished` with `awaitingSince`, for every member **with a profile** - the store is injected
    in an effect only once `ProfileStore.profile()` exists, so the picker and the personal link
    of nobody ask for nothing. **On a phone the close is in the top right corner and the commands under the sentence in the
    bottom right corner, "Emptied" last** (HAS-438, owner 2026-11-13 - three buttons in one row wrapped
    untidily on an iPhone); "Emptied" of the card of the appliances page stands in its bottom right corner too. No `role`, like the other notices (pages ask for *the* `alert`).
    Closed, it is hidden for the visit under `id@awaitingSince`, so the next finished cycle
    brings it back; while the call fails it says nothing - it would tell a state the service may
    no longer have.
  - **The acknowledgement is the pattern of the heating switch**: `acknowledge(id)` sends `POST
    /appliance/{id}/acknowledge`, then reads the list again; only that answer moves the strip and
    the card. One at a time (`acknowledging`); a failure is `acknowledgeFailure` of that id, told
    next to that appliance (`acknowledgeFailureOf`) - no answer is "may have been marked all the
    same". `NOTHING_TO_ACKNOWLEDGE`, `NOT_FOUND_APPLIANCE` and `UNKNOWN_MEMBER` have texts
    (`shared/appliances/appliance-views.ts`, whose test lists them). **It names the member of the
    profile in use** (HAS-347, `?member=` from `ProfileStore.profile()`, both callers - the notice and
    the card of My room): `appliance-service` >= 0.4.0 checks the name against the profiles (`400
    UNKNOWN_MEMBER` for one no longer there, worded as "open your personal link again") and the household
    messages say who emptied it. Information for the message, not a proof of the chore - that is the tag
    of HAS-343. A run of `watchRuns` carries `acknowledgedBy`. **"Emptied" is also offered while an appliance is
    `finishing`** (HAS-348, `canAcknowledge`, appliance-service >= 0.5.0): somebody heard it end and emptied it
    before the message - the service ends the cycle at the fall and only tells the household it was emptied. On
    the card of the appliances page only; the notice of the shell stays for `finished` - a strip for a few
    minutes of finishing would come and go.
  - **The cards of a page stand in a `.card-row`** (`src/styles.scss`, owner 2026-10-25): a wrapping flex row of
    cards 360-480 px wide, of one height per line, a line with fewer cards in the middle (a grid puts
    its last row at the left). Its items are the cards: hosts of `display: contents`, or a block host
    whose card is `height: 100%`. The room's cards on My room, the appliances and the chores on the appliances
    page, the requests on theirs.
  - **The card of the appliances is not a capability of a room** (`HouseholdAppliances`, on the appliances page
    since HAS-438 - on My room before): the appliances are the household's, for every member, whatever their
    rooms. It is not drawn while the list is empty or not answered yet; a failure before any answer is.
    `household-appliances.spec` tests it.
  - **The tile of the overview presses nothing** (`tile-appliance`; its title leads to the appliances page
    since HAS-283): running and waiting, the names **joined in TypeScript**, and how many the
    service says nothing of.
  - **The name of an appliance stands between two texts** (`appliances.notice.finished`, `.waits`),
    never inside one as a parameter - it is the registry's (found in review). **A time of a cycle
    is the time alone on the day of the house it is, with the date on another** (`cycleTimeFormat`):
    a dishwasher that finished last night is not "since 23:40" of today.
  - **A state this version does not know is "not known"** (`APPLIANCE_STATE_LABELS`, `stateOf`),
    never read as idle; an appliance without an id is not shown.
  - **"Emptied" counts as the chore** (owner 2026-10-30, appliance-service 0.8.0, HAS-344): the
    application with the member and the tag of HAS-343 are equal confirmations, so the button stays for
    every member. **The administrator also gets "Mute the reminders"** on the notice (HAS-346,
    `isAdmin` of `Notices`): the acknowledgement without a member - the cycle is nobody's chore.
  - **The registry knows the kind `appliance`** (`smart-home-sdk` 1.13.0, in `DEVICE_KINDS`), but
    the form does not offer it (`OFFERED_KINDS`): the eight settings of an appliance are written
    through the API, device by device. `bindingsOf('appliance')` is `shelly`, as in `DeviceRules`.
- **The tag page** (HAS-346, `features/tag/`, route `/t`): what a phone held to the NFC tag of an
  appliance opens - `?picc_data=<32 hex>&cmac=<16 hex>`, SUN encrypted as NFC.cool Tools programs it
  (HAS-343; the URL in the task, `?uid=&c=&m=`, is not what the tags carry). What to keep:
  - **The one page outside the shell and its guard** (`app.routes.ts`, pinned by `app.routes.spec`): no
    navigation, no notices; it paints the glow itself and has the language menu. The tag opens the
    **default browser** of the phone (Safari, Brave...), never the installed application, so it may know
    nobody: the page asks "who is holding the phone" and makes the choice the profile of that browser
    with `ProfileStore.open` - the door of the personal link, checked against the registry. "Not you?"
    is the same list.
  - **A read counts once** (the service takes its counter): the read is kept in memory and the address
    replaced by `/t` at once (`Location.replaceState`), so a reload or a restored tab sends nothing. The
    page never sends a read twice by itself; "Try again" (no answer, a 5xx) is safe - a read already
    taken answers `REPLAYED_TAG`. `UNKNOWN_MEMBER` is checked before the read is spent: the page goes to
    the list and sends the same read for the one chosen. After a recorded claim "Not you?" changes the
    member and asks for the next read of the tag (`again`) - the wrong claim stays recorded.
  - The codes of a claim have texts in `tag-read.ts` (`CLAIM_ERROR_TEXTS`, its test lists them); the name
    of a member or an appliance stands beside a text, never inside one.
  - The mock tags (`MOCK_TAGS` in `appliances.fixtures.ts`): `picc_data` `61…61`, `62…62`, `63…63` for the
    three mock appliances, any `cmac` but `MOCK_BAD_CMAC` (`0000000000000000`, "the key does not give");
    a read is good once within one load of the page.
- **The chores per member** (HAS-346, the report of appliance-service HAS-345, >= 0.9.0): the table of
  `MembersReport` on `/appliances` and the card `MyChores` ("Mine this month") on My room, both from
  `ApplianceApi.watchMembersReport` - a `queryResource` tagged with its range, so a period never shows the
  numbers of another (a progress bar until its answer). What to keep:
  - **Whole calendar months of the house** (`choresRange` in `shared/appliances/chores-period.ts`): this
    month, the one before, the last three - the end of this month lies in the future, so the numbers of a
    month never move with the day it is looked at.
  - **A cell is "done / opportunities" with the share**: the opportunities are the cycles that finished while
    the member was at home, so the count is fair to whoever was away; what was confirmed while away is told
    apart ("away: n") and is not in the share; former members are rows of their own; the muted cycles and
    those whose presence is not known are counted under the table. **Missing is never 0** (`toChoresTable`):
    a figure the answer leaves out is "-", a share is tested against `undefined` (0 % is a share).
  - The member of My room is found whatever the case of the name (`choresOf`), never among the former;
    the card is drawn once the report names an appliance, or for a failure before any answer.
  - `INVALID_RANGE` has a text (`CHORES_ERROR_TEXTS`, its test lists it). `profile-pages.spec` lets the
    read of the report through. The mock report (`chores.fixtures.ts`) grows with the number of months.
- **The requests of the household** (HAS-411, epic HAS-407; `database-service` >= 0.22.0, texted at 08:00 by
  notification-service 0.9.0): `MyRequests` on a page of its own, `/requests` (`RequestsPage`, HAS-438 - in the row
  of the household on My room before; photo `requests`, a kitchen corner with notes on the fridge, tones `25-250`),
  for every member with a profile - **not a capability of a room**. **Two cards since HAS-438** (owner 2026-11-13):
  "Your requests for the others" (`written-card`: what the member wrote for the others, then the form - the first
  other member chosen, the member of the profile still offered; "Add" in the bottom right corner under the fields,
  the note of the 08:00 SMS at the bottom; the fields `outline` with the faint frame of the requests) and "Requests
  for you" (`my-requests`: the own list). Each card a column from the top - a grid as tall as its card spread its
  rows and a list opened moved the button that opens it. "Done" and remove are icons on the right of a request,
  green (`--app-room-reached`) and red (`--mat-sys-error`), named in a tooltip and for a screen reader. What to keep:
  - **One call, `GET /household/member/{name}/requests?done=true`** every minute (`MemberRequestsApi.watch`, a
    `queryResource` of the member of the profile - the list of another profile never stands under this one): the
    open requests and those done in the last 30 days, split by `toRequestLists` (`my-requests-views.ts`); the done
    ones folded under the list, the last done first. A request without an id or a text gets no line; the own name
    is never printed as the author or as who ticked it off.
  - **The writes are the pattern of the appliances**: `POST` (text, author = the member of the profile), `PUT
    .../{id}/done?member=`, `DELETE .../{id}` - one at a time, the list read again, only that answer moves the
    card; a failure is told on the line it was for (an add under the form); `NOT_FOUND_REQUEST` on a removal counts
    as removed. "Added to the list of" names a recipient whose list is not on the card, until the next change or
    another profile.
  - **The text is checked before it is sent**: `requestTextProblem` in `features/household/member-rules.ts` is **a
    copy of `MemberRequestRules`** of `database-service` (trimmed, not blank - a no-break space included -, at most
    100 UTF-16 units, one line: no `\p{Cc}`, `\p{Zl}`, `\p{Zp}`) - a rule changed there is changed here. The codes
    `NOT_FOUND_REQUEST`, `INVALID_REQUEST`, `MEMBER_SWITCHED_OFF`, `NOT_FOUND_HOUSEHOLD_MEMBER` have texts
    (`REQUEST_ERROR_TEXTS`, its test lists them).
  - **"Written by you for the others"** (0.46.1, asked by the owner after the first real use: a request for another
    member vanished from the card): `MemberRequestsApi.watchWrittenBy` reads the list (`?done=true`) of every other
    profile, one after the other, every minute and right after an add for somebody else, as one answer - a list that
    fails fails the whole of it; `toWrittenLists` keeps what the member of the profile wrote for somebody else, the
    last written first, the ticked off folded. Only removal is offered there (ticking off is the recipient's), one
    at a time, the lists read again. The service has no read by author: `GET /household/requests?pending=true` holds
    only what is not texted yet. Its query is a JSON text of the author and the others, `asked` on the control.
  - **The recipients are the profiles** (`ProfileStore.members()`), the member of the profile first and chosen.
    The form is a `FormGroup`: a plain `<form>` under `ReactiveFormsModule` has no directive, and `ngSubmit`
    never comes (found by the unit test).
  - `my-requests.spec` names the controls of the card; `profile-pages.spec` lets the read through. The mock (`requests.fixtures.ts`): Aurelia has two open
    requests (one texted, one from Borys) and one done, and wrote one for Celina (open) and one Celina ticked off -
    Celina, as no e2e test counts her controls; Borys wrote one for Aurelia, so the resident test counts its removal;
    refused as the service refuses; `resetRequests()`.
  - The rule of "the time alone today, the date otherwise" is `dayAwareFormat` of `core/time/house-date-time.ts`
    since this task (`cycleTimeFormat` of the appliances points at it).
- **The waste collections** (HAS-627, epic HAS-622; `database-service` >= 0.31.0): the strip of the shell, the page
  `/waste` ("Waste" / "Śmieci", every member's, after the requests; photo `waste`, tones `32-255`) and the tile
  `tile-waste` of the overview are **one resource of the application** (`WasteStore`, the pattern of `ApplianceStore`):
  the days of the year before, this one and the next (`GET /household/waste/collections?from=&to=`, every minute; the
  first days of January have a last collection to show) and the recipients of the reminders (every 5 minutes). What to keep:
  - **The strip** (`notice--waste` of `core/layout/notices.ts`) is for a member **on the list of the recipients alone** -
    nobody while the list is not known - and only from **12:00 of the day before until 07:00 of the collection day**
    (`inPutOutWindow`, `STRIP_FROM` / `STRIP_UNTIL`), until somebody confirmed. A Saturday advance reminder of a Monday is
    two days before, so never inside (owner, 2026-12-22: only the day before). Closed, it is gone for the visit for that
    date. **It must not be taken for the strip of an appliance** (owner): a bin bag drawn here (`BinBag` - Material Symbols
    has none), the inverse surface and an outlined button - the one strip dark on a light page.
  - **"Waste put out" and "Undo" ask nothing** and are never optimistic: the write, the days read again, only that answer
    moves the screen; one at a time (`changing`). The undo is on the page alone, until 07:00 of the collection day. The
    first confirmation stays (the service), so a second press is no error.
  - **A failed confirmation keeps the strip, with its words, also when the read after it failed** - a strip that went then
    would read as carried out; any other failed read hides it. **A failure is forgotten for good by a read that finds the
    day as asked** (`isAsAsked` in `waste-api.ts`): hidden by the state alone, it came back once somebody undid the
    confirmation (both found in review).
  - **Missing is never none**: a mark left out is "not confirmed", fractions left out are "not known", an answer that is no
    list "could not be read", an empty list a schedule nobody has written yet. Every time and "today" is the clock of the
    house, compared as text.
  - **`WASTE_FRACTIONS` is a copy of `WasteFraction` of `smart-home-sdk`** 1.32.0 (its spec pins it); another value is
    printed as it came. The colours are those of the leaflet (`$waste-fractions` in `_seasons.scss`, in
    `check:contrast`), on the disc of an icon beside the word, never the only sign; grey for a day gone by.
  - The page: the days to come with the days left, the past ones **of this year** in grey with who confirmed and when or
    "not confirmed"; five each, five more with "Show more". The codes `NOT_FOUND_WASTE_COLLECTION` and
    `NOT_FOUND_HOUSEHOLD_MEMBER` are `WASTE_ERROR_TEXTS`. Against an older service the page and the tile show the 404.
  - **The administration** (HAS-628; owner on the preview, 2026-12-23): on the same page, rendered for the role `admin` alone -
    "Add a collection" in the header, a pencil and a bin at each day **to come** (a collection gone by is history), the card
    "Who gets the reminders" under the two lists, and the call of the recipients in the strip of sources. It is for single
    corrections: the year is imported from the leaflet, **dated days only, never a rule of recurrence** (owner).
    - **A day** (`WasteDayDialog`): a new one picks its date on the calendar, from today to the end of next year (the days
      the page reads); a date already in the schedule is refused here - a `PUT` would replace it unseen; the date of a stored
      day is not changed. A fraction this version does not know stays on offer, so an edit never drops it. "Add" is offered
      only over a schedule that was read.
    - **The recipients** (`WasteRecipientsDialog`) are named members, never a role: a checklist of the active members, sent
      whole; nobody ticked is allowed and said. The service refuses a member switched off, also one already on the list:
      the window names who leaves the list with a save. No save while the members are not known - it would empty the list.
    - **One write of the schedule at a time**, a correction and a confirmation alike (`editing`, `changing` of
      `WasteCollectionsControl`). A window closes on a change carried out, or without an answer once the read-back shows it;
      a failure stays in it with what was chosen. A form nothing was changed in makes no call - **but after a failed save
      the next one is always sent** (`attemptFailed`, found in review: the read-back can have failed too). A removal asks
      first; its failure is told at its day, `NOT_FOUND_WASTE_COLLECTION` counts as removed.
    - The codes `INVALID_WASTE_SCHEDULE` and `INVALID_WASTE_RECIPIENTS` are in `WASTE_ERROR_TEXTS` too.
  - **The segregation sheet** (HAS-628, `/waste/segregation`, a sub-page for every member, "What goes where" of the page
    header; no menu entry): a card per bag of the leaflet in its order and colour (`SEGREGATION_RULES`), texts alone, no call.
    The rules are the texts themselves (`waste.guide.<bag>.in` / `out` / `remember`): a card lists the keys of `en.ts` in their order.
    **Only what the leaflet says**, in our own words - a rule is added from a leaflet, never from memory. **The address of the
    collection point, the sector and the streets stay out**: the repository is public. Paper, metals and glass are one
    fraction of the schedule (`selective`), so `paper` and `glass` are colours of the sheet only. Since HAS-640 the note about
    every collection (a complaint within 3 days, `waste.guide.complaint`) is a line of its own above the cards, and what the
    composting relief means stands on the card of bio (owner on the preview, 2026-12-23).
  - The mock (`waste.fixtures.ts`): a schedule around today, the next collection in five days (so no page carries the strip
    unasked), the recipients Aurelia and Borys; `localStorage['mock-waste']` = the days left as a number | `confirmed` |
    `empty`; `mock-waste-recipients` = `none` | `switched-off` (Emil on the list); `mock-waste-refuses` = `true` refuses every
    correction. Corrections last until a reload. A test of the strip sets the clock too (`page.clock.setFixedTime`);
    `resetWaste()`. **A `mock-…` key can come in the address** (`/waste?mock-waste=empty`, an empty value removes it; every
    mock, the mock build only), so a preview of a state is a link.
- **The appliances page** (HAS-283, `features/appliances/`; route `/appliances`, after the lights in the menu,
  domain colour `appliance`). **Every member's since HAS-438** (owner 2026-11-13): `AppliancesPage` shows everybody
  the appliances with "Emptied" and "Mine this month", and creates `Appliances` - what tunes the thresholds - for
  the administrator alone, so a resident never reads the device registry nor the cycles (`appliances-page.spec`).
  What to keep of the administrator's part:
  - **Three calls, told once** in `SourcesStrip`: the appliances (the `ApplianceStore` of the whole
    application), their settings (`DeviceRegistryApi.watchKind('appliance')`, read only - written through the
    API, never by the devices form, so `appliance` is in `SmartDevice` but not in `KNOWN_FIELDS`) and **the
    cycles of 30 days of every appliance as one resource** (`ApplianceApi.watchRunsOf`, a `queryResource` of
    the ids and the range, the calls one after the other; a failed call is the `error` of its appliance, told
    on its card, and the house line then says it is not the whole house). The counters of the house and of
    each appliance and the lists read that one answer.
  - **The list of the cycles of an appliance shows the newest five of 30 days** (owner 2026-11-13: a longer list
    tells nothing more), the rest counted under it ("and n earlier of the last 30 days"); no switch of its period.
    The strip of the calls stands first on the page - `Appliances` takes the cards of every member under it
    (`<ng-content>`). The charts of the draw keep their height while another period loads
    (`--app-frame-body-min-height` 303 / 243 px).
  - **The counters** (`appliance-history.ts`, pure, pinned by its spec): the cycles of 24 hours, 7 and 30 days
    **by their start**, with the ranges of `historyRange`; the energy is the sum of the finished cycles with an
    `energyWh` - **one without it is named ("Energy not known"), never added as 0 Wh**, one still running is
    counted and adds nothing; a period without a single finished cycle of known energy shows "–".
  - **The draw of a plug is a chart card of each appliance** (`AppliancePower`, `watchSampleHistory` - its own
    call, freshness and failure on the card): the last 24 or **48 hours** (`HistoryPreset` `twoDays`, offered
    only where a page names it - `HistoryFrame.presets`; the samples endpoint takes at most two days), the
    period shared by every chart of the page; the two thresholds of the settings as dashed lines; a gap of
    three missed reads (90 s) breaks the line. `shownHistory` takes the period as a function too, read
    lazily, because the card gets it as an input.
  - The mock registry holds the three appliances (ids 61-63, the ids of the mock of appliance-service): the
    devices page counts them (30 devices with the two inverters of HAS-341, the water valve of HAS-313, the air conditioner of HAS-392, the air quality sensor of HAS-426 and the intercom and the gate of HAS-445 - 32 since, the smoke detector of HAS-458 - 33). The mock answers 30 days of cycles in a rhythm per appliance (one of
    the dishwasher without its energy) and a power curve every 30 s with a washing pause and the turns of a
    dryer after its end.
  - The photo `appliances` (a laundry room with the washing machine, the dryer, a smart plug and a dishwasher,
    from ChatGPT) has its tones narrowed to `35-235`.
- **The weather is one resource for the whole application** (HAS-240, `CurrentWeatherStore` in
  `data-access/weather/`, polling `GET /weather/current` every minute, stale after two missed
  calls): the strip of the panel (`core/layout/weather-strip.ts`) is on every page, for everybody
  and the picker too, and the weather tile of the overview reads the same resource - two pollers
  asked twice a minute and could tell two answers side by side (found in review). Both read the
  answer with `toWeatherReading` (`weather-reading.ts`): **a metric the answer leaves out is not
  drawn** - the service leaves out what the station was never heard of, so `{}` is "no reading
  yet", never zeros. The rain is not read from it (HAS-634, below). The age is the newest
  `measuredAt` of what is shown; the service's `stale` (30 min) marks a row, or the whole line
  when every metric is. **The strip is no card, and a failed call keeps the last reading**
  (owner, 2026-10-16, over the task's "collapse"): the age gets the warning and the reason is the
  `matTooltip` of the strip, which then takes the focus and a tap. Only a strip with nothing to
  show - no answer yet, or `{}` - collapses to a `cloud_off` button whose tooltip tells why. A
  click calls `show()`, not `toggle()`, or on a desktop it closes what the hover opened. Below 480 px the
  brand keeps only the house, so the bar of a phone holds the weather. The tile leads to the
  weather page; the domain colour is `weather`. `SHELL_READS`
  (`src/testing/overview-reads.ts`) lets a test that renders the shell pass the read of the strip.
- **The rain is a resource of its own** (HAS-634, epic HAS-630; `RainStore` in `data-access/weather/`, `GET
  /weather/rain` every minute, `weather-service` >= 0.10.0 behind the gateway >= 0.16.0): the icon of the strip, the
  row of the overview tile and the card of the weather page read it. What to keep:
  - **`raining` of `/weather/current` and `sensorWet` are a wet sensor, never rain**; `precipitation` there is a running
    total. `WeatherReading` has neither on purpose.
  - **Unknown is never "no rain"** (`toRainReading`): the service leaves `raining` out while it does not know, the rate
    and the intensity while the gauge is silent. The tile says "Not known", the card "Whether it rains is not known",
    the strip shows no rain icon. `RainStore.now` forgets an answer older than `RAIN_KNOWN_FOR_MS` (two missed calls)
    for the strip and the tile, which do not show the freshness of this call; the card keeps it, with its freshness.
  - **The failure is told on the card of the weather page alone** - the 404 of an older service leaves the rest working;
    the tile says "Not known".
  - The intensity is the word of the service (`rainIntensityText`): `none` in an open episode is "a pause"; a word this
    version does not know is printed as it came. The thresholds stay in the service.
  - Mock: `localStorage['mock-rain']` = `raining` | `heavy` | `violent` | `pause` | `new-word` | `silent` | `unknown` |
    `old` (the 404); over since yesterday by default.
- **The weather page** (HAS-241, `features/weather/`, the administrator's) is cards of the weather
  now and nine charts of its history (PM1, PM2.5 and PM10 since HAS-431). What to keep:
  - **The cards read the resource of the strip** (`CurrentWeatherStore`) and each tells its
    freshness and failure - the owner's rule of the two hot-water cards. A card's age is
    `ReadingAge` over `newestOf` its metrics; a row the service calls stale is tagged through
    `outOfDate()` unless the whole card is. **The station card reads its own call**
    (`watchStatus`) and the battery of the weather beside it, so the failure of the weather call
    is told there too, apart (found in review).
  - **The charts share one period** (`historyPeriod()` of the page, bound to every frame): the
    page is one look at the weather. A chart is a spec (`WEATHER_CHARTS`) turned into resources
    by `weatherChart()` - one `watchHistory(metric, range)` per line; it waits until every line
    has its answer, tells the first failure, is as fresh as the oldest answer there is, and **its
    axis spans the ranges of all its lines** (when the hour turns one line may be an hour ahead -
    found in review).
  - **What a line draws of a bucket**: the average; the gust its maximum; **the rain is what the gauge rose by,
    in mm** (`rainPerBucket`: the highest total less the highest of the bucket before, or `max - min` after a gap and
    where the bucket starts below the one before - a reset), **a bar per hour on 24 hours and per day on 7 and 30 days**
    (`rainPerBar`, owner 2026-12-24: a bar per bucket of 5 minutes was a fence of tenths). `barMs` of a `ChartLine`
    draws such a bar in the middle of its stretch, and the tooltip names the whole stretch. An hour without a bucket
    has no bar. The gauge does not measure snow - the note under the chart says so.
  - **The daylight is on a logarithmic axis** (`logarithmic` of `HistoryChart`): the chart lifts
    0 lx to 1 for drawing only - the line, the tooltip and the numbers keep the measured value.
    `bounds` keeps an axis inside what a value can be (wind from 0, humidity 0-100 %); `bars` of a
    `ChartLine` draws bars, on an axis from 0.
  - **The rows are always full** (owner, 2026-10-16, the overview): container queries give the
    cards 7 / 4 / 2 / 1 columns (HAS-431, below) and the charts 3 / 2 / 1 - never a row of four with two under it.
  - The photo `weather` (a garden with the station, from ChatGPT since HAS-266) has its tones narrowed to `35-230`.
- **The air quality** (HAS-431, epic HAS-423; the BleBox airSensor of the garden read by `weather-service` >= 0.5.0,
  its history >= 0.6.0, the silence and the smog of `/status` >= 0.7.0). What to keep:
  - **The scale is one module, `data-access/weather/air-quality.ts`**: the six levels of the air quality index of GIOS,
    the thresholds of PM10 (20 / 50 / 80 / 110 / 150) and PM2.5 (13 / 35 / 55 / 75 / 110) - a threshold belongs to
    the level below it, the numbers notification-service words the smog by (HAS-430) -, the six words and the colour
    of a level, `--app-air-1` ... `-6` of `_seasons.scss` (`$air-levels`). The card, the strip and the tile read it,
    so they never word one reading differently. **The level of the whole is the sensor's** (`airQualityLevel`, read only
    as a whole number 1 - 6); the level of PM2.5 and PM10 alone is computed. **The colour is never the only sign**: the
    word is written beside the dot (`AirLevelDot`, `shared/air-quality/`, aria-hidden), in the strip the tooltip and
    the name of the dot carry it.
  - **The weather page** has seven cards: the air quality card (`card-air`) reads the weather call and **the status
    for the smog**, its failure told on the card apart (the station card does the same for the battery); the station
    card names the sensor - whether it answers, its silence - only while the status has `airSensor`. **The rows stay
    full**: the page is 1800 px wide at most (the width of the water page - the owner on the PR); seven cards in one
    row from 1600 px of the page, rows of four from 900 px and of two from 500 px with the air quality card two places
    wide (it stands before the light and the station so that the rows close), one column below. **A chart per fraction**
    (the owner on the PR: not PM2.5 and PM10 on one chart): `pm1`, `pm25`, `pm10` - nine charts, three rows of three,
    in rows of two the last a row of its own. **The thresholds of PM2.5 (35, 75) and PM10 (50, 110) are dashed lines of
    the colour of the level they open** (HAS-441, owner 2026-11-15: the moderate one yellow - `--app-chart-6`, the
    level 3 of the scale -, the bad one red - `--app-chart-7`, the level 5; the fifth colour before) and **the line of
    the fraction takes their colour above them** (`levels` of a `ChartLine`: a `visualMap` of pieces by value,
    `VisualMapPiecewiseComponent` in `echarts-kit`; below the first threshold the colour of the season - the owner
    kept it over green) (`thresholds` of `WeatherChartSpec`), drawn once the readings of the period reach half
    of a threshold - drawn always, 110 stretched the axis of a clean week; they are in no number under the chart. PM1
    has no threshold in the index.
    **A chart card keeps its height while another period loads** (the owner on the PR - every card shrank to its
    progress bar): `--app-frame-body-min-height` of `weather-chart-card.scss`, 336 px (276 px below 640 px) - the chart, its
    numbers and a note of two lines; a taller chart or a longer note changes that number. A browser test samples the
    heights through the switch.
  - **The strip** draws the dot after the humidity, a `role="button"` with the level and PM10 as its name and tooltip
    (a tap, Enter or Space, its event stopped so the tooltip of a failed strip does not open with it); **no dot for a
    stale level** - the age of the strip is the station's. **The overview tile** has the row "Air quality" - the word and the colour of the level, no values (the owner on the PR);
    **the age and the silence of the tile stay the station's** (`weatherMetrics`): a fresh air sensor never hides a
    silent station (found in review), the air row is tagged out of date by itself.
  - The mock (`weather.fixtures.ts`): a moderate evening (level 3, PM2.5 42, PM10 58); `localStorage['mock-smog']` =
    `on` gives level 6 and an open smog episode of 75 minutes. The history mock has the four metrics, PM10 above 50
    in the evening.
- **The energy page** (HAS-341, `features/energy/`, the administrator's; route `/energy` after the weather in the
  menu - on a phone the rooms move behind "More" -, domain colour `energy`, the indigo of a spark; photo `energy` - a technical room with the inverters, the battery,
  the distribution cabinet and the panels behind the window, from ChatGPT, tones `0-240`): the
  answers of `energy-service` (`EnergyApi` in `data-access/energy/`). What to keep:
  - **A card per call, the rule of the weather page**: every card is a `DomainTile` with the freshness and the
    failure of its call; the SOLAX and the SOFAR come from `/inverters` and have a card each. The codes of the
    service (`NOT_FOUND_INVERTER`, `REGISTRY_UNAVAILABLE`, `INVALID_RANGE`, `UNKNOWN_METRIC`) are worded in
    `energy-errors.ts` (its test lists them), passed as `describeWith` of `DomainTile` and `HistoryFrame`.
  - **The sign convention of the house**: the grid positive while the house takes, the battery while it charges,
    PV never negative; within 20 W of nothing a line is idle (`directionOf`, the dead band of the service). **The
    diagram (`EnergyFlow`) is an isometric scene of our own drawing since HAS-438** (owner 2026-11-13, after the
    energy flow of SolaxCloud - its idea, never its pictures; `energy-flow-scene.ts`, pure geometry in a `viewBox`
    of 600 x 380): the house in the middle, the panels up on the left, the battery up on the right - its cabinet
    filled by the SOC -, two pylons down on the left, each on a tile, in the colours of the theme. A light runs along a
    line the way the energy flows (`stroke-dashoffset` on a `pathLength` of 100), faster with more power
    (`durationOf`: 3 s down to 0.9 s from about 5 kW); an idle line stands still, a power not known is dashed; with
    reduced motion the light stands in the middle. Its glow is a wide faint copy of the light under it - **no SVG filter
    referenced by `url(#id)`**: WebKit resolves it against the `<base href>` of the page. The words of each line are a visually hidden `img` (`.arrow--*`),
    the names and powers HTML over the scene in per cent (`LABELS`); on a phone the split by inverter is left out.
    **The sources are a strip at the top of the page** (`EnergySourcesStrip`, `card-sources`, HAS-504 - owner 2026-11-24:
    the look of the strip of the air conditioning page, as wide as the rows under it, a gap of the page between): the grid
    (its state and since when one under another, no icon) and every source (answers / silent / not known, the age of its
    reading), the freshness of the one call the last cell of the row at its right, its failure under the strip only when
    there is one. **Beside the flow** a column of two cards ending with it: "Next planned outage" (`card-next-outage`,
    the soonest outage of `GET /energy/outages/planned` not over yet, placed by its start - one without a start is
    never the next; no commands - the page polls the outages once and hands the resource to `EnergyControl`, whose
    card of the planned outages reads the same answer) and the open alarms
    (`card-alerts-now`, the template of the alarms card further down, which takes the rest of the height). A power is written by
    `PowerValue`: W below a kilowatt, kW from one on, its size only, "not known" for none.
    **The battery of the diagram says how full it is** (HAS-417, owner 2026-11-11): `/energy/flows` has no SOC, so
    the page hands in the SOC of `/energy/battery` - the call of the battery card, no request of its own - "Charge not
    known" while that call has not told it, and its failure told in the flow card too (`tileFailures`).
  - **Copied facts**: `PHASE_CURRENT_WARN_AMPERES` (22 A, `phase-current-warn`), `BILLING_YEAR_STARTS` (9,
    `settlement.period-start`), the words of `RunMode`, `BatteryDirection`, `GridDirection` and the kinds of
    `source_alert` (`energy-views.ts`) - a value this version does not know is printed as it came.
  - **A grid not known is never lost** (`gridStateOf`); the overview tile shows the lost grid in red only. The
    **grid frequency** (HAS-504, `gridFrequencyOf`, `energy-service` >= 0.19.0 / HAS-503): `grid.frequency` and
    `grid.frequencyOff` of `/status` - **off only when the service says so** (the band 49.8 - 50.2 Hz is the service's,
    not copied); then the row "Frequency" of the meter card tinted (`row--off`, the status failure told there too, in
    `tileFailures`), a note on the charge card with **"Charge from the grid" disabled** (`frequencyOff` input of
    `EnergyControl`, passed only while the status call has not failed - owner 2026-11-24: a button that cannot start
    anything is not offered; the cancel of a charge going on stays), the frequency in Hz beside its alarm in the open alarms
    (the alarm has no detail of its own) and the blinking light of the overview tile. The alert kind `frequency` is worded
    in `ALERT_KINDS`. The mock:
    `localStorage['mock-generator']` = `on` - 51.02 Hz and the frequency episode among the alarms; otherwise 50.01 Hz. The
    tile is three calls (flows, battery, status) like the heating tile, the flows its own, the other two told in
    `tileFailures`.
  - **The charts of the grid** (HAS-507, `energy-service` >= 0.20.0 / HAS-506): `ENERGY_CHARTS` is the power and the
    battery, then the voltage and the current of the three phases of the meter (`grid-voltage-a|b|c`,
    `grid-current-a|b|c`, Phase A / B / C in the colours 1, 2, 5) and the grid frequency (`grid-frequency`, the phase
    furthest from 50 Hz) - **the power and the battery in a row, the three of the grid in the next** (owner 2026-11-24: six
    columns from 1180 px of the page, a card of the pair three, a card of the three two; between 900 and 1180 px the
    frequency across the row under the other two). The frequency draws the band as two red dashed lines
    (`thresholds` of `EnergyChartSpec`, drawn always while a line has a reading - never a band alone), `GRID_FREQUENCY_BAND`
    **a copy** of `energy.frequency.low` / `high` (49.8 / 50.2 Hz) of energy-service: change both together. The
    currents and the frequency are stored since 2026-11-24 18:10 - a period before that has no readings. The mock
    (`energyBucket` of `history.fixtures.ts`): the phases share the load of the grid 35 / 45 / 20 %, the frequency 50 Hz
    with a breath of hundredths, 51.0 Hz for the last ten hours under `mock-generator`.
  - **The days are bars by category** (`BarsChart` of `shared/history-chart/`, the counterpart of `HistoryChart`
    through the same `ChartEngine`): the closed days up to yesterday, the yield of each inverter apart (the
    service leaves `production` out when one of them is not known - the days before the SOFAR was read), a value
    not known no bar, the sums under
    the chart count only the known days and say how many. **The settlement is kWh, never money** (the owner
    settles by "opusty"); a month without a closed day has no figures; "in the grid now" is `stored` of the
    last month with a day (`storedNow`).
  - The mock house is a bright afternoon (`energy.fixtures.ts`): phase B overloaded, one SOFAR fault, the SolaX
    cloud silent; the mock registry holds the two inverters (ids 64, 65), the water valve (66, HAS-313), the air conditioner of sanctum (67, HAS-392), the air quality sensor of the garden (68, HAS-426), the intercom and the gate (69, 70, HAS-445) - the devices page counts 30.
  - **The outages of the grid** (`card-outages`): the newest five of the year, five more with every "Show more"
    (`OUTAGES_SHOWN`, owner 2026-11-24 - a card of dozens of entries says nothing more), back to five when the year moves
    on a day; the count and the button on one line at the right, the gap of the entries above them.
  - **The charge of the battery** (HAS-342, `EnergyControl` in `energy-control.ts`, its own four cards in the section
    under the flow): the charge, the automation, the planned outages and the charges of 30 days. **These are writes to
    the real inverter** (`POST` / `DELETE /energy/battery/charge`): **the start asks first** (owner, 2026-11-11, HAS-417 -
    HAS-342 sent it at once) and so does the cancel of a charge the automation started (it also skips the outage) - both
    `ConfirmDialog` over the page (testId `charge-question`, "Do not charge" / "Keep charging" focused), closed with no
    answer once a charge goes on (a start) or is over (a cancel); the cancel of a charge of the dashboard is sent at
    once. The commands stand in the bottom right corner of the card, as the valve's: the tile is `domain-tile--column`
    (an opt-in of `DomainTile`: its content a column that fills the card), the form fills what is left of it and the
    line of the planned start stands above the commands. The end of a charge
    is a time of day (`untilOf`: today while ahead, tomorrow otherwise). **Copied facts** (`energy-charge.ts`): the target
    10 - 100, the power 1 - 8 kW, the margin 0 - 720 min of `ChargeRules` / `AutomationRules` of energy-service; the
    automation applies to a planned outage of the street only (owner, 2026-11-03). The settings follow the stored answer
    until edited; "Save" is off until then - "Undo changes" and "Save" in the bottom right corner of the card (the card
    `domain-tile--column`, HAS-504, owner 2026-11-24), the main one last. A planned outage of the street has "Do not charge
    before it" / "Charge before it again" on the right of its row (the skip of the automatic charge for that one outage). The mock (`charge.fixtures.ts`) charges until stopped, refuses as the service
    does; `resetCharge()`.
  - **The battery reserve** (HAS-496, `EnergyReserveCard` in `energy-reserve-card.ts`, `GET` / `PUT /energy/battery/reserve`
    of energy-service >= 0.18.0, the Back Up work mode since 0.21.0): a card of the control section beside the charge. What
    to keep:
    - **One call for the page**: `Energy` polls the reserve and the charge (every 10 s) and hands them to `EnergyControl`
      (inputs `reserve`, `charge`) - the reserve card, the battery chart (a dashed "Reserve" line at the level while it
      holds - `energyChart` takes extra thresholds as a signal, `heldLevel`) and the card of the mode of the inverter read
      the same answers. A charge reads the reserve back too (its end writes it again).
    - **A copy of `ReserveRules`** (`energy-reserve.ts`, pinned by its spec): the level 10 - 100 by 5, `until` only for a
      reserve switched on, after now and at most 7 days ahead - on the wall clock of the house (`houseNow`), the times
      compared as text. A rule changed there is changed here.
    - **Switching on or raising the level asks first** (`needsQuestion`, `ConfirmDialog` testId `reserve-question`, "Do not
      change" focused - it charges from the grid at up to 5 kW); lowering it, another end or switching it off are sent at
      once. `ConfirmData.params` carries the level into the question since this task.
    - The form follows what the service stored until edited (a stored `until` shows as "Until a time" with its date);
      "Send" writes the whole body, then the reserve is read at once and 2.5 s later - only that answer moves the card. A
      write without an answer may have been made.
    - **The SolaX cloud never takes the floor** (`minSoc` - Self Use kept 10, Back Up 30 for a sent 80, 2026-11-24): while
      the reserve is on, the card says Min SoC is set in SolaxCloud by hand. A word of `writeState` this version does not
      know is printed as it came.
    - **What the inverter really has** (HAS-519, energy-service >= 0.23.0 - `inverter` of the reserve and of `/status`, read
      from the dongle, left out while not read or older than 15 min): while the reserve holds, the card shows its Min SoC,
      Charge Battery To and the time of the read. **`floorBelowLevel` true is a warning with both numbers** ("The inverter
      holds only 75 %, the reserve is 80 %", `floorBelow`) and the reminder to set Min SoC by hand, in place of the plain
      note; it goes once the read says the floor is at the level, and lights the signal of the energy tile of the overview
      (after the lost grid and the frequency). A floor not known is never below.
    - **The mode of the inverter** (owner 2026-11-25, `card-work-mode` between the next planned outage and the open alarms
      beside the flow; `shownModeOf`, HAS-519): **what the SOLAX runs, read from its dongle** - `self use`, `back up` (with
      its Min SoC, Charge Battery To as a row), `feed-in priority`, `other`, a word this version does not know printed as
      it came - with the time of the read; the settings of the reserve first, those of `/status` while it has none. A
      charge from the grid going on is told beside it (on the overview tile in its place). **Only while the inverter is
      not read** the mode the service wrote (`workModeOf`: a charge, else the reserve in Back Up, else Self Use; not known
      while the reserve is not), labelled "set by the service" (`data-real="false"`, "set:" on the tile). The run mode
      the SOLAX reads stays a row. The energy tile of the overview has the same mode as its row "Inverter" (the reserve,
      the charge and `/status` once a minute).
    - **The charge card shows the charges of the service only** (HAS-519): "No charge from the grid commanded by the
      service"; while the reserve holds, the battery charges and the grid meter imports - none of them stale - it adds
      that the inverter tops the battery up to the reserve by itself (`toppingUpTo`, input `toppingUp` of `EnergyControl`).
    - **A charge has three sources** (`RUN_SOURCES` in `energy-charge.ts`): `dashboard`, `automation` (before a planned
      outage) and since HAS-607 `reserve` - a charge from the grid energy-service >= 0.33.0 started by itself when the
      battery fell below the reserve (HAS-586, which removed the all-day charge window). Worded in the accusative of
      "started by": "the battery reserve" / "rezerwę baterii" (owner, the preview 2026-12-08). A source this version does
      not know is printed as it came (`wordOf`); the mock has one reserve run among the charges of 30 days.
    - **The control section** (owner 2026-11-29, HAS-527 - the twelve columns of 2026-11-25 left empty space): three rows
      of two cards sharing the width equally from 900 px of the page - the charge and the reserve, the automation (its
      three fields narrow, side by side) and the planned outages, the load shedding and the charges of 30 days; one column
      below.
    - The mock (`charge.fixtures.ts`): off at 80 %, never written; a write stored whole and answered `sent`, refused with
      `INVALID_RESERVE` as the service refuses. The mock SOLAX (HAS-519): Self Use, Back Up with the reserve, its Min SoC
      starting at 75 % and pulled down by a write, never up - so a reserve of 80 % is held only down to 75 %.
      `localStorage['mock-inverter']` = `floor` starts with that reserve on (a page loaded anew too), `unread` - the dongle
      not read, no `inverter` anywhere.
  - **The load shedding during an outage** (HAS-527, epic HAS-520; `energy-service` >= 0.25.0 for its state and switch,
    >= 0.26.0 for its plugs): the service cuts the plugs of its list while the house runs on the battery and gives them back
    10 minutes after the grid returns. What to keep:
    - **Read once by `energy-shedding.ts`** (pinned by its spec): `sheddingOf` - active only when `active === true`, off
      only when `=== false`, **not known otherwise, never off**; `plugsOf` - the plugs of `GET /energy/shedding` in the
      order of the service, their `state` (`none`, `off before`, `waiting`, `cutting`, `cut`, `by hand`) and `rule`
      (`at once`, `when idle`) as keys - **a copy of the words of energy-service**, a word this version does not know
      printed as it came -, `reachable` `false` only when the service says so; `undefined` while the answer holds no list.
    - **Where it is told**: a red banner under the sources strip while it lasts (since when, cut and waiting, until the
      grid is back or the time the plugs come back), the card `EnergySheddingCard` (every plug while it lasts - name and
      rule, state, power of a working one, "no answer", since -, after it only those still held, otherwise the list in one
      sentence) and on the overview tile a row "Load shedding" with the blinking light **after the lost grid** (it outlasts
      the outage by the 10 minutes). The page polls `/energy/shedding` every 15 s and hands it to the card; the banner and
      the tile read `shedding` of `/status`.
    - **The switch "Cut the plugs in an outage" is in the card, not in the automation form**: `loadShedding` of
      `GET /energy/automation`, written alone by `PUT /energy/automation/shedding {enabled}` (`PUT /automation` keeps its
      four settings and leaves the switch as stored - the mock does the same). **Turning it off while it lasts asks first**
      (`ConfirmDialog`, testId `shedding-question`, "Keep it on" focused - the plugs come back with the house still on the
      battery), closed for good once it is over or the switch off; the rest is sent at once. No flip of its own
      (`disableToggleValue`), the shedding and the automation read back at once and 2.5 s later. Not offered while the
      answer leaves `loadShedding` out.
    - The mock (`shedding.fixtures.ts`): off by default (the nine plugs untouched, the switch on);
      `localStorage['mock-shedding']` = `on` - the grid lost 23 minutes ago, four plugs cut, two machines working, the
      Thermomix not answering; `ending` - the grid back, the plugs given back in 6 minutes. Turning the switch off ends a
      mock load shedding at once.
  - **The production forecast** (HAS-373, `EnergyForecastCard` in `energy-forecast.ts`, `GET /energy/forecast` of
    energy-service >= 0.16.0, every 5 min; its read is in `isOverviewRead` for the tile): **the categories and the bands
    are the service's** - nothing here compares a coverage with a number; the four words are `energy-forecast-views.ts`
    (a category this version does not know is printed as it came, no word is "not judged"). The sentence is
    `outlookOf` - its kinds put into words by the template, the weekday a key of its own per day ("w sobotę": Intl
    gives the nominative) - and is "not judged yet" while no day has a category (no closed day with a house load).
    **The columns are HTML, not a chart**: the closed days of `past` first (the forecast at the ratio in use beside
    what was produced), then the seven days - the SOLAX and the SOFAR stacked, the days from the fourth on paler
    (`PALE_FROM_DAY`) - every bar a share of the largest amount of the card, the house load included, so its dashed
    line (drawn in every column) stands where its number is. A day without its kWh has no bar and says "not known".
    The 48 hours are a `HistoryChart` of two lines. `stale` of the answer is said in words. The overview tile has
    one line for tomorrow (`tomorrowOf`), the call a fourth failure in its `tileFailures`.
  - **The meter of Tauron** (HAS-417, `energy-service` >= 0.17.0 / HAS-340 - the eLicznik portal of the operator, the
    settlement truth): the card `EnergyOperator` (`energy-operator.ts`, after the days) reads `GET /energy/days` - its own
    call of the same range rules as the days card, since 0.17.0 the answer holds `elicznikImport` / `elicznikExport`
    beside the 3EM - and shows every day the newest first with the difference in % (the 3EM the base, `apartOf` of
    `energy-operator-views.ts`, pinned by its spec); **a day the portal has not served yet is "not yet", never 0** - the
    portal serves a day the morning after it, so yesterday always stands so in the morning. A day with values of the
    operator opens `ElicznikDayDialog` (`GET /energy/elicznik?from=day&to=day`, its own call, freshness and failure in the
    window): the hours as bars, labelled by their start, **the two 02:00 of the night the clocks go back apart** ("02:00 (1)"
    the repeated one, `operatorHours`), 23 hours the night they go forward, the registers of the meter at the end of the day
    when both are known. The settlement card shows the months of the operator (`elicznik*` of `/energy/months`) in **the
    same table** as the house's - a month on one line, the house's estimate on the left, the meter of Tauron after a line on
    the right, each group named over it, "no readings" for a month the portal served no day of (owner, 2026-11-11: two
    tables side by side put September beside November) - with "in the grid by Tauron" beside the house's figure;
    nothing of it while no month has such a day. The settlement spans the row under the days and the meter (it was half a
    row with an empty half). The fetch by hand (`POST /energy/elicznik/fetch`) is not offered here - Bruno's. The mock
    (`energyElicznik`, `operatorOf` of `energy.fixtures.ts`): every day but yesterday served, the import 0.8 % above the
    3EM, the export 2 % below, the last Sunday of October with its 25 hours, every fifth day without its registers.
  - **The registry knows the kind `inverter`** (`smart-home-sdk` 1.15.0): `bindingsOf('inverter')` is the
    `inverter` binding alone, of the vendor `other`; the form asks for the brand and the serial, offers the
    registration number of the dongle on a SOLAX only and the logger serial on a SOFAR only, the number of the
    other brand never sent; one inverter per serial (`bindingTaken`). `registry-values.spec` writes out the
    values of `DeviceKind` and `InverterBrand` of the SDK.
  - **The registry knows the kind `water valve`** (HAS-313, `smart-home-sdk` 1.16.0, `checkWaterValve` of
    `database-service` 0.21.0): `bindingsOf` gives it the Shelly binding alone; the form offers it the channel 0
    only (`channelNeeded`: no "None", an effect puts it on 0) and the generations from the second on
    (`generationsOf`, an effect moves it there) - so it never sends what the registry refuses. A valve the
    registry holds otherwise keeps its channel and generation on offer. The mock refuses the same.
  - **The registry knows the kind `air conditioner` and the vendor `gree`** (HAS-392, `smart-home-sdk` 1.18.0, the
    rule of `gree` in `DeviceRules` of `database-service` 0.23.0): `bindingsOf` gives it the `gree` binding alone and
    `vendorsOf('gree')` the vendor `gree` alone - both ways, as Eaton; a kind this version does not know is never
    offered the binding of an inverter or of a unit. The form asks for the address and the MAC (`greeMacProblem`:
    12 hex digits; `normaliseGreeMac` sends it lowercase without separators, the form the unit gives); one unit per
    MAC and one per address (`bindingTaken`). **The dashboard moves before the first unit is registered** (HAS-393):
    a version before it reads a stored unit with a binding it does not know.
  - **The registry knows the kind `air quality sensor` and the vendor `blebox`** (HAS-426, `smart-home-sdk` 1.20.0,
    the rule of `blebox` in `DeviceRules` of `database-service` 0.25.0): the rules of Gree a second time - `bindingsOf`
    gives it the `blebox` binding alone, `vendorsOf('blebox')` the vendor `blebox` alone, never offered to a kind this
    version does not know. The form asks for the address and the id of `GET /info` (`bleboxDeviceIdProblem`: 12 hex
    digits; `normaliseBleboxDeviceId` sends it lowercase without separators); one sensor per id and one per address
    (`bindingTaken`, `bleboxTaken`). The icon is `air`; the devices card counts it under "other". The mock registry
    holds the sensor of the garden (68).
  - **The registry knows the kinds `intercom` and `gate` and the vendor `hikvision`** (HAS-445, `smart-home-sdk` 1.22.0,
    `database-service` 0.26.0, epic HAS-442): the rules of BleBox a third time for the intercom - `bindingsOf` gives it
    the `hikvision` binding alone, `vendorsOf('hikvision')` the vendor `hikvision` alone; the form asks for the address
    and the serial number of `System/deviceInfo` (`hikvisionSerialProblem`: 9-64 letters, digits, `-`, `(`, `)`, starting
    with a letter or a digit; `normaliseHikvisionSerial` trims it); one station per serial number and one per address
    (`hikvisionTaken`). The gate is the Shelly 1 Gen1 of the gate, its one relay: the Shelly binding alone and **the
    channel 0 only** (`channelNeeded`, as the water valve - `checkGate` of the registry), any generation. The icons are
    `doorbell` and `fence`; the devices card counts both under "other". The mock registry holds both in the garden (69,
    70) - the devices page counts 32. **The dashboard moves before either device is registered**: a version before it
    reads a stored station with a binding it does not know, and a whole-device write would drop it.
  - **The registry knows the kinds `smoke detector`, `co detector`, `heat detector` and the vendor `xsense`** (HAS-458,
    `smart-home-sdk` 1.24.0, `database-service` 0.28.0, epic HAS-455): the rules of Hikvision a fourth time, for three
    kinds - `bindingsOf` gives each the `xsense` binding alone, `vendorsOf('xsense')` the vendor `xsense` alone. The form
    asks for the serial of the base station (`xsenseStationProblem`: `SBS50` and eight hex digits) and the id the base gives
    the detector (`xsenseDeviceIdProblem`: eight hex digits); `normaliseXsense` trims both and sends them in capitals, as
    the base writes them. **One detector per pair, not per id** (`xsenseTaken`, `devices_xsense_detector_uq`): two bases
    may give the same id. **`maxlength` is a validator of the reactive form too** - a value longer than the field makes the
    form invalid with no message, and the browser cuts a paste to it: the fields leave room for the spaces the form trims
    (20, 16). The icons are `detector_smoke`, `detector_co` and
    `local_fire_department`; the devices card counts them under "other". The mock registry holds a smoke detector of the
    kitchen (71) - the devices page counts 33. **The dashboard moves before the first detector is registered**: a version
    before it reads a stored detector with a binding it does not know.
- **A box on a page shows something the backend reports.** The schematic of the boiler room
  had a box for the hot-water tank and one for the heating circuits, each repeating the state of
  the pump next to it in other words; the owner had them removed (2026-10-08): "I see no reason
  for them". Do not draw an element to complete a picture - draw it when it has data of its own.
  **The power guard (HAS-561)** has data of its own (`powerGuard` of `boiler-service` >= 1.5.0): a box above the furnace,
  a dashed cable down to it (live only while the guard answers and feeds). Whether it answers is judged here, from the
  age of its last read - the service keeps the last read when a read fails - against `GUARD_SILENT_AFTER_MS` (5 min, the
  bound of the monitor of the service) - and never while the status itself is stale or failing (`status.stale()`): a read
  that ages because nothing reaches the page says nothing of the guard. Left out it is "not read yet", never off and never
  silent; half an answer (no relay, or no time of the read) shows what it gives and no remark. Silent or off, the box takes the colours of an error container (`device--alert`): the
  amber of a warning is the amber of the boiler room and did not stand out (seen in the preview). Read only - no control
  switches the guard. A cut of HAS-560 reads `output: false` for up to 15 s and is told by notifications only, not by
  the API, so nothing here counts the cuts. `localStorage['mock-boiler-guard']` = `off` | `silent` | `unread` switches
  the mock guard (on by default; `silent` read 12 min ago).
  **Whether the furnace burns (HAS-572)**: its relay only enables the furnace, which decides itself whether to fire, so
  "on" was read as "it heats". `furnace.burning` of `boiler-service` >= 1.8.0 (HAS-571) gives three states on the furnace
  box and the furnace line of the overview tile (owner, the preview): "Burning" / "Pali się" with the wash of the domain,
  "On, not burning" / "Włączony, nie pali" with the frame of the domain only (`device--enabled`; quiet on the tile), "Off".
  `furnacePhase` (`boiler-device.ts`) judges it: only with the relay on, only a boolean, and only while the read is no
  older than `FURNACE_READ_STALE_AFTER_MS` (5 min, the bound of the monitor of the service) by `lastMessageReply.timestamp`
  - the service keeps the last `burning` through a failed read. Otherwise the box keeps the words of before ("On"), never
  "not burning": a service older than 1.8.0, a furnace not read since a switch-on, a stale read. Pumps never carry it.
  `localStorage['mock-boiler-furnace']` = `idle` | `unknown` | `stale` | `off` switches the mock furnace (burning by
  default; `stale` read 9 min ago).
- **A card is as wide as its place allows, up to a cap** - never `width: fit-content`: sized by
  its content a card is a narrow strip while it holds only a progress bar or a failure, and
  narrower than its neighbours on a phone (the card of the boiler room was, in 0.8.0).
- **A view fills the screen it is on before it asks to be scrolled** (owner, 2026-10-08,
  HAS-203): the first presence page stacked its cards in a column of 636 px and had to be
  scrolled next to a screen that was 70 % empty. A page with lists lays its cards out by named
  grid areas per width of the window (`presence.scss`): one column on a phone, the lists side
  by side in a window, three columns on a wide screen with the small cards stacked in the
  first. Check a new view at 2560 x 1440 and at 1440 x 900 for both: empty halves, and a scroll
  bar that the empty half would have made unnecessary. It does not undo the rule below - a
  card that has one line to say is still not stretched.
- **Cards side by side end on one line where they are within a few lines of each other**
  (owner, 2026-10-10, HAS-201): the tiles of the overview are all of one height
  (`grid-auto-rows: 1fr` from 600 px, the card filling its place), and on the hot-water page
  the demand and the circulation are stacked next to the tank, the two sides stretched to one
  height. It bounds the rule below, it does not undo it: a card is still not stretched to a
  neighbour several times its size, and in the one column of a phone nothing is evened out.
- **The board of the overview stands in the middle, and so does a last row that is not full**
  (owner, 2026-10-16, HAS-240: "the empty part on the right makes no sense"). The columns are
  counted by container queries on the width of the page (`overview.scss`), every tile spans two
  tracks of a grid of twice the columns, and the first tile of the last row is moved half a tile
  in for every empty place (`:nth-child(<c>n + 1):nth-last-child(<r>)`) - for any number of
  tiles. **Each count of columns has a range with an upper bound**: without it the rule of three
  columns also moved the seventh tile of a page of four (found by the browser test).
- **The title of every view is in the top left corner** (owner, 2026-10-21, HAS-266): the cards
  of a page stand in its middle, the `.page-header` never does (the overview and the weather page
  had it inside their centred width), and a header with a button (blinds, household) keeps the
  title at the top (`align-items: flex-start`), not in the middle of the button's height.
- **A card is as big as what it says** (owner, 2026-10-08, HAS-195): never stretched to the
  height of its neighbour (`align-items: start` on a grid of cards) or across a wide screen and
  left mostly empty. Where a box has to be taller than its text - the furnace next to two
  pumps - the content sits in its middle. Look at the rendered page for empty halves before
  calling a view done; no check finds them.
- **A view is shown to the owner before it is called ready**: start a dev server and give a
  direct link per changed view, with how to reach its special states. A description and the
  screenshot artifact are not enough.

## Profiles

Household members without a login (HAS-193): a personal link `/u/<member>` opens a profile, the
browser remembers it, and the role decides what the interface offers. **It is navigation, not
access control** — the README says so plainly, and nothing here may be described as security.

- **Everything lives in `core/profile/`.** `ProfileStore` holds the active `Profile` (name,
  role, rooms) in `localStorage['smart-home.profile']` — with role and rooms, so the application
  starts as the same person without waiting for the backend, and keeps working while it is away.
  `refresh()` asks the registry (`GET /home/household/profiles`, `HouseholdApi.profiles()`)
  and reconciles: new role or rooms replace the remembered ones, a member who is not in the
  answer loses the profile, a failed call changes nothing. The answer holds the active members
  only - name, `role` (`admin` / `resident`) and `rooms`, left out when there are none - so
  "switched off" and "removed" are one case here. **`GET /home/household` is for the
  administration page alone** (`HouseholdApi.watchRegistry()`, HAS-204): the full registry
  carries phone numbers and device MAC addresses (HAS-211), so nothing a resident's browser
  opens, and nothing that runs at a start, may ask for it - a unit test that renders pages
  through the real routes (`profile-pages.spec`, `app.spec`) fails on the call, because it
  answers only the requests it names. It runs at every start (not awaited), in the picker and inside
  `open(member)`, which is what a personal link calls. **`open()` of the member already
  remembered answers at once** and asks the registry on the side (HAS-194): their own link is
  the address the installed application starts from, and waiting for the registry there was a
  10-second spinner at every start outside the house. A member switched off since then is
  therefore led to the picker when the registry answers, not to the "link opens nobody" message.
- **One rule, asked in three places**: `redirectFor(access, profile)` answers where somebody is
  sent instead of a page, or `undefined`. `profileGuard` (`canActivateChild` of the shell
  route) asks it on navigation; the shell asks it to list the navigation entries, and again in an
  effect whenever the profile changes — the registry answering with another role, another tab
  opening somebody else's link — so a page its viewer may no longer see is left. Do not add a
  second rule next to it.
- **A permission is what the registry grants one member beyond their role**
  (`Profile.permissions`, `MemberPermission` of `smart-home-sdk` 1.6.0, served by
  `database-service` from 0.11.0; an older registry sends none). Ask with
  `hasPermission(profile, '…')` and nowhere compare a name: who may do what lives in the
  registry, never in this repository. The field is absent from a profile nothing was granted
  to, a value this version does not know is carried along and opens nothing, and
  `sameProfile` compares the permissions - without that a grant or a withdrawal would never
  replace the profile an open browser remembers. A control behind a permission is rendered
  under `hasPermission` and polls nothing while it is not there.
- **A resident** reaches `/room` and the pages open to `anyone`; everything else, the picker
  included, redirects to `/room`. A role the application does not know reads as `resident`, the
  one that reaches the least. **The administrator** reaches everything; the name in the panel
  leads to the picker.
- **A member's name is text from outside**: printed as it is (interpolation), never a
  translation parameter, and the name in a link's address is never put on screen at all.
- **Phase 2** (a token in the link, validated by the gateway) changes `ProfileStore.open()`,
  `profileInterceptor` — today a pass-through, registered in `app.config.ts` — and
  `profileGuard`. Nothing outside `core/profile/` may depend on the profile being a name.
- **Tests**: Playwright starts every test as the administrator (`e2e/support.ts`);
  `test.use({ profile: 'resident' })` or `'none'` chooses otherwise, and `startAs(page, …)`
  does it for a page of another context. A unit test that renders the shell puts a profile into
  `localStorage['smart-home.profile']` first, or every address leads to the picker. The image
  test has no backend, so it starts with a remembered profile too.

## Installed application

On the household's iPhones the application is added to the home screen and runs in a window of
its own (HAS-194). Everything about that lives in `core/pwa/`, `core/api/connection-store.ts`,
`core/layout/notices.ts` and `features/install/`.

- **The manifest names no `start_url`, and must not get one.** The icon then opens the address it
  was added from, and that has to be the personal link: an installed application on iOS has its
  own storage, apart from Safari's, so on its first start it knows nobody. `scope` is `/` on
  purpose - its default is the folder of the start address, `/u/`, which the first page behind
  the link already leaves. `check:bundle` fails on either. The fallback the task names, should a
  real iPhone behave differently, is a manifest served per profile.
- **The personal link is the page the application is installed from.** In a tab of Safari on an
  iPhone (`offersHomeScreen`: `navigator.standalone` exists and is false, on a touch screen - a
  property only Apple's engine has, so nothing parses a user agent; every browser on an iPhone
  is built on it, hence the steps say "the browser", not Safari) `PersonalLink` opens the profile, **stays under
  its own address** and shows `InstallInstructions`. Anywhere else, and from the home screen, it
  goes on as before. A page that navigates away before the member taps Share would put the
  wrong address on the home screen - keep that in mind before adding a redirect there.
- **The service worker keeps the application and nothing else** (`ngsw-config.json`): the shell
  prefetched (scripts, styles, fonts, icons), the photos once seen. No data group, ever, and
  `/home` is out of the navigation fallback. Left in the path of an API call the worker would
  also answer a call that got no reply with **a 504 of its own making**, which reads as a failing
  service instead of a house out of reach - hence `ngsw-bypass`. It is registered in production
  builds only (`enabled: !isDevMode()`): the dev server and the mock build have none, so
  **anything about the worker is tested on the container image** (`e2e/image.spec.ts`:
  `workerKeepsTheApplication()` waits until it holds every file).
- **A new kind of file the application needs offline goes into `ngsw-config.json`** - the same
  moment it needs a prefix in nginx. A file missing there works online and is absent offline.
- **`ngsw-worker.js` and `ngsw.json` must stay `no-cache`** in nginx (they are unhashed and take
  the default): a browser that kept either would start the old version after every deploy.
- **The worker serves `index.html` from its cache with the headers it had when cached**, and
  replaces it only when the file changes. A change of `nginx/security-headers.conf` alone does
  not reach installed clients for the document - change the CSP together with something that
  changes `index.html`, or say so in the release.
- **Updates**: `AppUpdate` (`core/pwa/app-update.ts`) turns the worker's `VERSION_READY` into the
  "new version" strip and reloads on request. It asks the server on every return into view and
  hourly - the worker itself looks only when the page is loaded, which an installed application
  hardly ever is. `SwUpdate` is injected as optional, so a unit test needs no provider.
- **Web Push** (HAS-284, `core/push/`, the card `shared/push/device-notifications.ts` on the settings of every
  member - on My room too until HAS-438): what to keep:
  - **One door to the browser, `PUSH_PLATFORM`** (`push-platform.ts`): the real one is `SwPush`
    and `Notification`; the `mock` build puts `src/mocks/mock-push.ts` in its place through
    `mockApiProviders` of the mock door (`core/api/mock-api.ts`) - the dev server and the mock
    build register no worker, so `SwPush` takes nothing there. `localStorage['mock-push']` =
    `unsupported` | `iphone-tab` | `denied` chooses another browser. A unit test without a
    provider gets the real door with no `SwPush`: `unsupported`, no switch.
  - **iOS gives push to the home-screen application only**: in a tab of Safari the card leads to
    the personal link - **never "add this page"**: the icon opens the address it was added from,
    and that has to be the personal link (see above).
  - **The permission is asked inside the tap** (`enable()` calls `requestPermission()` before its
    first `await`): iOS refuses a question that is not part of a gesture.
  - **No optimistic state**: `on` only once `PUT /household/member/{name}/push-subscriptions`
    answered; the switch does not flip itself (`disableToggleValue`). Off ends the browser's
    subscription first (the device is silent whatever the registry says), then `DELETE`s it - a
    failed removal leaves a row the push service answers 410 for, and notification-service removes
    it by itself.
  - **Remembered per member, checked at every start** (`localStorage['smart-home.push.<member>']`):
    the subscription is the browser's, the member the profile's - the registry gives a shared
    browser to whoever switched on last (upsert by the endpoint). At the start, while switched on and
    the permission stands, the subscription is made anew when the browser lost it and stored again
    either way; a permission reset on the device forgets the switch. `Notices` starts the store with
    the appliance store, once a profile exists.
  - **The notification itself is shown by Angular's worker** from the payload of notification-service
    (`{"notification": {title, body, tag, data.onActionClick}}`, HAS-276) - no worker of our own;
    a tap opens `data.onActionClick.default.url`. A push while the application is open is shown by
    the system too (the worker always shows it) and also refreshes the appliance notice at once
    (`messages` → `refresh()`); the task's "instead of a system notification" would need a worker
    of our own, which was not worth it.
  - The texts are `push.*`; `PUSH_ERROR_TEXTS` words `MEMBER_SWITCHED_OFF` and
    `NOT_FOUND_HOUSEHOLD_MEMBER` (its test lists them).
- **The banner**: `ConnectionStore` - any answer, 4xx / 5xx included, means within reach;
  `invalid-response` proves nothing; a call without an answer (`network`) is only a **doubt**.
  Out of reach takes **two unanswered calls in a row, with nothing answered since the first was
  sent** (`ApiClient` passes the time each call was sent): judged call by call, one service that
  hangs behind a healthy gateway made the banner come and go with every poll (found in review -
  the same lesson as the device monitors of the backend). At the first doubt `Notices` asks the
  registry at once, so the second call follows immediately. The last successful call is kept in
  `localStorage['smart-home.last-contact']` (written once a minute at most). The banner goes with
  the next answer, and `Notices` asks the registry every 30 s while it is up, because a page
  without polling asks nothing by itself.
- **A page shown on the strength of what the browser remembers follows the registry afterwards**:
  `PersonalLink` has an effect for it - `unavailable` opens the link by itself once the registry
  answers, `install` turns into `unknown` when the remembered member is gone. The banner's
  probe and the start both ask the registry behind the open page.
- **Known limit**: the worker hands `index.html` to navigations only for addresses without a dot
  (`!/**/*.*`, Angular's default, and a negative pattern cannot be overridden per path). A
  member whose name contains a dot could not start the installed application offline.
- **The notices are `role`-less strips in an `aria-live` region**, outside `<main>`, and the
  region stays rendered while empty (zero padding, not `display: none`) - one that appears
  together with its first words is often not read out. Many browser
  tests ask for *the* `alert` on a page: a second element with that role breaks them all. A page
  with its own "Try again" now shares the name with the banner's button - scope it
  (`page.getByRole('main')`).
- **Icons**: `node scripts/make-icons.mjs` renders all of them from `public/icon.svg`. The
  iPhone's and the maskable one are rendered without the rounded corners - a home screen cuts
  the shape itself and paints transparency black.
- **Tests**: `onAnIPhone(page, …)` (`e2e/support.ts`) defines `navigator.standalone` and a touch
  screen; a unit test does the same on `navigator` and deletes both afterwards.
- **Not decided here, judged on the real phone**: the status bar of the installed application is
  the system's default (no `apple-mobile-web-app-status-bar-style`; the translucent variant
  draws white text over a pale page).

## Theme

The components are Angular Material; the look is "Zorza" (aurora), and the colours follow the
season. Both are nothing but values of CSS variables, in two files:

- **`src/theme/_zorza.scss` — the look.** The type scale (Plus Jakarta Sans, heavy tight
  headings, two steps smaller than Material's **and on a 14 px root** (`styles.scss`) since
  HAS-209 — the owner asked for each reduction after seeing the previous one on the live page,
  on a 2560 px monitor and on an emulated phone; body text is 10.5 px, which the owner judges on
  the real iPhone after the deploy), one radius per role (12 px cards, 10 px controls, pill
  buttons), soft wide shadows
  and the details of single components (glass cards, the tinted navigation entry, the segmented
  control), given as values of `--mat-sys-*` and of component variables through Material's
  `*-overrides` mixins. **Restyle a component there, through its variables** — a selector
  reaching into Material's DOM is the last resort (three exist, in `components`: the blur of a
  card, the gradient of a filled button, and the corners of the list of a select) and breaks on an upgrade. Material's own component
  styles are appended **after** this stylesheet, so a rule of equal specificity on one of its
  classes silently loses (`.mat-mdc-card { border }` did) — prefer the variable, or an appearance
  that has one: every card is `appearance="outlined"`, because only the outlined card has an edge
  to colour. When a Material element has to be laid out by a class of ours (centred, sized),
  **wrap it in a plain element and style the wrapper** (the `domain-badge` around its
  `<mat-icon>`); a selector carrying Material's own class (`.mat-icon.message-page__icon`) is
  the fallback for a property of the Material element itself, such as the size of an icon. A
  Material component used for the first time gets its overrides there, in the same task.
  `--mat-sys-corner-full` is deliberately left alone: it keeps round things round.
- **`src/theme/_seasons.scss` — the colours.** A neutral set (the deep page and its pale
  counterpart, the glass as it reads over the page, text, outline, error), per season a primary
  and a secondary colour, each with a light-scheme and a dark-scheme shade — spring green, summer
  gold, autumn rust, winter blue, four hues told apart at a glance in either scheme — and the
  **domains**: `--app-domain-heating` / `-water` / `-boiler` / `-household` / `-devices` / `-weather` / `-blinds` / `-light` / `-appliance` / `-energy` / `-aircon` (the sky of cool air, HAS-394) / `-gate` (HAS-454) / `-safety` (the red of a fire engine, HAS-469) / `-waste` (the brown of cardboard, HAS-627) with
  `--app-on-domain`, the same in every season. Everything else (containers, "on" colours) is
  derived there. `mat.theme()` is called **without colours** — no palette of Material's is in
  the build. Every colour is written as `light-dark(<light>, <dark>)`, so one declaration serves
  both schemes. The dark scheme is the one the look was designed in; the light scheme keeps its
  structure on a pale page.
- **The glass.** `--mat-sys-surface*` are opaque — what Material components and the contrast
  check work with — and stand for a sheet of glass as it reads over the plain page; the
  translucent colour a card is actually painted with is `--app-glass` (`--app-glass-panel` for
  the navigation, `--app-glass-edge` for the line along an edge), blurred by `--app-glass-blur`.
  The glow behind everything is `--app-glow`, radial gradients of the season's two colours,
  painted by the shell on a layer **fixed to the screen and `100lvh` tall** — not on the frame,
  which follows the dynamic viewport of a phone: painted there, the gradients (sized in `vh`,
  placed in % of the height) resized and moved every time the toolbar of iOS Safari slid in or
  out (0.4.0). The photo of the view (see "Backgrounds") lies one layer below it, of the same
  shape for the same reason, and halves the glow.
- **A domain card** (a tile about heating, hot water, the boiler room or the household) carries
  `card--domain` plus a class of its own setting `--app-domain` (`.tile--heating
  { --app-domain: var(--app-domain-heating) }`): the colour runs along its top edge and tints it;
  its avatar is a `domain-badge` — a `<div mat-card-avatar>` *wrapping* the `<mat-icon>`, never
  the icon itself (Material's `.mat-icon { display }` beat the badge's `display: flex` in 0.4.0
  and the icon sat in the corner). Both blocks live in `src/styles.scss`. The domain colour
  is for the card and its badge, never for text — text on glass stays `on-surface` /
  `on-surface-variant`. **A status in the season's colour is `on-primary-container`, an error
  is `on-error-container`** (on an `error-container` strip where it is a sentence), and a text
  button's label is `on-primary-container` through the button overrides: the plain `primary`
  and `error` do not reach 4.5:1 on glass over a photo, and the check only knows the container
  shades as text on glass — a component that paints `primary` or `error` text on a card
  (Material's `mat-error`, say) gets an override to the container shade when it is first used.
- **Two attributes of `<html>`** select what is painted, both set by `ThemeStore`
  (`core/theme/`): `data-season` (always) and `data-color-scheme` (only while the system setting
  is overridden). The season comes from the browser clock (`seasonOf`: 21 Mar / 22 Jun / 23 Sep
  / 22 Dec), re-read at midnight and whenever the tab becomes visible. The override — season
  and scheme, on the Settings page — is for preview and lives in `localStorage['smart-home.theme']`.
- **Application variables** next to Material's: `--app-bar` / `--app-on-bar` (the colour of the
  page, which the status bar of a phone continues — there is no app bar any more) and
  `--app-chart-1` … `-5` (chart series, derived from the season: **a chart takes its colours
  from these, in order**), and `-6` / `-7`, the yellow and the red of the levels 3 and 5 of the air (HAS-441: the
  thresholds of PM2.5 and PM10 and their line above them). `--app-bar-light` / `--app-bar-dark` exist as plain values because
  `ThemeStore` copies the one in use into `<meta name="theme-color">`, which understands neither
  `var()` nor `light-dark()`.
- **Selected means tinted primary**: Material paints selected things (the open navigation entry,
  a pressed toggle) with the "secondary container"; here that pair is derived from the primary.
  The season's secondary colour is the accent the glow and the filled button's gradient run to
  (`--mat-sys-secondary`, `--mat-sys-tertiary`), never a default for text.
- **The shell is one panel**, laid out by CSS: a column on the left from 840 px (brand,
  navigation list, language), a bar across the top below that (brand and language, the
  navigation then being the bottom bar). One DOM for both, so nothing is rendered twice.
- **Contrast is checked, not assumed**: `npm run check:contrast` reads the colours back from the
  production stylesheet and fails below WCAG AA (4.5:1 text, 3:1 control outlines) in any of the
  eight variants. A new combination of foreground and background — text on a surface level not
  listed yet — is added to `PAIRS` in `scripts/check-contrast.mjs`. Text in the primary colour
  on a *tinted* background does not pass in every season: use the `on-…-container` colour there.
- **A browser tab that is hidden makes no calls** (`pollingResource`), and a tab opened by a
  tool in the background is hidden from its first moment: the page then shows its progress bars
  for good. Verifying against the cluster is done with a browser that shows the page - the
  Playwright script pattern of HAS-195 (seed the profile, open the page, print what it shows
  next to what the API answers), not a background tab.
- **Tests**: Playwright pins the date with `page.clock` (a test that depends on the season must
  not depend on the day it runs) and starts in a variant with `startWithTheme(page, …)`. In a
  unit test `ThemeStore` works without styles and without `matchMedia`; stub the latter to test
  the system scheme.

## Backgrounds

Each view can have a real photo of its place behind the glass (HAS-209): the Overview a house
with its garden, later a kitchen, a garage, the boiler room. The photo is the mood of the view;
the text never depends on it.

- **A route names its photo** in `data.background` (`app.routes.ts`), by a name from
  `BACKGROUNDS` (`core/background/backgrounds.ts`); a route without one shows the plain glow.
  Since HAS-266 every view of the menu has one but About (the rooms view and the settings, a
  home-office corner where the house is set up, got photos of their own then).
  `ViewBackground` (`core/layout/`) in the shell reads the name after every navigation and
  renders the `<img>` with both sizes (`srcset`, `sizes="100vw"`) on a layer fixed to the screen
  under the glow — `z-index: -2` in the shell's stacking context, `100lvh` tall for the same
  reason as the glow. A new photo is transparent until its file has arrived (the `load` event —
  a fade keyed to insertion ends before a slow link has delivered the picture), then fades in
  over the old one, which goes when that fade ends; a photo no longer wanted fades out. The glow
  dims to half in step with it (`:has(.view-background__photo--shown)`). With
  `prefers-reduced-motion` there is no fade. `check:contrast` also verifies that every name in
  `BACKGROUNDS` has its two files and its sidecar, and every sidecar a name.
- **The haze** (`view-background.scss`) lays the page colour over the photo — `--app-haze-top`
  / `-bottom` / `-tint` in `_seasons.scss`: 45 → 60 % in the light scheme, 66 → 82 % plus a 10 %
  tint of the primary in the dark one, and the glow is painted at half strength over a photo;
  the glass of the cards is 70 % white / 42 % navy with an 8 px blur, the panel 92 % / 55 % —
  the owner wanted the photo clearly visible and the cards see-through (2026-10-07), and these
  are the thinnest values at which every text pair holds 4.5:1 (the blur is free: the check
  assumes an unblurred patch).
  Those numbers are **what `check:contrast` assumes** (`HAZE_TOP`, `HAZE_TINT`,
  `GLOW_OVER_PHOTO`): it lays the darkest and the lightest patch of every photo under the haze,
  the glow, the glass and the panel, and checks the text on the glass and the panel. **The only
  text on the bare photo is the title of the page** (`.page-header h1`, `on-background`), and it
  lies at the top — so the sidecar also holds the extremes of the **top 25 % of the frame**
  (`top`), which is what the title is checked over; the light haze is 45 % rather than thinner
  because of exactly that pair (dark title over the dusk sky). A view that puts text anywhere
  else than in a card or the title gives it glass, or the check is blind to it; a title lower
  than the top band of the photo is not covered either. The owner chose the thin haze and the
  bare title over the lead sentences and the glass behind the title (2026-10-07), both of which
  were tried and found to waste the room.
- **A photo has to read as its place at a glance.** The first bathroom of HAS-195 - an empty
  tiled room with a shower - was turned down: name in the prompt the things that make the place
  (a washbasin, a mirror, a towel radiator with a towel).
- **The things of the place are spread over the whole picture** (owner, 2026-10-08, HAS-203):
  not half of it a wall, a floor or empty space. Say it in the prompt in so many words - list
  the things "from the left edge to the right" and name what must not be there ("no large
  empty wall, floor or ceiling"). The earlier prompts asked for "free wall area for the cards",
  which is the opposite.
- **A photo has to carry the title in both schemes.** The title lies on the top band of the
  picture, dark in the light scheme and light in the dark one, so that band has to be neither
  nearly black nor nearly white. Both photos of HAS-195 failed there (a boiler room is dark, a
  bathroom has a black window frame next to a strip of light). The third argument of
  `make-background.mjs`, `<black>-<white>`, narrows the tones of the photo; narrow them by the
  least that makes `check:contrast` pass and record the range next to the prompt. Ask for
  "even, mid-toned light at the top of the frame" in the prompt and it may not be needed.
- **`confirm-generation` of the Superdesign CLI can time out while the generation succeeds.** It
  is idempotent: look with `get-generation <id> --wait`, never quote again.
- **Adding a photo**: Claude writes the prompt and **the owner generates the source in ChatGPT**
  (owner, 2026-10-21: its pictures look better than Superdesign's; it gives about 1672 × 941, so
  the 2560 variant is upscaled - hidden by the haze and the glass) and puts the file where Claude
  can read it; Superdesign (`npx --yes @superdesign/cli@latest generate-image`, a quote the owner
  confirms) only when the owner asks for it. **Every prompt ends with the size** (owner,
  2026-10-21): "Output: exactly 2560 × 1440 pixels, landscape 16:9." Then run
  `node scripts/make-background.mjs <source> <name> [<black>-<white>]` — it writes `public/backgrounds/<name>-2560.webp`
  (at most 400 kB), `-1280.webp` and `<name>.json` (the two patches) — add the name to
  `BACKGROUNDS`, name it in the route, and record the prompt and the model in
  `public/backgrounds/README.md`. The files are not hashed, so nginx serves them `no-cache`: a
  regenerated photo under the same name reaches every browser after a revalidation. The sidecar
  and the README stay out of the build (`ignore` of the assets entry in `angular.json`; the
  image test checks it). The two scripts (`make-background.mjs`, `make-icons.mjs`) are run on a
  developer machine only; `sharp`, their one dependency, is a devDependency that CI installs
  and never runs.
- **The switch**: `BackgroundStore` (`core/background/`) — photos on by default, off on the
  Settings page for a device that is slow to blur them, kept in
  `localStorage['smart-home.background']` only while off, synced between tabs like the theme.

## Languages

English is the default — on a first visit always, whatever the language of the browser — and
Polish can be chosen from the toolbar. The choice changes the open page without a reload and is
kept in the browser **per household member**: `localStorage['smart-home.language.<member>']`
for the active profile, `localStorage['smart-home.language']` while there is none — which is
also what a member who never chose falls back to. `LanguageStore` knows the member only as
`LANGUAGE_OWNER`, a signal that `app.config.ts` binds to the profile, so the i18n has no
dependency on the profiles (or on HTTP) and a unit test gets one language for the browser.

- **No literal text in a template or in code that ends up on screen.** Every text is a key in
  `src/app/i18n/en.ts` — the source of the keys — and `pl.ts`, grouped by the feature that owns
  it. The only exceptions: the product name (`APP_NAME`) and the names of the languages, which
  are shown in their own words.
- **In a template**: wrap it in `<ng-container *transloco="let t">` and write `t('about.title')`,
  `t('overview.heating.switchedOn', { time: … })`; attributes too (`[attr.aria-label]="t(…)"`).
  Not the `transloco` pipe — one directive per template re-renders it on a language change.
- **In code**: return the key, not the words — `MessageKey` for a label or a route title,
  `DisplayText` for a sentence, shown with the `displayText` pipe
  (`{{ describeApiError(error) | displayText }}`). Code that needs the words themselves (the tab
  title, the Material labels) reads `LanguageStore.language()` in an `effect` and calls
  `TranslocoService.translate` — the signal changes only after the texts are in memory.
- **Words from outside are never a translation parameter.** Transloco searches the text it has
  just substituted for more placeholders: a backend message containing `{{ foo }}` loses it, and
  one containing `{{ message }}` — its own parameter name — never returns, freezing the tab.
  Text the application did not write (a backend message, later a device or member name inside a
  sentence) is a `DisplayText` of the `literal` kind, printed as it is. Parameters are numbers
  and text of our own making only (a formatted date, a translated word).
- **Adding a text**: add the key to `en.ts`; the build then fails until `pl.ts` has it too
  (`pl` is typed with the keys of `en`). `translations.spec.ts` additionally checks that both
  have the same placeholders and that nothing is left untranslated or empty. Keys in TypeScript
  are checked by the compiler (`MessageKey`); keys in templates are plain strings, so
  `npm run check:i18n` reads every template and fails on a key that does not exist — a typo
  would otherwise show only in the one view that has it.
- **Dates and numbers follow the language, through three pipes** — never Angular's `date`,
  `number` or `percent`, which are tied to a fixed `LOCALE_ID`:
  `houseDateTime` (a backend `LocalDateTime`, shown as house wall-clock time), `localDateTime`
  (a real instant, shown in the browser zone) and `localNumber`. They are impure on purpose (the
  language is not an argument) and cheap all the same: each remembers its last result
  (`memoLast`), and formatters are cached in `core/i18n/intl-formats.ts`, which is also what any
  other code uses instead of `new Intl.…`. English formats as `en-GB` — 24-hour clock, day
  before month.
- **Units**: write the symbol next to the number (`°C`, `%`), the same in both languages. Do not
  use the `unit` style of `Intl.NumberFormat` — in Polish it prints degrees Celsius as `st. C`.
- **What the backend says stays in English**: a 4xx message is shown as sent (the backend speaks
  English only, by the org rule). Where a refusal has a `code`, map the code to a translated
  text of our own instead.
- **A control is named by what is written on it.** An `aria-label` replaces the visible text in
  the accessible name; where a button shows text (the `EN` of the language button) add the rest
  as `.visually-hidden` text inside it instead, with `&ngsp;` so the words do not run together.
- **Angular Material's own labels** are translated by an `…Intl` class that follows the language
  (`followLanguage`): the calendar in `core/i18n/calendar.ts`, which also gives it the locale,
  the paginator in `core/i18n/material-intl.ts`. **They are provided by the component that has
  the control** - `providers: [provideCalendar()]` in its decorator - **never by the
  configuration of the application**: a Material package named there is in the graph of the
  first page, and the moment any view uses a part of it (the paginator alone names the form
  field, the select and the forms) the bundler moves that part into the first download. The
  calendar in the configuration cost 258 kB of the initial bundle (HAS-203). A Material control
  with built-in texts used for the first time gets its `…Intl` class and its `provide…()` the
  same way. After adding a Material module, **read the "Initial total" of `npm run build`**: the
  budget is a warning that nothing fails on.
- **A date field is chosen in the calendar, never typed** (`readonly` inputs, the field opens
  the calendar): the native date adapter reads typed digits with `Date.parse` - month first, in
  every language - so `05/10/2026` typed into an en-GB field is the tenth of May.
- **Several pieces of text side by side** (a date, a length of time, a share in one row) need
  white space between them, which Angular strips from a template: `&ngsp;` between two, or
  `preserveWhitespaces: true` on a component whose rows are made of them (`Presence`). Stripped,
  a screen reader and the clipboard get "Thu 8 Oct15 h 10 min" - and so does a unit test, which
  is how it shows.
- **Tests**: `provideI18nTesting()` in the providers of any unit test that renders a template —
  it is the real i18n, so the test reads what a user reads — and `await useLanguage('pl')` to
  switch (`src/testing/i18n.ts`). In Playwright: `startIn(page, 'pl')` (`e2e/support.ts`).
  Verify a new view in both languages; Polish texts are longer and break layouts first.
- **A third language**: an entry in `LANGUAGES` and a case in the loader
  (`core/i18n/languages.ts`), plus its file. English is in the main bundle; every other language
  is a chunk downloaded when chosen.

## Mock API

`npm run start:mock` builds the `mock` configuration, whose only difference is a file
replacement: `core/api/mock-api.ts` (no interceptors) becomes `src/mocks/mock-api.ts`. That is
the one door through which mock code enters a bundle; `npm run check:bundle` fails if it shows
up in a production build.

- Every endpoint the application calls gets a handler in `src/mocks/handlers.ts` and a fixture
  typed with the data-access model — a new call without one answers 404, like the gateway.
- Fixtures mirror real gateway answers in shape and use **invented names and values only**:
  this repository is public, the household is not.
- Scenarios: `localStorage['mock-scenario']` = `offline` | `server-error` | `no-readings` |
  `writes-fail`. `no-readings` is no failure: the services answer as just after a start (an
  empty 200, devices nothing is noted about, no sensor) - a handler gets it as its second
  argument (`fresh`). `writes-fail` answers every read as usual and every other call with a
  500: the way to look at a switch the house did not carry out.
- **The mock household lives by the clock**: the presence fixtures are a small simulation - a
  routine per member, a history that begins twelve days before the call and ends at a last
  check a moment ago, one member never seen. A browser test of it pins the clock
  (`page.clock.setFixedTime`), or its expectations depend on the weekday it runs on.
- A handler's `path` may be a pattern, for a path with a name in it; what its groups caught is
  the third argument of `reply`.
- **The mock house can be switched**: `POST /home/heating` changes what the next reads answer,
  in the memory of the page - a reload is the house as it started. A fixture that a write
  changes is a function over that state (`heatingStatus()`), with a reset for the unit tests.
- **The mock household can be changed too** (`household.fixtures.ts`): every write of the
  administration page changes what the registry and the profiles answer next, and it refuses
  what `database-service` refuses, with the same status and `code`. A unit test that changed
  it calls `resetHousehold()`.
- **And so can the mock blinds and their schedules** (`blinds.fixtures.ts`, `schedules.fixtures.ts`):
  a command, a room command, a pause and the switch of a schedule change what the next read
  answers; what the engine makes of a schedule today is a fixed picture (one ran this morning,
  one waits for the weather, one is switched off). The calendar (`calendar.fixtures.ts`) has the
  weekends and the holidays of a fixed date - no Easter. A browser test of the holidays pins the
  clock. `resetBlinds()` / `resetSchedules()` for a unit test that changed them.
- **And so can the mock lights** (`lights.fixtures.ts`, HAS-292): the three lights of the mock
  registry - the office relay off, the living room dimmer on and held by hand, the bedroom strip
  not heard of; a command with `source=dashboard` switches it and holds it for 30 minutes, and
  `NOT_FOUND_LIGHT` / `UNSUPPORTED_CAPABILITY` are refused as `light-service` refuses them.
  Since HAS-266 the mock service also knows lights the mock registry does not (ids from 40: an Eaton
  desk lamp, an rgbw strip with white and one without - the profile rgb -, a hall light the rules
  lit, an unreachable kitchen light that refuses with `DEVICE_FAILED`), the occupancy of each room,
  the rules of three rooms (the living room's switched off by the resident), the runs of the office
  and the hall, and the empty house; the colour and the room command are refused as the service
  refuses them. `no-readings` answers every light without a state, every room unknown, no rule.
  Since HAS-267 the rules can be written and removed (`replaceRule`, `removeRule`), refused with
  `INVALID_RULE` by `room-rule-rules.ts` against the mock registry, and a hall down on an Eaton PIR
  only (light 46) gets none; every rule at the start is one its room can have (a test writes each
  back). `resetLights()` for a unit test that changed them.
- **And so can the push subscriptions** (`push.fixtures.ts`, HAS-284): `push-config` answers a
  made-up key (`{}` in `no-readings`), a `PUT` is an upsert by the endpoint and refuses a member
  switched off with `MEMBER_SWITCHED_OFF`, a `DELETE` answers 204; `resetPush()` for a unit test.
  The browser side is `mock-push.ts` (above, Web Push).
- **And so can the mock appliances** (`appliances.fixtures.ts`, HAS-282): the washing machine runs,
  the dryer has finished and waits, the dishwasher is idle; an acknowledgement empties the dryer
  (204) and is refused with `409 NOTHING_TO_ACKNOWLEDGE` for one that does not wait, `writes-fail`
  answers it with a 500. Runs and samples are fixed pictures. `resetAppliances()` for a unit test
  that changed them.
- **The mock camera relay** (`mock-camera.ts`, HAS-611): see "The cameras" above - `mock-camera` switches its modes.
- **And so can the mock sauna** (`sauna.fixtures.ts`, HAS-599): see "The Sauna page" above - `mock-sauna` switches
  the scenarios; the end by hand is kept by the page until a reload.
- **And so can the mock fire detectors** (`safety.fixtures.ts`, HAS-469): see "The safety page" above - `mock-fire`
  and `mock-safety-base` switch the special states; `resetSafety()` for a unit test that changed them.
- **And so can the mock device registry** (`devices.fixtures.ts`): invented devices - fourteen of
  every kind with ids 1-14, and since HAS-267 the lights and sensors the mock rules are judged by
  (ids 40-54, the same ids as the mock lights; an added device still gets id 15) -
  addresses of the documentation range, made-up ids - whose writes change what the registry
  answers next and are refused as `database-service` refuses them (`INVALID_DEVICE` in the
  words of `DeviceRules`, `DEVICE_CONFLICT`, `NOT_FOUND_DEVICE`). `resetDevices()` for a unit
  test that changed it.
- A fixture with a time in it that the page shows as an *age* is a function of "now"
  (`boilerStatus()`, built with `houseTime()` of `src/mocks/house-time.ts`): a fixed time reads
  as a service that stopped reporting. Make it a little older than a round age (3 min 5 s, not
  3 min) - the page counts from a clock that ticks every few seconds, and a test that expects
  "3 min ago" would now and then read "2 min ago".
- Playwright runs against the mock API, so a browser test can never switch a real device.
  **Never point a test at the cluster for anything that writes** (the heating switch, the
  household registry); reading is fine.

## Backend integration

- All HTTP goes through `api-gateway-service`, base path `/home`.
- Dev server proxies `/home` → `http://localhost:6200` (see `proxy.conf.json`); adjust
  target locally, never commit private hosts/IPs — this repo is public. The address the
  application is served at is private infrastructure too: it belongs in `deployment-tools`,
  not here.
- Error bodies follow `cholewa-commons` (`errors[].message`, optional `code`); a routing 404
  of the gateway has a message and no code.

## Delivery

- `Dockerfile`: stage 1 builds with Node, stage 2 is `nginx-unprivileged` on port 8080 with
  `nginx/default.conf`. The build stamps the release tag and commit into
  `core/build-info/build-info.ts` (`scripts/stamp-build-info.mjs`) — shown on the About page,
  the first thing to check after a deploy.
- `nginx/security-headers.conf` holds the Content-Security-Policy (`'self'` only; inline styles
  allowed because Angular needs them, inline scripts not). Consequences: no inline `<script>`,
  no external font / image / script, and `inlineCritical` stays off in `angular.json` (it adds
  an inline event handler). A new kind of resource means a CSP change, tested by `e2e/image.spec.ts`.
- nginx's `add_header` in a `location` drops the inherited ones — every location serving the
  application includes the snippet.
- CI builds the image, starts it read-only and runs `e2e/image.spec.ts` against it in a real
  browser: the only test of nginx (CSP, SPA fallback, caching, `/healthz`) and of the service
  worker (starting offline, taking an update). Locally:
  `IMAGE_URL=http://localhost:8080 npm run e2e`.
- **Playwright empties its output folder at the start of every run**, and CI runs it twice. So
  the two kinds of run write side by side (`test-results` / `playwright-report` for the mock
  API, `test-results-image` / `playwright-report-image` for the image), and the screenshots go
  to `screenshots/`, which no run empties by itself (`e2e/global-setup.ts` clears it before the
  run that takes them; the image run adds one picture of its own, so it runs second, as in CI).
  A screenshot is always written through `screenshotPath()`
  (`e2e/support.ts`), never to a path of its own. CI uploads them as the artifact
  `screenshots` and fails when there are none - **that artifact is what a PR links to**; check
  that it holds pictures before writing that it does.
- nginx marks as immutable only what the build names with a hash (`main-`, `chunk-`, `styles-`,
  `polyfills-`, `scripts-`, `worker-` in the root, and all of `/media/`). A new kind of hashed
  output needs its prefix added there, or it is served with `no-cache` (slow, never wrong).
- Release → `release.yml` pushes `magikabdul/web-application:<tag>`; the manifest
  (`workshop/web-application.yaml`) is in `deployment-tools`. **Every task ends with a release
  and a deploy**, like the services.

## Commands

- `npm start` — dev server against a gateway (API proxy); `npm run start:mock` — against the mock API
- `npm run lint` — ESLint (sources, templates, e2e)
- `npm test` — unit tests (Vitest; single run when non-interactive)
- `npm run check:i18n` — every translation key used in a template exists
- `npm run build` + `npm run check:bundle` — production build and its guard
- `npm run check:contrast` — WCAG AA contrast of the theme, read from the production build
- `npm run e2e` — Playwright, desktop and phone projects; screenshots in `screenshots/`

## Workflow (strict)

1. Never commit to `main`. Every change goes on a **`feature/HAS-<n>`** branch, where
   `<n>` is the Jira task number (HAS project) — this is an org-wide rule. If no Jira
   task covers the change, have one created first (`jira-backlog`) or ask the user.
2. Definition of done for any change: lint, translation-key check, unit tests, production build, bundle check,
   contrast check and the Playwright suite pass; `/code-review` of the own diff (and `/security-review` before a
   release), outcome recorded on the PR; visual verification in a browser for UI changes —
   desktop and phone width, light and dark — with screenshots attached to the PR.
3. Open a PR to `main` with a plain-language description of what changed and why —
   **the user personally reviews and merges every PR**, so explain frontend-specific
   decisions in terms a backend developer can judge. Never merge, never offer to.
4. After the merge: release per the `release` skill, deploy, verify the rollout and the
   version on the About page.
5. CI (`.github/workflows/CI.yml`) runs all of the above on feature-branch pushes and `main`,
   mirroring the org convention; `sonar.yml` analyses PRs and `main`.
6. When unsure about a requirement, ask the owner — never guess.
