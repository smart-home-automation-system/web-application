import { SheddingState } from '../../data-access/energy/energy-api';
import {
  countsOf,
  needsSheddingQuestion,
  plugsOf,
  sheddingOf,
  shownPlugs,
} from './energy-shedding';

// how the dashboard reads the load shedding of energy-service (HAS-527): missing is never off, a word of the service
// this version does not know is printed as it came
describe('energy-shedding', () => {
  describe('sheddingOf', () => {
    it('is active only when the service says so, with since and until when', () => {
      expect(
        sheddingOf({ active: true, since: '2026-11-29T17:50:00', endsAt: '2026-11-29T18:40:00' }),
      ).toEqual({ kind: 'active', since: '2026-11-29T17:50:00', endsAt: '2026-11-29T18:40:00' });
      expect(sheddingOf({ active: true })).toEqual({
        kind: 'active',
        since: undefined,
        endsAt: undefined,
      });
    });

    it('is off only when the service says so, and not known otherwise', () => {
      expect(sheddingOf({ active: false, since: '2026-11-29T17:50:00' })).toEqual({ kind: 'off' });
      expect(sheddingOf({})).toEqual({ kind: 'notKnown' });
      expect(sheddingOf(undefined)).toEqual({ kind: 'notKnown' });
      expect(sheddingOf(null)).toEqual({ kind: 'notKnown' });
      expect(sheddingOf({ active: 'yes' } as never)).toEqual({ kind: 'notKnown' });
    });
  });

  describe('plugsOf', () => {
    it('reads every plug in the order of the service, its words as keys', () => {
      const plugs = plugsOf({
        plugs: [
          { name: 'KETTLE', rule: 'at once', state: 'cut', since: '2026-11-29T17:50:00' },
          { name: 'WASHING MACHINE', rule: 'when idle', state: 'waiting', power: 1850 },
          { name: 'IRON', rule: 'at once', state: 'off before', reachable: true },
        ],
      });
      expect(plugs).toEqual([
        {
          name: 'KETTLE',
          state: { key: 'energy.shedding.plug.cut' },
          rule: { key: 'energy.shedding.rule.atOnce' },
          tone: 'cut',
          since: '2026-11-29T17:50:00',
          reachable: null,
          power: undefined,
        },
        {
          name: 'WASHING MACHINE',
          state: { key: 'energy.shedding.plug.waiting' },
          rule: { key: 'energy.shedding.rule.whenIdle' },
          tone: 'waiting',
          since: undefined,
          reachable: null,
          power: 1850,
        },
        {
          name: 'IRON',
          state: { key: 'energy.shedding.plug.offBefore' },
          rule: { key: 'energy.shedding.rule.atOnce' },
          tone: 'other',
          since: undefined,
          reachable: true,
          power: undefined,
        },
      ]);
    });

    it('knows every state and rule of the service', () => {
      const states = ['none', 'off before', 'waiting', 'cutting', 'cut', 'by hand'];
      const read = plugsOf({ plugs: states.map((state) => ({ name: state, state })) });
      expect(read?.map((plug) => plug.state?.key)).toEqual([
        'energy.shedding.plug.none',
        'energy.shedding.plug.offBefore',
        'energy.shedding.plug.waiting',
        'energy.shedding.plug.cutting',
        'energy.shedding.plug.cut',
        'energy.shedding.plug.byHand',
      ]);
      expect(read?.map((plug) => plug.tone)).toEqual([
        'other',
        'other',
        'waiting',
        'cut',
        'cut',
        'other',
      ]);
    });

    it('prints a word it does not know as it came, and a word left out as nothing', () => {
      const [plug] = plugsOf({ plugs: [{ name: 'SAUNA', state: 'resting', rule: 'later' }] })!;
      expect(plug.state).toEqual({ text: 'resting' });
      expect(plug.rule).toEqual({ text: 'later' });
      expect(plug.tone).toBe('other');

      const [bare] = plugsOf({ plugs: [{ name: 'SAUNA' }] })!;
      expect(bare.state).toBeUndefined();
      expect(bare.rule).toBeUndefined();
      // never "toString" of a prototype
      expect(plugsOf({ plugs: [{ name: 'X', state: 'toString' }] })![0].state).toEqual({
        text: 'toString',
      });
    });

    it('leaves out a plug without a name, a power that is not a number, a reachable that is no boolean', () => {
      const read = plugsOf({
        plugs: [
          { state: 'cut' },
          { name: 'COFFEE', power: 'lots' as never, reachable: 'no' as never },
        ],
      });
      expect(read).toHaveLength(1);
      expect(read![0].power).toBeUndefined();
      expect(read![0].reachable).toBeNull();
      expect(plugsOf({ plugs: [{ name: 'THERMOMIX', reachable: false }] })![0].reachable).toBe(
        false,
      );
    });

    it('is undefined while the answer holds no list - never an empty list', () => {
      expect(plugsOf({})).toBeUndefined();
      expect(plugsOf(null)).toBeUndefined();
      expect(plugsOf({ plugs: 'none' } as never)).toBeUndefined();
      expect(plugsOf({ plugs: [] })).toEqual([]);
    });
  });

  it('counts the plugs held off and those waiting', () => {
    const answer: SheddingState = {
      plugs: [
        { name: 'A', state: 'cut' },
        { name: 'B', state: 'cutting' },
        { name: 'C', state: 'waiting' },
        { name: 'D', state: 'none' },
      ],
    };
    expect(countsOf(plugsOf(answer))).toEqual({ cut: 2, waiting: 1 });
    // a list left out is not known, never 0
    expect(countsOf(undefined)).toBeUndefined();
    expect(countsOf([])).toEqual({ cut: 0, waiting: 0 });
  });

  it('shows every plug while it lasts, after it only those still held', () => {
    const plugs = plugsOf({
      plugs: [
        { name: 'A', state: 'cut' },
        { name: 'B', state: 'none' },
        { name: 'C', state: 'waiting' },
      ],
    });
    expect(shownPlugs({ kind: 'active' }, plugs).map((plug) => plug.name)).toEqual(['A', 'B', 'C']);
    expect(shownPlugs({ kind: 'off' }, plugs).map((plug) => plug.name)).toEqual(['A', 'C']);
    expect(shownPlugs({ kind: 'notKnown' }, plugsOf({ plugs: [{ name: 'B' }] }))).toEqual([]);
    expect(shownPlugs({ kind: 'active' }, undefined)).toEqual([]);
  });

  it('asks only before the switch is turned off while the load shedding lasts', () => {
    expect(needsSheddingQuestion({ kind: 'active' }, false)).toBe(true);
    expect(needsSheddingQuestion({ kind: 'active' }, true)).toBe(false);
    expect(needsSheddingQuestion({ kind: 'off' }, false)).toBe(false);
    expect(needsSheddingQuestion({ kind: 'notKnown' }, false)).toBe(false);
  });
});
