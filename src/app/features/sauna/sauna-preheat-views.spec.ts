import { toPreheatView } from './sauna-preheat-views';

// HAS-599 with HAS-595 / HAS-596: the preheat plug as the card shows it - missing is never off
describe('toPreheatView', () => {
  it('is not known without an answer or against a service without the plug', () => {
    expect(toPreheatView(undefined)).toEqual({ known: false, power: 'unknown' });
    expect(toPreheatView(null)).toEqual({ known: false, power: 'unknown' });
    expect(toPreheatView({ temperature: 20 })).toEqual({ known: false, power: 'unknown' });
  });

  it('reads a plug on with the session, its draw, its timer and its automation', () => {
    expect(
      toPreheatView({
        preheat: {
          reachable: true,
          on: true,
          power: 2012.4,
          safetyOffAt: '2026-12-11T10:15:00',
          since: '2026-12-11T08:00:00',
          reason: 'session',
          automation: { enabled: true, automatic: false },
        },
      }),
    ).toEqual({
      known: true,
      reachable: true,
      power: 'on',
      watts: 2012.4,
      safetyOffAt: '2026-12-11T10:15:00',
      since: '2026-12-11T08:00:00',
      reason: 'session',
      endsAt: undefined,
      automation: { enabled: true, automatic: false },
    });
  });

  it('tells a plug that does not answer as not known - never off - with no draw or timer', () => {
    const view = toPreheatView({
      preheat: { reachable: false, on: false, power: 0, safetyOffAt: '2026-12-11T10:15:00' },
    });

    expect(view.power).toBe('unknown');
    expect(view.watts).toBeUndefined();
    expect(view.safetyOffAt).toBeUndefined();
  });

  it('tells a reachable plug without its output as not known', () => {
    expect(toPreheatView({ preheat: { reachable: true } }).power).toBe('unknown');
    expect(toPreheatView({ preheat: { reachable: true, on: false } }).power).toBe('off');
  });

  it('leaves out what it cannot read, and offers no switch against a service before 0.6.0', () => {
    const view = toPreheatView({
      preheat: {
        reachable: true,
        on: true,
        power: Number.NaN,
        since: 'yesterday',
        endsAt: 'soon',
      } as never,
    });

    expect(view.watts).toBeUndefined();
    expect(view.since).toBeUndefined();
    expect(view.endsAt).toBeUndefined();
    expect(view.automation).toBeUndefined();
  });

  it('keeps a flag of the automation the answer leaves out as not known, never false', () => {
    expect(toPreheatView({ preheat: { reachable: true, automation: {} } }).automation).toEqual({
      enabled: undefined,
      automatic: undefined,
    });
  });
});
