import {
  secondsBetween,
  sessionRange,
  sessionsRange,
  toSaunaSessionRows,
  toSaunaStateView,
  toSaunaStatisticsView,
  toVestibuleView,
} from './sauna-views';

// HAS-599: the answers of sauna-service as the Sauna page reads them - missing is never off, never zero
describe('sauna views', () => {
  describe('toSaunaStateView', () => {
    it('reads no answer as not known, with nothing to end', () => {
      expect(toSaunaStateView(undefined)).toEqual({ phase: 'unknown', stale: true, open: false });
      expect(toSaunaStateView(null)).toEqual({ phase: 'unknown', stale: true, open: false });
    });

    it('reads an answer without a session as idle', () => {
      expect(
        toSaunaStateView({ temperature: 21.5, measuredAt: '2026-12-10T12:00:00', stale: false }),
      ).toEqual({
        phase: 'idle',
        open: false,
        temperature: 21.5,
        measuredAt: '2026-12-10T12:00:00',
        stale: false,
      });
    });

    it('takes a missing temperature as no reading, out of date - never zero', () => {
      const view = toSaunaStateView({ stale: false });
      expect(view.temperature).toBeUndefined();
      expect(view.stale).toBe(true);
    });

    it('reads a missing stale as out of date', () => {
      expect(toSaunaStateView({ temperature: 60 }).stale).toBe(true);
    });

    it('reads a heating session since its start and a ready one since it got ready', () => {
      const heating = toSaunaStateView({
        temperature: 45,
        stale: false,
        session: { state: 'heating', startedAt: '2026-12-10T17:30:00', peak: 45 },
      });
      expect(heating).toMatchObject({
        phase: 'heating',
        since: '2026-12-10T17:30:00',
        open: true,
        peak: 45,
      });
      const ready = toSaunaStateView({
        temperature: 81,
        stale: false,
        session: {
          state: 'ready',
          startedAt: '2026-12-10T17:30:00',
          readyAt: '2026-12-10T18:20:00',
          peak: 81.4,
        },
      });
      expect(ready).toMatchObject({ phase: 'ready', since: '2026-12-10T18:20:00', open: true });
    });

    // HAS-602
    it('takes the forecast of the readiness of a heating session, and leaves out what is not a time', () => {
      const session = { state: 'heating', startedAt: '2026-12-10T17:30:00', peak: 45 } as const;
      expect(
        toSaunaStateView({
          temperature: 45,
          stale: false,
          session: { ...session, readyForecastAt: '2026-12-10T17:48:12' },
        }).readyForecastAt,
      ).toBe('2026-12-10T17:48:12');
      expect(
        toSaunaStateView({ temperature: 45, stale: false, session }).readyForecastAt,
      ).toBeUndefined();
      expect(
        toSaunaStateView({
          temperature: 45,
          stale: false,
          session: { ...session, readyForecastAt: 'soon' },
        }).readyForecastAt,
      ).toBeUndefined();
    });

    it('keeps a word of a newer service, the session still open', () => {
      expect(
        toSaunaStateView({
          stale: false,
          session: { state: 'steaming' as never, startedAt: '2026-12-10T17:30:00', peak: 50 },
        }),
      ).toMatchObject({ phase: 'unknown', word: 'steaming', open: true });
    });
  });

  // HAS-603
  describe('toVestibuleView', () => {
    it('reads no answer, and an answer without the vestibule, as no reading - never zero', () => {
      for (const answer of [undefined, null, { temperature: 60, stale: false }]) {
        expect(toVestibuleView(answer)).toEqual({
          temperature: undefined,
          measuredAt: undefined,
          stale: true,
        });
      }
    });

    it('takes a fresh reading with when the gateway heard it', () => {
      expect(
        toVestibuleView({
          vestibule: { temperature: 9.8, measuredAt: '2026-12-21T10:04:31', stale: false },
        }),
      ).toEqual({ temperature: 9.8, measuredAt: '2026-12-21T10:04:31', stale: false });
    });

    it('reads a missing stale as out of date, and leaves out what is not a number or a time', () => {
      expect(toVestibuleView({ vestibule: { temperature: 12 } }).stale).toBe(true);
      expect(
        toVestibuleView({
          vestibule: { temperature: Number.NaN, measuredAt: 'yesterday', stale: false },
        }),
      ).toEqual({ temperature: undefined, measuredAt: undefined, stale: true });
    });

    it('keeps 0 °C as a reading', () => {
      expect(
        toVestibuleView({
          vestibule: { temperature: 0, measuredAt: '2026-12-21T06:00:00', stale: false },
        }).temperature,
      ).toBe(0);
    });
  });

  describe('toSaunaSessionRows', () => {
    it('reads an answer without its list as not known, not as none', () => {
      expect(toSaunaSessionRows(undefined)).toBeUndefined();
      expect(toSaunaSessionRows({})).toBeUndefined();
      expect(toSaunaSessionRows({ sessions: [] })).toEqual([]);
    });

    it('puts the newest first, counts its times and leaves out a session without its start', () => {
      const rows = toSaunaSessionRows({
        sessions: [
          {
            startedAt: '2026-12-01T17:00:00',
            startTemperature: 8,
            readyAt: '2026-12-01T17:50:00',
            peak: 88,
            peakAt: '2026-12-01T18:30:00',
            endedAt: '2026-12-01T20:00:00',
            endedBy: 'cooled',
          },
          {
            startedAt: '2026-12-10T17:30:00',
            startTemperature: 9,
            peak: 60,
            peakAt: '2026-12-10T18:00:00',
          },
          { peak: 70 } as never,
        ],
      });
      expect(rows).toHaveLength(2);
      expect(rows![0]).toMatchObject({ startedAt: '2026-12-10T17:30:00', ongoing: true });
      expect(rows![0].secondsToReady).toBeUndefined();
      expect(rows![0].seconds).toBeUndefined();
      expect(rows![1]).toMatchObject({
        secondsToReady: 3_000,
        seconds: 10_800,
        endedBy: 'cooled',
        ongoing: false,
      });
    });
  });

  it('counts the seconds between two times of the house, never backwards', () => {
    expect(secondsBetween('2026-12-10T17:00:00', '2026-12-10T17:01:30')).toBe(90);
    expect(secondsBetween('2026-12-10T17:01:30', '2026-12-10T17:00:00')).toBeUndefined();
    expect(secondsBetween(undefined, '2026-12-10T17:00:00')).toBeUndefined();
  });

  describe('toSaunaStatisticsView', () => {
    it('puts the months newest first and leaves out a figure that is not a number', () => {
      const view = toSaunaStatisticsView({
        months: [
          { month: '2026-11', sessions: 4, highestPeak: 92.4 },
          { month: '2026-12', sessions: 3, averagePeak: 'hot' as never },
          { sessions: 1 } as never,
        ],
        total: { sessions: 7 },
      });
      expect(view!.months!.map((month) => month.month)).toEqual(['2026-12', '2026-11']);
      expect(view!.months![0].averagePeak).toBeUndefined();
      expect(view!.total!.sessions).toBe(7);
    });

    it('reads no list of months as not known', () => {
      expect(toSaunaStatisticsView({ total: { sessions: 0 } } as never)!.months).toBeUndefined();
      expect(toSaunaStatisticsView(null)).toBeUndefined();
    });
  });

  describe('sessionRange', () => {
    it('frames an ended session with a quarter of an hour on a full minute each side', () => {
      expect(
        sessionRange(
          { startedAt: '2026-12-10T17:31:20', endedAt: '2026-12-10T20:10:40' },
          '2026-12-10T22:00:00',
        ),
      ).toEqual({ from: '2026-12-10T17:16:00', to: '2026-12-10T20:26:00' });
    });

    it('ends an open session on the next ten minutes of the clock', () => {
      expect(sessionRange({ startedAt: '2026-12-10T17:30:00' }, '2026-12-10T18:41:05')).toEqual({
        from: '2026-12-10T17:15:00',
        to: '2026-12-10T18:50:00',
      });
      // on the ten minutes themselves the end is the next step, never now
      expect(sessionRange({ startedAt: '2026-12-10T17:30:00' }, '2026-12-10T18:50:00')!.to).toBe(
        '2026-12-10T19:00:00',
      );
    });

    it('has no range for a session without a readable start', () => {
      expect(sessionRange(undefined, '2026-12-10T18:00:00')).toBeUndefined();
      expect(sessionRange({ startedAt: 'yesterday' }, '2026-12-10T18:00:00')).toBeUndefined();
    });
  });

  it('asks the sessions of 365 days up to the midnight after today', () => {
    expect(sessionsRange('2026-12-10')).toEqual({
      from: '2025-12-11T00:00:00',
      to: '2026-12-11T00:00:00',
    });
  });
});
