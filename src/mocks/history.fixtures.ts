import { RoomHistory } from '../app/data-access/heating/heating-api';
import {
  PressureHistory,
  PressureHistoryPoint,
  WaterHistory,
} from '../app/data-access/water/water-api';
import { WeatherHistory } from '../app/data-access/weather/weather-api';
import { onGenerator } from './energy.fixtures';
import { houseTime } from './house-time';

/** A refusal of a range, as the services answer it: a 400 with the reason, without a code. */
export interface HistoryRefusal {
  readonly status: 400;
  readonly message: string;
}

export function isHistoryRefusal(answer: object): answer is HistoryRefusal {
  return 'status' in answer;
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The widths the two services cut a range into: up to 2 days, up to 8, up to 31. */
const WATER_BUCKETS = [5 * MINUTE, 30 * MINUTE, 2 * HOUR] as const;
const ROOM_BUCKETS = [20 * MINUTE, HOUR, 3 * HOUR] as const;

const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;

/** Seconds on the wall-clock timeline: every day 24 hours long, as the services bucket. */
const wallClock = (dateTime: string) => Date.parse(`${dateTime}Z`) / 1_000;
const localDateTime = (seconds: number) => new Date(seconds * 1_000).toISOString().slice(0, 19);

interface Range {
  readonly from: number;
  readonly to: number;
  readonly bucket: number;
}

/** The rules of both services: both bounds, local date-times, in order, at most 31 days. */
function readRange(
  from: string | null,
  to: string | null,
  buckets: readonly [number, number, number],
): Range | HistoryRefusal {
  if (from === null || to === null) {
    return { status: 400, message: "Required query parameter 'from' or 'to' is not present." };
  }
  if (!LOCAL_DATE_TIME.test(from) || !LOCAL_DATE_TIME.test(to)) {
    return { status: 400, message: 'Type mismatch.' };
  }
  const start = wallClock(from);
  const end = wallClock(to);
  if (start >= end) {
    return { status: 400, message: 'from must be before to' };
  }
  if (end - start > 31 * DAY) {
    return { status: 400, message: 'The range must not be longer than 31 days' };
  }
  const length = end - start;
  return {
    from: start,
    to: end,
    bucket: length <= 2 * DAY ? buckets[0] : length <= 8 * DAY ? buckets[1] : buckets[2],
  };
}

/**
 * The starts of the buckets that have a reading: aligned to the clock of the house, up to the
 * moment of the call, and none in the small hours of yesterday - **the sensor of the mock house
 * was silent yesterday from 03:00 to 04:00**, so every history has a gap to draw.
 */
function buckets(range: Range, now: Date): number[] {
  const current = wallClock(houseTime(now, 0).slice(0, 19));
  const silentFrom = Math.floor(current / DAY) * DAY - DAY + 3 * HOUR;
  const silentTo = silentFrom + HOUR;
  const starts: number[] = [];
  for (
    let at = Math.floor(range.from / range.bucket) * range.bucket;
    at < range.to && at <= current;
    at += range.bucket
  ) {
    // a bucket that lies wholly inside the silence has nothing to average
    if (at >= silentFrom && at + range.bucket <= silentTo) {
      continue;
    }
    starts.push(at);
  }
  return starts;
}

const round = (value: number) => Math.round(value * 100) / 100;
/** A bucket of an average with the lowest and the highest reading around it. */
const spread = (avg: number, by: number) => ({
  avg: round(avg),
  min: round(avg - by),
  max: round(avg + by),
});
/** Where in its day a moment lies, as an angle. */
const dayAngle = (seconds: number) => ((seconds % DAY) / DAY) * 2 * Math.PI;

/**
 * `GET /home/water/temperature/history`, in the shape of a real answer: a tank that is heated
 * up twice a day and cools in between, around the band it is kept in, and a circulation that
 * follows it some degrees lower. Invented values. `fresh` is a service without a stored reading.
 */
export function waterHistory(
  from: string | null,
  to: string | null,
  fresh: boolean,
  now: Date = new Date(),
): WaterHistory | HistoryRefusal {
  const range = readRange(from, to, WATER_BUCKETS);
  if (isHistoryRefusal(range)) {
    return range;
  }
  return {
    from: localDateTime(range.from),
    to: localDateTime(range.to),
    bucketSeconds: range.bucket,
    points: fresh
      ? []
      : buckets(range, now).map((at) => ({
          at: localDateTime(at),
          water: round(41 + 4 * Math.sin(2 * dayAngle(at))),
          circulation: round(28 + 3 * Math.sin(2 * dayAngle(at) - 0.6)),
        })),
  };
}

/** The hours of the mock house in which water is taken - the morning and the evening -, as [from, to) hours. */
const WATER_TAKEN: readonly (readonly [number, number])[] = [
  [6.5, 7.5],
  [12, 12.5],
  [19, 21],
];

/**
 * `GET /home/water/pressure/history` (HAS-620), in the shape of a real answer: a mains pressure of about 4.9 bar at rest
 * that falls while water is taken in the morning, at noon and in the evening - the lowest report of such a bucket well
 * below its average. Invented values; the silence of yesterday's small hours is a gap here too. `fresh` is a service
 * without a stored minute.
 */
export function pressureHistory(
  from: string | null,
  to: string | null,
  fresh: boolean,
  now: Date = new Date(),
): PressureHistory | HistoryRefusal {
  const range = readRange(from, to, WATER_BUCKETS);
  if (isHistoryRefusal(range)) {
    return range;
  }
  return {
    from: localDateTime(range.from),
    to: localDateTime(range.to),
    bucketSeconds: range.bucket,
    points: fresh ? [] : buckets(range, now).map((at) => pressureAt(at, range.bucket)),
  };
}

function pressureAt(at: number, bucket: number): PressureHistoryPoint {
  const hour = (at % DAY) / HOUR;
  // a wide bucket holds a moment of taking water whenever one of its hours does
  const taken = WATER_TAKEN.some(([start, end]) => hour < end && hour + bucket / HOUR > start);
  const rest = 4.9 + 0.08 * Math.sin(dayAngle(at) + Math.floor(at / DAY));
  return taken
    ? { at: localDateTime(at), avg: round(rest - 0.45), min: round(rest - 1.6), max: round(rest) }
    : { at: localDateTime(at), avg: round(rest), min: round(rest - 0.04), max: round(rest + 0.04) };
}

/** The room of the mock house whose thermometer reports on a change only, and how often. */
export const ON_CHANGE_ROOM = 'bathroom up';
const ON_CHANGE_EVERY = 100 * MINUTE;

/**
 * `GET /home/heating/rooms/{name}/temperature/history`, in the shape of a real answer: a room
 * that is warmest in the evening and coolest before dawn. Invented values; the room is named
 * as it was asked for, which the caller has checked to be a room of the mock house. The bathroom
 * up has few readings - a battery thermometer - and every room the hour of yesterday's silence.
 */
export function roomHistory(
  room: string,
  from: string | null,
  to: string | null,
  fresh: boolean,
  now: Date = new Date(),
): RoomHistory | HistoryRefusal {
  const range = readRange(from, to, ROOM_BUCKETS);
  if (isHistoryRefusal(range)) {
    return range;
  }
  // a different level per room, so that two rooms do not share one line
  const level = 20 + (room.length % 4) * 0.5;
  // the thermometer of the bathroom up is on a battery and reports on a change only (HAS-375):
  // a reading every 100 minutes, so most buckets of a day are empty - drawn as one line
  const read =
    room === ON_CHANGE_ROOM
      ? buckets(range, now).filter(
          (at, index, all) =>
            index === 0 ||
            Math.floor(at / ON_CHANGE_EVERY) !== Math.floor(all[index - 1] / ON_CHANGE_EVERY),
        )
      : buckets(range, now);
  return {
    room,
    from: localDateTime(range.from),
    to: localDateTime(range.to),
    bucketSeconds: range.bucket,
    points: fresh
      ? []
      : read.map((at) => ({
          at: localDateTime(at),
          value: round(level + 1.2 * Math.sin(dayAngle(at) - 2.4)),
        })),
  };
}

/** The metrics `weather-service` stores, by the names of its read API. */
const WEATHER_METRICS = [
  'battery',
  'pressure',
  'illuminance',
  'dewPoint',
  'voltage',
  'raining',
  'humidity',
  'wind',
  'gust',
  'temperature',
  'uv',
  'windDirection',
  'precipitation',
  'pm1',
  'pm25',
  'pm10',
  'airQualityLevel',
] as const;

/** A refusal of `weather-service` with its code: the metric it does not know. */
export interface WeatherHistoryRefusal extends HistoryRefusal {
  readonly code: 'UNKNOWN_METRIC';
}

/** What a history of the weather or the energy answers: the points, or the refusal of its question. */
type MetricHistory = WeatherHistory | HistoryRefusal | WeatherHistoryRefusal;

/** The hour of the day of a moment on the wall clock, with its fraction. */
const hourOf = (seconds: number) => (seconds % DAY) / HOUR;
/** A wave over the day with its peak at `peak` o'clock. */
const daily = (seconds: number, peak: number) =>
  Math.cos((2 * Math.PI * (hourOf(seconds) - peak)) / 24);
/** Daylight: nothing before 07:00 and after 18:00, the most at half past twelve. */
const daylight = (seconds: number) => {
  const hour = hourOf(seconds);
  return hour <= 7 || hour >= 18 ? 0 : 32_000 * Math.sin((Math.PI * (hour - 7)) / 11);
};
/** The mock garden gets an hour of rain every other morning, from 05:00 to 06:00. */
const rainingAt = (seconds: number) =>
  Math.floor(seconds / DAY) % 2 === 0 && hourOf(seconds) >= 5 && hourOf(seconds) < 6;
/** The running total of the rain gauge in mm: 120 at the start of time, 4.6 for every hour of rain. */
const gaugeAt = (seconds: number) => {
  const days = Math.floor(seconds / DAY);
  const rainyDaysBefore = Math.ceil(days / 2);
  const hour = hourOf(seconds);
  const today = days % 2 === 0 ? Math.min(Math.max(hour - 5, 0), 1) : 0;
  return round(120 + 4.6 * (rainyDaysBefore + today));
};

/** One bucket of one metric: its average, and the lowest and highest reading. */
function weatherBucket(
  metric: (typeof WEATHER_METRICS)[number],
  at: number,
  width: number,
): { avg: number; min?: number; max?: number } {
  const middle = at + width / 2;
  switch (metric) {
    case 'temperature':
      return spread(9 + 5 * daily(middle, 15), 0.3);
    case 'dewPoint':
      return spread(5.5 + 1.5 * daily(middle, 15), 0.2);
    case 'humidity':
      return spread(76 - 16 * daily(middle, 15), 1);
    case 'illuminance': {
      const low = daylight(at);
      const high = daylight(at + width);
      return {
        avg: round(daylight(middle)),
        min: round(Math.min(low, high)),
        max: round(Math.max(low, high, daylight(middle))),
      };
    }
    case 'wind':
      return spread(2.6 + 1.4 * daily(middle, 14) + 0.4 * Math.sin(middle / 1_700), 0.5);
    case 'gust':
      return spread(4.2 + 2.2 * daily(middle, 14) + 0.8 * Math.sin(middle / 1_100), 1.2);
    case 'windDirection':
      // a circular mean: no lowest and no highest
      return { avg: round((230 + 70 * Math.sin(middle / 40_000) + 360) % 360) };
    case 'pressure':
      return spread(1009 + 4 * Math.sin(middle / ((3 * DAY) / (2 * Math.PI))), 0.15);
    case 'precipitation':
      return {
        avg: round((gaugeAt(at) + gaugeAt(at + width)) / 2),
        min: gaugeAt(at),
        max: gaugeAt(at + width),
      };
    case 'raining':
      return {
        avg: rainingAt(middle) ? 1 : 0,
        min: rainingAt(at) ? 1 : 0,
        max: rainingAt(middle) ? 1 : 0,
      };
    case 'uv':
      return spread(round(daylight(middle) / 9_000), 0);
    case 'battery':
      return spread(98, 0);
    case 'voltage':
      return spread(5.1, 0);
    // the air quality sensor (HAS-431): the smoke of the stoves in the evening, PM10 above 50 for a few hours of it
    case 'pm10':
      return spread(Math.round(38 + 26 * daily(middle, 20)), 4);
    case 'pm25':
      return spread(Math.round(27 + 19 * daily(middle, 20)), 3);
    case 'pm1':
      return spread(Math.round(18 + 13 * daily(middle, 20)), 2);
    case 'airQualityLevel':
      return spread(daily(middle, 20) > 0.5 ? 3 : 2, 0);
  }
}

/**
 * `GET /home/weather/history?metric=&from=&to=`, in the shape of a real answer: a garden with a
 * day and a night - the warmest afternoon, daylight from seven to six, a wind that rises after
 * noon, an hour of rain every other morning on the running total of the gauge - and the hour of
 * yesterday the station of the mock house was silent. Invented values. An unknown metric is
 * refused as the service refuses it, with its code.
 */
export function weatherHistory(
  metric: string | null,
  from: string | null,
  to: string | null,
  fresh: boolean,
  now: Date = new Date(),
): MetricHistory {
  return metricHistory(WEATHER_METRICS, weatherBucket, { metric, from, to, fresh, now });
}

/**
 * The history of one metric of a service with the rules of the weather history: an unknown metric is
 * `UNKNOWN_METRIC`, the range read as the hot water reads it, a bucket per reading of `bucketOf`.
 */
function metricHistory<M extends string>(
  metrics: readonly M[],
  bucketOf: (metric: M, at: number, width: number) => { avg: number; min?: number; max?: number },
  asked: {
    metric: string | null;
    from: string | null;
    to: string | null;
    fresh: boolean;
    now: Date;
  },
): MetricHistory {
  const known = metrics.find((name) => name === asked.metric);
  if (known === undefined) {
    return { status: 400, message: 'Unknown metric', code: 'UNKNOWN_METRIC' };
  }
  const range = readRange(asked.from, asked.to, WATER_BUCKETS);
  if (isHistoryRefusal(range)) {
    return range;
  }
  return {
    metric: known,
    from: localDateTime(range.from),
    to: localDateTime(range.to),
    bucketSeconds: range.bucket,
    points: asked.fresh
      ? []
      : buckets(range, asked.now).map((at) => ({
          at: localDateTime(at),
          ...bucketOf(known, at, range.bucket),
        })),
  };
}

/** The metrics of energy-service (HAS-341). */
const ENERGY_METRICS = [
  'grid-power',
  'pv-solax',
  'pv-sofar',
  'pv-power',
  'house-load',
  'battery-power',
  'battery-soc',
  // the grid meter (HAS-506)
  'grid-voltage-a',
  'grid-voltage-b',
  'grid-voltage-c',
  'grid-current-a',
  'grid-current-b',
  'grid-current-c',
  'grid-frequency',
] as const;

/** How the house shares its load among the phases of the grid meter: B the heaviest, invented. */
const PHASE_SHARE = { a: 0.35, b: 0.45, c: 0.2 } as const;

/**
 * The grid frequency: 50 Hz with a breath of a few hundredths; on the generator of Tauron
 * (`mock-generator`, HAS-504) 51.0 Hz for the last ten hours - the day of 2026-11-24.
 */
function gridFrequency(middle: number): { avg: number; min: number; max: number } {
  const current = wallClock(houseTime(new Date(), 0).slice(0, 19));
  if (onGenerator() && middle >= current - 10 * HOUR) {
    return spread(51.0, 0.02);
  }
  return spread(50 + 0.015 * Math.sin(middle / 1300), 0.03);
}

/** What the panels give at a moment of the day: nothing at night, a bell around 12:30. */
function sun(seconds: number, peak: number): number {
  const hour = (seconds % DAY) / HOUR;
  return hour < 7 || hour > 17 ? 0 : Math.max(0, peak * Math.sin(((hour - 7) / 10) * Math.PI));
}

/** The house: a base, a morning and an evening, invented. */
function houseLoad(seconds: number): number {
  const hour = (seconds % DAY) / HOUR;
  return 450 + (hour >= 6 && hour < 9 ? 900 : 0) + (hour >= 17 && hour < 22 ? 1400 : 0);
}

function energyBucket(metric: (typeof ENERGY_METRICS)[number], at: number, width: number) {
  const middle = at + width / 2;
  const solax = sun(middle, 4200);
  const sofar = sun(middle, 2600);
  const house = houseLoad(middle);
  // the battery takes the surplus of the day and gives it back in the evening
  const battery = Math.max(-2000, Math.min(3000, solax + sofar - house));
  const soc = 20 + 60 * Math.max(0, Math.min(1, ((middle % DAY) / HOUR - 9) / 6));
  switch (metric) {
    case 'pv-solax':
      return spread(solax, solax * 0.05);
    case 'pv-sofar':
      return spread(sofar, sofar * 0.05);
    case 'pv-power':
      return { avg: round(solax + sofar) };
    case 'house-load':
      return { avg: round(house) };
    case 'battery-power':
      return spread(battery, 40);
    case 'battery-soc':
      return spread(soc, 0.5);
    case 'grid-power':
      return spread(house - solax - sofar + battery, 60);
    case 'grid-frequency':
      return gridFrequency(middle);
    case 'grid-voltage-a':
    case 'grid-voltage-b':
    case 'grid-voltage-c':
    case 'grid-current-a':
    case 'grid-current-b':
    case 'grid-current-c': {
      const phase = PHASE_SHARE[metric.slice(-1) as keyof typeof PHASE_SHARE];
      // the grid carries what the panels and the battery do not, never less than nothing on a phase
      const watts = Math.abs(house - solax - sofar + battery) * phase;
      if (metric.startsWith('grid-voltage')) {
        return spread(236 - watts / 250, 1.2);
      }
      // a current is never below nothing
      const current = spread(watts / 230, watts / 2300 + 0.1);
      return { ...current, min: Math.max(0, current.min) };
    }
  }
}

/**
 * `GET /home/energy/history` (HAS-341), the rules of the weather history: a sunny day of the panels,
 * a house with a morning and an evening, a battery that takes the surplus. Invented values.
 */
export function energyHistory(
  metric: string | null,
  from: string | null,
  to: string | null,
  fresh: boolean,
  now: Date = new Date(),
): MetricHistory {
  return metricHistory(ENERGY_METRICS, energyBucket, { metric, from, to, fresh, now });
}
