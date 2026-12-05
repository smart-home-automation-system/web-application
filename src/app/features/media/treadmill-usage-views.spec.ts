import {
  energyPerDay,
  energyText,
  minutesPerDay,
  toTreadmillSessionRows,
  toTreadmillUseView,
  treadmillTotals,
} from './treadmill-usage-views';

// HAS-541: the reading of the use of the treadmill - missing is never off, never 0
describe('the use of the treadmill', () => {
  it('reads the state from the plug: running, stopped, off - and not known without a reading', () => {
    expect(toTreadmillUseView({ powered: true, working: true, power: 400 }).state).toBe('working');
    expect(toTreadmillUseView({ powered: true, working: false }).state).toBe('standing');
    expect(toTreadmillUseView({ powered: false, working: false }).state).toBe('plugOff');
    expect(toTreadmillUseView({ todaySeconds: 60 }).state).toBe('unknown');
    expect(toTreadmillUseView({ powered: true }).state).toBe('unknown');
    expect(toTreadmillUseView(null).state).toBe('unknown');
  });

  it('shows no draw with a state not known, and keeps 0 as a reading', () => {
    expect(toTreadmillUseView({ power: 3 }).power).toBeUndefined();
    expect(toTreadmillUseView({ powered: false, working: false, power: 0 }).power).toBe(0);
    expect(toTreadmillUseView({ todaySeconds: 0 }).todaySeconds).toBe(0);
    expect(toTreadmillUseView({}).todaySeconds).toBeUndefined();
    // the start of a session beside a state not known would read as a session going on
    expect(toTreadmillUseView({ since: '2026-12-05T09:40:00' }).since).toBeUndefined();
    expect(
      toTreadmillUseView({ powered: true, working: true, since: '2026-12-05T09:40:00' }).since,
    ).toBe('2026-12-05T09:40:00');
  });

  it('lists the sessions the newest first, one without a readable start left out', () => {
    const rows = toTreadmillSessionRows(
      [
        { id: 1, startedAt: '2026-12-01T06:40:00', endedAt: '2026-12-01T07:20:00', seconds: 2_400 },
        { id: 2, startedAt: 'yesterday' },
        { id: 3, startedAt: '2026-12-03T06:40:00', energyWh: 12.5 },
      ],
      'Europe/Warsaw',
    );

    expect(rows?.map((row) => row.startedAt)).toEqual([
      '2026-12-03T06:40:00',
      '2026-12-01T06:40:00',
    ]);
    expect(rows?.[0]).toMatchObject({ endedAt: undefined, seconds: undefined, energyWh: 12.5 });
    expect(toTreadmillSessionRows(null, 'Europe/Warsaw')).toBeUndefined();
  });

  it('gives a bar of minutes to every listed day, none to a day not known', () => {
    const days = ['2026-12-01', '2026-12-02', '2026-12-03'];
    const answer = [
      { date: '2026-12-01', sessions: 1, seconds: 2_520, energyWh: 285.4 },
      { date: '2026-12-02', sessions: 0, seconds: 0, energyWh: 0 },
    ];

    expect(minutesPerDay(days, answer)).toEqual([42, 0, null]);
    expect(energyPerDay(days, answer)).toEqual([285.4, 0, undefined]);
    expect(minutesPerDay(days, null)).toEqual([null, null, null]);
  });

  it('sums the known days, and says nothing of what no day says', () => {
    expect(
      treadmillTotals([
        { date: '2026-12-01', sessions: 1, seconds: 2_520, energyWh: 285.4 },
        { date: '2026-12-02', sessions: 2, seconds: 600 },
      ]),
    ).toEqual({ seconds: 3_120, energyWh: 285.4, sessions: 3 });
    expect(treadmillTotals([{ date: '2026-12-02' }])).toEqual({
      seconds: undefined,
      energyWh: undefined,
      sessions: undefined,
    });
  });

  it('writes the energy in Wh below a kilowatt-hour, in kWh from it, as the language writes numbers', () => {
    expect(energyText(285.4, 'en-GB')).toEqual({
      key: 'treadmill.usage.wh',
      params: { value: '285' },
    });
    expect(energyText(1_245, 'pl-PL')).toEqual({
      key: 'treadmill.usage.kwh',
      params: { value: '1,25' },
    });
    // what would be written as 1,000 Wh is a kilowatt-hour
    expect(energyText(999.7, 'en-GB')).toEqual({
      key: 'treadmill.usage.kwh',
      params: { value: '1.00' },
    });
  });
});
