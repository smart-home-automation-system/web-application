import { ApiError } from '../../core/api/api-error';
import { FurnaceDay } from '../../data-access/boiler/boiler-api';
import {
  FURNACE_ERROR_TEXTS,
  burningShare,
  clockText,
  describeFurnaceError,
  furnaceBars,
  furnaceTotals,
  knownDay,
  knownDays,
  minutesText,
  segmentAt,
  shiftDay,
  stateMinutes,
  stateOf,
  stripSegments,
} from './furnace-history';

const DAY: FurnaceDay = {
  date: '2026-12-09',
  enabledMinutes: 255,
  burningMinutes: 95,
  unknownMinutes: 0,
  burnerStarts: 43,
};

describe('the furnace history', () => {
  it('reads a whole day, idle being enabled less burning', () => {
    expect(knownDay(DAY)).toEqual({
      date: '2026-12-09',
      enabled: 255,
      burning: 95,
      idle: 160,
      unknown: 0,
      starts: 43,
    });
  });

  // a day half answered is not drawn half - and never as zeros
  it('leaves a day without every figure out', () => {
    expect(knownDay({ ...DAY, burningMinutes: undefined })).toBeUndefined();
    expect(knownDay({ ...DAY, date: undefined })).toBeUndefined();
    expect(knownDay({ ...DAY, unknownMinutes: -1 })).toBeUndefined();
    expect(knownDay(null)).toBeUndefined();
  });

  it('never draws idle below nothing when the minutes were rounded apart', () => {
    expect(knownDay({ ...DAY, enabledMinutes: 10, burningMinutes: 11 })?.idle).toBe(0);
  });

  // HAS-575 DoD: a missing day is no bar, never 0
  it('draws a day the answer leaves out as no bar', () => {
    const days = knownDays([DAY, { ...DAY, date: '2026-12-08', unknownMinutes: 19 }]);
    const bars = furnaceBars(['2026-12-07', '2026-12-08', '2026-12-09'], days);
    expect(bars.burning).toEqual([null, 95 / 60, 95 / 60]);
    expect(bars.idle).toEqual([null, 160 / 60, 160 / 60]);
    expect(bars.unknown).toEqual([null, 19 / 60, 0]);
  });

  it('reads no list as no day, not as an error', () => {
    expect(knownDays(null).size).toBe(0);
  });

  it('adds up the known days only and says how many they are', () => {
    const days = knownDays([DAY, { ...DAY, date: '2026-12-08', unknownMinutes: 19 }]);
    expect(furnaceTotals(['2026-12-07', '2026-12-08', '2026-12-09'], days)).toEqual({
      known: 2,
      days: 3,
      enabled: 510,
      burning: 190,
      unknown: 19,
      starts: 86,
      share: 37,
    });
  });

  it('has no share of burning without time enabled', () => {
    expect(burningShare(0, 0)).toBeUndefined();
    expect(burningShare(95, 255)).toBe(37);
    expect(burningShare(12, 10)).toBe(100);
  });

  it('words minutes as hours and minutes', () => {
    expect(minutesText(155)).toEqual({
      key: 'furnaceHistory.hoursMinutes',
      params: { hours: 2, minutes: 35 },
    });
    expect(minutesText(35)).toEqual({ key: 'furnaceHistory.minutes', params: { minutes: 35 } });
  });

  it('reads a state it does not know as unknown', () => {
    expect(stateOf('burning')).toBe('burning');
    expect(stateOf('idle')).toBe('idle');
    expect(stateOf('off')).toBe('off');
    expect(stateOf('defrosting')).toBe('unknown');
    expect(stateOf(undefined)).toBe('unknown');
  });

  it('places the periods of a day on its strip, cut to the day, unreadable ones left out', () => {
    const segments = stripSegments('2026-12-09', [
      // the fraction of a second is not read
      { start: '2026-12-09T06:02:30', end: '2026-12-09T06:04:30.123', state: 'burning' },
      { start: '2026-12-08T23:00:00', end: '2026-12-09T05:00:00', state: 'off' },
      { start: '2026-12-09T07:12', end: '2026-12-09T07:31', state: 'unknown' },
      { start: 'yesterday', end: '2026-12-09T08:00:00', state: 'idle' },
      { start: '2026-12-09T23:00:00', end: '2026-12-10T01:00:00', state: 'idle' },
    ]);
    expect(segments).toEqual([
      { state: 'off', from: 0, to: 300 },
      { state: 'burning', from: 362.5, to: 364.5 },
      { state: 'unknown', from: 432, to: 451 },
      { state: 'idle', from: 1380, to: 1440 },
    ]);
  });

  // HAS-575 DoD: the unknown time shown as such
  it('counts the minutes of every state of the strip, the unknown ones too', () => {
    const segments = stripSegments('2026-12-09', [
      { start: '2026-12-09T00:00:00', end: '2026-12-09T05:00:00', state: 'off' },
      { start: '2026-12-09T05:00:00', end: '2026-12-09T05:02:00', state: 'burning' },
      { start: '2026-12-09T05:02:00', end: '2026-12-09T05:05:00', state: 'idle' },
      { start: '2026-12-09T05:05:00', end: '2026-12-09T05:24:00', state: 'unknown' },
    ]);
    expect(stateMinutes(segments)).toEqual({ off: 300, burning: 2, idle: 3, unknown: 19 });
    expect(segmentAt(segments, 301)?.state).toBe('burning');
    expect(segmentAt(segments, 302)?.state).toBe('idle');
    expect(segmentAt(segments, 600)).toBeUndefined();
  });

  it('reads no periods as an empty strip', () => {
    expect(stripSegments('2026-12-09', null)).toEqual([]);
  });

  it('shows a minute of the day on the clock and moves by days', () => {
    expect(clockText(365)).toBe('06:05');
    expect(clockText(1440)).toBe('24:00');
    expect(shiftDay('2026-12-01', -1)).toBe('2026-11-30');
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
  });

  // the names are wire contract of boiler-service (HAS-574): a new one needs a text here
  it('words every named refusal of the service, the rest as any failure', () => {
    expect(Object.keys(FURNACE_ERROR_TEXTS)).toEqual(['INVALID_PERIOD']);
    const refused = new ApiError('client', 400, [
      { message: 'A period has at most 7 days', code: 'INVALID_PERIOD' },
    ]);
    expect(describeFurnaceError(refused)).toEqual({ key: 'furnaceHistory.error.invalidPeriod' });
    const older = new ApiError('client', 404);
    expect(describeFurnaceError(older)).toEqual({
      key: 'apiError.refused',
      params: { status: 404 },
    });
  });
});
