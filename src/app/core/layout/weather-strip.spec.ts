import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatTooltip } from '@angular/material/tooltip';
import { By } from '@angular/platform-browser';

import { FakeResource, answer, fail, fakeResource } from '../../../testing/fake-resource';
import { provideI18nTesting, useLanguage } from '../../../testing/i18n';
import { CurrentWeather, Rain, WeatherApi } from '../../data-access/weather/weather-api';
import { ApiError } from '../api/api-error';
import { WeatherStrip } from './weather-strip';

// 14:45 in the house (summer time, UTC+2)
const NOW = new Date('2026-10-16T12:45:00Z');

const WEATHER: CurrentWeather = {
  temperature: { value: 16.14, measuredAt: '2026-10-16T14:42:35', stale: false },
  humidity: { value: 51.4, measuredAt: '2026-10-16T14:42:10', stale: false },
  raining: { value: false, measuredAt: '2026-10-16T14:41:34', stale: false },
  wind: { value: 0.9, measuredAt: '2026-10-16T14:42:26', stale: false },
};

describe('WeatherStrip', () => {
  let weather: FakeResource<CurrentWeather | null>;
  let rain: FakeResource<Rain | null>;
  let fixture: ComponentFixture<WeatherStrip>;

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setInterval', 'clearInterval'] });
    weather = fakeResource();
    rain = fakeResource();
    TestBed.configureTestingModule({
      providers: [
        provideI18nTesting(),
        { provide: WeatherApi, useValue: { watchCurrent: () => weather, watchRain: () => rain } },
      ],
    });
    fixture = TestBed.createComponent(WeatherStrip);
  });

  afterEach(() => vi.useRealTimers());

  const words = (element: Element | null | undefined) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

  async function strip(): Promise<HTMLElement | null> {
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).querySelector('[data-testid="weather-strip"]');
  }

  const icon = async () => words((await strip())?.querySelector('.weather__icon'));
  const tooltip = () =>
    fixture.debugElement.query(By.directive(MatTooltip))?.injector.get(MatTooltip);

  it('draws nothing until the first call has answered', async () => {
    expect(await strip()).toBeNull();
  });

  it('shows the temperature, the humidity and the age of the reading', async () => {
    answer(weather, WEATHER);

    const shown = await strip();
    expect(shown?.getAttribute('role')).toBe('group');
    expect(shown?.getAttribute('aria-label')).toBe('Weather outside');
    expect(words(shown?.querySelector('[data-testid="weather-temperature"]'))).toBe('16.1 °C');
    // the word is for a screen reader: on screen the number speaks for itself
    expect(words(shown?.querySelector('[data-testid="weather-humidity"]'))).toBe('humidity 51 %');
    // the newest of the two readings shown, 14:42:35
    expect(words(shown?.querySelector('[data-testid="weather-age"]'))).toBe('2 min ago');
    expect(await icon()).toBe('device_thermostat');
  });

  it('leads with the rain while it rains, and says so to a screen reader', async () => {
    answer(weather, WEATHER);
    answer(rain, { raining: true });

    expect(await icon()).toBe('rainy');
    expect(words(await strip())).toContain('Raining');
  });

  // HAS-634: a wet sensor is no rain, and a rain not known is no rain icon
  it('leads with the thermometer for a wet sensor, an unknown rain and a failed call', async () => {
    answer(weather, { ...WEATHER, raining: { value: true, measuredAt: '2026-10-16T14:44:00' } });
    expect(await icon()).toBe('device_thermostat');

    answer(rain, { sensorWet: true, stale: true });
    expect(await icon()).toBe('device_thermostat');

    fail(rain, new ApiError('client', 404));
    expect(await icon()).toBe('device_thermostat');
    // the failure of the rain is the weather page's to tell
    expect(words(await strip())).not.toContain('could not be read');
  });

  it('leads with the wind when it is strong', async () => {
    answer(weather, { ...WEATHER, wind: { value: 11.2, measuredAt: '2026-10-16T14:44:00' } });

    expect(await icon()).toBe('air');
    expect(words(await strip())).toContain('Strong wind');
  });

  it('draws nothing for a metric the answer leaves out', async () => {
    answer(weather, { temperature: WEATHER.temperature });

    const shown = await strip();
    expect(shown?.querySelector('[data-testid="weather-temperature"]')).toBeTruthy();
    expect(shown?.querySelector('[data-testid="weather-humidity"]')).toBeNull();
  });

  it('marks the age once the station has not confirmed what the strip shows', async () => {
    answer(weather, {
      temperature: { value: 9.5, measuredAt: '2026-10-16T13:30:00', stale: true },
      humidity: { value: 80, measuredAt: '2026-10-16T13:30:00', stale: true },
    });

    const age = (await strip())?.querySelector('[data-testid="weather-age"]');
    expect(age?.classList).toContain('weather__age--stale');
    expect(words(age)).toBe('warning 1 hr ago The station has not been heard since.');
  });

  it('marks the age, and says why, when the call is late though the station is not', async () => {
    answer(weather, WEATHER);
    weather.stale.set(true);

    const age = (await strip())?.querySelector('[data-testid="weather-age"]');
    expect(age?.classList).toContain('weather__age--stale');
    expect(words(age)).toBe('warning 2 min ago The weather has not been updated since.');
  });

  // a failure is no card: the strip becomes an icon, and its tooltip tells why
  // owner, 2026-10-16: the last reading stays, marked, and the tooltip tells why
  it('keeps the last reading, marked, when a later call fails', async () => {
    answer(weather, WEATHER);
    fail(weather, new ApiError('server', 502));

    const shown = await strip();
    expect(shown?.tagName).toBe('DIV');
    expect(words(shown?.querySelector('[data-testid="weather-temperature"]'))).toBe('16.1 °C');
    const age = shown?.querySelector('[data-testid="weather-age"]');
    expect(age?.classList).toContain('weather__age--stale');
    expect(words(age)).toBe('warning 2 min ago The weather could not be read.');
    expect(tooltip()?.disabled).toBe(false);
    expect(tooltip()?.message).toBe(
      'The weather could not be read. The service is not available right now (error 502).',
    );
    // the focus and a tap reach the tooltip
    expect(shown?.getAttribute('tabindex')).toBe('0');
    const show = vi.spyOn(tooltip() as MatTooltip, 'show');
    (shown as HTMLElement).click();
    expect(show).toHaveBeenCalledOnce();
  });

  it('has no tooltip and takes no focus while the calls answer', async () => {
    answer(weather, WEATHER);

    expect((await strip())?.getAttribute('tabindex')).toBeNull();
    expect(tooltip()?.disabled).toBe(true);
  });

  it('collapses to an icon with the reason in its tooltip when no call has answered', async () => {
    fail(weather, new ApiError('network', 0));

    const shown = await strip();
    expect(shown?.tagName).toBe('BUTTON');
    expect(shown?.querySelector('[data-testid="weather-temperature"]')).toBeNull();
    expect(words(shown)).toBe('cloud_off');
    expect(tooltip()?.message).toBe(
      'The weather could not be read. The server cannot be reached. Check the Wi-Fi or VPN connection.',
    );
    expect(tooltip()?.touchGestures).toBe('off');
  });

  it('opens its tooltip on a tap, for a phone', async () => {
    fail(weather, new ApiError('server', 502));
    const button = (await strip()) as HTMLButtonElement;
    const tip = tooltip() as MatTooltip;
    const show = vi.spyOn(tip, 'show');

    button.click();

    // show, not toggle: on a desktop the pointer has opened it already, and a click must not
    // close what it came to read
    expect(show).toHaveBeenCalledOnce();
  });

  it('collapses with "no reading yet" when the station was heard of nothing', async () => {
    answer(weather, {});

    expect((await strip())?.tagName).toBe('BUTTON');
    expect(tooltip()?.message).toBe('No reading from the weather station yet.');
  });

  // HAS-431: a dot in the colour of the level, its words in its tooltip and for a screen reader
  describe('the air quality', () => {
    const AIR: CurrentWeather = {
      ...WEATHER,
      pm10: { value: 162.4, measuredAt: '2026-10-16T14:40:00', stale: false },
      airQualityLevel: { value: 6, measuredAt: '2026-10-16T14:40:00', stale: false },
    };
    const airTooltip = () =>
      fixture.debugElement.query(By.css('[data-testid="weather-air"]'))?.injector.get(MatTooltip);

    it('draws a dot in the colour of the level after the humidity, its words for a screen reader', async () => {
      answer(weather, AIR);

      const air = (await strip())?.querySelector('[data-testid="weather-air"]');
      expect(air?.getAttribute('data-level')).toBe('6');
      expect(air?.querySelector('app-air-level-dot')?.getAttribute('data-level')).toBe('6');
      expect(air?.previousElementSibling?.getAttribute('data-testid')).toBe('weather-humidity');
      expect(air?.getAttribute('role')).toBe('button');
      expect(air?.getAttribute('aria-label')).toBe('Air quality: Very bad, PM10 162 µg/m³');
      expect(airTooltip()?.message).toBe('Air quality: Very bad, PM10 162 µg/m³');
    });

    it('opens the tooltip of the dot on a tap, Enter or Space, not that of the strip', async () => {
      // a failed call: the strip itself takes a tap for its own tooltip
      answer(weather, AIR);
      await strip();
      fail(weather, new ApiError('server', 502));
      const air = (await strip())?.querySelector('[data-testid="weather-air"]') as HTMLElement;
      const show = vi.spyOn(airTooltip()!, 'show');
      const showStrip = vi.spyOn(tooltip()!, 'show');

      air.click();
      air.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      air.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));

      expect(show).toHaveBeenCalledTimes(3);
      expect(showStrip).not.toHaveBeenCalled();
      expect(air.getAttribute('tabindex')).toBe('0');
    });

    // the age of the strip is the station's: a level the sensor has not confirmed is not the air now
    it('draws no dot for a level the service calls stale', async () => {
      answer(weather, {
        ...AIR,
        airQualityLevel: { value: 6, measuredAt: '2026-10-16T12:00:00', stale: true },
      });

      expect((await strip())?.querySelector('[data-testid="weather-air"]')).toBeNull();
    });

    it('names the level alone when PM10 is not known', async () => {
      answer(weather, { ...WEATHER, airQualityLevel: AIR.airQualityLevel });
      await strip();

      expect(airTooltip()?.message).toBe('Air quality: Very bad');
    });

    it('draws no dot while the sensor gives no level', async () => {
      answer(weather, { ...WEATHER, pm10: AIR.pm10 });

      expect((await strip())?.querySelector('[data-testid="weather-air"]')).toBeNull();
    });

    it('speaks Polish', async () => {
      await useLanguage('pl');
      answer(weather, AIR);
      await strip();

      expect(airTooltip()?.message).toBe('Jakość powietrza: Bardzo zła, PM10 162 µg/m³');
    });
  });

  it('speaks Polish, with a decimal comma', async () => {
    await useLanguage('pl');
    answer(weather, WEATHER);

    const shown = await strip();
    expect(shown?.getAttribute('aria-label')).toBe('Pogoda na zewnątrz');
    expect(words(shown?.querySelector('[data-testid="weather-temperature"]'))).toBe('16,1 °C');
    expect(words(shown?.querySelector('[data-testid="weather-humidity"]'))).toBe('wilgotność 51 %');
  });
});
