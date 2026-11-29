import { LoadShedding, SheddingPlug, SheddingState } from '../../data-access/energy/energy-api';
import { MessageKey } from '../../i18n/messages';
import { numberOf } from './energy-views';

/**
 * How the dashboard reads the load shedding of energy-service (HAS-527, epic HAS-520) - pure, pinned by its spec. The
 * words of the service are copied here (`state` and `rule` of a plug): a word this version does not know is printed as
 * it came. **Missing is never off**: a load shedding the answer leaves out (a service before 0.25.0, or one just
 * started) is not known, and the page then looks as it did before the load shedding.
 */

/** The load shedding as the page shows it - `since` and `endsAt` only while it is active. */
export interface SheddingView {
  readonly kind: 'notKnown' | 'off' | 'active';
  readonly since?: string;
  readonly endsAt?: string;
}

/** The load shedding of an answer: active only when the service says so, off only when it says so. */
export function sheddingOf(shedding: LoadShedding | null | undefined): SheddingView {
  if (shedding?.active === true) {
    return { kind: 'active', since: shedding.since, endsAt: shedding.endsAt };
  }
  return shedding?.active === false ? { kind: 'off' } : { kind: 'notKnown' };
}

/** `state` of a plug of energy-service (HAS-524). */
const PLUG_STATES: Readonly<Record<string, MessageKey>> = {
  none: 'energy.shedding.plug.none',
  'off before': 'energy.shedding.plug.offBefore',
  waiting: 'energy.shedding.plug.waiting',
  cutting: 'energy.shedding.plug.cutting',
  cut: 'energy.shedding.plug.cut',
  'by hand': 'energy.shedding.plug.byHand',
};

/** `rule` of a plug: cut at once, or once its device finished. */
const PLUG_RULES: Readonly<Record<string, MessageKey>> = {
  'at once': 'energy.shedding.rule.atOnce',
  'when idle': 'energy.shedding.rule.whenIdle',
};

/** The words of a value: the key of a known one, the value itself for one this version does not know. */
function wordsOf(labels: Readonly<Record<string, MessageKey>>, value: unknown): Words | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  return Object.hasOwn(labels, value) ? { key: labels[value] } : { text: value };
}

/** Words of the service: the key of a known one, or the word itself. */
export interface Words {
  readonly key?: MessageKey;
  readonly text?: string;
}

/** How a plug stands: cut (or being cut), at work and waiting, or anything else. */
export type PlugTone = 'cut' | 'waiting' | 'other';

export interface PlugView {
  readonly name: string;
  readonly state?: Words;
  readonly rule?: Words;
  readonly tone: PlugTone;
  readonly since?: string;
  /** `false` only when the service says the plug did not answer; `null` before its first call. */
  readonly reachable: boolean | null;
  readonly power?: number;
}

function toneOf(state: unknown): PlugTone {
  if (state === 'cut' || state === 'cutting') {
    return 'cut';
  }
  return state === 'waiting' ? 'waiting' : 'other';
}

/** The plugs of `GET /energy/shedding` in the order of the service; `undefined` while the answer holds no list. */
export function plugsOf(answer: SheddingState | null | undefined): readonly PlugView[] | undefined {
  const plugs: unknown = answer?.plugs;
  if (!Array.isArray(plugs)) {
    return undefined;
  }
  return (plugs as SheddingPlug[])
    .filter((plug) => typeof plug?.name === 'string')
    .map((plug) => ({
      name: plug.name as string,
      state: wordsOf(PLUG_STATES, plug.state),
      rule: wordsOf(PLUG_RULES, plug.rule),
      tone: toneOf(plug.state),
      since: plug.since,
      reachable: typeof plug.reachable === 'boolean' ? plug.reachable : null,
      power: numberOf(plug.power),
    }));
}

/** How many plugs the load shedding holds off now and how many it waits for. */
export interface PlugCounts {
  readonly cut: number;
  readonly waiting: number;
}

/** `undefined` while the answer holds no list (after a start of the service) - never 0 for a count not known. */
export function countsOf(plugs: readonly PlugView[] | undefined): PlugCounts | undefined {
  if (plugs === undefined) {
    return undefined;
  }
  return {
    cut: plugs.filter((plug) => plug.tone === 'cut').length,
    waiting: plugs.filter((plug) => plug.tone === 'waiting').length,
  };
}

/**
 * The plugs worth a line of their own: every plug while the load shedding lasts, and after it those the service still
 * holds (being given back); none while nothing happens - the card then names the list in one sentence.
 */
export function shownPlugs(
  view: SheddingView,
  plugs: readonly PlugView[] | undefined,
): readonly PlugView[] {
  if (plugs === undefined) {
    return [];
  }
  return view.kind === 'active' ? plugs : plugs.filter((plug) => plug.tone !== 'other');
}

/**
 * Turning the switch off while the load shedding lasts asks first: the service ends it with its next pass and switches
 * the plugs it cut back on while the house may still run on the battery. Anything else is sent at once.
 */
export function needsSheddingQuestion(view: SheddingView, enabled: boolean): boolean {
  return !enabled && view.kind === 'active';
}
