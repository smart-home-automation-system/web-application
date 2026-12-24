import { parseHouseDateTime } from '../../core/time/house-date-time';
import { DisplayText, MessageKey } from '../../i18n/messages';
import { Rain } from './weather-api';

/**
 * The rain as the views show it. **What the answer leaves out, or gives as something else than
 * it should be, is `undefined`** - an unknown rain is never "no rain" and an unknown amount never
 * 0 mm. The flag of a wet sensor is not here on purpose: it is no rain.
 */
export interface RainReading {
  /** Whether an episode of rain is open; `undefined` when the service does not know. */
  readonly raining?: boolean;
  /** House wall-clock time the open or the last episode started. */
  readonly since?: string;
  /** House wall-clock time the last episode ended; only once it is over. */
  readonly endedAt?: string;
  /** mm that fell in the open or the last episode. */
  readonly amount?: number;
  /** mm/h over the last 10 minutes. */
  readonly rate?: number;
  /** The word of the service for that rate, worded by `rainIntensityText`. */
  readonly intensity?: string;
  /** mm */
  readonly lastHour?: number;
  /** mm */
  readonly last24Hours?: number;
  /** mm since midnight */
  readonly today?: number;
  /** House wall-clock time the gauge was last heard. */
  readonly measuredAt?: string;
  /** Not heard for longer than the silence the service alerts on. Absent is not stale. */
  readonly stale: boolean;
}

const amountOf = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;
const timeOf = (value: unknown): string | undefined =>
  typeof value === 'string' && parseHouseDateTime(value) ? value : undefined;

/** Reads the answer of `GET /home/weather/rain`, which nothing checks at runtime. */
export function toRainReading(answer: Rain | null | undefined): RainReading {
  const rain: Rain = typeof answer === 'object' && answer !== null ? answer : {};
  return {
    raining: typeof rain.raining === 'boolean' ? rain.raining : undefined,
    since: timeOf(rain.since),
    endedAt: timeOf(rain.endedAt),
    amount: amountOf(rain.amount),
    rate: amountOf(rain.rate),
    intensity:
      typeof rain.intensity === 'string' && rain.intensity !== '' ? rain.intensity : undefined,
    lastHour: amountOf(rain.lastHour),
    last24Hours: amountOf(rain.last24Hours),
    today: amountOf(rain.today),
    measuredAt: timeOf(rain.measuredAt),
    stale: rain.stale === true,
  };
}

const INTENSITY_LABELS: ReadonlyMap<string, MessageKey> = new Map<string, MessageKey>([
  // a pause inside an open episode: nothing fell for 10 minutes, the rain is not over yet
  ['none', 'weather.rain.intensity.none'],
  ['light', 'weather.rain.intensity.light'],
  ['moderate', 'weather.rain.intensity.moderate'],
  ['heavy', 'weather.rain.intensity.heavy'],
  ['violent', 'weather.rain.intensity.violent'],
]);

/** The intensity in words; a word this version does not know is printed as it came. */
export function rainIntensityText(intensity: string): DisplayText {
  const key = INTENSITY_LABELS.get(intensity);
  return key === undefined ? { literal: intensity } : { key };
}
