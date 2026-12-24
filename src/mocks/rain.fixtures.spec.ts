import { rain } from './rain.fixtures';

// 14:30 in the house (summer time, UTC+2)
const NOW = new Date('2026-10-16T12:30:00Z');

/** What goes over the wire: an undefined field is left out. */
const sent = (state?: string) => JSON.parse(JSON.stringify(rain(NOW, state))) as object;

describe('mock rain', () => {
  it('is over since yesterday by default, with the end of the episode', () => {
    expect(sent()).toMatchObject({
      raining: false,
      endedAt: '2026-10-15T12:30:00',
      intensity: 'none',
    });
  });

  it('leaves the end out while an episode is open', () => {
    for (const state of ['raining', 'heavy', 'violent', 'pause', 'new-word']) {
      expect(sent(state), state).toMatchObject({ raining: true, since: '2026-10-16T12:25:00' });
      expect(sent(state), state).not.toHaveProperty('endedAt');
    }
  });

  it('leaves out what a silent gauge cannot say', () => {
    expect(sent('silent')).toHaveProperty('raining', true);
    expect(sent('silent')).not.toHaveProperty('rate');
    expect(sent('silent')).not.toHaveProperty('intensity');
    expect(sent('unknown')).not.toHaveProperty('raining');
    expect(sent('unknown')).toHaveProperty('stale', true);
  });

  it('never tells less in a day than in an hour of it', () => {
    for (const state of ['', 'raining', 'heavy', 'violent']) {
      const { lastHour, last24Hours } = rain(NOW, state);
      expect(last24Hours, state).toBeGreaterThanOrEqual(lastHour!);
    }
  });
});
