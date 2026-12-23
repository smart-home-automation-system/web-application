import { sameName } from '../../core/profile/profile';
import { parseHouseDateTime } from '../../core/time/house-date-time';
import { FailedWasteChange, WasteCollection } from '../../data-access/waste/waste-api';
import { DisplayText } from '../../i18n/messages';
import { WASTE_FRACTIONS, isWasteFraction, wasteFailureText } from './waste-labels';

/** The strip appears at this time of the day before a collection (accepted by the owner, 2026-12-22). */
export const STRIP_FROM = '12:00:00';
/** ... and goes at this time of the collection day, with the undo: the truck may have come. */
export const STRIP_UNTIL = '07:00:00';

/** A confirmation of a day: when, and by whom - `undefined` while the answer does not say. */
export interface PutOut {
  readonly at: string;
  readonly by: string | undefined;
}

/** One collection day on screen. */
export interface WasteDay {
  readonly date: string;
  /** In the order the dashboard names them; `undefined` when the answer does not say - never "none". */
  readonly fractions: readonly string[] | undefined;
  /** `undefined` while nobody confirmed: the service leaves out a mark that was never set. */
  readonly putOut: PutOut | undefined;
}

/** The days of the answer by date; `undefined` when it is no list - not the same as an empty schedule. */
export function toWasteDays(
  answer: readonly WasteCollection[] | null | undefined,
): readonly WasteDay[] | undefined {
  if (!Array.isArray(answer)) {
    return undefined;
  }
  return (answer as readonly WasteCollection[])
    .flatMap((day): WasteDay[] => {
      const { date } = day;
      return typeof date === 'string' && parseHouseDateTime(`${date}T00:00`) !== undefined
        ? [{ date, fractions: fractionsOf(day.fractions), putOut: putOutOf(day) }]
        : [];
    })
    .sort((first, second) => first.date.localeCompare(second.date));
}

function fractionsOf(fractions: unknown): readonly string[] | undefined {
  if (!Array.isArray(fractions)) {
    return undefined;
  }
  const named = fractions.filter((fraction): fraction is string => typeof fraction === 'string');
  if (named.length === 0) {
    return undefined;
  }
  const place = (fraction: string) =>
    isWasteFraction(fraction) ? WASTE_FRACTIONS.indexOf(fraction) : WASTE_FRACTIONS.length;
  return named.sort((first, second) => place(first) - place(second));
}

function putOutOf(day: WasteCollection): PutOut | undefined {
  return typeof day.putOutAt === 'string'
    ? { at: day.putOutAt, by: typeof day.putOutBy === 'string' ? day.putOutBy : undefined }
    : undefined;
}

/** The collections of today and later, the next one first. `today` is `houseDay` of the house now. */
export function upcomingDays(days: readonly WasteDay[], today: string): readonly WasteDay[] {
  return days.filter((day) => day.date >= today);
}

/** The collections before today, the last one first. */
export function pastDays(days: readonly WasteDay[], today: string): readonly WasteDay[] {
  return days.filter((day) => day.date < today).reverse();
}

/** Whole days from `today` to `date`, both days of the house. */
export function daysUntil(date: string, today: string): number {
  return Math.round((dayNumber(date) - dayNumber(today)) / DAY_MS);
}

/** "today", "tomorrow", "in 5 days". */
export function daysLeftText(date: string, today: string): DisplayText {
  const days = daysUntil(date, today);
  if (days <= 0) {
    return { key: 'waste.today' };
  }
  return days === 1 ? { key: 'waste.tomorrow' } : { key: 'waste.inDays', params: { count: days } };
}

/**
 * True from 12:00 of the day before a collection until 07:00 of its day - the only time the strip shows and a
 * confirmation can be taken back. `now` is the wall clock of the house (`houseDateTimeAt`): texts of one form, compared
 * as they are. The Saturday of the advance reminder of a Monday is two days before, so it is never inside.
 */
export function inPutOutWindow(date: string, now: string): boolean {
  return now >= `${dayBefore(date)}T${STRIP_FROM}` && now < `${date}T${STRIP_UNTIL}`;
}

/** The collection the strip asks about: inside its window and confirmed by nobody. */
export function dayToPutOut(days: readonly WasteDay[], now: string): WasteDay | undefined {
  return days.find((day) => day.putOut === undefined && inPutOutWindow(day.date, now));
}

/** The names on the list of the recipients; `undefined` when the answer is no list - not the same as nobody. */
export function recipientNames(recipients: unknown): readonly string[] | undefined {
  return Array.isArray(recipients)
    ? recipients.filter((name): name is string => typeof name === 'string' && name !== '')
    : undefined;
}

/** Whether the strip is for this member: only the recipients of the reminders, and nobody while they are not known. */
export function isRecipient(recipients: unknown, member: string | undefined): boolean {
  return (
    member !== undefined &&
    recipientNames(recipients)?.some((name) => sameName(name, member)) === true
  );
}

/**
 * The words of the last failed change of this day - gone once the day is in the state asked for, whoever brought it
 * there.
 */
export function failureOfDay(
  failure: FailedWasteChange | undefined,
  day: WasteDay,
): DisplayText | undefined {
  if (failure?.date !== day.date) {
    return undefined;
  }
  const isOut = day.putOut !== undefined;
  return isOut === (failure.kind === 'putOut') ? undefined : wasteFailureText(failure);
}

const DAY_MS = 86_400_000;

function dayNumber(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

function dayBefore(date: string): string {
  return new Date(dayNumber(date) - DAY_MS).toISOString().slice(0, 10);
}
