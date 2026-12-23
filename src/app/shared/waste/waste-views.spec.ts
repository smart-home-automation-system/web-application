import { ApiError } from '../../core/api/api-error';
import {
  WASTE_ERROR_TEXTS,
  WASTE_FRACTIONS,
  describeWasteError,
  fractionText,
  wasteFailureText,
} from './waste-labels';
import {
  WasteDay,
  dayToPutOut,
  daysLeftText,
  daysUntil,
  failureOfDay,
  inPutOutWindow,
  isRecipient,
  pastDays,
  recipientNames,
  toWasteDays,
  upcomingDays,
} from './waste-views';

const day = (date: string, putOut?: WasteDay['putOut']): WasteDay => ({
  date,
  fractions: ['mixed'],
  putOut,
});
const OUT = { at: '2027-01-10T18:00:00', by: 'Aurelia' };

describe('the views of the waste collections', () => {
  it('tells an empty list of the recipients from an answer that is no list', () => {
    expect(recipientNames([])).toEqual([]);
    expect(recipientNames(['Aurelia', '', 7])).toEqual(['Aurelia']);
    expect(recipientNames(null)).toBeUndefined();
    expect(recipientNames(undefined)).toBeUndefined();
  });

  // an answer that is no list says nothing of the schedule; an empty one says that it is empty
  it('tells an empty schedule from an answer that is no list', () => {
    expect(toWasteDays([])).toEqual([]);
    expect(toWasteDays(null)).toBeUndefined();
    expect(toWasteDays(undefined)).toBeUndefined();
    expect(toWasteDays({} as never)).toBeUndefined();
  });

  it('puts the days by date and the fractions in one order, a new fraction last', () => {
    const days = toWasteDays([
      { date: '2027-01-25', fractions: ['glass', 'bulky', 'mixed'] },
      { date: '2027-01-11', fractions: ['selective', 'bio'] },
    ]);

    expect(days?.map(({ date }) => date)).toEqual(['2027-01-11', '2027-01-25']);
    expect(days?.map(({ fractions }) => fractions)).toEqual([
      ['bio', 'selective'],
      ['mixed', 'bulky', 'glass'],
    ]);
  });

  it('never makes up what the answer leaves out', () => {
    expect(
      toWasteDays([
        { date: '2027-01-11' },
        { date: '2027-01-25', fractions: [], putOutAt: '2027-01-24T18:00:00' },
        { fractions: ['bio'] },
        { date: 'soon' },
      ]),
    ).toEqual([
      { date: '2027-01-11', fractions: undefined, putOut: undefined },
      {
        date: '2027-01-25',
        fractions: undefined,
        putOut: { at: '2027-01-24T18:00:00', by: undefined },
      },
    ]);
  });

  it('counts the collection of today among those to come, and starts the past with the last', () => {
    const days = [day('2026-12-28'), day('2027-01-04'), day('2027-01-11'), day('2027-01-25')];

    expect(upcomingDays(days, '2027-01-11').map(({ date }) => date)).toEqual([
      '2027-01-11',
      '2027-01-25',
    ]);
    expect(pastDays(days, '2027-01-11').map(({ date }) => date)).toEqual([
      '2027-01-04',
      '2026-12-28',
    ]);
  });

  it('counts whole days, over a change of the clocks and of the year too', () => {
    expect(daysUntil('2027-03-29', '2027-03-27')).toBe(2);
    expect(daysUntil('2027-01-01', '2026-12-31')).toBe(1);
    expect(daysLeftText('2027-01-11', '2027-01-11')).toEqual({ key: 'waste.today' });
    expect(daysLeftText('2027-01-11', '2027-01-10')).toEqual({ key: 'waste.tomorrow' });
    expect(daysLeftText('2027-01-11', '2027-01-06')).toEqual({
      key: 'waste.inDays',
      params: { count: 5 },
    });
  });

  it.each([
    ['2027-01-09T18:00:00', false],
    ['2027-01-10T11:59:59', false],
    ['2027-01-10T12:00:00', true],
    ['2027-01-10T23:59:59', true],
    ['2027-01-11T06:59:59', true],
    ['2027-01-11T07:00:00', false],
  ])('at %s the strip of Monday 11 January: %s', (now, shown) => {
    expect(inPutOutWindow('2027-01-11', now)).toBe(shown);
    expect(dayToPutOut([day('2027-01-11')], now)?.date).toBe(shown ? '2027-01-11' : undefined);
  });

  it('asks from the last of the month and of the year before', () => {
    expect(inPutOutWindow('2027-01-01', '2026-12-31T12:00:00')).toBe(true);
    expect(inPutOutWindow('2027-03-01', '2027-02-28T12:00:00')).toBe(true);
  });

  it('asks nothing of a day somebody confirmed', () => {
    expect(dayToPutOut([day('2027-01-11', OUT)], '2027-01-10T18:00:00')).toBeUndefined();
  });

  it('is for the recipients alone, whatever the case of the name, and for nobody while not known', () => {
    expect(isRecipient(['Aurelia'], 'aurelia')).toBe(true);
    expect(isRecipient(['Aurelia'], 'Damian')).toBe(false);
    expect(isRecipient([], 'Aurelia')).toBe(false);
    expect(isRecipient(undefined, 'Aurelia')).toBe(false);
    expect(isRecipient(null, 'Aurelia')).toBe(false);
    expect(isRecipient(['Aurelia'], undefined)).toBe(false);
  });

  // a change without an answer may have been carried out: its notice goes once the day is as asked
  it('tells a failure of its day until the day is in the state asked for', () => {
    const failure = {
      kind: 'putOut',
      date: '2027-01-11',
      error: new ApiError('network', 0),
    } as const;

    expect(failureOfDay(failure, day('2027-01-11'))).toEqual({
      key: 'waste.change.putOutNoAnswer',
    });
    expect(failureOfDay(failure, day('2027-01-11', OUT))).toBeUndefined();
    expect(failureOfDay(failure, day('2027-01-25'))).toBeUndefined();
    expect(failureOfDay({ ...failure, kind: 'undo' }, day('2027-01-11', OUT))).toEqual({
      key: 'waste.change.undoNoAnswer',
    });
  });
});

describe('the words of the waste collections', () => {
  // the texts of `WasteFraction` of smart-home-sdk 1.32.0: a new one is read here before a day is stored with it
  it('know every fraction of the SDK, and print another as it came', () => {
    expect([...WASTE_FRACTIONS].sort()).toEqual([
      'bio',
      'bulky',
      'christmas trees',
      'mixed',
      'selective',
      'textiles',
    ]);
    expect(fractionText('christmas trees')).toEqual({ key: 'waste.fraction.christmasTrees' });
    expect(fractionText('glass')).toEqual({ literal: 'glass' });
  });

  it('word every code of database-service the writes can meet', () => {
    expect(Object.keys(WASTE_ERROR_TEXTS).sort()).toEqual([
      'INVALID_WASTE_RECIPIENTS',
      'INVALID_WASTE_SCHEDULE',
      'NOT_FOUND_HOUSEHOLD_MEMBER',
      'NOT_FOUND_WASTE_COLLECTION',
    ]);
    const refused = new ApiError('client', 404, [
      { message: 'Waste collection not found', code: 'NOT_FOUND_WASTE_COLLECTION' },
    ]);
    expect(describeWasteError(refused)).toEqual({ key: 'waste.error.noCollection' });
    expect(wasteFailureText({ kind: 'undo', date: '2027-01-11', error: refused })).toEqual({
      key: 'waste.error.noCollection',
    });
  });
});
