import { ApiError } from '../../core/api/api-error';
import {
  AMPLIFIER_POWER_ERROR_TEXTS,
  TELEVISION_POWER_ERROR_TEXTS,
  describeAmplifierPowerError,
  describeTelevisionPowerError,
} from './power-labels';

// HAS-580: the words of a failed power command - the codes are wire contract of media-service
describe('power labels', () => {
  // TelevisionError (HAS-537, HAS-578) and the codes of the member: a new code needs a text here
  it('words every named refusal of a television', () => {
    expect(Object.keys(TELEVISION_POWER_ERROR_TEXTS)).toEqual([
      'UNKNOWN_TELEVISION',
      'TELEVISION_COMMAND_NOT_SUPPORTED',
      'TELEVISION_UNAVAILABLE',
      'TELEVISION_REFUSED',
      'TELEVISION_PAIRING_LOST',
      'TELEVISION_TIMEOUT',
      'WAKE_FAILED',
      'UNKNOWN_MEMBER',
      'REGISTRY_UNAVAILABLE',
    ]);
    expect(
      describeTelevisionPowerError(
        new ApiError('server', 502, [
          { message: 'Television pairing lost', code: 'TELEVISION_PAIRING_LOST' },
        ]),
      ),
    ).toEqual({ key: 'power.television.pairingLost' });
  });

  // AmplifierError (HAS-579) as a power command meets it - the unlock's own codes are not offered here
  it('words every named refusal of an amplifier', () => {
    expect(Object.keys(AMPLIFIER_POWER_ERROR_TEXTS)).toEqual([
      'UNKNOWN_AMPLIFIER',
      'AMPLIFIER_UNAVAILABLE',
      'AMPLIFIER_REFUSED',
      'AMPLIFIER_TIMEOUT',
      'UNKNOWN_MEMBER',
      'REGISTRY_UNAVAILABLE',
    ]);
    expect(
      describeAmplifierPowerError(
        new ApiError('server', 504, [{ message: 'Amplifier timeout', code: 'AMPLIFIER_TIMEOUT' }]),
      ),
    ).toEqual({ key: 'power.amplifier.timeout' });
  });

  // a command without an answer may have been carried out all the same
  it('tells a command without an answer as one that may have been carried out', () => {
    expect(describeTelevisionPowerError(new ApiError('network', 0))).toEqual({
      key: 'power.noAnswer',
    });
    expect(describeAmplifierPowerError(new ApiError('network', 0))).toEqual({
      key: 'power.noAnswer',
    });
  });

  it('tells a failure without a code as every failure is told', () => {
    expect(describeTelevisionPowerError(new ApiError('server', 500))).toEqual({
      key: 'apiError.server',
      params: { status: 500 },
    });
  });
});
