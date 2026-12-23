import {
  putOutWaste,
  removeWasteDay,
  replaceWasteRecipients,
  resetWaste,
  setWasteDay,
  undoWaste,
  wasteCollections,
  wasteRecipients,
} from './waste.fixtures';

// HAS-627: the mock answers a confirmation and refuses it as database-service does
describe('mock waste collections', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2027-01-10T17:00:00Z'), toFake: ['Date'] });
    localStorage.setItem('mock-waste', '1');
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.removeItem('mock-waste');
    localStorage.removeItem('mock-waste-recipients');
    localStorage.removeItem('mock-waste-refuses');
    resetWaste();
  });

  const monday = () => wasteCollections('2027-01-11', '2027-01-12');

  it('serves the days from the first included to the last left out', () => {
    expect(monday().map(({ date }) => date)).toEqual(['2027-01-11']);
    expect(wasteCollections('2027-01-10', '2027-01-11')).toEqual([]);
  });

  it('keeps the first confirmation, and leaves the marks out once it is taken back', () => {
    expect(putOutWaste('2027-01-11', 'aurelia').status).toBe(204);
    expect(putOutWaste('2027-01-11', 'Borys').status).toBe(204);
    expect(monday()[0].putOutBy).toBe('Aurelia');

    expect(undoWaste('2027-01-11').status).toBe(204);
    expect(monday()[0]).not.toHaveProperty('putOutAt');
  });

  const codeOf = (body: unknown) => (body as { errors: { code: string }[] }).errors[0].code;

  // HAS-628
  it('keeps a day set, with its marks, and takes a removed one out', () => {
    putOutWaste('2027-01-11', 'Borys');
    expect(setWasteDay('2027-01-11', { fractions: ['bio'] }).status).toBe(200);
    expect(monday()[0]).toMatchObject({ fractions: ['bio'], putOutBy: 'Borys' });

    expect(setWasteDay('2027-01-13', { fractions: ['bulky'] }).status).toBe(200);
    expect(wasteCollections('2027-01-11', '2027-01-14').map(({ date }) => date)).toEqual([
      '2027-01-11',
      '2027-01-13',
    ]);

    expect(removeWasteDay('2027-01-11').status).toBe(204);
    expect(monday()).toEqual([]);
    expect(codeOf(removeWasteDay('2027-01-11').body)).toBe('NOT_FOUND_WASTE_COLLECTION');
    // added again, the day starts without the marks of the one removed
    setWasteDay('2027-01-11', { fractions: ['bio'] });
    expect(monday()[0]).not.toHaveProperty('putOutBy');
  });

  it.each([
    [undefined],
    [{ fractions: [] }],
    [{ fractions: ['bio', 'bio'] }],
    [{ fractions: ['glass'] }],
  ])('refuses the fractions %j', (body) => {
    expect(codeOf(setWasteDay('2027-01-11', body).body)).toBe('INVALID_WASTE_SCHEDULE');
  });

  it('replaces the recipients by active members, each once', () => {
    expect(replaceWasteRecipients(['Celina', 'aurelia']).status).toBe(200);
    expect(wasteRecipients()).toEqual(['Aurelia', 'Celina']);

    for (const names of [['Emil'], ['Nobody'], ['Borys', 'borys'], undefined]) {
      expect(codeOf(replaceWasteRecipients(names).body)).toBe('INVALID_WASTE_RECIPIENTS');
    }
    expect(replaceWasteRecipients([]).status).toBe(200);
    expect(wasteRecipients()).toEqual([]);
  });

  it('starts with the recipients asked for, and refuses every correction when told to', () => {
    localStorage.setItem('mock-waste-recipients', 'none');
    expect(wasteRecipients()).toEqual([]);
    localStorage.setItem('mock-waste-recipients', 'switched-off');
    expect(wasteRecipients()).toContain('Emil');

    localStorage.setItem('mock-waste-refuses', 'true');
    expect(setWasteDay('2027-01-11', { fractions: ['bio'] }).status).toBe(400);
    expect(replaceWasteRecipients(['Borys']).status).toBe(400);
  });

  it('refuses a member and a day it does not know, with the codes of the service', () => {
    expect(codeOf(putOutWaste('2027-01-11', 'Nobody').body)).toBe('NOT_FOUND_HOUSEHOLD_MEMBER');
    expect(codeOf(putOutWaste('2027-01-12', 'Borys').body)).toBe('NOT_FOUND_WASTE_COLLECTION');
    expect(codeOf(undoWaste('2027-01-12').body)).toBe('NOT_FOUND_WASTE_COLLECTION');
  });
});
