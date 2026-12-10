import { ApiError } from '../../core/api/api-error';
import { DisplayText, MessageKey } from '../../i18n/messages';
import { describeApiError } from '../../shared/api-error/describe-api-error';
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
