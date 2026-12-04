import { Television } from '../../data-access/media/media-api';
import {
  daysBetween,
  durationText,
  hoursPerDay,
  inputText,
  televisionName,
  televisionRooms,
  toSessionRows,
  toTelevisionView,
  toTelevisionViews,
  totalSeconds,
  vendorWord,
} from './television-views';

const ZONE = 'Europe/Warsaw';

describe('television views', () => {
  it('shows a television as the service gives it', () => {
    expect(
      toTelevisionView({
        id: 1,
        vendor: 'lg',
        room: 'bedroom',
        state: 'on',
        since: '2026-12-04T20:35:00',
        checkedAt: '2026-12-04T21:40:12',
        input: 'HDMI_2',
        todaySeconds: 3_900,
      }),
    ).toEqual({
      id: 1,
      vendor: { key: 'television.vendor.lg' },
      room: 'bedroom',
      state: 'on',
      since: '2026-12-04T20:35:00',
      checkedAt: '2026-12-04T21:40:12',
      input: { key: 'television.hdmi', params: { port: '2' } },
      todaySeconds: 3_900,
    });
  });

  // HAS-531: a state the service leaves out is not known - never off - and has no since of its own
  it('reads a missing state as not known, never as off', () => {
    const view = toTelevisionView({ id: 2, vendor: 'samsung', room: 'sanctum', todaySeconds: 0 });

    expect(view.state).toBe('unknown');
    expect(view.since).toBeUndefined();
    expect(view.checkedAt).toBeUndefined();
    expect(
      toTelevisionView({ id: 2, state: 'standby', since: '2026-12-04T10:00:00' } as Television),
    ).toMatchObject({ state: 'unknown', since: undefined });
  });

  it('shows an input only while on, an application as it came', () => {
    expect(toTelevisionView({ id: 1, state: 'off', input: 'HDMI_2' }).input).toBeUndefined();
    expect(inputText('netflix')).toEqual({ literal: 'netflix' });
    expect(inputText('hdmi_3')).toEqual({ key: 'television.hdmi', params: { port: '3' } });
  });

  it('prints a vendor this version does not know as it came', () => {
    expect(toTelevisionView({ id: 3, vendor: 'philips' }).vendor).toEqual({ literal: 'philips' });
  });

  it('leaves out an entry without its id - it could not be asked for its history', () => {
    const answer = [{ id: 1 }, { id: 0 }, null, { vendor: 'lg' }] as unknown as Television[];

    expect(toTelevisionViews(answer).map((view) => view.id)).toEqual([1]);
    expect(toTelevisionViews(null)).toEqual([]);
  });

  // owner, the preview of HAS-536: the name is the vendor alone, the room is said by the strip of the row
  it('names a television by its vendor alone', () => {
    const translate = (key: string, params?: Readonly<Record<string, string | number>>) =>
      key === 'television.title' ? `${String(params?.['vendor'])} television` : key.toUpperCase();
    const view = toTelevisionView({ id: 1, vendor: 'philips', room: 'bedroom' });

    expect(televisionName(view, translate)).toBe('philips television');
    expect(vendorWord(toTelevisionView({ id: 1, vendor: 'lg' }), translate)).toBe(
      'TELEVISION.VENDOR.LG',
    );
    expect(vendorWord(toTelevisionView({ id: 1 }), translate)).toBe('?');
  });

  it('puts the televisions in rows by their room, in the order of the answer', () => {
    const views = toTelevisionViews([
      { id: 1, room: 'bedroom' },
      { id: 2, room: 'sanctum' },
      { id: 3, room: 'bedroom' },
    ]);

    expect(
      televisionRooms(views).map((room) => [room.room, room.televisions.map((view) => view.id)]),
    ).toEqual([
      ['bedroom', [1, 3]],
      ['sanctum', [2]],
    ]);
  });

  it('words a length of time', () => {
    expect(durationText(0)).toEqual({ key: 'television.duration.minutes', params: { minutes: 0 } });
    expect(durationText(42)).toEqual({ key: 'television.duration.underMinute' });
    expect(durationText(15 * 60 + 30)).toEqual({
      key: 'television.duration.minutes',
      params: { minutes: 15 },
    });
    expect(durationText(2 * 3_600 + 15 * 60)).toEqual({
      key: 'television.duration.hoursMinutes',
      params: { hours: 2, minutes: 15 },
    });
  });

  it('lists the sessions newest first, the one going on without an end', () => {
    const rows = toSessionRows(
      [
        { id: 1, startedAt: '2026-12-03T20:35:00', endedAt: '2026-12-03T22:20:00', seconds: 6_300 },
        { id: 2, startedAt: '2026-12-04T21:00:00', seconds: 600 },
        { id: 3, endedAt: '2026-12-02T10:00:00', seconds: 60 },
        { id: 4, startedAt: 'yesterday', seconds: 60 },
      ],
      ZONE,
    );

    expect(rows).toEqual([
      { startedAt: '2026-12-04T21:00:00', endedAt: undefined, seconds: 600, ongoing: true },
      {
        startedAt: '2026-12-03T20:35:00',
        endedAt: '2026-12-03T22:20:00',
        seconds: 6_300,
        ongoing: false,
      },
    ]);
  });

  // a missing list is not an empty list
  it('tells sessions not known apart from no session', () => {
    expect(toSessionRows(null, ZONE)).toBeUndefined();
    expect(toSessionRows([], ZONE)).toEqual([]);
  });

  it('lists the days of a period, both ends included', () => {
    expect(daysBetween('2026-11-29', '2026-12-02')).toEqual([
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
    ]);
  });

  // a day the service does not list is no bar - not known, never 0
  it('gives a bar of hours to every day it knows, none to the others', () => {
    expect(
      hoursPerDay(
        ['2026-12-01', '2026-12-02', '2026-12-03'],
        [
          { date: '2026-12-01', sessions: 2, seconds: 5_400 },
          { date: '2026-12-02', sessions: 0, seconds: 0 },
          { date: '2026-12-03', sessions: 1 },
        ],
      ),
    ).toEqual([1.5, 0, null]);
    expect(hoursPerDay(['2026-12-01'], null)).toEqual([null]);
  });

  it('sums the known days of a period', () => {
    expect(totalSeconds([{ seconds: 600 }, { seconds: 1_200 }, {}])).toBe(1_800);
    expect(totalSeconds([{ date: '2026-12-01' }])).toBeUndefined();
    expect(totalSeconds(null)).toBeUndefined();
  });
});
