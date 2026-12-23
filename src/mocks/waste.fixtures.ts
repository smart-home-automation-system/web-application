import { readText } from '../app/core/storage/browser-storage';
import { WasteCollection } from '../app/data-access/waste/waste-api';
import type { MockReply } from './handlers';
import { householdRegistry } from './household.fixtures';
import { houseTime } from './house-time';

/**
 * The waste collections of the mock house (HAS-627), as database-service 0.31.0 answers them: a schedule laid out
 * around today - twelve days gone by and eleven to come, 14 days apart, the fractions in turn. The next collection is
 * in five days, so no page of the mock carries the strip unasked.
 *
 * `localStorage['mock-waste']` moves it: a number - the days left to the next collection (`1`: tomorrow, the strip
 * from noon on; `2`: the Saturday of the advance reminder of a Monday) -, `confirmed` - tomorrow, put out by Borys -
 * or `empty`, a schedule nobody has written yet. Aurelia and Borys are the recipients of the reminders.
 *
 * A confirmation and its undo change what the next read answers until a reload, refused with the codes of the service.
 */
const APART = 14;
const BEFORE = 12;
const AFTER = 11;
const DAY_S = 86_400;
const TURNS: readonly (readonly string[])[] = [
  ['mixed', 'bio', 'selective'],
  ['bio'],
  ['mixed', 'selective', 'bulky'],
  ['bio', 'textiles'],
  ['mixed', 'christmas trees'],
];

type PutOut = Pick<WasteCollection, 'putOutAt' | 'putOutBy'>;

/** What was confirmed or taken back since the page was loaded; an empty mark is one taken back. */
const changed = new Map<string, PutOut>();

/** The schedule as it started - for a unit test that changed it. */
export function resetWaste(): void {
  changed.clear();
}

export const wasteRecipients: readonly string[] = ['Aurelia', 'Borys'];

/** `GET /home/household/waste/collections`: `from` included, `to` not, by date. */
export function wasteCollections(
  from: string | null,
  to: string | null,
  fresh: boolean,
): WasteCollection[] {
  return fresh
    ? []
    : schedule().filter(
        ({ date = '' }) => (from === null || date >= from) && (to === null || date < to),
      );
}

export function putOutWaste(date: string, member: string | null): MockReply {
  const known = householdRegistry().find(
    ({ name }) => name.toLowerCase() === (member ?? '').toLowerCase(),
  );
  if (known === undefined) {
    return refused('NOT_FOUND_HOUSEHOLD_MEMBER', 'Household member not found');
  }
  const day = schedule().find((candidate) => candidate.date === date);
  if (day === undefined) {
    return refused('NOT_FOUND_WASTE_COLLECTION', 'Waste collection not found');
  }
  // the first confirmation stays
  if (day.putOutAt === undefined) {
    changed.set(date, { putOutAt: houseTime(new Date(), 0), putOutBy: known.name });
  }
  return { status: 204, body: null };
}

export function undoWaste(date: string): MockReply {
  if (!schedule().some((candidate) => candidate.date === date)) {
    return refused('NOT_FOUND_WASTE_COLLECTION', 'Waste collection not found');
  }
  changed.set(date, {});
  return { status: 204, body: null };
}

function schedule(): WasteCollection[] {
  const scenario = readText('mock-waste');
  if (scenario === 'empty') {
    return [];
  }
  const now = new Date();
  const confirmed = scenario === 'confirmed';
  const next = confirmed ? 1 : Number(scenario ?? 5);
  return Array.from({ length: BEFORE + 1 + AFTER }, (_, index) => {
    const turn = index - BEFORE;
    const daysAway = next + turn * APART;
    const date = houseTime(now, -daysAway * DAY_S).slice(0, 10);
    const marks = changed.get(date) ?? startingMark(turn, daysAway, confirmed, now);
    return { date, fractions: TURNS[(index + 3) % TURNS.length], ...marks };
  });
}

/** Every third day gone by was confirmed by nobody; the others the evening before, by the two in turn. */
function startingMark(turn: number, daysAway: number, confirmed: boolean, now: Date): PutOut {
  if (turn === 0 && confirmed) {
    return { putOutAt: houseTime(now, 20 * 60), putOutBy: 'Borys' };
  }
  if (turn >= 0 || turn % 3 === 0) {
    return {};
  }
  const eve = houseTime(now, (1 - daysAway) * DAY_S).slice(0, 10);
  return {
    putOutAt: `${eve}T19:${20 - turn}:12.482913`,
    putOutBy: turn % 2 === 0 ? 'Aurelia' : 'Borys',
  };
}

function refused(code: string, message: string): MockReply {
  return { status: 404, body: { errors: [{ message, code }] } };
}
