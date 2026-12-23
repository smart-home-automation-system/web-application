import { putOutWaste, resetWaste, undoWaste, wasteCollections } from './waste.fixtures';

// HAS-627: the mock answers a confirmation and refuses it as database-service does
describe('mock waste collections', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2027-01-10T17:00:00Z'), toFake: ['Date'] });
    localStorage.setItem('mock-waste', '1');
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.removeItem('mock-waste');
    resetWaste();
  });

  const monday = () => wasteCollections('2027-01-11', '2027-01-12', false);

  it('serves the days from the first included to the last left out', () => {
    expect(monday().map(({ date }) => date)).toEqual(['2027-01-11']);
    expect(wasteCollections('2027-01-10', '2027-01-11', false)).toEqual([]);
  });

  it('keeps the first confirmation, and leaves the marks out once it is taken back', () => {
    expect(putOutWaste('2027-01-11', 'aurelia').status).toBe(204);
    expect(putOutWaste('2027-01-11', 'Borys').status).toBe(204);
    expect(monday()[0].putOutBy).toBe('Aurelia');

    expect(undoWaste('2027-01-11').status).toBe(204);
    expect(monday()[0]).not.toHaveProperty('putOutAt');
  });

  it('refuses a member and a day it does not know, with the codes of the service', () => {
    const codeOf = (body: unknown) => (body as { errors: { code: string }[] }).errors[0].code;

    expect(codeOf(putOutWaste('2027-01-11', 'Nobody').body)).toBe('NOT_FOUND_HOUSEHOLD_MEMBER');
    expect(codeOf(putOutWaste('2027-01-12', 'Borys').body)).toBe('NOT_FOUND_WASTE_COLLECTION');
    expect(codeOf(undoWaste('2027-01-12').body)).toBe('NOT_FOUND_WASTE_COLLECTION');
  });
});
