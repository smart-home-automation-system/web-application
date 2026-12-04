import { ApiError } from '../../core/api/api-error';
import {
  TELEVISION_ERROR_TEXTS,
  TREADMILL_ERROR_TEXTS,
  describeTelevisionError,
  describeTreadmillError,
} from './television-labels';

describe('television labels', () => {
  // the names of UsageError of media-service (HAS-535), wire contract there: a new code needs a text here
  it('words every named refusal of the usage reads', () => {
    expect(Object.keys(TELEVISION_ERROR_TEXTS)).toEqual(['UNKNOWN_TELEVISION', 'INVALID_PERIOD']);
    expect(
      describeTelevisionError(
        new ApiError('client', 404, [
          { message: 'Unknown television', code: 'UNKNOWN_TELEVISION' },
        ]),
      ),
    ).toEqual({ key: 'television.error.unknownTelevision' });
    expect(
      describeTelevisionError(
        new ApiError('client', 400, [{ message: 'Invalid period', code: 'INVALID_PERIOD' }]),
      ),
    ).toEqual({ key: 'television.error.invalidPeriod' });
  });

  // a media-service older than 0.10.0 answers the 404 of a path it does not have - told as it is
  it('tells the 404 of an older service as every refusal is told', () => {
    expect(describeTelevisionError(new ApiError('client', 404))).toEqual({
      key: 'apiError.refused',
      params: { status: 404 },
    });
  });

  // the names of TreadmillError of media-service (HAS-538), wire contract there: a new code needs a text here
  it('words every named refusal of the treadmill', () => {
    expect(Object.keys(TREADMILL_ERROR_TEXTS)).toEqual(['INVALID_AUTOMATION']);
    expect(
      describeTreadmillError(
        new ApiError('client', 400, [
          { message: 'Invalid automation', code: 'INVALID_AUTOMATION' },
        ]),
      ),
    ).toEqual({ key: 'treadmill.error.invalidAutomation' });
    expect(describeTreadmillError(new ApiError('client', 404))).toEqual({
      key: 'apiError.refused',
      params: { status: 404 },
    });
  });
});
