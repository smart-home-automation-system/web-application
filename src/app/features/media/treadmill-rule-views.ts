import { TreadmillStatus } from '../../data-access/media/media-api';
import { MessageKey } from '../../i18n/messages';

/**
 * The television of the treadmill (HAS-539): the id of the LG in `media.televisions[]` that `media.treadmill.television`
 * of media-service names - **a copy of that setting** (`GET /media/treadmill` does not say which television its rule
 * follows); change both together.
 */
export const TREADMILL_TELEVISION_ID = 1;

/** Where the rule is, by the words of `RulePhase` of media-service (HAS-538) - `other` for a word this version does not know. */
export type TreadmillRuleKind =
  'idle' | 'waking' | 'switchingInput' | 'following' | 'inputFailed' | 'other' | 'unknown';

const KINDS: Readonly<Record<string, TreadmillRuleKind>> = {
  idle: 'idle',
  waking: 'waking',
  'switching input': 'switchingInput',
  following: 'following',
  'input failed': 'inputFailed',
};

/** The rule as the card shows it. Missing is never off: `automation` is `undefined` while the answer does not say. */
export interface TreadmillRuleView {
  readonly automation?: boolean;
  readonly kind: TreadmillRuleKind;
  /** The word of the service, for a phase this version does not know. */
  readonly phase?: string;
  /** The switch-on of the plug the rule follows. */
  readonly since?: string;
  /** When the television goes off unless the belt works before. */
  readonly offAt?: string;
}

/**
 * The rule of `GET /media/treadmill` read once: no answer, an answer without `rule` (media-service before 0.9.0) or a
 * rule without its phase is `unknown`; `since` and `offAt` only while a television follows the treadmill, as the
 * service sends them.
 */
export function toTreadmillRuleView(status: TreadmillStatus | null | undefined): TreadmillRuleView {
  const rule = status?.rule;
  const automation = typeof rule?.automation === 'boolean' ? rule.automation : undefined;
  if (rule === undefined || rule === null || typeof rule.phase !== 'string') {
    return { automation, kind: 'unknown' };
  }
  const kind = Object.hasOwn(KINDS, rule.phase) ? KINDS[rule.phase] : 'other';
  return {
    automation,
    kind,
    ...(kind === 'other' ? { phase: rule.phase } : {}),
    ...(typeof rule.since === 'string' ? { since: rule.since } : {}),
    ...(typeof rule.offAt === 'string' ? { offAt: rule.offAt } : {}),
  };
}

const LEADS: Readonly<Record<Exclude<TreadmillRuleKind, 'idle' | 'other'>, MessageKey>> = {
  waking: 'treadmill.rule.waking',
  switchingInput: 'treadmill.rule.switchingInput',
  following: 'treadmill.rule.following',
  inputFailed: 'treadmill.rule.inputFailed',
  unknown: 'treadmill.rule.notKnown',
};

/**
 * The sentence of the rule: idle waits for the treadmill while the switch is on, says it is switched off while off,
 * and says only that the treadmill does not hold the television now while the switch is not known. `undefined` for a
 * phase this version does not know - printed as it came.
 */
export function ruleLead(view: TreadmillRuleView): MessageKey | undefined {
  switch (view.kind) {
    case 'idle':
      if (view.automation === true) {
        return 'treadmill.rule.idle';
      }
      return view.automation === false ? 'treadmill.rule.idleOff' : 'treadmill.rule.idleNotKnown';
    case 'other':
      return undefined;
    default:
      return LEADS[view.kind];
  }
}
