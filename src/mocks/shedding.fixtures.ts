import { HttpRequest } from '@angular/common/http';

import { readText } from '../app/core/storage/browser-storage';
import { LoadShedding, SheddingPlug, SheddingState } from '../app/data-access/energy/energy-api';
import { automation, setLoadShedding } from './charge.fixtures';
import { houseTime } from './house-time';

/**
 * The load shedding of the mock house (HAS-527, energy-service HAS-523 / HAS-524): the nine plugs of the list of the
 * owner (2026-11-28), off by default - nothing lasts, every plug untouched. `localStorage['mock-shedding']` = `on` - the
 * grid lost 23 minutes ago and the load shedding on: four plugs cut, the washing machine and the dryer at work and
 * waiting, the iron off before, the Thermomix not answering; `ending` - the grid back, the 10 minutes running (6 left),
 * the two machines finished and cut, the dishwasher switched by hand. Turning the switch off ends a mock load shedding at
 * once and gives every plug back (the service does it with its next passes). `resetShedding()` for a unit test.
 */
type Mode = 'off' | 'on' | 'ending';

let stopped = false;

export function resetShedding(): void {
  stopped = false;
}

function mode(): Mode {
  if (stopped) {
    return 'off';
  }
  const asked = readText('mock-shedding');
  return asked === 'on' || asked === 'ending' ? asked : 'off';
}

/** The mock grid lost while the load shedding is on (the outage it was started by); present otherwise. */
export const sheddingGridLost = (): boolean => mode() === 'on';

/** When the mock load shedding started: 23 minutes ago, or 95 when it is ending. */
export function sheddingSince(now: Date): string {
  return houseTime(now, (mode() === 'ending' ? 95 : 23) * 60);
}

export function loadShedding(fresh: boolean, now: Date = new Date()): LoadShedding | undefined {
  if (fresh) {
    return undefined;
  }
  switch (mode()) {
    case 'on':
      return { active: true, since: sheddingSince(now) };
    case 'ending':
      return { active: true, since: sheddingSince(now), endsAt: houseTime(now, -6 * 60) };
    default:
      return { active: false };
  }
}

const PLUGS: readonly { name: string; rule: string }[] = [
  { name: 'KETTLE', rule: 'at once' },
  { name: 'IRON', rule: 'at once' },
  { name: 'SAUNA PREHEAT', rule: 'at once' },
  { name: 'SANCTUM HEATER', rule: 'at once' },
  { name: 'COFFEE', rule: 'when idle' },
  { name: 'THERMOMIX', rule: 'when idle' },
  { name: 'WASHING MACHINE', rule: 'when idle' },
  { name: 'DRYER MACHINE', rule: 'when idle' },
  { name: 'DISHWASHER', rule: 'when idle' },
];

/** The state of each plug while the mock load shedding is on, and once its grid is back. */
const ON: Readonly<Record<string, Partial<SheddingPlug>>> = {
  KETTLE: { state: 'cut' },
  IRON: { state: 'off before' },
  'SAUNA PREHEAT': { state: 'cut' },
  'SANCTUM HEATER': { state: 'cut' },
  COFFEE: { state: 'cut', power: 0 },
  THERMOMIX: { state: 'none', reachable: false },
  'WASHING MACHINE': { state: 'waiting', power: 1850 },
  'DRYER MACHINE': { state: 'waiting', power: 640 },
  DISHWASHER: { state: 'off before', power: 0 },
};
const ENDING: Readonly<Record<string, Partial<SheddingPlug>>> = {
  ...ON,
  THERMOMIX: { state: 'off before', power: 0 },
  'WASHING MACHINE': { state: 'cut', power: 0 },
  'DRYER MACHINE': { state: 'cut', power: 0 },
  DISHWASHER: { state: 'by hand', power: 0 },
};

/** The state of each plug in each mode; while nothing lasts every plug is untouched. */
const STATES_OF: Readonly<Record<Mode, Readonly<Record<string, Partial<SheddingPlug>>>>> = {
  off: {},
  on: ON,
  ending: ENDING,
};

export function sheddingState(fresh: boolean, now: Date = new Date()): SheddingState {
  if (fresh) {
    return {};
  }
  const states = STATES_OF[mode()];
  const since = sheddingSince(now);
  const plugs = PLUGS.map((plug, index): SheddingPlug => {
    const shown = states[plug.name];
    const state = shown?.state ?? 'none';
    return {
      name: plug.name,
      rule: plug.rule,
      state,
      ...(state === 'none' ? {} : { since }),
      reachable: shown?.reachable ?? true,
      ...(shown?.power === undefined
        ? {}
        : { power: shown.power, readAt: houseTime(now, 10 + index) }),
    };
  });
  return { shedding: loadShedding(false, now), plugs };
}

/** `PUT /energy/automation/shedding`: the switch alone, refused without it as the service refuses. */
export function saveShedding(request: HttpRequest<unknown>) {
  const enabled = (request.body as { enabled?: unknown } | null)?.enabled;
  if (typeof enabled !== 'boolean') {
    return {
      status: 400,
      body: { errors: [{ message: 'enabled is required', code: 'INVALID_AUTOMATION' }] },
    };
  }
  setLoadShedding(enabled);
  // off ends a mock load shedding at once, on lets the mode of `mock-shedding` count again
  stopped = !enabled;
  return { status: 200, body: automation(false) };
}
