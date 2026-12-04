import { houseInstant, parseHouseDateTime } from '../../core/time/house-date-time';
import { Television, TelevisionDay, TelevisionSession } from '../../data-access/media/media-api';
import { DisplayText, MessageKey } from '../../i18n/messages';

/** The vendors of media-service in our words; one this version does not know is printed as it came. */
const VENDORS: Readonly<Record<string, MessageKey>> = {
  lg: 'television.vendor.lg',
  samsung: 'television.vendor.samsung',
};

const own = (words: Readonly<Record<string, MessageKey>>, word: string): MessageKey | undefined =>
  Object.hasOwn(words, word) ? words[word] : undefined;

function wordOf(words: Readonly<Record<string, MessageKey>>, word: string): DisplayText {
  const key = own(words, word);
  return key ? { key } : { literal: word };
}

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

const seconds = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.round(value) : undefined;

/** The state of a television: what the service did not say is `unknown` - never off. */
export type TelevisionState = 'on' | 'off' | 'unknown';

/** A television as its card shows it; a field the answer leaves out is `undefined`. */
export interface TelevisionView {
  readonly id: number;
  readonly vendor?: DisplayText;
  /**
   * The room of the registry by its identifier, as everywhere in the application - the row of the page, named in its
   * strip and never in the card (owner, the preview of HAS-536).
   */
  readonly room?: string;
  readonly state: TelevisionState;
  readonly since?: string;
  readonly checkedAt?: string;
  /** The input while on, in our words where it is one we know ("HDMI 2"), the id of an application as it came. */
  readonly input?: DisplayText;
  readonly todaySeconds?: number;
}

/** `HDMI_2` is "HDMI 2"; anything else - the id of an application - is printed as it came. */
export function inputText(input: string): DisplayText {
  const hdmi = /^HDMI_(\d+)$/i.exec(input);
  return hdmi ? { key: 'television.hdmi', params: { port: hdmi[1] } } : { literal: input };
}

export function toTelevisionView(television: Television): TelevisionView {
  const vendor = text(television.vendor);
  const state =
    television.state === 'on' || television.state === 'off' ? television.state : 'unknown';
  const input = state === 'on' ? text(television.input) : undefined;
  return {
    id: television.id,
    vendor: vendor === undefined ? undefined : wordOf(VENDORS, vendor),
    room: text(television.room),
    state,
    // a since of a state not known would read as its own state - never shown without one
    since: state === 'unknown' ? undefined : text(television.since),
    checkedAt: text(television.checkedAt),
    input: input === undefined ? undefined : inputText(input),
    todaySeconds: seconds(television.todaySeconds),
  };
}

/** The televisions of an answer as their cards show them; an entry without its id cannot be asked for its history. */
export function toTelevisionViews(
  answer: readonly Television[] | null | undefined,
): readonly TelevisionView[] {
  return (Array.isArray(answer) ? answer : [])
    .filter(
      (television): television is Television =>
        typeof television === 'object' &&
        television !== null &&
        Number.isInteger(television.id) &&
        television.id > 0,
    )
    .map(toTelevisionView);
}

