import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { WasteCollection } from './waste-api';
import { WasteStore } from './waste-store';

const OPEN: WasteCollection = { date: '2027-01-11', fractions: ['mixed'] };
const OUT: WasteCollection = {
  ...OPEN,
  putOutAt: '2027-01-10T18:00:05.123',
  putOutBy: 'Aurelia',
};
const NO_CONTENT = { status: 204, statusText: 'No Content' };

describe('WasteApi, through the store of the application', () => {
  let http: HttpTestingController;
  let store: WasteStore;

  beforeEach(() => {
    // 18:00 of the house on the Sunday before a collection
    vi.useFakeTimers({ now: new Date('2027-01-10T17:00:00Z') });
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    store = TestBed.inject(WasteStore);
    read().flush([OPEN]);
    http.expectOne('/home/household/waste/recipients').flush(['Aurelia']);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  /** The read of the days that is due now. */
  function read() {
    vi.advanceTimersByTime(1);
    return http.expectOne(
      (request) => request.method === 'GET' && request.url === '/home/household/waste/collections',
    );
  }

  const settled = () => Promise.resolve();
  const PUT_OUT = '/home/household/waste/collections/2027-01-11/put-out';

  it('reads the days and the recipients', () => {
    expect(store.collections.value()).toEqual([OPEN]);
    expect(store.recipients.value()).toEqual(['Aurelia']);
  });

  // the first days of January have a last collection to show, the last ones of December a next one; the years are
  // those of the house: 23:30 UTC of the last of December is the new year there
  it('asks for the year before, this one and the next, by the calendar of the house', () => {
    void store.collections.refresh();
    const before = read();
    expect(before.request.params.get('from')).toBe('2026-01-01');
    expect(before.request.params.get('to')).toBe('2029-01-01');
    before.flush([]);

    vi.setSystemTime(new Date('2027-12-31T23:30:00Z'));
    void store.collections.refresh();
    const after = read();
    expect(after.request.params.get('from')).toBe('2027-01-01');
    expect(after.request.params.get('to')).toBe('2030-01-01');
    after.flush([]);
  });

  it('confirms a day with the member, and moves nothing before the days are read again', async () => {
    store.collections.putOut('2027-01-11', 'Aurelia');
    const write = http.expectOne((request) => request.method === 'PUT' && request.url === PUT_OUT);
    expect(write.request.params.get('member')).toBe('Aurelia');
    write.flush(null, NO_CONTENT);
    expect(store.collections.value()).toEqual([OPEN]);
    expect(store.collections.changing()).toEqual({ kind: 'putOut', date: '2027-01-11' });

    read().flush([OUT]);
    await settled();

    expect(store.collections.value()).toEqual([OUT]);
    expect(store.collections.changing()).toBeUndefined();
    expect(store.collections.failure()).toBeUndefined();
  });

  it('takes a confirmation back', async () => {
    store.collections.undo('2027-01-11');
    http.expectOne({ method: 'DELETE', url: PUT_OUT }).flush(null, NO_CONTENT);
    read().flush([OPEN]);
    await settled();

    expect(store.collections.changing()).toBeUndefined();
  });

  it('sends one change at a time', () => {
    store.collections.undo('2027-01-11');
    store.collections.putOut('2027-01-11', 'Aurelia');

    const undo = http.expectOne({ method: 'DELETE', url: PUT_OUT });
    expect(http.match((request) => request.method === 'PUT')).toEqual([]);
    undo.flush(null, NO_CONTENT);
    read().flush([OPEN]);
  });

  // HAS-628: the corrections of the administrator
  it('sets the fractions of a day, over only once the days were read again', async () => {
    const outcome = store.collections.setDay('2027-01-25', ['bio']);
    const write = http.expectOne({
      method: 'PUT',
      url: '/home/household/waste/collections/2027-01-25',
    });
    expect(write.request.body).toEqual({ fractions: ['bio'] });
    expect(store.collections.editing()).toBe(true);
    write.flush({ date: '2027-01-25', fractions: ['bio'] });
    await settled();
    expect(store.collections.value()).toEqual([OPEN]);

    read().flush([OPEN, { date: '2027-01-25', fractions: ['bio'] }]);
    expect(await outcome).toEqual({ carriedOut: true });
    expect(store.collections.value()).toHaveLength(2);
    expect(store.collections.editing()).toBe(false);
  });

  it('removes a day, and resolves with the code of a refusal after the read', async () => {
    const outcome = store.collections.removeDay('2027-01-11');
    http
      .expectOne({ method: 'DELETE', url: '/home/household/waste/collections/2027-01-11' })
      .flush(
        { errors: [{ message: 'gone', code: 'NOT_FOUND_WASTE_COLLECTION' }] },
        { status: 404, statusText: 'Not Found' },
      );
    await settled();
    read().flush([]);

    const { carriedOut, failure } = await outcome;
    expect(carriedOut).toBe(false);
    expect(failure?.hasCode('NOT_FOUND_WASTE_COLLECTION')).toBe(true);
    // told where the day was removed, not as a failed confirmation
    expect(store.collections.failure()).toBeUndefined();
  });

  it('never sends a correction and a confirmation at once', async () => {
    store.collections.undo('2027-01-11');
    expect(await store.collections.removeDay('2027-01-11')).toEqual({ carriedOut: false });
    http.expectOne({ method: 'DELETE', url: PUT_OUT }).flush(null, NO_CONTENT);
    read().flush([OPEN]);
    await settled();

    const removal = store.collections.removeDay('2027-01-11');
    store.collections.putOut('2027-01-11', 'Aurelia');
    http
      .expectOne({ method: 'DELETE', url: '/home/household/waste/collections/2027-01-11' })
      .flush(null, NO_CONTENT);
    await settled();
    read().flush([]);
    expect(await removal).toEqual({ carriedOut: true });
  });

  it('replaces the whole list of the recipients and reads it back', async () => {
    const outcome = store.recipients.replace(['Borys']);
    const write = http.expectOne({ method: 'PUT', url: '/home/household/waste/recipients' });
    expect(write.request.body).toEqual(['Borys']);
    write.flush(['Borys']);
    await settled();
    expect(store.recipients.value()).toEqual(['Aurelia']);

    vi.advanceTimersByTime(1);
    http.expectOne({ method: 'GET', url: '/home/household/waste/recipients' }).flush(['Borys']);
    expect(await outcome).toEqual({ carriedOut: true });
    expect(store.recipients.value()).toEqual(['Borys']);
  });

  // carried out all the same: once the day was read as asked, an undo of somebody else brings no old failure back
  it('forgets a failure for good once the day reads as it was asked for', async () => {
    store.collections.putOut('2027-01-11', 'Aurelia');
    http
      .expectOne((request) => request.method === 'PUT')
      .error(new ProgressEvent('error'), { status: 0 });
    read().flush([OPEN]);
    await settled();
    expect(store.collections.failure()?.kind).toBe('putOut');

    void store.collections.refresh();
    read().flush([OUT]);
    expect(store.collections.failure()).toBeUndefined();

    void store.collections.refresh();
    read().flush([OPEN]);
    expect(store.collections.failure()).toBeUndefined();
  });

  // also after a failure: a change without an answer may have been carried out
  it('keeps the failure of a change, reads the days all the same, and forgets it with the next change', async () => {
    store.collections.undo('2027-01-11');
    http
      .expectOne({ method: 'DELETE', url: PUT_OUT })
      .flush(
        { errors: [{ message: 'gone', code: 'NOT_FOUND_WASTE_COLLECTION' }] },
        { status: 404, statusText: 'Not Found' },
      );
    read().flush([]);
    await settled();

    expect(store.collections.failure()).toMatchObject({ kind: 'undo', date: '2027-01-11' });
    expect(store.collections.failure()?.error.hasCode('NOT_FOUND_WASTE_COLLECTION')).toBe(true);

    store.collections.undo('2027-01-11');
    expect(store.collections.failure()).toBeUndefined();
    http.expectOne({ method: 'DELETE', url: PUT_OUT }).flush(null, NO_CONTENT);
    read().flush([]);
  });
});
