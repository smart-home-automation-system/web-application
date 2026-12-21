import { parseHouseDateTime } from '../../core/time/house-date-time';
import { isRecord } from '../../core/util/is-record';
import { PreheatAutomation, SaunaPreheat, SaunaState } from '../../data-access/sauna/sauna-api';
import { PowerState } from '../media/media-power';

/** The automation of the preheat as the card shows it; a flag the answer leaves out is `undefined` - never false. */
export interface PreheatAutomationView {
  /** The switch; `undefined` until the service read it - no switch offered then. */
  readonly enabled?: boolean;
  /** `false`: the automation only decides and logs (`sauna.preheat.automatic` false in the manifest; production until HAS-613). */
  readonly automatic?: boolean;
}

/** The preheat card: the plug, the open preheat and its automation. */
export interface PreheatView {
  /** The answer has the plug (sauna-service >= 0.5.0); `false` for no answer or an older service. */
  readonly known: boolean;
  /** The plug answered within 2 minutes; `undefined` when not said. */
  readonly reachable?: boolean;
  /** The output of the plug - `unknown` while it is not reachable or not said, never off. */
  readonly power: PowerState;
  /** The draw of the plug in W. */
  readonly watts?: number;
  /** When the timer of the plug switches it off by itself. */
  readonly safetyOffAt?: string;
  /** The open preheat of the service: since when, and why (`manual`, `session` or a word of a newer service). */
  readonly since?: string;
  readonly reason?: string;
  /** When a preheat by hand ends by itself. */
  readonly endsAt?: string;
  /** `undefined` against a service older than 0.6.0. */
  readonly automation?: PreheatAutomationView;
}

const dateTime = (value: unknown): string | undefined =>
  typeof value === 'string' && parseHouseDateTime(value) !== undefined ? value : undefined;

const flag = (value: unknown): boolean | undefined =>
  typeof value === 'boolean' ? value : undefined;

function powerOf(on: boolean | undefined): PowerState {
  if (on === undefined) {
    return 'unknown';
  }
  return on ? 'on' : 'off';
}

/**
 * `preheat` of `GET /sauna` as the card shows it. Nothing checks an answer at runtime: a plug not reachable - or a
 * reachable one without `on` - is "not known", never off; a draw that is not a finite number is left out; a time that is
 * no date-time of the house is left out; an answer without `automation` (a service before 0.6.0) offers no switch.
 */
export function toPreheatView(answer: SaunaState | null | undefined): PreheatView {
  const read: unknown = isRecord(answer) ? (answer as SaunaState).preheat : undefined;
  const preheat: SaunaPreheat | undefined = isRecord(read) ? (read as SaunaPreheat) : undefined;
  if (preheat === undefined) {
    return { known: false, power: 'unknown' };
  }
  const reachable = flag(preheat.reachable);
  const on = reachable === true ? flag(preheat.on) : undefined;
  const automation = isRecord(preheat.automation)
    ? {
        enabled: flag((preheat.automation as PreheatAutomation).enabled),
        automatic: flag((preheat.automation as PreheatAutomation).automatic),
      }
    : undefined;
  return {
    known: true,
    reachable,
    power: powerOf(on),
    watts:
      reachable === true && typeof preheat.power === 'number' && Number.isFinite(preheat.power)
        ? preheat.power
        : undefined,
    safetyOffAt: reachable === true ? dateTime(preheat.safetyOffAt) : undefined,
    since: dateTime(preheat.since),
    reason: typeof preheat.reason === 'string' ? preheat.reason : undefined,
    endsAt: dateTime(preheat.endsAt),
    automation,
  };
}
