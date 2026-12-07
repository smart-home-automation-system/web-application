import { ApiError } from '../../core/api/api-error';
import { DisplayText, MessageKey } from '../../i18n/messages';
import { describeApiError } from '../../shared/api-error/describe-api-error';

/**
 * The named refusals of a power command to a television (HAS-580): `TelevisionError` of media-service (HAS-537, the
 * Samsung HAS-578) and the codes of the member it shares with the unlock - whose names are wire contract there. A new
 * code needs a text here - the test of this file lists them.
 */
export const TELEVISION_POWER_ERROR_TEXTS: Readonly<Record<string, MessageKey>> = {
  UNKNOWN_TELEVISION: 'power.television.unknownTelevision',
  TELEVISION_COMMAND_NOT_SUPPORTED: 'power.television.notSupported',
  TELEVISION_UNAVAILABLE: 'power.television.unavailable',
  TELEVISION_REFUSED: 'power.television.refused',
  TELEVISION_PAIRING_LOST: 'power.television.pairingLost',
  TELEVISION_TIMEOUT: 'power.television.timeout',
  WAKE_FAILED: 'power.television.wakeFailed',
  UNKNOWN_MEMBER: 'power.unknownMember',
  REGISTRY_UNAVAILABLE: 'power.registryUnavailable',
};

/**
 * The named refusals of a power command to an amplifier (HAS-579): `AmplifierError` of media-service - the same codes
 * as the unlock of the Harman Kardon, worded for the power here (the unlock speaks of a file). A new code needs a text
 * here - the test of this file lists them.
 */
export const AMPLIFIER_POWER_ERROR_TEXTS: Readonly<Record<string, MessageKey>> = {
  UNKNOWN_AMPLIFIER: 'power.amplifier.unknownAmplifier',
  AMPLIFIER_UNAVAILABLE: 'power.amplifier.unavailable',
  AMPLIFIER_REFUSED: 'power.amplifier.refused',
  AMPLIFIER_TIMEOUT: 'power.amplifier.timeout',
  UNKNOWN_MEMBER: 'power.unknownMember',
  REGISTRY_UNAVAILABLE: 'power.registryUnavailable',
};

function describeWith(texts: Readonly<Record<string, MessageKey>>, error: ApiError): DisplayText {
  if (error.kind === 'network') {
    return { key: 'power.noAnswer' };
  }
  const named = Object.entries(texts).find(([code]) => error.hasCode(code));
  return named ? { key: named[1] } : describeApiError(error);
}

/** A failed power command to a television in words; one without an answer may have been carried out. */
export function describeTelevisionPowerError(error: ApiError): DisplayText {
  return describeWith(TELEVISION_POWER_ERROR_TEXTS, error);
}

/** A failed power command to an amplifier in words; one without an answer may have been carried out. */
export function describeAmplifierPowerError(error: ApiError): DisplayText {
  return describeWith(AMPLIFIER_POWER_ERROR_TEXTS, error);
}
