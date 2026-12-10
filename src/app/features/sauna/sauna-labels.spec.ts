import { ApiError } from '../../core/api/api-error';
import {
  SAUNA_ERROR_TEXTS,
  describeEndError,
  describeSaunaError,
  endedByText,
} from './sauna-labels';

describe('sauna labels', () => {
  // the names of SaunaError of sauna-service, wire contract there: a new code needs a text here
  it('words every named refusal of sauna-service', () => {
    expect(Object.keys(SAUNA_ERROR_TEXTS)).toEqual([
      'INVALID_RANGE',
      'NO_SESSION',
      'UNKNOWN_MEMBER',
      'REGISTRY_UNAVAILABLE',
    ]);
    expect(
      describeSaunaError(
        new ApiError('client', 409, [{ message: 'No session', code: 'NO_SESSION' }]),
      ),
    ).toEqual({ key: 'sauna.error.noSession' });
  });

  it('tells an end without an answer as one that may have been carried out', () => {
    expect(describeEndError(new ApiError('network', 0))).toEqual({ key: 'sauna.end.noAnswer' });
    expect(
      describeEndError(
        new ApiError('client', 400, [{ message: 'Unknown member', code: 'UNKNOWN_MEMBER' }]),
      ),
    ).toEqual({ key: 'sauna.error.unknownMember' });
  });

  it('words what ended a session, a word it does not know as it came', () => {
    expect(endedByText('dashboard')).toEqual({ key: 'sauna.endedBy.dashboard' });
    expect(endedByText('abandoned')).toEqual({ key: 'sauna.endedBy.abandoned' });
    expect(endedByText('flood')).toEqual({ literal: 'flood' });
    expect(endedByText(undefined)).toEqual({ key: 'sauna.endedBy.unknown' });
  });
});
