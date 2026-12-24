import { Injectable, computed, inject } from '@angular/core';

import { Ticker } from '../../core/time/ticker';
import { toRainReading } from './rain-reading';
import { WeatherApi } from './weather-api';

/**
 * How long an answer says whether it rains *now*: two missed calls. One failed call does not take
 * the rain off the strip; after that the last answer is an old one, and the rain is not known.
 */
export const RAIN_KNOWN_FOR_MS = 150_000;

/**
 * The rain, polled once for the whole application like the current weather
 * (`CurrentWeatherStore`): the icon of the strip, the tile of the overview and the card of the
 * weather page read one answer, so they never tell two.
 */
@Injectable({ providedIn: 'root' })
export class RainStore {
  private readonly ticker = inject(Ticker);

  readonly current = inject(WeatherApi).watchRain();
  readonly reading = computed(() => toRainReading(this.current.value()));

  /**
   * The reading for a view that says what the weather is now and does not show the freshness of
   * this call; `undefined` once the last answer is too old to say it, or while there is none.
   */
  readonly now = computed(() => {
    const updated = this.current.lastUpdated();
    return updated !== undefined && this.ticker.now() - updated <= RAIN_KNOWN_FOR_MS
      ? this.reading()
      : undefined;
  });
}
