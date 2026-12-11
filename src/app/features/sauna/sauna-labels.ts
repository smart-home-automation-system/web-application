import { ApiError } from '../../core/api/api-error';
import { DisplayText, MessageKey } from '../../i18n/messages';
import { describeApiError } from '../../shared/api-error/describe-api-error';
import { PowerState } from '../media/media-power';
import { SaunaPhase } from './sauna-views';

export const SAUNA_PHASE_LABELS: Readonly<Record<SaunaPhase, MessageKey>> = {
  idle: 'sauna.phase.idle',
  heating: 'sauna.phase.heating',
  ready: 'sauna.phase.ready',
  unknown: 'sauna.phase.unknown',
};

export const SAUNA_PHASE_ICONS: Readonly<Record<SaunaPhase, string>> = {
  idle: 'bedtime',
  heating: 'local_fire_department',
  ready: 'hot_tub',
  unknown: 'help',
};

/** What ended a session (`EndedBy` of sauna-service); a word this version does not know is printed as it came. */
const ENDED_BY: Readonly<Record<string, MessageKey>> = {
  dashboard: 'sauna.endedBy.dashboard',
  lights: 'sauna.endedBy.lights',
  door: 'sauna.endedBy.door',
  cooled: 'sauna.endedBy.cooled',
  abandoned: 'sauna.endedBy.abandoned',
};

export function endedByText(endedBy: string | undefined): DisplayText {
  if (endedBy === undefined) {
    return { key: 'sauna.endedBy.unknown' };
  }
  return Object.hasOwn(ENDED_BY, endedBy) ? { key: ENDED_BY[endedBy] } : { literal: endedBy };
}

/**
 * The named refusals of `sauna-service` (`SaunaError`, whose names are wire contract there - pinned by its
 * `SaunaErrorTest`), each with a sentence of our own. A new code needs a text here - the test of this file lists them.
 */
export const SAUNA_ERROR_TEXTS: Readonly<Record<string, MessageKey>> = {
  INVALID_RANGE: 'sauna.error.invalidRange',
  NO_SESSION: 'sauna.error.noSession',
  UNKNOWN_MEMBER: 'sauna.error.unknownMember',
  REGISTRY_UNAVAILABLE: 'sauna.error.registryUnavailable',
  INVALID_STATE: 'sauna.error.invalidState',
  PREHEAT_UNREACHABLE: 'sauna.error.preheatUnreachable',
  INVALID_AUTOMATION: 'sauna.error.invalidAutomation',
};

/** A failed read of the sauna in words: a refusal with a code has its sentence, the rest what `describeApiError` says. */
export function describeSaunaError(error: ApiError): DisplayText {
  const named = Object.entries(SAUNA_ERROR_TEXTS).find(([code]) => error.hasCode(code));
  return named ? { key: named[1] } : describeApiError(error);
}

/** A failed end of a session: one without an answer may have been carried out all the same. */
export function describeEndError(error: ApiError): DisplayText {
  return error.kind === 'network' ? { key: 'sauna.end.noAnswer' } : describeSaunaError(error);
}

/** A failed on or off of the preheat: one without an answer may have been carried out all the same. */
export function describePreheatError(error: ApiError): DisplayText {
  return error.kind === 'network' ? { key: 'power.noAnswer' } : describeSaunaError(error);
}

export const PREHEAT_POWER_LABELS: Readonly<Record<PowerState, MessageKey>> = {
  on: 'sauna.preheat.on',
  off: 'sauna.preheat.off',
  unknown: 'sauna.preheat.unknown',
};

export const PREHEAT_POWER_ICONS: Readonly<Record<PowerState, string>> = {
  on: 'heat',
  off: 'power_off',
  unknown: 'help',
};

/** Why the preheat is on (`PreheatReason` of sauna-service); a word this version does not know is printed as it came. */
const PREHEAT_REASONS: Readonly<Record<string, MessageKey>> = {
  manual: 'sauna.preheat.reasons.manual',
  session: 'sauna.preheat.reasons.session',
};

export function preheatReasonText(reason: string | undefined): DisplayText {
  if (reason === undefined) {
    return { key: 'sauna.unknown' };
  }
  return Object.hasOwn(PREHEAT_REASONS, reason)
    ? { key: PREHEAT_REASONS[reason] }
    : { literal: reason };
}
