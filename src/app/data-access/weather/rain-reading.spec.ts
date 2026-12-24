import { rainIntensityText, toRainReading } from './rain-reading';
import { Rain } from './weather-api';

describe('toRainReading', () => {
  it('reads an open episode as the service tells it', () => {
    expect(
      toRainReading({
        raining: true,
        since: '2026-12-24T20:17:58',
        lastRiseAt: '2026-12-24T21:00:00',
        amount: 1.6,
        rate: 0.6,
        intensity: 'light',
        lastHour: 1.2,
        last24Hours: 11.7,
        today: 11.7,
        sensorWet: true,
        measuredAt: '2026-12-24T21:01:00',
        stale: false,
      }),
    ).toEqual({
      raining: true,
      since: '2026-12-24T20:17:58',
      endedAt: undefined,
      amount: 1.6,
      rate: 0.6,
      intensity: 'light',
      lastHour: 1.2,
      last24Hours: 11.7,
      today: 11.7,
      measuredAt: '2026-12-24T21:01:00',
      stale: false,
    });
  });

  // the sensor stays wet from snow, dew and for long after a rain: it says nothing of the rain
  it('never takes a wet sensor for rain', () => {
    const reading = toRainReading({ sensorWet: true, stale: false });

    expect(reading.raining).toBeUndefined();
    expect(reading).not.toHaveProperty('sensorWet');
  });

  it('keeps 0 mm apart from an amount that is not known', () => {
    const reading = toRainReading({ lastHour: 0 });

    expect(reading.lastHour).toBe(0);
    expect(reading.today).toBeUndefined();
  });

  it('leaves out what is not of its kind', () => {
    const answer = {
      raining: 'yes',
      since: 'yesterday',
      amount: '4',
      rate: Number.NaN,
      intensity: '',
      measuredAt: 5,
      stale: 'no',
    } as unknown as Rain;

    expect(Object.values(toRainReading(answer)).filter((value) => value !== undefined)).toEqual([
      false,
    ]);
  });

  it('reads nothing from an answer that is no object', () => {
    for (const answer of [null, undefined, 'x' as unknown as Rain]) {
      expect(toRainReading(answer).raining).toBeUndefined();
    }
  });
});

describe('rainIntensityText', () => {
  it('words every intensity of the service', () => {
    for (const word of ['none', 'light', 'moderate', 'heavy', 'violent']) {
      expect(rainIntensityText(word)).toEqual({ key: `weather.rain.intensity.${word}` });
    }
  });

  it('prints a word it does not know as it came, also one every object has', () => {
    expect(rainIntensityText('drizzle')).toEqual({ literal: 'drizzle' });
    expect(rainIntensityText('constructor')).toEqual({ literal: 'constructor' });
  });
});
