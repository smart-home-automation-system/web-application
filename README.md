# web-application

---

[![CI](https://github.com/smart-home-automation-system/web-application/actions/workflows/CI.yml/badge.svg)](https://github.com/smart-home-automation-system/web-application/actions/workflows/CI.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=smart-home-automation-system_web-application&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=smart-home-automation-system_web-application)
[![Vulnerabilities](https://sonarcloud.io/api/project_badges/measure?project=smart-home-automation-system_web-application&metric=vulnerabilities)](https://sonarcloud.io/summary/new_code?id=smart-home-automation-system_web-application)

![GitHub Release Date - Published_At](https://img.shields.io/github/release-date/smart-home-automation-system/web-application?style=plastic)
![GitHub Release](https://img.shields.io/github/v/release/smart-home-automation-system/web-application?style=plastic)

---

![GitHub top language](https://img.shields.io/github/languages/top/smart-home-automation-system/web-application?style=plastic)
![Angular](https://img.shields.io/badge/Angular-22-red?style=plastic)
![Node](https://img.shields.io/badge/node-24-green?style=plastic)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=smart-home-automation-system_web-application&metric=coverage)](https://sonarcloud.io/summary/new_code?id=smart-home-automation-system_web-application)
[![Lines of Code](https://sonarcloud.io/api/project_badges/measure?project=smart-home-automation-system_web-application&metric=ncloc)](https://sonarcloud.io/summary/new_code?id=smart-home-automation-system_web-application)

![GitHub issues](https://img.shields.io/github/issues/smart-home-automation-system/web-application?style=plastic)
![GitHub pull requests](https://img.shields.io/github/issues-pr-raw/smart-home-automation-system/web-application?style=plastic)

![GitHub last commit](https://img.shields.io/github/last-commit/smart-home-automation-system/web-application?style=plastic)
![GitHub commit activity](https://img.shields.io/github/commit-activity/m/smart-home-automation-system/web-application?style=plastic)

---

# Description

The dashboard of the Smart Home Automation System: one web application for the desktop, where
the whole house is managed, and for the phones of the household, where each member sees their
own room. It is an Angular single-page application that talks only to `api-gateway-service`;
it holds no data and no logic of its own beyond presentation.

It has the **application shell** - the layout and navigation, the foundation every dashboard is
built on (API client, polling, error handling, house time, two languages, the profiles of the
household), the mock API for development, and the delivery pipeline - the overview and the
dashboards:

- **Overview**: the house at a glance, the landing page of the administrator - a tile per
  dashboard. **Heating** (HAS-266): whether the system is on and since when, how many rooms there
  are and how many are being heated, the coldest and the warmest room with the age of each reading,
  and a **red blinking light** by its title while a temperature sensor is silent; the switch itself
  is on the heating page only. Then the hot water, the water of the house (HAS-322: the valve of the
  garage open or closed, its flow and the litres used today, and since HAS-402 the salt of the softener and the days
  it lasts), the boiler room, who is at home - with a warning
  when the detection has not checked for more than five minutes - the weather (temperature, dew
  point, wind and gusts, rain, daylight, and since HAS-431 the air quality in a word and its colour, no values), the blinds (HAS-254: how many are open, closed, moving
  and not known, read once a minute) and the lights (HAS-268: how many are on, off and not known,
  the rooms with a light on, and whether the house is empty and acted on) and the appliances
  (HAS-282: which of the washing machine, the dryer and the dishwasher runs and which waits to be
  emptied - nothing to press there) and the energy (HAS-341: the panels, the house and the grid now, the
  state of charge of the battery, a lost grid in red; since HAS-373 tomorrow of the production forecast in a line - "Tomorrow: poor, about 6 kWh") and the requests (HAS-438: how many wait for the member of the profile, the first three named) and the sauna (HAS-604: the state of a session with since when, the cabin, the preheat of the vestibule and the age of the reading - nothing to press there) and the waste (HAS-627: the next collection with its fractions and the days left, and the last one gone by - nothing to press there). Every call has its own freshness and its own failure, so the
  page stays whole while one service is down; the title of a tile leads to the dashboard that has
  the rest.
- **The weather strip**: in the panel of every page, for every member and on the profile picker:
  the outdoor temperature and humidity, led by an icon of rain (HAS-634: from the rain gauge) or of a strong wind (8 m/s), with
  the age of the reading. A failed call keeps the last reading, its age marked, with the reason
  in a tooltip (a tap on a phone); with nothing to show - no answer yet, or a station not heard
  yet - it shrinks to an icon whose tooltip says why. Since HAS-431 a dot in the colour of the air quality
  after the humidity, its level and PM10 in its tooltip (a tap or a key); none for a level out of date.
- **Weather**: the weather station in detail - temperature with dew point and humidity, wind
  with gusts and its direction on a dial, the rain (HAS-634: whether it rains and since when, its intensity and rate
  in mm/h, what fell in this or the last rain, and the last hour, 24 hours and today in mm), pressure, daylight and UV,
  and the station itself (whether its gateway answers, when it was last heard, battery and
  voltage) - and nine charts of the history over 24 hours, 7 or 30 days, one period for all:
  temperature and dew point, humidity, wind and gusts, daylight (logarithmic), rain in mm per hour (per day on 7 and 30 days),
  pressure, PM1, PM2.5 and PM10. The page is 1800 px wide at most, as the water page.
  **The air quality** (HAS-431, the BleBox sensor of the garden): the level of the sensor on the scale of the
  air quality index of GIOS in a word and its colour (very good ... very bad), PM2.5 and PM10 with the level of
  each, PM1, an open smog episode the household was told of, the sensor on the station card (whether it
  answers, its silence), and a chart for each of PM1, PM2.5 and PM10 - PM2.5 with its thresholds of 35 and
  75 µg/m³, PM10 with 50 and 110, dashed once the readings come near them - the moderate one yellow, the bad one
  red, and the line of the fraction takes their colour above them (HAS-441); the index has none for PM1.
- **Energy** (HAS-341, the administrator's, `/energy`): the energy of the house from `energy-service` -
  where it goes now (since HAS-438 an isometric scene of our own drawing: the house, the panels, the battery filled
  by its charge and two pylons, each on a tile, a light running along each line the way the energy flows - faster
  with more power, still where nothing flows, dashed where a power is not known), the day so far, the grid as the SOLAX
  sees it and whether each source answers, beside it the next planned outage and the open alarms, a card each for the SOLAX (the strings, the run mode in words),
  the battery (the state of charge as a gauge, the energy left), the SOFAR (its state and faults in the
  words of the Solarman cloud) and the grid meter (per phase, a phase above 22 A marked; since HAS-504 the frequency of
  the grid on the meter card and beside its alarm, the start of a charge from the grid disabled and the light of the
  overview tile blinking while `energy-service` 0.19.0 says it is off its band - the house likely on a generator of Tauron,
  the inverters not connecting; the sources a strip at the top of the page, the outages five at a time with "Show more"),
  the open alarms
  and the outages of the grid of the last year; **the production forecast** (HAS-373) - one sentence of the coming
  days ("Little production for 3 days, better on Saturday (about 28 kWh, above the house load)"), the two closed days
  with what the forecast gave beside what was produced, seven days with the kWh of each inverter stacked, the
  category of the service in words and a colour, the share of the house load (the days from the fourth on paler),
  the mean house load of the last days as a dashed line across, the expected power of the next 48 hours and the
  performance ratio of each inverter; then the powers and the state of charge over 24 hours, 7
  or 30 days in a row, and under them **the voltage, the current and the frequency of the grid** (HAS-507, from
  `energy-service` 0.20.0) - the three phases of the meter, the frequency with the band of 49.8 - 50.2 Hz as dashed
  lines (outside it the inverters do not connect) - in a row of three; the closed days as bars, and **the net-metering of the billing year** ("opusty") - per month
  what was returned, credited at the ratio, taken, covered by the credit and bought, and the credit "in the
  grid" now - all in kWh, never money; **the meter of Tauron** (HAS-417, from `energy-service` 0.17.0): every closed
  day of 7 or 30 the import and the export as the meter of the operator counts them (read from the eLicznik portal the
  morning after) beside the 3EM, how far apart in %, the sums of the days both know, "not yet" for a day the portal has
  not served; a day opens its hours in a window (the 25 hours of the night the clocks go back, the registers of the
  meter at its end), and the net-metering card settles the months of the operator beside the house's estimate, a month on one line of one table - the
  side of the invoice. **The battery reserve** (HAS-496, `energy-service` >= 0.21.0 - the Back Up work mode): a card beside
  the charge with its switch, the level on a slider (10 - 100 % by 5) and how long it holds (until switched off, until
  tomorrow 18:00, until a time at most 7 days ahead), written with "Send" - switching it on or raising the level asks
  first (it charges from the grid at up to 5 kW); what became of the last write; a note that the SolaX cloud takes no
  floor, so Min SoC is set in SolaxCloud by hand; since HAS-519 (`energy-service` >= 0.23.0) the Min SoC and Charge
  Battery To the inverter really has, and while its Min SoC is below the level a warning with both numbers ("The inverter
  holds only 75 %, the reserve is 80 %") with the reminder to set it by hand - the energy tile of the overview blinks for
  it. Its level is a dashed line on the battery chart. **The mode of the inverter** beside the flow: what the SOLAX runs,
  read from its dongle (Self Use, Back Up with its Min SoC, Feed-in Priority) with the time of the read, a charge from the
  grid beside it; only while the inverter is not read the mode the energy service wrote, labelled as such; the run mode
  of the SOLAX; the same mode on the energy tile of the overview. The charge card shows the charges of the service only,
  and says when the inverter tops the battery up to the reserve by itself. **Charging the battery** (HAS-342): the charge from the grid started with
  its target and an optional end time, and while it goes on its state, who started it, its window, the battery
  now and the minutes to the target with "Stop charging" (a charge the automation started is asked about first:
  stopping it skips its outage); the switch of the charge before a planned outage of the street with its
  target, power and margin; the planned outages of Tauron with the start the charge would have and "No charge
  for this one"; the charges of the last 30 days. These are writes to the real inverter: "Charge from the grid" asks
  first too (HAS-417), in a window over the page, the commands in the bottom right corner of the card; every write is
  read again at once and 2.5 s later. **The load shedding during an outage** (HAS-527, `energy-service` >= 0.25.0, its
  plugs >= 0.26.0): while it lasts a red banner under the sources strip - since when, how many plugs are cut and how many
  wait for their device to finish, until the grid is back or when the plugs come back on - and a card with every plug of
  the list (its rule, state, the power of a working device, "no answer", since when), the list in one sentence while
  nothing lasts, and the switch "Cut the plugs in an outage" - turning it off while it lasts asks first; the overview
  tile has a row "Load shedding" and its blinking light after the lost grid.
- **Air conditioning** (HAS-395, the administrator's, `/aircon`, from `aircon-service` >= 0.10.0; the filters
  from 0.11.0): every unit by room, a card each - the unit with its controls as on My room; **its filter** - the
  hours of work since it was cleaned and "Cleaned" after a question (the hours start again at 0); **its rule** in a
  few words with the editor - keep the room below a threshold (20-30 °C by 0.5, a hysteresis of 0.5-3 °C, cooling
  at 22-30 °C, never above the threshold - a copy of the rules of the service, so nothing it would refuse is sent)
  and the frost protection by the heating schedule, saved whole and read back, removed after a question; and its
  changes of the last 24 hours with who made them (the remote, the dashboard, a rule, the window, the empty house, a
  lost grid). Under them the two plugs that feed the units - what each draws now, whether its compressor runs, the
  energy of today, 7 and 30 days - with **the power cycle of the indoor units**: offered only while the service
  allows it (no indoor unit on, the plug at rest), after a question, its refusal printed as the service words it,
  the last cycle with who asked for it; and the draw of each plug over 24 or 48 hours with the line of 20 W above
  which a compressor runs.
- **Gate** (HAS-454, every member, `/gate` - in the menu of everyone right after My room, the page a push of a
  ring opens; from `gate-service` >= 0.10.0): **the driveway gate** with "Open the gate" - sent at once, with no
  question, as the button of the indoor screen, the member of the profile with it -, when and from where it was last
  opened (the indoor screen, a wall panel, the entrance or the hall one - since HAS-482, the words since HAS-499 -, or the application with who), the last ring and whether the door station is connected; a
  Shelly that does not answer or a relay that does not switch itself off is told. Since HAS-555 (from `gate-service`
  >= 0.14.0) the state of the driveway gate from its opening sensor at the top of its card - "Open for 25 min",
  "Closed since 11:29", "Not known"; a gate that sends no state shows none, never closed - and "The gate did not
  react" while its sensor did not answer the last opening (>= 0.15.0). **The garage gates**, each with its
  state and since when - "Closed since 11:14", "Open for 35 min", "Not known" (a missing state is never read as closed)
  - and **one button** whose label follows the state: "Open", "Close" or "Run the gate", one pulse sent at once and
  never disabled after a press (a second press stops the gate half-way); "The gate did not react" while its sensor
  did not answer the last pulse. **The alarms** of the garage gates as the service judges them - open in the cold,
  while nobody is at home (alarms), open for long (a warning) - and the alarm of the driveway gate left open
  (>= 0.16.0). **The rings and openings** of 7 or 30 days, the newest
  twenty first and twenty more with every "Show more": the rings and ended calls, the unlocks from the screen, the
  openings from a wall panel, the openings and pulses with who pressed, the opening and closing of a garage gate - and
  of the driveway gate (>= 0.15.0) - with how long it stood open. The door station gives no
  picture; **the cameras of the driveway** do (HAS-611, through the camera relay of the cluster on the same host -
  `/camera/<place>/...`): gate, garage, front and driveway between the gates and the timeline, for every member. A
  still frame at once, read again every 10 s with its time; on a desktop a card per camera whose live picture starts by
  itself while it is seen, on a phone one card with a choice of the camera, played on a tap; "enlarge" opens a window
  with the main stream (the front panorama its own). The stream stops when the picture is not seen; a silent camera or a
  missing relay is told in words ("No picture from the camera") with the time of the last frame, and the rest of the
  page works.
- **Safety** (HAS-469, the administrator's, `/safety` after the air conditioning; from `safety-service` >= 0.1.0 for the
  detectors, >= 0.2.0 for the alarms, >= 0.3.0 for the base, >= 0.4.0 for the commands, >= 0.5.0 for the reactions; gateway
  >= 0.13.0): **the smoke, CO and heat detectors** of the house by floor and room, a card of one size each - the state
  in a word, an icon and its colour (alarm, muted, offline, all right, not known - a flag the service leaves out is never
  read as all right), the battery, the end of life, a fault, the last self test, when it was last heard, the model and
  the firmware; **Mute** (only while the detector sounds - HAS-464: the base does nothing with a mute of a quiet
  detector) and **Self test** after a question in a window over the page, the detectors read back at once
  and 2.5 s later, "The base did not confirm the last command" when it did not. **The base station**: connected or not,
  its Wi-Fi network and signal, when it was last heard and whether the technical monitor calls it silent. **The alarms**
  of 7 or 30 days - which detector, going on or over, whether the household was told. **The reactions to an alarm** -
  light the way out, open the blinds of the room, stop the air conditioners - each a switch that shows what the
  service stored (sent whole, read back), with the reactions sent in 7 or 30 days. No photo yet: the page shows the
  plain glow until the owner generates it (prompt in `public/backgrounds/README.md`).
- **Rooms** (HAS-232): every room of the house floor by floor, a card per room with one line for
  each kind of thing in it - temperature, heating, lights (a bulb each), blinds (a position each,
  the door first), motion, presence sensors, openings (windows and doors), the rest - and a window
  with its devices: the **lights** (HAS-292: every light, Eaton and Shelly, switched on or off
  and a dimmer set through `light-service`, with its real state - on, off or not known yet, the
  brightness, unreachable, and until when the rules of the room leave it alone after a change by
  hand) and the **blinds** (open, stop, close, a position, and the pause of their schedules until
  their next run). The heating of a room is shown there and set on the heating page only. Nothing asks before a command; nothing is
  shown before the services say so - a blind or a light is read again after every command.
- **Blinds** (HAS-252): at the top the **holidays** of the next 60 days (weekdays only - what the
  schedules count as days off besides the weekends; read only) and **the whole house** - open,
  stop or close every blind, the rooms one after the other. Under them the floors, a card of one
  size for every room that has blinds: a line per blind (its position, open / stop / close, a
  position from a menu for a blind that can go to one, an icon for a blind whose schedules are
  paused or that does not answer), one line for what the last command came to, and the commands
  of the room. The **schedules** of a room open in a window from its card - the pause of each
  blind of the room, then every schedule that moves one of them: the rule, today's window, the
  conditions with their values now, what came of each blind today, and the switch of the
  schedule, and a link to change it. The protection against wind and frost comes with HAS-249.
- **Schedule editor** (HAS-253): `/blinds/schedules/new` - from "New schedule" on the blinds page,
  or "New schedule for this room" in the window of a room, which starts with that room - and
  `/blinds/schedules/{id}`. Name, on / off, the days (workdays, days off, every day), the window
  from / to - each a clock time, or the sunrise / sunset moved by minutes and held between an
  optional earliest and latest - the rooms or single blinds it moves, the conditions (illuminance,
  outside temperature, wind gust below / above a threshold, raining, window closed; each held for
  minutes) and what it does (open, close, or a position). Every rule of `blinds-service` is
  checked before saving - a threshold that can never be crossed too (`below 0 lx`; the hint shows
  what the operator chosen can meet, `1 … 200 000 lx` below); a save is read back from the service, a failed one keeps the form; the
  line of today is what the engine makes of the saved schedule. Removing asks first.
- **Lights** (HAS-266, the administrator's): every light of `light-service`. At the top **the
  whole house** (lights on, off and not known, the rooms a presence sensor says somebody is in) and
  **the empty house** (whether anybody is at home, whether the service acts on it, tonight's dusk
  and sunrise, the phase of the presence simulation and what it lights). Under them, floor by floor,
  a card of one size per room with lights: the occupancy of the room (occupied, empty or not known,
  the last motion, lux), a line per light with its state and on / off, what the last command came
  to, the rule of the room in a few words and **All off**. "Details" opens a window for the room:
  per light when it changed and by whom and its manual hold, the brightness of a dimmer, red /
  green / blue (and white) of an rgbw light, the sensors of the room, the rule as stored and what
  the rules engine sent in the last 24 hours. A resident stops the rules of their own room on My
  room (HAS-268).
- **Appliances** (HAS-283, the administrator's, `/appliances`): the washing machine, the dryer and the
  dishwasher of `appliance-service`, to tune their thresholds. At the top **the whole house** - the cycles
  and the energy of 24 hours, 7 and 30 days, every appliance added up. Then per appliance its card - its
  state, the same counters (a cycle whose energy is not known is named, never counted as 0 Wh; one that
  still runs is counted and adds no energy yet), its settings as the device registry holds them (read
  only, changed on the devices page) and the newest five of its cycles of 30 days, the rest counted (start,
  duration, energy, emptied after how long and by whom) - and next to it **the draw of its plug** over the last 24 or 48 hours with
  its two thresholds drawn across it, where a washing pause or the turns of a dryer can be seen.
- **The rule of a room** (HAS-267, the administrator's, `/lights/rooms/{room}/rules`, from "Change
  the rule" / "Write a rule" in the window of a room): what the rule can rely on - the lights of the
  room (switching, dimming, colour) and its presence and motion sensors as the device registry has
  them - then **auto-off** (off so many minutes after the room is empty), **motion-on** (on at a
  motion, only below a lux, off again after the last motion, with the periods of the day: from, to,
  a brightness, and for an rgbw light a colour and a white), **the manual hold** and the switch of
  the resident. Every rule of `light-service` is checked before anything is sent - overlapping
  periods, motion-on without a period, what the room cannot do; **a room on Eaton PIRs only gets no
  rule** (its lights stay with NetLinx). A save writes the rule whole and shows what the service
  stored; removing asks first. Under the form, what the rules did in the room in the last 24 hours.
- **Heating**: a row of four cards of one size (HAS-266) - the switch of the whole heating
  system, whether any room is being heated right now, the pump of the floor heating and the
  **temperature sensors**: how many report, with a red blinking light while one is silent, and
  their list in a window ("Details": when each room last reported, which sensor has fallen silent
  and which is left out of the alerts). Under them **"Rooms at a glance"** (HAS-642): a small tile per
  room, floor by floor, with its temperature and the state of its heating as an icon in its colour (HAS-353) - heating,
  waiting for heat, warm enough, window open, not known, no schedule now; a tile leads to the card of its room. With the
  heating of the house switched off every room is neutral and the page says so once there. Then **a card of one size per
  room**, up to four a row in one grid: the state in a word, the temperature with a line under it by its distance to the
  target, the temperature its schedule asks for right now, **the chart of its temperature** with the schedule the room has
  today as a dashed line, each heater with what its relay last reported (a flame while it works), and the windows of the
  room with the hold of its heating; a light by the name while a schedule covers it (the period and its temperature in the
  tooltip). One switch above the cards chooses the period of every chart - the last 24 hours, 7 or 30 days - and a room is
  asked for its history only while its card is on the screen. "Schedule" on a card opens a window with the age of the
  reading, the week of each heater, when the heater last reported and the history of the room with a period of its own.
  **The periods of each heater are written in that window** (HAS-357,
  `heating-service` 1.14.0): added, changed, switched off and on, and removed after a question -
  the days, from, to and a temperature of 5 to 30 °C in steps of 0.5. Every rule of the service is
  checked before anything is sent (a period ends before midnight and never overlaps another of the
  same heater, a switched-off one included); a period switched off stays on the list, struck
  through, and is not in the week - it never heats. After every write the rooms are read again and
  only that answer moves the list. The switch of the house asks before it acts, and what it shows
  afterwards is what the house answers when asked again, never what was clicked.
- **Water** (HAS-322, the hot-water page until then; laid out anew with HAS-402): a row of six cards of
  one size - **the water valve of the garage** (open or closed - a lamp at its state, red and glowing while closed
  (HAS-620) -, the flow in l/min, the pressure in
  bar, the water temperature, with the age of its newest report, out of date after 3 minutes, and
  **"Close the valve" / "Open the valve" after a question** that says it cuts the water of the whole
  house - HAS-323; the card reads the valve again 2.5 s after the command and says while the valve
  has not confirmed it), **the water used** (today, this week, this month, this year and the counter
  in m³), the tank, whether
  the water asks to be heated - **heating going on stands out on a strip in the colour of the
  heating** -, the circulation and the alerts of the softener - and under them, in a row of three charts on one
  line, **the consumption of the house**
  by day (in hours), week and month (in days) and year (in months) as bars, in litres (a year in
  m³), with the total and the one of the range before; a day is chosen on a calendar or stepped back
  and forth. A bucket the service did not watch has no bar, never 0. Beside it the water per day and the salt
  of the softener, under them the softener, a row of three histories - **the pressure of the valve** (HAS-620,
  `water-service` >= 0.20.0: the average of every bucket as a line, its lowest - highest as a shaded band, the 1.0 bar
  under which the house is told it has no water from the mains as a dashed line; a bucket without a report is a gap,
  never 0), the tank and the circulation -, the runs of today, and at the bottom **the bills of the waterworks** (HAS-323): newest first, each with what was billed, what the house measured over its
  period and how far apart they are - in m³ and per cent, a difference of 10 % or more on a red strip -
  with the amount and the meter reading when given; a bill is added and changed in a form that
  refuses what `water-service` refuses, and removed after a question. **Every question is a window over the
  page**, which is darkened and blurred under it - the card it was asked from keeps its size, and a click outside
  answers no. **No card moves while another period or day is asked for**: a chart keeps its place while the
  answer is on its way. Then the hot water:
- **Hot water**: the temperature of the water in the tank on a gauge from 20 to 80 °C - the water
  of a year, cold after a weekend away, hot from the sun in summer - with the band it is kept in
  (heated once it drops below 38 °C, until it is above 42 °C), **when the sensors were read** - a
  reading older than 6 minutes is marked out of date, because the service repeats its last one
  while the sensor is silent - whether the water asks to be heated, and **the history of the tank**
  (on the band it is kept in) **and of the circulation**, a card each, over the last 24 hours, 7 or 30 days.
- **The circulation pump** (HAS-406, `water-service` >= 0.13.0): running, stopped or not known
  (the service leaves out a read older than a minute), since when and what started it - by hand,
  or "not by the water service" for the scene of the Shelly cloud - the return temperature and the
  last run; **"Start circulation"** starts a run at once, with no question (a run of at most
  3 minutes that stops by itself), and reads the pump again 2.5 s later. A tank too cold is told
  in words. Under the history, **the runs of today**: when each started, what started it, how long
  it went, how it ended and the return at its start and end.
- **The water softener** (HAS-402, `water-service` >= 0.15.0 - 0.19.0): the salt on a gauge from 0 to 100 % with the
  days it lasts and the day it runs out (an amber warning below 20 %), the water used today, the daily average and the
  treated water left, the last regeneration, how many there were and whether one is scheduled or going on, the
  hardness in mg/l of CaCO₃ (the gpg set on the softener in a tooltip), the flags of the softener as chips (a flag the
  cloud leaves out is "not known", never clear) and the age of the reading - three columns of one height.
  **"Regenerate now" / "Regenerate tonight"** and **"Cancel the regeneration"** while one is scheduled, in the bottom
  right corner, each after a question; **"Live flow"**, a panel of its own tinted while it is on, holds the live
  stream of the cloud open while the switch is on and the page shown, so the flow moves as it happens. The salt over
  90 days with the regenerations marked as dashed lines and the litres per day of this month through the softener
  beside the water meter are cards of the row of the consumption; the alerts of the iQua cloud not yet read in the
  iQua application, coloured by their level - the salt in amber -, the sixth card of the first row: the newest four
  unread, the other unread ones counted; an alert read in the application leaves the card within five minutes, and
  with none unread the card says so, with the date of the last alert.
- **Boiler room**: a schematic of the furnace and the two pumps it feeds, with the state of
  every device, the last thing `boiler-service` noted about it and how long ago that was; above the
  furnace the power guard of their controller (HAS-561) - whether it feeds the controller, whether it answers (a read
  older than 5 min is a guard that does not answer: no automatic restart) and the time of its last read. Since HAS-572
  the furnace says whether it burns or is only enabled (`burning` of boiler-service >= 1.8.0, trusted for 5 min after its
  read; without it the old "On"), on the overview tile too. Since HAS-575 two cards under the schematic: the hours
  the furnace burned, was on without burning and was not read, day by day for 7 or 30 days (a day the service has no
  data for is no bar, never zero), with the totals and the burner starts; and the course of one day as a strip of its
  periods (burning, on, off, not read), picked by a bar of the chart or the arrows, read by the pointer or a finger.
  Read only.

- **Presence**: who of the household is at home now, since when, and how long ago the
  detection last checked; the days of one resident as bars from 00:00 to 24:00 with the time at
  home, the first arrival and the last departure; and the days of the house with the stretches
  it stood empty - for today, 7 or 30 days, or two dates within the last 366 days. Only what
  was observed is drawn: time nobody looked at is hatched and named as such, never shown as
  absence.
- **My room**: the page of a household member, made for the phone - since HAS-438 the cards of a room
  and nothing else (owner 2026-11-13; what is the household's has pages of its own, below). It shows the rooms the registry gives the profile, one at a time - a member with
  several chooses among them, a member with none is told so. The cards of a room stand in this order (owner
  2026-11-13, the air conditioner after the blinds since HAS-439): the lights, the blinds, the air conditioner, the heating, the sensors. Per room: the temperature with
  the age of its reading, the humidity when the heating service reports one, the temperature
  the schedule asks for right now, each heater with what its relay last reported, the schedule
  of today, and the windows of the room with the hold of its heating, with the state of its
  heating in one word as on the heating page (HAS-353). Since HAS-254 also **the
  blinds of the room** - each with its position, open / stop / close as one bar, the position on a slider sent with
  "Send" for one that can go to one, and the pause of its schedules until their next run (no card for a room without
  blinds; the schedules themselves stay the administrator's) - and **the motion and presence
  sensors** the registry places in the room - since HAS-369 with what they sense (since HAS-438 the occupancy as a strip and each sensor in a frame, as the other cards) as `light-service` hears them: the room occupied, empty or not known, the motion going on or the last one, its light, and when each sensor was last heard and whether it is reachable. Since HAS-268 also **the
  lights of the room**: the occupancy of the room, each light with its state and on / off (in one row since HAS-439), the brightness of a
  dimmer on a slider sent with "Send" and the colour of an rgbw light, "All off", and the rule of the room in a few words with
  **the switch of the resident**, which stops the automatic lighting of the room until it is
  switched on again (no card for a room without lights; the rules themselves stay the
  administrator's). Since HAS-394 also **the air conditioner of the room** (`aircon-service` >= 0.5.0): on
  or off with its mode and target, the reading of its own sensor, whether the compressor runs, the open
  window that holds it and until when it is set back, whether it answers - and on / off, the mode, the
  target by a degree (cooling never below 22 °C, as the service refuses it), the fan by a step beside it (auto, then low
  to high - HAS-438) and quiet / turbo / sleep as buttons in the look of the modes (HAS-438), each read back (no card for a room without a unit). The heating is read-only; setting a temperature or a schedule is not part of
  this application for anybody yet, and will be the administrator's alone. Since HAS-469 also **the smoke detectors
  of the room** (`safety-service` >= 0.1.0, the mute from 0.4.0): each with its state, its battery and when it was last
  heard, and **Mute** after a question while it sounds (no card for a room without a detector). The blinds, the lights, the air
  conditioner and the mute of a smoke detector are the only controls of a room.
- **A resident's own pages** (HAS-438, owner 2026-11-13): besides My room, every member is offered
  **Gate** (since HAS-454, above), **Appliances**, **Requests**, **Waste** (HAS-627) and **Settings** - and **House heating** with the
  permission `heating_switch`, **Media** with the permission `amplifier_unlock` (HAS-517, the unlock alone). The bottom bar of a phone
  shows the first four and "More" for the rest.
  - **Appliances** (`/appliances`): for every member **the appliances of the household** (HAS-282) - the
    washing machine, the dryer and the dishwasher with their state, running since or finished at, and
    "Emptied" for one that has finished and waits (the reminders of `appliance-service` stop with it) - and
    **"Mine this month"** (HAS-346). The administrator also gets everything that tunes them (below).
  - **Requests** (`/requests`): the household requests (HAS-411, below) on a page of its own, as two cards.
  - **Waste** (`/waste`, HAS-627): the waste collections of the leaflet - the upcoming ones with their fractions in the
    colours of the leaflet and the days left, and the past ones of this year greyed out, with who confirmed the waste was
    out and when, or "not confirmed". **Undo** takes a confirmation back until 07:00 of the collection day. The
    administrator also corrects the schedule there (HAS-628) - adds a day, changes its fractions, removes it after a
    question - and chooses who gets the reminders. Needs
    `database-service` 0.31.0; against an older one the page and its tile show the 404 and the rest works.
    **What goes where** (`/waste/segregation`, HAS-628) is the segregation sheet of the leaflet: a card per bag with what
    goes in, what does not and what to remember; above them how long a collection can be complained about (HAS-640).
  - **Settings** (`/settings`): the appearance and the notifications of this device for every member; the
    palette for the administrator alone.
  - **House heating** (`/house-heating`): the switch of the heating of the whole house, the card of the heating
    dashboard, for a member the household registry granted `heating_switch` and nobody else - the
    administrator included, who switches the heating on its dashboard. Without the permission the address
    leads to My room and nothing is read.
  - **Media** (`/media`, "Multimedia" in Polish, HAS-517): the audio and video equipment of `media-service`, a page of
    the administrator - today **the unlock of the amplifier** that hangs after every loss of the grid - which the
    permission `amplifier_unlock` opens to a member too, with the unlock alone (as House heating gives a resident the
    switch of the heating). "Unlock the amplifier" asks first, then sends the unlock
    once with the member of the profile; what it came to is the answer of that call - the amplifier has no state to
    read, so nothing is shown of it otherwise. Needs `media-service` 0.3.0 (which checks no role or permission) and
    the gateway 0.14.0 or later. **The televisions** (HAS-536, the administrator alone): a row per room - its name
    written upwards in a narrow card on the left, the amplifier in the row of the cinema - with a card per television
    (on / off / not known and since when, the time on today, the input, the last answer, the sessions of 7 or 30 days,
    five at a time) and a card of its hours per day beside it. Needs `media-service` 0.10.0; against an older one the
    one card "Televisions" shows the 404 and the amplifier works. **The treadmill** (HAS-539, the administrator alone): a
    card of its own beside the LG and its chart - why the television is on (woken by the treadmill, switched to its
    input, when it goes off unless the belt runs again) and the switch "Television with the treadmill", sent once and
    read back. Needs `media-service` 0.9.0; an older one answers without the rule, shown as not known with no switch.
    Since HAS-585 the card also tells that the plug of the treadmill goes off right after its television, and words the
    moment between the two (`media-service` 0.11.0; an older one never sends that phase).
    **The use of the treadmill** (HAS-541, the administrator alone): two more cards in the row of the LG, before the
    rule card, which stands last - whether the belt runs now (running / belt stopped / plug off / not known, never off)
    and since when, the time today, the draw of its plug and its last reading, its sessions of 7 or 30 days five at a
    time with their length and energy, and a chart of its minutes per day with the energy of a day in the tooltip and
    the totals of the period. Needs `media-service` 0.8.0; against an older one the two cards show the 404.
    **The power** (HAS-580, the administrator alone): On and Off on the card of each television (the LG and the
    Samsung) and a card of the Denon AV receiver in the row of sanctum with its state - sent at once with no question,
    then read back; a state not known presses neither button. Needs `media-service` 0.13.0; against an older one the
    Denon card shows the 404 and the televisions work.
- **Sauna** (`/sauna`, HAS-599, the administrator alone): the wood-fired sauna of `sauna-service` - the cabin (not
  lit / heating / ready, its temperature with the age of the reading, the start and the peak of a session going on,
  **End the session** after a question, the member of the profile with it), the two LED lights of the sauna (on / off
  of each and **Turn both off**, at once with no question, read back), the temperature of the cabin on a chart of the
  session, 24 hours or 7 days, the sessions of the last year ten at a time with what ended each, and the statistics -
  the totals and six months; the preheat plug of the vestibule (its state, draw and timer, **on** after a question,
  **off** at once, read back) and the switch **Preheat with the session** of its automation. The cabin, the light and
  the preheat in one row, the chart and the **sauna camera** (HAS-600, the shared camera card of the gate page, through
  the camera relay - `/camera/sauna/...`) under them, the sessions and the statistics at the bottom. The camera has a
  socket of its own since HAS-613 and is read whatever the preheat plug does. Needs `sauna-service` 0.2.0 (the state and the
  history), 0.3.0 (the sessions, the statistics and the end), 0.5.0 (the preheat) and 0.6.0 (its automation) behind the
  gateway 0.15.0; against an older one a card shows the 404 and the rest works.
  The heating page, its sensors and its rooms no longer show the sauna as a heated room (it leaves `heating-service` with HAS-601).
  Since HAS-604 the overview has a tile of the sauna, and a light coloured by `sauna-service` (light-service 0.16.0, the
  source `sauna`) says "by the sauna" in the tooltip of its state. Since HAS-602 a heating session shows when it is
  expected to be ready ("Ready - about 18:46") while the service has a sound forecast (`sauna-service` 0.8.0).
- **The fire alarm** (HAS-469): above every page, for every member with a profile, a red strip for each detector in
  alarm - the room and the detector, "muted" once it is - with no close: it goes when the service no longer reports
  the alarm. The administrator alone gets **Mute** on it, after a question, and a strip for a base station of the
  detectors the technical monitor calls silent. Nothing is said while the call fails (the safety page and the tile
  tell that). The detectors are one call for the whole application, shared with the tile of the overview, My room and
  the safety page.
- **The appliance notice**: above every page, for every member with a profile, a strip for each
  appliance that has finished and waits to be emptied, with since when, "Emptied" and a close
  button that hides it for the visit - it comes back with the next finished cycle. Nothing is
  said while the call fails. "Emptied" names the member of the profile and counts as the chore, just
  as the tag does (owner 2026-10-30); the administrator also gets **"Mute the reminders"**, which stops
  them without naming anybody - the cycle is nobody's chore (HAS-346).
- **The waste strip** (HAS-627): above every page, for the members the reminders of the waste are for, from 12:00 of the
  day before a collection until 07:00 of its day - the fractions to put out and **"Waste put out"**, which confirms it at
  once for everybody with the name of the member; or closed for the visit. A bin bag on a dark strip, so it is not taken
  for the one of an appliance.
- **The chores per member** (HAS-346): on the appliances page a table of every member - per appliance
  "emptied / cycles that finished while they were at home" and the share, for this month, the one before
  or the last three - with what was confirmed away from home, former members, the muted cycles and those
  without a recorded presence told apart; for every member the card **"Mine this month"** with the same figures
  of the member of the profile. From the report of `appliance-service` 0.9.0.
- **The requests of the household** (HAS-411): on the requests page (on My room until HAS-438), for every member,
  two cards (HAS-438). **"Requests for you"** - the errands the household wrote for the member of the profile, with
  who wrote them, when, and whether the SMS of 08:00 already carried them (notification-service 0.9.0); each ticked
  off or removed with an icon on its right (green and red), those done in the last 30 days folded under the list.
  **"Your requests for the others"** (0.46.1) - what the member of the profile wrote for the rest of the household -
  for whom, when, whether the SMS went, the last written on top, each removable, those ticked off folded - and the
  form that writes a request for anybody of the household - the first other member chosen - one line of up to 100
  characters, checked before it is sent as `database-service` checks it. Nothing optimistic: after a change the list is read again. Needs `database-service` 0.22.0; against an
  older one the card shows the failure and the rest of the page works.
- **The tag page** (HAS-346, `/t`): what a phone held to the NFC tag on an appliance opens -
  `/t?picc_data=…&cmac=…`, the read of an NTAG 424 DNA (HAS-343, programmed per
  `docs/nfc-tag-programming.pdf` of deployment-tools). It claims the chore of that appliance at once for
  the member the browser remembers and says on the whole screen how it ended - "Dryer emptied, recorded
  for Borys", or in words why not: the read cannot be checked, it was used before, nothing has finished
  in the last 12 hours. The tag opens the **default browser** of the phone, never the installed
  application, and that browser keeps its own profile: when it knows nobody the page asks "Who is
  holding the phone?" once and remembers the choice as the profile of that browser, as a personal link
  does; "Not you?" changes it. A read counts once: the address loses it the moment it is taken (a
  reload sends nothing), and after a claim recorded for the wrong person the next read of the tag is
  the one for the right one. No navigation on this page, and no guard of the profiles.
- **Notifications on this device** (HAS-284): on the settings of every member (on My room too until HAS-438), a
  card with one switch - when an appliance has finished, the phone tells its member while they are
  at home, also with the application closed (Web Push of `notification-service` 0.6.0). The switch
  asks the browser for the permission, subscribes it with the public key of the house and stores the
  subscription for the member; switched off, the browser's subscription ends and the registry forgets
  it. It is checked again at every start: a subscription the browser lost is made anew while the
  permission stands. The card tells every other state in words - a tab of Safari on an iPhone is led
  to the personal link (the application has to be on the home screen first, and added from that
  link), a browser without push, blocked notifications, a house without a key. A tap on a
  notification opens the page it names (My room); a push that arrives while the application is open
  also refreshes the appliance notice at once.
- **Household**: the administration of the household registry, the administrator's. Everybody
  the registry holds, switched off or not, with their phone, role, rooms, permissions and
  devices - and the forms to add a member (from the button by the title, in a window of its own -
  HAS-266), change one, switch one off and on, remove one, and
  to add, change and remove the devices the presence detection looks for. Each active member
  has their **personal link** there, with a **QR code** to scan with the phone. What the
  registry would refuse is said before anything is sent (a name of 3 to 50 characters, a phone
  number in the international format, a MAC address, and that a name, a phone number and a MAC
  address belong to one member); removing a member or a device asks first. Nothing is shown as
  done before the registry says so: a change is sent, the registry is read again, and the page
  shows that answer. The member using the page cannot rename, demote, switch off or remove
  themselves there - the browser would lose its own profile.
- **Devices**: the administration of the device registry, the administrator's. Every room of the
  house as a card of one size - a row of cards per floor - counting its devices by kind (blinds 2,
  light 1, presence sensor none, ...); "Details" and "Add" open the window of the room, one size
  for every room, with every device of it - blinds, lights, sensors, whatever their vendor - each
  with what it is and how it is reached: the address, channel and
  MQTT id of a Shelly, the gateway and point of an Eaton device, the address of a Bluetooth
  sensor, the brand, serial and address of an inverter (HAS-341), and the water valve as a Shelly of generation 2 or
  later on the channel 0 (HAS-313), the MAC and address of an air conditioner of the vendor Gree (HAS-392, from
  `database-service` >= 0.23.0 - the MAC as the unit gives it, written with colons or dashes or without), the id and
  address of the air quality sensor of the vendor BleBox (HAS-426, from `database-service` >= 0.25.0 - the id as its
  `GET /info` gives it), and the door station at the gate of the vendor Hikvision with its serial number and address
  and the Shelly that opens the gate, on the channel 0 (HAS-445, from `database-service` >= 0.26.0), and the smoke, CO
  and heat detectors of the vendor X-Sense with the serial of their base station and the id it gives them (HAS-458, from
  `database-service` >= 0.28.0 - both in capitals, as the base writes them). And the forms to register a device, change one, switch one off and on for the
  services, and remove one. Blinds are given **the sensors of their own window** (HAS-290), picked
  from the opening sensors of the registry - none means a window that counts as closed; a sensor
  that blinds still name is not offered for removal. **The kind decides what the form asks for**: the ways such a device
  can be reached, and the fields of that kind alone; the kind of a registered device cannot be
  changed. What the registry would refuse is said before anything is sent - a name of 3 to 50
  characters, an address, the id a Shelly of generation 2 or later reports under, a point from
  1 to 99, and that a channel of a Shelly, a point of a gateway and a Bluetooth address belong
  to one device. Removing a device asks first, and for an Eaton device says what the house
  loses with it: the AMX system asks for that point with every datagram, and for a room sensor
  the temperature of the room in the heating ends there. Nothing is shown as done before the
  registry says so, and one change is made at a time.

The hot water, the boiler room and the presence are read-only. The water page writes in four places:
the command of the valve, after a question, and the bills of the waterworks (HAS-323), the start
of the circulation pump (HAS-406), and the regeneration of the softener, after a question, with its
live flow (HAS-402); after every write it reads again, and only that answer moves the page.

Every view stands in the **middle of the page**, with its title in the top left corner, and the
cards of a row are of one size (HAS-266).

**The charts** are drawn with ECharts, downloaded by the first view that shows one and never
with the first page. A history is asked for with its two ends only - the services choose how
the range is cut into buckets. **A line stays whole, and an outage stays visible** (HAS-375): a
silence up to two buckets - for a room up to 3 hours, since a battery thermometer reports on a
change only - is drawn through as the line it is; a longer one (the database down, a sensor
silent) is bridged by a faint dotted line, and the tooltip there says "no readings" with the
readings on both sides, never a value made up between them. The dashed line of a room is the
schedule the room has *today*: what was in force on a past day is stored nowhere, and the chart
says so.

Everybody in the household has a **profile**, opened by a personal link and remembered in the
browser: the administrator gets the whole application, a resident their own page - see
[Profiles](#profiles), including what a profile is not.

On an iPhone it is **installed on the home screen** and then runs in a window of its own, starts
without the network, says when the house cannot be reached and tells when a newer version is
waiting - see [On the phone](#on-the-phone).

The interface speaks **English and Polish**. English is the default on a first visit, whatever
the language of the browser; Polish is chosen from the toolbar, changes the open page without a
reload and is remembered in the browser - for the household member who chose it, so a screen that
changes hands follows whoever uses it. Dates and numbers follow the language (a 24-hour clock
in both), and so do the labels a screen reader announces.

The look is **"Zorza"** (aurora): a deep page glowing softly in the two colours of the season,
cards of frosted glass over it, and the navigation in a panel on the left. The **colours follow
the season**: green in spring, gold in summer, rust in autumn and blue in winter, each in a light
and a dark variant that follows the setting of the device. The season is taken from the clock of
the browser (it starts on 21 March, 22 June, 23 September and 22 December) and changes by itself
at midnight, also in a dashboard that is never reloaded. Each domain of the house — heating, hot
water, the boiler room, the household, the devices, the blinds, the lights, the appliances — keeps a colour of its own all year, so a card is known by
its colour before it is read. Behind the glass of every page lies a **photo of its place** — the
Overview a house with its garden, the heating a living room in winter — under a haze of the page colour, so the photo gives the view
its mood and never competes with the text; a slow device can switch the photos off in the
Settings. The **Settings** page can also show any season and either scheme for preview; the
choices stay in that browser. All eight variants are checked for WCAG AA contrast on every
build, the text over the photos included.

| Layer | Choice |
|---|---|
| Framework | Angular 22 - standalone components, zoneless change detection, signals |
| Components | Angular Material in the "Zorza" look (glass, glow, a colour per domain); colours of the season, light and dark following the system |
| Languages | Transloco, switched at runtime; English in the main bundle, Polish downloaded when chosen |
| Fonts and icons | Plus Jakarta Sans and Material Symbols, **self-hosted** - nothing is loaded from the internet |
| Tests | Vitest (unit), Playwright (browser, desktop and phone layouts) |
| Runtime | static files served by `nginx` (unprivileged image), behind the Kubernetes ingress |

# Profiles

There is no login. A member of the household opens the application with a **personal link**,
`/u/<name>` - the name as it stands in the household registry, in any case - and the browser
remembers them from then on. Without a remembered profile the application shows a **profile
picker** with the active members; each entry is that member's personal link.

On a phone the navigation is a bar at the bottom with five places. With more destinations than
that - the administrator has fourteen - it shows the first four and **More**, which lists the rest.

| Role | What the interface offers |
|---|---|
| `admin` | Every page. The name in the panel leads to the picker, to look at the application as somebody else; the own link leads back. |
| `resident` | My room - their rooms, read-only but for their blinds, lights and air conditioner - and since HAS-438 the appliances, the requests, the waste collections (HAS-627) and the settings of this device (House heating too with its permission). Every other address - typed by hand included - leads to My room, and other profiles are not offered. |

Next to the role the registry can grant a member a **permission** - one thing beyond what the
role gives. There are two so far: `heating_switch`, the switch of the heating of the whole house
on a tab of its own, House heating (on My room until HAS-438); and `amplifier_unlock` (HAS-517), the unlock of the
amplifier on the Media page, which is the administrator's and opens to such a member with the unlock alone. The
administrator grants and withdraws them on the Household page (`PUT /home/household/member/{name}/permissions` of
`database-service`). Without `heating_switch` there is no House heating tab, for a resident and for the administrator
alike - the administrator switches the heating on its dashboard. No service checks a role or a permission (owner,
2026-11-27). A
permission, like a role, decides what is offered and is no access control.

A resident's profile is left only by opening another personal link. Where there is no address
bar to type one into - the application installed on the home screen of a phone - a profile
chosen by mistake is undone by clearing the data of the site (accepted by the owner, 2026-10-07).

The role and the rooms come from the household registry (`database-service`), never from this
application: they are read when a profile is opened, remembered with it, and read again at every
start and whenever the page comes back into view, so a change in the registry takes effect with
the next visit - also under an open page. The application asks for the profiles only - the name,
the role and the rooms of the members who are active - and does not download the rest of the
registry (phone numbers, devices); the one exception is the Household page of the
administrator, which is the administration of exactly that. A member who is switched off or removed there is not in that
answer and loses the profile; a link that names such a member,
or nobody, ends on a message that says so. While the backend is away the application keeps
working as the member it remembers.

A member's **own link opens at once**, without waiting for the registry: it is the address the
installed application starts from, every time, also where the house cannot be reached. The
registry is asked on the side; a member switched off since then loses the profile when it answers
and is led to the picker (from the install steps: to the message that the link opens nobody).

> **This is not access control.** A profile is a name, and anybody who can reach the application
> can open anybody's link - the administrator's too - or call the API directly: nothing behind
> the gateway is authenticated. The roles keep each member's view simple and keep a resident from
> changing something by accident; they protect nothing from somebody who means to. What protects
> the house is that the application is reachable on the home network and over VPN only. Real
> separation is phase 2: a token in the personal link, validated by the gateway. The code keeps
> one place for it (`src/app/core/profile/`), so no feature changes when it comes.

In the mock API the household is Aurelia (administrator), Borys, Celina and Damian (residents
with one room, two rooms and none): `/u/aurelia`, `/u/borys` - and Emil, who is switched off
and so has no profile. The Household page changes that household in the memory of the page; a
reload is the household as it started.

# On the phone

The household uses iPhones, and the application is a web application all the way: there is
nothing in the App Store. It is put on the home screen from Safari.

**Installing.** Open your personal link (`/u/<name>`) in the browser of the phone. On an iPhone
the page stays and shows the steps: the **Share** button, **Add to Home Screen**, **Add**. The icon then opens the
application in a window of its own, straight in your profile. It has to be added *from the
personal link*: the icon opens the address it was added from (the web app manifest names no start
address on purpose), and the installed application keeps its own storage, apart from Safari's -
on its first start the link is what tells it whose it is. Whoever prefers the browser taps
"Continue in the browser".

**Without a connection.** The application itself is kept on the phone by a service worker, so it
starts anywhere. The house is reachable on the home network and over VPN only; outside, a banner
above the page says that there is no connection, with the time the house last answered, and goes
by itself when it answers again. **No value is ever shown from memory**: the worker keeps the
application and never an answer of the backend - a remembered "heating is on" would be worse than
an error.

**Updates.** A new release is downloaded in the background, next to the running version. Once it
is complete a strip says "A new version of the application is ready" and offers to reload. The
application looks for one whenever it comes back into view and once an hour, because a phone
brings an installed application back as it was and hardly ever loads it anew.

Notifications (Web Push) are not part of this; they come with the appliance notifications.

# Run locally

Node 24 and npm.

```bash
npm ci
npm run start:mock    # no backend needed: every API call is answered from src/mocks
npm start             # against a real gateway: /home is proxied to http://localhost:6200
```

Both serve the application on `http://localhost:4200`. `proxy.conf.json` decides where `/home`
goes for `npm start`; point it elsewhere locally, and never commit a private host or address -
this repository is public.

The mock API can be switched into another mode, to look at the states that are hard to come by:
in the browser console set `localStorage['mock-scenario']` to `offline` (no answer at all),
`server-error` (every call answers 502), `no-readings` (the services answer as they do just
after a start, before anything was measured) or `writes-fail` (reads answer as usual, every
change answers 500 - a heating switch the house did not carry out) and reload; remove the key
to go back. Any `mock-...` key can also come in the address (`/waste?mock-waste=empty`; an empty value
removes it). The mock household lives by a routine worked out from the clock, with a history
of twelve days and one member the detection has never seen. The heating of the mock house can
be switched: it lives in the memory of the page,
and a reload is the house as it started. **`npm start` talks to the real gateway - the switch
pressed there switches the real heating.**

Texts live in `src/app/i18n/` - `en.ts` is the source of the keys and `pl.ts` has to carry the
same ones, which the compiler and a unit test both check.

| Command | What it does |
|---|---|
| `npm run lint` | ESLint over the sources, templates and browser tests |
| `npm test` | Unit tests (Vitest); `npm run test:coverage` writes `coverage/` for Sonar |
| `npm run build` | Production build into `dist/` |
| `npm run check:i18n` | Fails when a template uses a translation key that does not exist |
| `npm run check:bundle` | Fails when the production build contains the mock API, loads anything from another origin, has a manifest with a start address, or a service worker that would keep backend answers |
| `npm run check:contrast` | Fails when a colour of the theme, in any season and scheme, drops below WCAG AA in the production build |
| `npm run e2e` | Browser tests against the mock API, in a desktop and a phone layout; screenshots land in `screenshots/` |

# Backend

Every call goes through `api-gateway-service`, under the base path `/home`. In the cluster the
application and the API share one host: the ingress sends `/home` to the gateway and everything
else to this application, so the browser calls the API on its own origin - no CORS, and no
application page may live under `/home`.

Endpoints used today:

| Method | Path | Used for |
|---|---|---|
| `GET` | `/home/heating` | State of the heating system switch and the time of its last change (overview tile, heating, and house heating for a member with `heating_switch`), polled every 30 s, and once more right after every change of the switch |
| `POST` | `/home/heating?turn=on\|off` | Switches the heating of the whole house (heating, and house heating for a member with `heating_switch`), after a confirmation. Its answer is not used: the state is read again |
| `GET` | `/home/heating/status/active` | Whether any room is being heated right now - the system is on *and* a room asks for heat (heating), polled every 30 s and right after a change of the switch |
| `GET` | `/home/heating/rooms` | Every room with its temperature, heaters and schedules (heating, overview, rooms), polled every 30 s. Needs `heating-service` 1.8.0 or later; its `window` (the windows of the room and the hold of its heating) from 1.10.0 |
| `GET` | `/home/heating/rooms/{name}` | One room, by the identifier the registry gives a profile (my room), polled every 30 s for the room on screen. A 404 with the code `NOT_FOUND_ROOM` is shown as "the heating service does not know this room" |
| `GET` | `/home/heating/rooms/{name}/temperature/history?from=&to=` | The stored temperatures of a room, averaged into buckets (heating, the open room). Asked when the room is opened or the period changes, then every 5 min. Needs `heating-service` 1.9.0 or later |
| `GET` | `/home/heating/floor-pump` | What the relay of the floor heating pump last reported (heating), polled every 30 s |
| `GET` | `/home/heating/temperature/sensors` | Per room the time of the last reading, `stale` and `muted` (heating, overview), polled every 60 s. A room that never reported is not in the answer |
| `GET` | `/home/presence/residents/presence` | Who is at home now: per active member `present`, `since` and `lastCheckedAt` (presence, overview), polled every 60 s. A member nothing is stored about comes as not present with no times - shown as "not observed yet", not as away |
| `GET` | `/home/presence/residents/{name}/report?from=&to=` | The periods at home of one resident (presence). Asked when the resident or the period changes, then every 5 min |
| `GET` | `/home/presence/residents/{name}/report/daily?from=&to=` | The days of that resident: time at home, first arrival, last departure, share (presence). Always asked together with the report above |
| `GET` | `/home/presence/house/report?from=&to=` | The house as a timeline of occupied and empty stretches, and its days (presence). Asked when the period changes, then every 5 min |
| `GET` | `/home/water/status/temperature` | The last reading of the tank and the circulation with `measuredAt`, the time the sensors were read (hot water, overview), polled every 30 s. Without `measuredAt` - a `water-service` below 0.6.0 - the age of the reading is not shown. The service answers 200 with **no body** until its first reading - shown as "no temperature has been measured yet" |
| `GET` | `/home/water/temperature/history?from=&to=` | Both temperatures over a range, averaged into buckets (hot water). Asked when the period changes, then every 3 min. Needs `water-service` 0.6.0 or later |
| `GET` | `/home/water/status/active` | Whether the water asks to be heated (hot water), polled every 30 s |
| `GET` | `/home/water/valve` | The water valve now - state, flow, pressure, water temperature, counter, the time of its newest report (water, overview), polled every 15 s. A field left out is shown as not known; `{}` before the first report. Needs `water-service` 0.7.0 or later - against an older one the card shows the 404 |
| `POST` | `/home/water/valve?state=open\|close&source=dashboard` | Closes or opens the valve, after a question (water); the valve is read again 2.5 s later. Needs `water-service` 0.12.0 or later |
| `GET`, `POST`, `PUT`, `DELETE` | `/home/water/bills`, `/home/water/bills/{id}` | The bills of the waterworks with what the house measured (water), read every 5 min and again after every write. Needs `water-service` 0.9.0 or later |
| `GET` | `/home/water/consumption?range=&at=` | The water used over a day, week, month or year in buckets, with the total and the one before (water; today on the overview), asked when the range or the day changes, then every minute. Needs `water-service` 0.8.0 or later |
| `GET` | `/home/boiler/status` | The furnace and both pumps: `working` and the last note of the service with its time (boiler room, overview), polled every 30 s. Since HAS-561 also `powerGuard` (`output`, `lastMessage`) - the power guard of the boiler room, left out until the service read it once (`boiler-service` 1.5.0). Since HAS-572 `furnace.burning` - the burner on; left out while not known (`boiler-service` 1.8.0) |
| `GET` | `/home/boiler/furnace/days?from=&to=` | The minutes the furnace was on, burned and was not read and the burner starts of each day, dates of the house both included, at most 92 days (boiler room), asked when the period changes, then every minute; a day left out is no data. `400 INVALID_PERIOD` worded. Needs `boiler-service` 1.10.0 or later |
| `GET` | `/home/boiler/furnace/history?from=&to=` | The periods of the furnace (`start`, `end`, `state` off / idle / burning / unknown) of a day, at most 7 days (boiler room - the day shown, after its `days`), every minute. Needs `boiler-service` 1.10.0 or later |
| `GET` | `/home/weather/current` | Every metric of the weather station with `value`, `measuredAt` and `stale` (the strip on every page, overview, weather), polled every 60 s by one resource for all. A metric never heard is not in the answer and is not drawn; `{}` is a station not heard yet. Since HAS-431 also `pm1`, `pm25`, `pm10` and `airQualityLevel` of the air quality sensor (`weather-service` 0.5.0). Needs `weather-service` 0.4.0 and `api-gateway-service` 0.6.0 or later |
| `GET` | `/home/weather/rain` | The rain told from the gauge (HAS-634): `raining` and `since`, `endedAt` once it is over, `amount` of the episode, `rate` in mm/h, `intensity` (`none`, `light`, `moderate`, `heavy`, `violent`), `lastHour`, `last24Hours` and `today` in mm, `measuredAt`, `stale` (the strip on every page, overview, weather), polled every 60 s by one resource for all. What is not known is left out and shown as not known. Needs `weather-service` 0.10.0 and `api-gateway-service` 0.16.0 or later; against an older one the rain card shows the 404 and the rest works |
| `GET` | `/home/weather/status` | How the service hears the station: its gateway (answers or not, when checked), when the station was last heard, `silent` after 30 min (weather), polled every 60 s; since HAS-431 `airSensor` - whether the air quality sensor answers, its silence and an open `smog` episode (`weather-service` 0.7.0) |
| `GET` | `/home/weather/history?metric=&from=&to=` | One metric over a range, averaged into buckets with `min` / `max` (weather: temperature, dew point, humidity, wind, gust, illuminance, precipitation, pressure, and since HAS-431 PM1, PM2.5 and PM10 - `weather-service` 0.6.0). Asked when the period changes, then every 3 min. An unknown metric is `UNKNOWN_METRIC` |
| `GET` | `/home/household/profiles` | The profiles of the household: the name, role, rooms and permissions of every active member, and nothing else (`database-service` 0.10.0 or later; the permissions from 0.11.0 - an older one sends none, and nobody then has the House heating tab). Asked at every start, whenever the page comes back into view, by the profile picker and when a personal link is opened - and after every change made on the Household page |
| `GET` | `/home/household` | The whole registry - every member, switched off or not, with phone, role, rooms, permissions and devices (household). By the Household page only, polled every 60 s while it is open and read again after every change |
| `POST` | `/home/household/member` | Adds a member, with role, rooms and permissions (household) |
| `PATCH` | `/home/household/member/{name}` | Changes the name, the phone and the role of a member (household). Sent only when one of them changed |
| `PUT` | `/home/household/member/{name}/rooms` | Replaces the rooms of a member, in display order (household). Sent only when the list changed |
| `PUT` | `/home/household/member/{name}/permissions` | Replaces the permissions of a member (household). Sent only when the list changed; needs `database-service` 0.11.0 or later |
| `POST` | `/home/household/member/{name}/activate`, `.../deactivate` | Switches a member on or off (household) |
| `DELETE` | `/home/household/member/{name}` | Removes a member with their devices (household), after a confirmation |
| `POST` | `/home/household/member/{name}/device` | Adds a device to a member (household) |
| `PATCH` | `/home/household/member/{name}/device?mac=` | Changes the device a member has under that MAC address (household) |
| `DELETE` | `/home/household/member/{name}/device?mac=` | Removes that device (household), after a confirmation |
| `GET` | `/home/blinds` | Every blind by room with its state, position, window and `schedulePausedSince` (rooms, blinds), polled every 10 s and right after every command; once a minute by the tile of the overview. Needs `blinds-service` 0.8.0 for the pause |
| `GET` | `/home/blinds/rooms/{room}` | The blinds of one room (my room), polled every 10 s and right after every command; an empty list for a room without blinds - then no card |
| `GET` | `/home/device/registry?room={room}&enabled=true` | The switched-on devices of one room (my room: its motion and presence sensors), every 60 s - the one read of the device registry outside the administration; only names and kinds are shown |
| `POST` | `/home/heating/rooms/{room}/heaters/{heater}/schedules` | A new period of a heater (the window of a room on the heating page, HAS-357): body `{days, startTime, endTime, temperature}`, the times `HH:mm`; the rooms are read again, the answer is not used. Needs `heating-service` 1.14.0 |
| `PUT` / `DELETE` | `/home/heating/schedules/{id}` | Changes a period whole (whether it is on stays) or removes it - `NOT_FOUND_SCHEDULE` on a removal counts as removed; the rooms are read again |
| `PUT` | `/home/heating/schedules/{id}/enabled?value=true\|false` | Switches a period on or off; the rooms are read again. `INVALID_SCHEDULE` (its reason only in `details`, never shown - every rule is checked first), `NOT_FOUND_SCHEDULE`, `NOT_FOUND_HEATER` and `NOT_FOUND_ROOM` have texts of their own |
| `POST` | `/home/blinds/{id}?command=open\|close\|stop&source=dashboard`, `/home/blinds/{id}/position?value=` | Moves a blind (rooms). No question first; its answer is not used: the blinds are read again |
| `PUT` / `DELETE` | `/home/blinds/{id}/schedule-pause` | Pauses the schedules of a blind until their next run, or ends the pause (rooms, blinds) |
| `POST` | `/home/blinds/rooms/{room}?command=open|close|stop&source=dashboard` | Moves every blind of a room (blinds); the whole house is every room with blinds, one after the other. The blinds it skipped are told |
| `GET` | `/home/blinds/schedules`, `/home/blinds/schedules/{id}/today` | The schedules of the blinds and what the engine makes of each today (blinds), the list and then each day one after the other, every 60 s |
| `POST` | `/home/blinds/schedules/{id}/enable`, `/disable` | Switches a schedule on or off (blinds); the schedules are read again |
| `GET` | `/home/calendar/days?from=&to=` | The days of the next 60 days of the house (blinds: the holidays on weekdays), every 15 min. Needs `database-service` 0.14.0 or later |
| `GET` | `/home/light` | Every light by room with its state, brightness, reachability and `heldUntil` (rooms), polled every 10 s and right after every command. Needs `light-service` 0.6.0 and `api-gateway-service` 0.8.0 or later |
| `GET` | `/home/aircon` | Every air conditioner with its state (overview tile, HAS-394), polled every minute |
| `GET` | `/home/aircon/automation` | When the empty house or a lost grid last switched the units off (overview tile), polled every minute |
| `GET` | `/home/aircon/rooms/{room}` | The units of a room (my room, HAS-394), polled every 10 s; a 404 with the code `NOT_FOUND_ROOM` means no card |
| `POST` | `/home/aircon/{id}?source=dashboard` | A command to a unit - power, mode, target, fan, quiet, turbo, sleep (my room, air conditioning); checked against a copy of `CommandRules` first; the units are read again at once and 2.5 s later |
| `GET` | `/home/aircon/rules` | The rule of every unit (air conditioning, HAS-395), polled every minute and read again after a write |
| `PUT`, `DELETE` | `/home/aircon/{id}/rules` | Writes the rule of a unit whole (checked against a copy of `RuleRules` first) or removes it after a question (air conditioning); a removal answered `NOT_FOUND_RULE` counts as removed |
| `POST` | `/home/aircon/{id}/filter-cleaned` | The filter of a unit cleaned, after a question (air conditioning); the units are read again. Needs `aircon-service` 0.11.0 or later |
| `GET` | `/home/aircon/{id}/runs?from=&to=` | The changes of a unit over the last 24 hours with who made them (air conditioning), asked only while they are open, then every minute |
| `GET` | `/home/aircon/power` | The two plugs of the units - power now, compressor, the energy of today, 7 and 30 days (air conditioning), polled every 30 s |
| `GET` | `/home/aircon/power/samples?plug=&from=&to=` | The draw of one plug in buckets over 24 or 48 hours (air conditioning), asked when the period changes, then every minute |
| `GET` | `/home/gate` | The driveway gate, the door station, the last ring and the last opening (gate), polled every 5 s - every 30 s for the overview. Needs `gate-service` 0.3.0 or later; the state of the driveway gate (`state`, `since`, HAS-555) 0.14.0, `lastCommandConfirmed` 0.15.0 - left out, nothing is shown |
| `POST` | `/home/gate/open?source=dashboard&member=` | Opens the driveway gate at once, with no question, the member of the profile with it (gate); read back at once and 5 s later. `OPEN_TOO_SOON`, `DEVICE_FAILED`, `UNKNOWN_MEMBER` and the other codes of `GateError` worded |
| `GET` | `/home/gate/garage` | Every garage gate with its state, since when, whether its Shelly answers and whether it reacted to the last pulse (gate, overview), polled every 5 s - every 30 s for the overview. Needs `gate-service` 0.8.0 or later |
| `POST` | `/home/gate/garage/{id}/pulse?source=dashboard&member=` | One pulse of a garage gate - it opens, stops or closes it alike -, at once, no question, never disabled after a press (gate) |
| `GET` | `/home/gate/garage/alerts` | The open alarms and warnings of the garage gates and the alarm of the driveway gate (gate), polled every 30 s and right after a pulse or an opening. Needs `gate-service` 0.10.0 or later, 0.16.0 for the driveway gate |
| `GET` | `/home/gate/events?from=&to=` | The rings, calls, unlocks, commands, garage moves and - from `gate-service` 0.15.0 - the moves of the driveway gate of 7 or 30 days, the newest first (gate), asked when the period changes, then every 30 s |
| `GET` | `/home/safety` | Every fire detector with its flags (alarm, online, battery, end of life, fault, muted, self test), model, firmware, last heard and whether its last command was confirmed, and the base stations (the banner of every page, the safety page, the overview, my room), polled every 30 s and right after a command. Needs `safety-service` 0.1.0 and `api-gateway-service` 0.13.0 or later |
| `POST` | `/home/media/amplifier/unlock?source=dashboard&member=` | Unlocks the amplifier, after a question, the member of the profile with it (the media page - the administrator, or a member with `amplifier_unlock`); sent once, **its answer is the outcome** - 202 the amplifier took the file - since the amplifier has no state to read back. The six codes of `AmplifierError` worded. Needs `media-service` 0.3.0 and the gateway 0.14.0 or later |
| `POST` | `/home/media/televisions/{id}/power?state=on\|off&source=dashboard&member=` | On or off of a television (the card of the LG or the Samsung on the media page, the administrator alone), at once with no question, sent once and the televisions read back - the service shows the new state with its next reading; its answer is not used. The codes of `TelevisionError` worded. Needs `media-service` 0.13.0 |
| `GET` | `/home/media/amplifiers` | The Denon AV receiver with its power state (its card on the media page, the administrator alone), polled every 15 s; a state left out is not known, never off. Needs `media-service` 0.13.0 |
| `POST` | `/home/media/amplifiers/{id}/power?state=on\|off&source=dashboard&member=` | On or off of the Denon, at once with no question, sent once and read back; its answer is not used. The codes of `AmplifierError` worded. Needs `media-service` 0.13.0 |
| `GET` | `/home/media/treadmill` | The plug of the treadmill and its television rule with the switch (the treadmill card of the media page, the administrator alone), polled every 15 s; an answer without `rule` is not known, never off. Needs `media-service` 0.9.0 |
| `PUT` | `/home/media/treadmill/automation` | The switch of the television rule of the treadmill, `{"enabled": bool}`, sent once with no question and read back; its answer is not used. `INVALID_AUTOMATION` worded. Needs `media-service` 0.9.0 |
| `GET` | `/home/media/treadmill/sessions?from=&to=` | The sessions of the treadmill of 7 or 30 days with their length and energy, the newest first (the use of the treadmill on the media page, the administrator alone), asked when the period changes, then every minute; an energy left out is shown as unknown. Needs `media-service` 0.8.0 |
| `GET` | `/home/media/treadmill/days?from=&to=` | The minutes, sessions and energy of the treadmill per day of 7 or 30 days (its chart on the media page), asked when the period changes, then every minute; a day not listed is no bar, never 0. Needs `media-service` 0.8.0 |
| `GET` | `/home/sauna` | The cabin of the sauna - the phase, the temperature with `measuredAt` and `stale`, the open session with, while heating, the forecast of its readiness (`readyForecastAt`, sauna-service 0.8.0 - left out unless the rise is steady), and the preheat plug with its automation (the Sauna page, the administrator alone), polled every 15 s; a temperature left out is no reading, never 0; a plug not reachable is not known, never off. Needs `sauna-service` 0.2.0, the preheat 0.5.0, its automation 0.6.0 |
| `GET` | `/home/sauna/temperature/history?from=&to=` | The temperature of the cabin for the session, 24 hours or 7 days (its chart), asked when the period changes, then every minute. Needs `sauna-service` 0.2.0 |
| `GET` | `/home/sauna/sessions?from=&to=` | The sessions of the last 365 days, the newest first (the sessions card, the chart and the cabin), every minute. Needs `sauna-service` 0.3.0 |
| `GET` | `/home/sauna/statistics` | The totals of every session and the months (the statistics card), every minute. Needs `sauna-service` 0.3.0 |
| `POST` | `/home/sauna/session/end?source=dashboard&member=` | Ends the open session by hand, after a question, the member of the profile with it; sent once, the sauna and the sessions read back, its answer not used. `NO_SESSION`, `UNKNOWN_MEMBER`, `REGISTRY_UNAVAILABLE` worded. Needs `sauna-service` 0.3.0 |
| `POST` | `/home/sauna/preheat?state=on\|off&source=dashboard&member=` | Switches the preheat plug of the vestibule - on after a question, off at once - the member of the profile with it; sent once, the sauna read back, its answer not used. `INVALID_STATE`, `UNKNOWN_MEMBER`, `REGISTRY_UNAVAILABLE`, `PREHEAT_UNREACHABLE` worded. Needs `sauna-service` 0.5.0 |
| `PUT` | `/home/sauna/preheat/automation` | The switch of the automation of the preheat (`{"enabled"}`), sent once, the sauna read back; never flipped by itself. `INVALID_AUTOMATION` worded. Needs `sauna-service` 0.6.0 |
| `POST` | `/home/safety/{id}/mute?source=dashboard`, `/home/safety/{id}/self-test?source=dashboard` | Mutes a detector or starts its self test, after a question (the safety page; the mute also on the banner for the administrator and on my room); the detectors are read back at once and 2.5 s later, the answer is not used. `NOT_FOUND_DETECTOR`, `COMMAND_TOO_SOON` worded. Needs `safety-service` 0.4.0 or later |
| `GET` | `/home/safety/status` | The technical monitor - the bases (reachable, last heard, signal, silent) and the open alerts (the safety page, the banner of the administrator), polled every 30 s for the administrator alone. Needs `safety-service` 0.3.0 or later |
| `GET` | `/home/safety/alarms?from=&to=` | The alarm episodes of 7 or 30 days, the newest first (safety), asked when the period changes, then every minute; `INVALID_RANGE` worded. Needs `safety-service` 0.2.0 or later |
| `GET`, `PUT` | `/home/safety/automation` | The switches of the reactions to an alarm - `lightsOn`, `blindsUp`, `airconOff` -, read every minute; a change sends the whole body and reads it back (safety). `INVALID_AUTOMATION` worded. Needs `safety-service` 0.5.0 or later |
| `GET` | `/home/safety/automation/runs?from=&to=` | The reactions the automation sent in 7 or 30 days (safety), asked when the period changes, then every minute. Needs `safety-service` 0.5.0 or later |
| `GET`, `POST` | `/home/aircon/power-cycle` | Whether the indoor plug may be power cycled now and the last cycle, polled every 30 s; the cycle itself after a question, with the member of the profile (air conditioning). Needs `aircon-service` 0.10.0 or later |
| `POST` | `/home/light/{id}?turn=on\|off&source=dashboard`, `/home/light/{id}/brightness?value=1..100&source=dashboard` | Switches a light by its registry id, sets the brightness of a dimmer or an rgbw light (rooms, the LEDs of the Sauna page). The rules engine holds a light changed from here; the lights are read again |
| `GET`, `POST` | `/home/light/rooms/{room}`, `/home/light/rooms/{room}?turn=on\|off&source=dashboard` | The lights of a room with its occupancy (my room, the Sauna page: every 10 s), and all of them switched at once ("All off", "Turn both off"), read back; the lights a command could not switch are named. Needs `light-service` 0.6.0 or later |
| `GET` | `/home/light/rooms/{room}/rules` | The rule of a room (my room: every 60 s; the editor of the rule: once, and again after a save); `404 NOT_FOUND_RULE` is a room without one. Needs `light-service` 0.6.0 or later |
| `PUT` / `DELETE` | `/home/light/rooms/{room}/rules` | Writes the rule of a room whole, or removes it (the editor of the rule, HAS-267); the rule is read again, the answer of the write is not used. `INVALID_RULE` names what the service refused only in `details`, which is never shown - the editor checks every rule of the service first |
| `PUT` | `/home/light/rooms/{room}/rules/resident-enabled` | The switch of the resident (my room, the editor of the rule); the rule is read again |
| `GET` | `/home/light/rooms/{room}/rules/runs?from=&to=` | What the rules engine sent in a room in the last 24 hours (the window of a room, the editor of the rule), every 60 s |
| `GET` | `/home/household/push-config` | The public VAPID key of the house (HAS-284), read when the notifications of a device are switched on or made anew; `{}` when the deployment has none, and the card says the house sends none yet. Needs `database-service` 0.18.0 or later |
| `PUT` | `/home/household/member/{name}/push-subscriptions` | Stores the Web Push subscription of this browser for the member (`endpoint`, `keys`, `userAgent`) - an upsert by the endpoint; also at every start while switched on. `409 MEMBER_SWITCHED_OFF` has a text of its own |
| `DELETE` | `/home/household/member/{name}/push-subscriptions?endpoint=` | Removes it when the switch is turned off, after the browser ended it |
| `GET` | `/home/household/member/{name}/requests?done=true` | The requests of the member of the profile - open, and done in the last 30 days (the requests page, HAS-411), every 60 s and right after a change; the same read of every other profile, one after the other, for what the member of the profile wrote for them. Needs `database-service` 0.22.0 |
| `POST` | `/home/household/member/{name}/requests` | Writes a request for that member: body `{text, author}`, the author the member of the profile; the text checked first as the service checks it |
| `PUT` | `/home/household/member/{name}/requests/{id}/done?member=` | Ticks a request off as the member of the profile; the list is read again |
| `DELETE` | `/home/household/member/{name}/requests/{id}` | Removes a request; `NOT_FOUND_REQUEST` counts as removed. The codes `INVALID_REQUEST`, `MEMBER_SWITCHED_OFF` and `NOT_FOUND_HOUSEHOLD_MEMBER` have texts |
| `GET` | `/home/household/waste/collections?from=&to=` | The waste collections of the year before, this one and the next - the date, the fractions, who confirmed the waste was out and when (the strip of every page, the waste page, overview), every 60 s and right after a change. Needs `database-service` 0.31.0, like the six below |
| `PUT` | `/home/household/waste/collections/{date}` | Adds a collection day or replaces its fractions (`{ "fractions": [...] }`, the waste page, the administrator); the days are read again. `INVALID_WASTE_SCHEDULE` has a text |
| `DELETE` | `/home/household/waste/collections/{date}` | Removes a collection day after a confirmation (the waste page, the administrator); `NOT_FOUND_WASTE_COLLECTION` counts as removed |
| `GET` | `/home/household/waste/recipients` | The names of the members the reminders and the strip are for, every 5 min and right after a change |
| `PUT` | `/home/household/waste/recipients` | Replaces the list of the recipients, a JSON array of names (the waste page, the administrator); `INVALID_WASTE_RECIPIENTS` has a text |
| `PUT` | `/home/household/waste/collections/{date}/put-out?member=` | Confirms the waste of the day is out, by the member of the profile, at once; the first confirmation stays. `NOT_FOUND_WASTE_COLLECTION` and `NOT_FOUND_HOUSEHOLD_MEMBER` have texts |
| `DELETE` | `/home/household/waste/collections/{date}/put-out` | Takes the confirmation back (the waste page, until 07:00 of the collection day) |
| `GET` | `/home/appliance` | The appliances of the household with their state, `finishedAt` and `awaitingSince` (the notice of every page, my room, overview), polled every 30 s and right after an acknowledgement. Needs `appliance-service` 0.3.0 and `api-gateway-service` 0.9.0 or later |
| `POST` | `/home/appliance/{id}/acknowledge?member=` | Marks a finished appliance as emptied (the notice, my room) - without `member` for the administrator's "Mute the reminders" on the notice (HAS-346: the cycle is nobody's chore); on my room also one still finishing (HAS-348, `appliance-service` 0.5.0: the cycle is then never announced) by the member of the profile in use, whom the household messages then name (HAS-347, `appliance-service` 0.4.0); the list is read again, the answer is not used. `409 NOTHING_TO_ACKNOWLEDGE`, `404 NOT_FOUND_APPLIANCE` and `400 UNKNOWN_MEMBER` have texts of their own |
| `GET` | `/home/appliance/reports/members?from=&to=` | The chores per member of whole months of the house (the appliances page), every 60 s; `INVALID_RANGE` has a text. Needs `appliance-service` 0.9.0 |
| `POST` | `/home/appliance/claims` | The chore of the appliance a tag is on, claimed by the member of the browser (the tag page, HAS-346): body `{piccData, cmac, member}`, sent once per read; the answer names the appliance and the member. `INVALID_TAG`, `REPLAYED_TAG`, `NOTHING_TO_CLAIM`, `NOT_FOUND_APPLIANCE` and `UNKNOWN_MEMBER` have texts of their own. Needs `appliance-service` 0.7.0 |
| `GET` | `/home/appliance/{id}/runs?from=&to=` | The cycles of one appliance that started in the range (appliances: the last 30 days of every appliance, one after the other, every 60 s - the counters and the lists read that one answer) |
| `GET` | `/home/appliance/{id}/samples?from=&to=` | The draw of the plug, a sample every 30 s (appliances: the last 24 or 48 hours of each appliance, every 60 s) |
| `GET` | `/home/device/registry?kind=appliance&enabled=true` | The appliances with their settings (appliances, read only, every 60 s) |
| `GET` | `/home/energy/flows` | Where the energy goes now and the day so far (energy: every 15 s; overview: every 60 s). The SOC beside the battery of the diagram is the read of `/home/energy/battery`. Needs `energy-service` 0.8.0 and `api-gateway-service` 0.10.0 or later |
| `GET` | `/home/energy/status` | The sources and the grid as the SOLAX sees it (energy: every 30 s; overview: every 60 s); since `energy-service` 0.19.0 `grid.frequency` and `grid.frequencyOff` (HAS-504); since 0.23.0 `inverter` - the settings of the SOLAX read from its dongle, for the mode while the reserve has none (HAS-519); since 0.25.0 `shedding` - the load shedding for the banner and the overview tile (HAS-527) |
| `GET` | `/home/energy/grid`, `/home/energy/inverters`, `/home/energy/battery` | The grid meter, both inverters and the battery now (energy, every 15 s; the battery also on the overview, every 60 s) |
| `GET` | `/home/energy/forecast` | The production forecast of the coming days (energy and overview, every 5 min). Needs `energy-service` 0.16.0; the categories are the service's, no band is copied |
| `GET` | `/home/energy/alerts` | The open alarms (energy, every 60 s). Needs `energy-service` 0.10.0 |
| `GET` | `/home/energy/outages?from=&to=` | The outages of the grid of the last year (energy, every 60 s) |
| `GET` | `/home/energy/battery/charge` | The charge going on with the battery now and the start the automation would plan (energy, every 10 s). Needs `energy-service` 0.13.0 |
| `POST` | `/home/energy/battery/charge?source=dashboard` | Starts a charge from the grid - **a write to the inverter** - with `{targetSoc, until}` (energy); the codes of the service have texts |
| `DELETE` | `/home/energy/battery/charge` | Stops the charge going on and sets the inverter back (energy) |
| `GET` | `/home/energy/battery/charge/runs?from=&to=` | The charges of the last 30 days (energy, every 60 s) |
| `GET` | `/home/energy/battery/reserve` | The battery reserve - the switch, the level, the end, what became of the last write (energy, every 10 s; the overview tile every 60 s). Needs `energy-service` 0.18.0, Back Up since 0.21.0; the real mode, Min SoC and Charge Battery To of the inverter (`inverter`) and `floorBelowLevel` since 0.23.0 (HAS-519) |
| `PUT` | `/home/energy/battery/reserve` | Writes the reserve whole - **a write to the inverter** - with `{enabled, level, until}` (energy); `INVALID_RESERVE` has a text |
| `GET`, `PUT` | `/home/energy/automation` | The switch and the settings of the charge before a planned outage, written whole and read again (energy, every 60 s); since `energy-service` 0.25.0 also `loadShedding`, the switch of the load shedding, which `PUT` leaves as stored; `INVALID_AUTOMATION` has a text |
| `PUT` | `/home/energy/automation/shedding` | The switch of the load shedding alone, `{enabled}`, read again (energy - turning it off while it lasts asks first). Needs `energy-service` 0.25.0 |
| `GET` | `/home/energy/shedding` | The load shedding and every plug of its list with its rule, state and power (energy, every 15 s). Needs `energy-service` 0.26.0 |
| `GET` | `/home/energy/outages/planned` | The outages Tauron announces for the house, with the planned start of the charge (energy, every 60 s) |
| `PUT` | `/home/energy/outages/planned/{id}/skip`, `.../unskip` | No automatic charge for an outage, or allowed again (energy) |
| `GET` | `/home/energy/history?metric=&from=&to=` | `pv-power`, `house-load`, `grid-power` and `battery-soc` over the period of the page (energy, every 3 min); since `energy-service` 0.20.0 also `grid-voltage-a|b|c`, `grid-current-a|b|c` and `grid-frequency` (HAS-507 - the currents and the frequency stored since 2026-11-24, a period before has no readings); `UNKNOWN_METRIC` and `INVALID_RANGE` have texts |
| `GET` | `/home/energy/days?from=&to=` | The closed days up to yesterday, 7 or 30 (energy, every 15 min) - since `energy-service` 0.17.0 with `elicznikImport` / `elicznikExport`, the meter of Tauron (HAS-417: the days card and the card of the meter, two calls) |
| `GET` | `/home/energy/elicznik?from=&to=` | One day of the meter of Tauron hour by hour, with the registers of the meter (energy: the window of a day, every 15 min). Needs `energy-service` 0.17.0 |
| `GET` | `/home/energy/months?year=` | The net-metering of a billing year (energy, every 15 min); since `energy-service` 0.17.0 the months of the meter of Tauron (`elicznik*`) settled beside it |
| `GET` | `/home/device/registry` | Every device of the house with its room, kind, vendor and binding (devices, rooms). By the Devices and the Rooms page only, polled every 60 s while it is open and read again after every change. Needs `database-service` 0.12.0 and `api-gateway-service` 0.5.0 or later |
| `POST` | `/home/device/registry` | Registers a device (devices); needs `database-service` 0.13.0 or later, like the three below - and 0.15.0 or later for a `push button` (its SDK knows the kind; an older one answers a 400 without a code) |
| `PUT` | `/home/device/registry/{id}` | Replaces a device with the whole form - the registry has no partial update, so what it holds and this version does not know is sent back with it (devices). Not sent for a form nothing was changed in |
| `POST` | `/home/device/registry/{id}/enable`, `.../disable` | Switches a device on or off for the services (devices) |
| `DELETE` | `/home/device/registry/{id}` | Removes a device (devices), after a confirmation; an opening sensor that blinds or a gate still name is refused (`409 DEVICE_CONFLICT`, `database-service` 0.16.0, a gate from 0.27.0) and not offered |

What the application relies on, in every call:

- **Errors** come in the shared contract of `cholewa-commons` (`{"errors":[{"message", "code"}]}`).
  The status survives any body - none, HTML from a proxy, JSON of another shape - and what a
  failing service (5xx) says about itself is never shown on screen. The message of a refused
  request (4xx) is shown exactly as sent - in English, also when the interface is Polish, and
  never run through the translations. Where a refusal carries a `code` the page knows, the page
  says it in its own words instead, in the language of the interface: the Household page does
  for the five codes of the household registry (`NOT_FOUND_HOUSEHOLD_MEMBER`,
  `HOUSEHOLD_CONFLICT`, `INVALID_HOUSEHOLD_MEMBER`, `DEVICE_EXIST`, `NOT_FOUND_MEMBER_DEVICE`).
- **The changes of the household registry go one after the other**, and never two at a time:
  every write there stores the whole row. The answer of a write is not used - the registry is
  read again - and a write that got no answer is told as "may have been carried out".
- **Date-times** are `LocalDateTime` values: the wall-clock time of the house, without an offset.
  They are displayed exactly as sent and never converted to the zone of the browser, so a phone
  abroad on VPN still shows house time.
- **How long ago** a date-time was is worked out in the time zone of the house
  (`Europe/Warsaw`, in the configuration of the application): the value carries no offset, and
  the age has to be the same on a phone abroad.
- **Missing is not "off"**: a field the answer does not carry is shown as unknown - "no status
  yet", "nothing measured yet" - never as a device that stands or water that is warm enough.
- **Two things the hot water cannot know from the API**: the band of 38 / 42 °C is a copy of two
  constants of `water-service`, which no endpoint exposes; and the temperatures carry no time of
  measurement, so the page shows when it last *asked*, and a sensor that fell silent keeps
  reading as current.
- **Timeouts**: a call that gets no answer within 10 s is aborted and reported as a connection
  failure, so a backend that accepts a request and never answers cannot leave a view loading
  forever.
- **A change is never assumed to have worked - or to have failed**: after `POST /home/heating`
  the state is read again, whatever the change answered, and the page shows that. A change
  that got no answer is told as "may not have been carried out", and the notice goes once the
  house is in the state that was asked for.
- **The range of a report** is two local date-times of the house, from a midnight to the
  midnight after the last day, at most 366 days; the running day is included, and the reports
  end by themselves at the last check (`observedUntil`). The name of a resident is
  percent-encoded into the path. `GET /home/presence/clients` is never called.
- **Only the observed part of a report is drawn**: a day outside `observedFrom` ..
  `observedUntil` gets no row, the part of a day outside it is hatched, and the page says where
  the history begins. Time the detection was down *in the middle* of the history reads as empty
  in the answer of the service itself - the page says so under the list of the house.
- **What the rooms show is what `heating-service` says, and nothing it leaves out is guessed.**
  The service omits whatever it has not measured, heard from a relay or decided yet: such a
  heater reads "no status yet", such a room "No reading yet" - never "off" or a zero. Right
  after a deploy of `heating-service` most rooms therefore show a temperature and heaters
  without a status, until their sensors report again. The **target** is the service's
  `scheduledTemperature` (for a room with two heaters the higher one); the page works nothing
  out from the schedules with the clock of the browser. **"Calls for heat"** is the service's
  `inSchedule`: a period is on *and* the room is colder than it asks - with the heating
  switched off a heater can call for heat and stay off. The week of a heater is placed by the
  clock of the house, also on a phone abroad. A period the page cannot draw - an unknown day, a
  cooling period - is counted under the week, not dropped in silence.
- **The state of a room is the first of these that holds** (HAS-353, `roomState`): the heating of
  the house switched off; a window or a door holding the room; a heater working; warm enough (a schedule covers the
  room and it is as warm as asked - also while a heater has no status, HAS-440); not known (no
  temperature, or a heater whose relay has not answered - missing is never "off"); waiting (a
  schedule covers the room and it is colder than asked); no schedule now. "A schedule
  covers the room" is `scheduledTemperature` being there, not `inSchedule` (which the service sets
  only below the target). My room does not read the switch of the house - only a member allowed to
  switch it asks for it - so there a room tells its own state.
- **Which room is on which floor is a list in this application** (`FLOORS`,
  `features/heating/floors.ts`), by the room identifiers of `smart-home-sdk`; the service
  knows no floors. A room the list does not name is shown all the same, under "Other".
- **The rooms of a member are the registry's, the data of a room the heating service's.** "My
  room" asks `heating-service` for each room by the identifier `database-service` gives the
  profile. Nothing makes the two agree: a room the heating service does not have is told as
  that, in words, not as a failure - and a room it has but knows little about (one whose
  radiator is switched elsewhere, say) shows exactly that little: no reading, a heater without
  a status, no schedule.
- **Two things the heating page cannot know from the API**: after how long a sensor counts as
  silent (a setting of `heating-service`, a day unless changed - the page does not name the
  number), and *which* rooms are being heated - the answer is one flag for the whole house.
- **No answer is kept**: every call carries the header `ngsw-bypass`, which sends it past the
  service worker untouched. The gateway ignores the header.
- **Out of reach**: two calls in a row without any answer raise the banner "No connection to
  the house" - one is not enough, because a single service that hangs looks the same while the
  house is fine; after the first, the profiles are asked for at once, which settles it. Any
  answer, a failing service included, takes the banner away - what failed is then told by the
  view that asked. While the banner is up the profiles are asked for every 30 s.
- **Polling** stops while the browser tab is hidden and resumes at once when it is back; every
  view shows how old its data is and marks it once it can no longer be trusted.

# Container image

`release.yml` builds the image on every GitHub release and pushes it to Docker Hub as
`magikabdul/web-application:<tag>` (and `latest`). A manual run takes an existing tag and
rebuilds exactly that tag. The application is built inside the image;
the release tag and the commit are stamped into it and shown on the **About** page.

| | |
|---|---|
| Port | `8080` (the image runs as a non-root user and needs only `/tmp` writable) |
| Health | `GET /healthz` - used by the Kubernetes probes |
| Deep links | any path without a file falls back to `index.html`, so `/about` can be opened or reloaded directly |
| Caching | files the build names with a content hash are immutable; everything else is revalidated on every load - `index.html`, and the service worker with its list of files (`ngsw-worker.js`, `ngsw.json`), which is how a new release reaches a browser that keeps the application |
| Manifest | `/manifest.webmanifest`, served as `application/manifest+json` |
| Security headers | a `Content-Security-Policy` allowing this origin only, plus `nosniff`, `frame-ancestors 'none'` and a no-referrer policy |
| Logs | one JSON object per request on stdout |

The image is tested in CI before it can be released: it is built, started with a read-only
root filesystem, and opened in a real browser, which checks that the application runs under
its Content-Security-Policy, that it starts again with the network cut off, and that it notices
a version deployed since. The service worker exists in a production build only - the dev server
and the mock API run without one - so this is the one place it is tested.

```bash
docker build --build-arg APP_VERSION=0.0.0-local -t web-application:local .
docker run --rm --read-only --tmpfs /tmp -p 8080:8080 web-application:local
IMAGE_URL=http://localhost:8080 npm run e2e      # the same smoke test CI runs
```

The Kubernetes manifest (Service, Deployment, Ingress) lives in the private `deployment-tools`
repository, next to those of the services.
