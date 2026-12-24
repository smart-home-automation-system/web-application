import { readText } from '../app/core/storage/browser-storage';
import { Rain } from '../app/data-access/weather/weather-api';
import { houseTime } from './house-time';

/** A `LocalDateTime` of the house without fractions, as `weather-service` prints it. */
const at = (now: Date, secondsAgo: number) => houseTime(now, secondsAgo).slice(0, 19);

const MINUTE = 60;
const HOUR = 60 * MINUTE;

/**
 * `GET /home/weather/rain` (`weather-service` 0.10.0), in the shape of a real answer. By default the
 * rain is over since yesterday, as the dry afternoon of the mock weather; `localStorage['mock-rain']`
 * shows the other states (HAS-634):
 *
 * - `raining` - a light rain for two hours, `heavy` and `violent` - the stronger ones;
 * - `pause` - an open episode in which nothing fell for 10 minutes;
 * - `new-word` - an intensity this version of the dashboard does not know;
 * - `silent` - the gauge not heard for 10 minutes: raining, how much is not known;
 * - `unknown` - the station silent for longer: whether it rains is not known;
 * - `old` - a service without the endpoint, answered by `handlers.ts` with the 404 of the gateway.
 */
export function rain(now: Date = new Date(), state = readText('mock-rain')): Rain {
  const open: Rain = {
    raining: true,
    since: at(now, 2 * HOUR + 5 * MINUTE),
    lastRiseAt: at(now, 3 * MINUTE),
    amount: 2.4,
    rate: 0.6,
    intensity: 'light',
    lastHour: 1.2,
    last24Hours: 3.1,
    today: 2.4,
    sensorWet: true,
    measuredAt: at(now, 65),
    stale: false,
  };
  switch (state) {
    case 'raining':
      return open;
    case 'heavy':
      return {
        ...open,
        amount: 14.8,
        rate: 18.6,
        intensity: 'heavy',
        lastHour: 11.3,
        last24Hours: 15.5,
        today: 14.8,
      };
    case 'violent':
      return {
        ...open,
        amount: 31.2,
        rate: 57,
        intensity: 'violent',
        lastHour: 28.4,
        last24Hours: 31.9,
        today: 31.2,
      };
    case 'pause':
      return { ...open, lastRiseAt: at(now, 14 * MINUTE), rate: 0, intensity: 'none' };
    case 'new-word':
      return { ...open, intensity: 'drizzle' };
    // an undefined field is left out, as the service leaves it out
    case 'silent':
      return { ...open, rate: undefined, intensity: undefined, measuredAt: at(now, 16 * MINUTE) };
    case 'unknown':
      return {
        ...open,
        raining: undefined,
        rate: undefined,
        intensity: undefined,
        measuredAt: at(now, 47 * MINUTE),
        stale: true,
      };
    default:
      return {
        raining: false,
        since: at(now, 29 * HOUR),
        lastRiseAt: at(now, 26 * HOUR),
        endedAt: at(now, 26 * HOUR),
        amount: 4.6,
        rate: 0,
        intensity: 'none',
        lastHour: 0,
        last24Hours: 0,
        today: 0,
        sensorWet: false,
        measuredAt: at(now, 65),
        stale: false,
      };
  }
}

/** Just after a start of the service: only the flag of the wet sensor is known. */
export const RAIN_BEFORE_FIRST_READING: Rain = { sensorWet: false, stale: false };
