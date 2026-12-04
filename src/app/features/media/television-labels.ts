import { ApiError } from '../../core/api/api-error';
import { DisplayText, MessageKey } from '../../i18n/messages';
import { describeApiError } from '../../shared/api-error/describe-api-error';

/**
 * The named refusals of the usage reads of media-service (`UsageError`, HAS-535, whose names are wire contract there),
 * each with a sentence of our own. A new code needs a text here - the test of this file lists them.
 */
export const TELEVISION_ERROR_TEXTS: Readonly<Record<string, MessageKey>> = {
  UNKNOWN_TELEVISION: 'television.error.unknownTelevision',
  INVALID_PERIOD: 'television.error.invalidPeriod',
};

/**
 * A failed read of the televisions in words: a named refusal has its sentence, anything else what `describeApiError`
 * says - a media-service older than 0.10.0 answers the 404 of a path it does not have, told as it is.
 */
export function describeTelevisionError(error: ApiError): DisplayText {
  const named = Object.entries(TELEVISION_ERROR_TEXTS).find(([code]) => error.hasCode(code));
  return named ? { key: named[1] } : describeApiError(error);
}