/** A length of time in words: "2 h 15 min", "15 min", "under a minute" - and 0 is "0 min", it was not on. */
export function durationText(total: number): DisplayText {
  if (total > 0 && total < 60) {
    return { key: 'television.duration.underMinute' };
  }
  const hours = Math.floor(total / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  return hours > 0
    ? { key: 'television.duration.hoursMinutes', params: { hours, minutes } }
    : { key: 'television.duration.minutes', params: { minutes } };
}

/** A session as a row of the list: its start, its end - none while it lasts - and its length. */
export interface SessionRow {
  readonly startedAt: string;
  readonly endedAt?: string;
  readonly seconds?: number;
  readonly ongoing: boolean;
}

/**
 * The sessions of an answer as rows, the newest first; a session without its start is left out - it could not be
 * placed. `undefined` for an answer without its list: which sessions there were is not known - not "none".
 */
export function toSessionRows(
  sessions: readonly TelevisionSession[] | null | undefined,
  timeZone: string,
): readonly SessionRow[] | undefined {
  if (!Array.isArray(sessions)) {
    return undefined;
  }
  const at = (value: string) => {
    const parsed = parseHouseDateTime(value);
    return parsed ? houseInstant(parsed, timeZone) : 0;
  };
  return sessions
    .filter((session) => typeof session === 'object' && session !== null)
    .flatMap((session): SessionRow[] => {
      const startedAt = text(session.startedAt);
      if (startedAt === undefined || parseHouseDateTime(startedAt) === undefined) {
        return [];
      }
      const endedAt = text(session.endedAt);
      return [
        { startedAt, endedAt, seconds: seconds(session.seconds), ongoing: endedAt === undefined },
      ];
    })
    .sort((left, right) => at(right.startedAt) - at(left.startedAt));
}

/** The days of a period, from `from` to `to`, both included, as dates of the house. */
export function daysBetween(from: string, to: string): readonly string[] {
  const days: string[] = [];
  const end = Date.parse(`${to}T00:00:00Z`);
  for (let day = Date.parse(`${from}T00:00:00Z`); day <= end; day += 24 * 60 * 60 * 1_000) {
    days.push(new Date(day).toISOString().slice(0, 10));
  }
  return days;
}

/**
 * The hours of every day of the period, one bar each; a day the answer does not list - or lists without its seconds -
 * is `null`, no bar: not known, never 0.
 */
export function hoursPerDay(
  days: readonly string[],
  answer: readonly TelevisionDay[] | null | undefined,
): readonly (number | null)[] {
  const known = new Map<string, number>();
  for (const day of Array.isArray(answer) ? answer : []) {
    const date = text(day?.date);
    const value = seconds(day?.seconds);
    if (date !== undefined && value !== undefined) {
      known.set(date, value);
    }
  }
  return days.map((day) => {
    const value = known.get(day);
    return value === undefined ? null : Math.round((value / 3_600) * 100) / 100;
  });
}

/** The sum of the known days of a period, in seconds; `undefined` when none of them is known. */
export function totalSeconds(
  answer: readonly TelevisionDay[] | null | undefined,
): number | undefined {
  const values = (Array.isArray(answer) ? answer : [])
    .map((day) => seconds(day?.seconds))
    .filter((value): value is number => value !== undefined);
  return values.length === 0 ? undefined : values.reduce((sum, value) => sum + value, 0);
}

/** How a translation is asked for: `TranslocoService.translate`, kept out of this file of pure functions. */
export type Translate = (
  key: MessageKey,
  params?: Readonly<Record<string, string | number>>,
) => string;

/** The vendor of a television in words - "LG"; one this version does not know as it came. */
export function vendorWord(view: TelevisionView, translate: Translate): string {
  const vendor = view.vendor;
  if (vendor === undefined) {
    return '?';
  }
  return vendor.key === undefined ? vendor.literal : translate(vendor.key);
}

/**
 * The name of a television: "LG television" - never its room, which the strip of its row says (owner, the preview
 * of HAS-536).
 */
export function televisionName(view: TelevisionView, translate: Translate): string {
  return translate('television.title', { vendor: vendorWord(view, translate) });
}

/** The televisions of one room - a row of the page (owner, the preview of HAS-536: a row is a room, as on Rooms). */
export interface TelevisionRoom {
  /** The identifier of the registry; `undefined` for televisions the service names no room of. */
  readonly room?: string;
  readonly televisions: readonly TelevisionView[];
}

/** The televisions by their room, the rooms in the order their first television comes in the answer. */
export function televisionRooms(views: readonly TelevisionView[]): readonly TelevisionRoom[] {
  const rooms = new Map<string | undefined, TelevisionView[]>();
  for (const view of views) {
    rooms.set(view.room, [...(rooms.get(view.room) ?? []), view]);
  }
  return [...rooms].map(([room, televisions]) => ({ room, televisions }));
}
