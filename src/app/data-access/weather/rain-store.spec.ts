import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { RAIN_KNOWN_FOR_MS, RainStore } from './rain-store';

const RAIN = '/home/weather/rain';

describe('RainStore', () => {
  let http: HttpTestingController;
  let store: RainStore;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    store = TestBed.inject(RainStore);
    vi.advanceTimersByTime(1);
  });

  afterEach(() => vi.useRealTimers());

  it('polls once a minute for everybody who reads it', () => {
    expect(TestBed.inject(RainStore)).toBe(store);
    http.expectOne(RAIN).flush({ raining: false, stale: false });

    vi.advanceTimersByTime(59_000);
    http.expectNone(RAIN);
    vi.advanceTimersByTime(1_000);
    http.expectOne(RAIN).flush({ raining: true, stale: false });

    expect(store.now()?.raining).toBe(true);
    http.verify();
  });

  it('says nothing of now before the first answer', () => {
    expect(store.now()).toBeUndefined();
  });

  // one failed call does not take the rain off the strip; an old answer says nothing of now
  it('forgets whether it rains once the last answer is too old, and keeps the reading', () => {
    http.expectOne(RAIN).flush({ raining: true, stale: false });
    const answeredAt = Date.now();

    vi.setSystemTime(answeredAt + RAIN_KNOWN_FOR_MS - 10_000);
    vi.advanceTimersByTime(5_000);
    expect(store.now()?.raining).toBe(true);

    vi.setSystemTime(answeredAt + RAIN_KNOWN_FOR_MS + 1_000);
    vi.advanceTimersByTime(5_000);
    expect(store.now()).toBeUndefined();
    expect(store.reading().raining).toBe(true);
  });
});
