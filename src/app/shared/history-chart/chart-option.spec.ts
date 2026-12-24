import { ChartLine, ChartSpread } from './chart-data';
import {
  ChartColors,
  ChartInput,
  axisLabel,
  chartOption,
  gapSpan,
  tooltipTime,
  piecesOf,
  valueAt,
} from './chart-option';

const at = (dateTime: string) => Date.parse(`${dateTime}Z`);
const DAY_MS = 24 * 60 * 60 * 1_000;

const COLORS: ChartColors = {
  lines: [
    'rgb(1, 1, 1)',
    'rgb(2, 2, 2)',
    'rgb(3, 3, 3)',
    'rgb(4, 4, 4)',
    'rgb(5, 5, 5)',
    'rgb(6, 6, 6)',
    'rgb(7, 7, 7)',
  ],
  text: 'rgb(90, 90, 90)',
  strongText: 'rgb(10, 10, 10)',
  grid: 'rgb(120, 120, 120)',
  surface: 'rgb(250, 250, 250)',
  fontFamily: 'Plus Jakarta Sans',
};

const TANK: ChartLine = {
  key: 'water',
  name: 'Tank',
  color: 1,
  points: [
    [at('2026-10-08T00:00:00'), 46.81],
    [at('2026-10-08T00:05:00'), 46.5],
  ],
};
const SCHEDULE: ChartLine = {
  key: 'schedule',
  name: 'Schedule',
  color: 4,
  points: [],
  dashed: true,
};

function input(overrides: Partial<ChartInput> = {}): ChartInput {
  return {
    lines: [TANK],
    from: at('2026-10-08T00:00:00'),
    to: at('2026-10-09T00:00:00'),
    unit: '°C',
    locale: 'en-GB',
    ...overrides,
  };
}

/** The option as the plain object it is, for reading what was asked for. */
function option(overrides: Partial<ChartInput> = {}) {
  return chartOption(input(overrides), COLORS) as {
    useUTC: boolean;
    animation: boolean;
    color: string[];
    xAxis: { min: number; max: number; axisLabel: { formatter(at: number): string } };
    yAxis: {
      min(extent: { min: number }): number;
      max(extent: { max: number }): number;
      axisLabel: { formatter(at: number): string };
    };
    tooltip: { formatter(hovered: unknown): string };
    visualMap: { seriesIndex: number[]; dimension: number; show: boolean; pieces: unknown[] }[];
    series: {
      name: string;
      data: unknown;
      connectNulls: boolean;
      lineStyle: { type: string };
      markArea?: { data: [{ name: string; yAxis: number }, { yAxis: number }][] };
    }[];
  };
}

describe('chartOption', () => {
  // the times are the wall clock of the house on the UTC timeline: no zone may shift them
  it('reads the times in UTC, whatever the zone of the browser', () => {
    expect(option().useUTC).toBe(true);
  });

  it('spans the axis over the range that was asked for, not over the points', () => {
    const { xAxis } = option();

    expect(xAxis.min).toBe(at('2026-10-08T00:00:00'));
    expect(xAxis.max).toBe(at('2026-10-09T00:00:00'));
  });

  it('never lets the library bridge a break of a line', () => {
    expect(option().series.every((line) => line.connectNulls === false)).toBe(true);
  });

  // owner, 2026-11-03 (HAS-375): the line stays whole, the outage stays visible
  describe('a gap', () => {
    const GAPPED: ChartLine = {
      ...TANK,
      points: [
        [at('2026-10-08T00:00:00'), 46.8],
        [at('2026-10-08T02:00:00'), null],
        [at('2026-10-08T04:00:00'), 45.9],
        [at('2026-10-08T04:05:00'), 45.8],
      ],
    };
    interface Drawn {
      legend: { data: string[] };
      series: {
        id: string;
        name: string;
        data: unknown;
        silent?: boolean;
        showSymbol: boolean;
        tooltip?: { show: boolean };
        lineStyle: { type: string; color?: string; opacity?: number };
      }[];
      tooltip: { formatter(hovered: unknown): string };
    }
    const drawn = (overrides: Partial<ChartInput> = {}) =>
      chartOption(input({ lines: [GAPPED, SCHEDULE], ...overrides }), COLORS) as unknown as Drawn;

    it('is bridged by a faint dotted series of its own, after every line', () => {
      const series = drawn().series;

      expect(series.map((one) => one.id)).toEqual(['water', 'schedule', 'water-gaps']);
      expect(series[2].data).toEqual([
        [at('2026-10-08T00:00:00'), 46.8],
        [at('2026-10-08T04:00:00'), 45.9],
      ]);
      expect(series[2].lineStyle).toEqual(
        expect.objectContaining({ type: 'dotted', color: 'rgb(1, 1, 1)', opacity: 0.6 }),
      );
      expect(series[2].showSymbol).toBe(false);
      expect(series[2].silent).toBe(true);
      expect(series[2].tooltip).toEqual({ show: false });
    });

    it('gets no entry of its own in the legend', () => {
      expect(drawn().legend.data).toEqual(['Tank', 'Schedule']);
    });

    it('leaves a whole line, a schedule and bars without a bridge', () => {
      expect(option().series).toHaveLength(1);
      const rain: ChartLine = { ...GAPPED, key: 'rain', bars: true };
      const steps: ChartLine = { ...GAPPED, key: 'steps', dashed: true };
      expect(drawn({ lines: [rain, steps] }).series).toHaveLength(2);
    });

    it('says "no readings" in the tooltip, with the readings on both sides', () => {
      const text = drawn({ noReadings: 'no readings' }).tooltip.formatter([
        {
          seriesName: 'Tank',
          seriesIndex: 0,
          dataIndex: 1,
          value: [at('2026-10-08T02:00:00'), null],
          marker: '<i></i>',
        },
      ]);

      expect(text).toContain('Tank: <strong>no readings</strong> (Thu 8 Oct, 00:00 – 04:00)');
      // the middle of the gap is no moment of the data: no time of its own is printed
      expect(text).not.toContain('02:00');
    });

    it('lifts the bridge onto a log axis like its line', () => {
      const night: ChartLine = {
        ...GAPPED,
        points: [
          [at('2026-10-08T00:00:00'), 0],
          [at('2026-10-08T02:00:00'), null],
          [at('2026-10-08T04:00:00'), 0],
        ],
      };

      expect(drawn({ lines: [night], logarithmic: true }).series[1].data).toEqual([
        [at('2026-10-08T00:00:00'), 1],
        [at('2026-10-08T04:00:00'), 1],
      ]);
    });

    it('never lists the bridge in the tooltip as a reading', () => {
      const text = drawn({ noReadings: 'no readings' }).tooltip.formatter([
        {
          seriesName: 'Tank',
          seriesIndex: 2,
          dataIndex: 0,
          value: [at('2026-10-08T00:00:00'), 46.8],
          marker: '<i></i>',
        },
      ]);

      expect(text).not.toContain('Tank');
    });
  });

  it('gives every line the colour of the theme it names, in order', () => {
    expect(option({ lines: [TANK, SCHEDULE] }).color).toEqual(['rgb(1, 1, 1)', 'rgb(4, 4, 4)']);
  });

  it('dashes a line that is not a measurement', () => {
    const [tank, schedule] = option({ lines: [TANK, SCHEDULE] }).series;

    expect(tank.lineStyle.type).toBe('solid');
    expect(schedule.lineStyle.type).toBe('dashed');
  });

  // HAS-441: PM2.5 and PM10 take the colour of the level above its threshold
  describe('the levels of a line', () => {
    const PM25: ChartLine = {
      ...TANK,
      key: 'pm25',
      color: 1,
      levels: [
        { from: 75, color: 7 },
        { from: 35, color: 6 },
      ],
    };

    it('colours a line by its value, in order of the thresholds, below the first in its own colour', () => {
      expect(piecesOf(PM25, COLORS)).toEqual([
        { lt: 35, color: 'rgb(1, 1, 1)' },
        { gte: 35, lt: 75, color: 'rgb(6, 6, 6)' },
        { gte: 75, color: 'rgb(7, 7, 7)' },
      ]);
    });

    it('maps the values of the line it belongs to, and no other', () => {
      const visualMap = option({ lines: [SCHEDULE, PM25] }).visualMap;

      expect(visualMap).toHaveLength(1);
      expect(visualMap[0]).toEqual(
        expect.objectContaining({ seriesIndex: [1], dimension: 1, show: false }),
      );
    });

    // a gap between two bad readings is bridged in red, not in the colour of a clean air
    it('maps the bridges of its gaps too', () => {
      const gapped: ChartLine = {
        ...PM25,
        points: [
          [at('2026-10-08T00:00:00'), 80],
          [at('2026-10-08T02:00:00'), null],
          [at('2026-10-08T04:00:00'), 82],
        ],
      };
      const drawn = option({ lines: [TANK, gapped, SCHEDULE] });

      expect(drawn.series.map((one) => (one as { id?: string }).id)).toEqual([
        'water',
        'pm25',
        'schedule',
        'pm25-gaps',
      ]);
      expect(drawn.visualMap[0].seriesIndex).toEqual([1, 3]);
    });

    it('is one colour without levels', () => {
      expect(piecesOf({ ...PM25, levels: [] }, COLORS)).toEqual([{ color: 'rgb(1, 1, 1)' }]);
      expect(piecesOf(TANK, COLORS)).toEqual([{ color: 'rgb(1, 1, 1)' }]);
    });

    it('maps nothing of a line without levels, of bars or of a dashed line', () => {
      expect(option().visualMap).toEqual([]);
      expect(option({ lines: [{ ...PM25, bars: true }] }).visualMap).toEqual([]);
      expect(option({ lines: [{ ...PM25, dashed: true }] }).visualMap).toEqual([]);
      expect(option({ lines: [{ ...PM25, levels: [] }] }).visualMap).toEqual([]);
    });
  });

  it('does not slide about when it is drawn again with every poll', () => {
    expect(option().animation).toBe(false);
  });

  describe('the band', () => {
    const band = { low: 38, high: 42, name: 'kept in' };

    it('is drawn once, behind the first line', () => {
      const series = option({ lines: [TANK, SCHEDULE], band }).series;

      expect(series[0].markArea?.data).toEqual([[{ name: 'kept in', yAxis: 38 }, { yAxis: 42 }]]);
      expect(series[1].markArea).toBeUndefined();
    });

    // every reading above the band: the band still belongs to the picture
    it('stays inside the picture while every reading lies on one side of it', () => {
      const { yAxis } = option({ band });

      expect(yAxis.min({ min: 46.5 })).toBeLessThanOrEqual(38);
      expect(yAxis.max({ max: 30 })).toBeGreaterThanOrEqual(42);
    });

    it('is absent from a chart that has none', () => {
      expect(option().series[0].markArea).toBeUndefined();
      expect(option().yAxis.min({ min: 20.4 })).toBe(19);
    });
  });

  it('writes the unit next to the values of the axis, in the number format of the language', () => {
    expect(option().yAxis.axisLabel.formatter(21.5)).toBe('21.5 °C');
    expect(option({ locale: 'pl-PL' }).yAxis.axisLabel.formatter(21.5)).toBe('21,5 °C');
  });

  describe('an amount per bucket', () => {
    const RAIN: ChartLine = { ...TANK, key: 'rain', name: 'Rain', bars: true };
    const raw = (overrides: Partial<ChartInput>) =>
      chartOption(input(overrides), COLORS) as {
        yAxis: { type: string; min?: unknown; scale?: boolean };
        series: { type: string; data: unknown; connectNulls?: boolean }[];
      };

    it('is drawn as bars, on an axis that starts at zero', () => {
      const drawn = raw({ lines: [RAIN] });

      expect(drawn.series[0].type).toBe('bar');
      expect(drawn.series[0].data).toBe(RAIN.points);
      expect(drawn.yAxis.type).toBe('value');
      expect(drawn.yAxis.min).toBe(0);
    });

    // HAS-634: a bar of an hour or a day stands in the middle of its stretch, and is named by the whole of it
    it('draws a bar of a stretch of time in its middle and names the stretch', () => {
      const HOUR = 60 * 60 * 1_000;
      const start = Date.parse('2026-10-08T13:00:00Z');
      const tooltipOf = (barMs: number) => {
        const drawn = chartOption(
          input({ lines: [{ ...RAIN, points: [[start, 2.3]], barMs }] }),
          COLORS,
        ) as unknown as {
          series: { data: [number, number][] }[];
          tooltip: { formatter(hovered: unknown): string };
        };
        const [value] = drawn.series[0].data;
        expect(value).toEqual([start + barMs / 2, 2.3]);
        return drawn.tooltip.formatter([
          { seriesName: 'Rain', seriesIndex: 0, dataIndex: 0, value, marker: '' },
        ]);
      };

      const hour = tooltipOf(HOUR);
      expect(hour).toContain('13:00 – 14:00');
      expect(hour).toContain('Rain: <strong>2.3');

      const day = tooltipOf(24 * HOUR);
      expect(day).toContain('8 Oct');
      expect(day).not.toContain(':00');
    });

    it('leaves the lines of the same chart lines', () => {
      expect(raw({ lines: [TANK, RAIN] }).series.map((series) => series.type)).toEqual([
        'line',
        'bar',
      ]);
    });
  });

  it('never steps the axis over the bounds of the value', () => {
    const bounded = option({ bounds: { min: 0, max: 100 } });

    expect(bounded.yAxis.min({ min: 0.4 })).toBe(0);
    expect(bounded.yAxis.max({ max: 99.6 })).toBe(100);
    // around the values as before, inside the bounds
    expect(bounded.yAxis.min({ min: 60.2 })).toBe(59);
  });

  // nothing at or below zero lies on a log axis: the night is drawn at 1 and told as measured
  it('lifts what is not above zero to 1 on a log axis, and the tooltip says what was measured', () => {
    const NIGHT: ChartLine = {
      ...TANK,
      key: 'light',
      name: 'Daylight',
      points: [
        [at('2026-10-08T02:00:00'), 0],
        [at('2026-10-08T02:05:00'), null],
        [at('2026-10-08T12:00:00'), 30_000],
      ],
    };
    const drawn = chartOption(
      input({ lines: [NIGHT], logarithmic: true, unit: 'lx', decimals: 0 }),
      COLORS,
    ) as {
      series: { data: unknown }[];
      tooltip: { formatter(hovered: unknown): string };
    };

    expect(drawn.series[0].data).toEqual([
      [at('2026-10-08T02:00:00'), 1],
      [at('2026-10-08T02:05:00'), null],
      [at('2026-10-08T12:00:00'), 30_000],
    ]);
    const text = drawn.tooltip.formatter([
      {
        seriesName: 'Daylight',
        seriesIndex: 0,
        dataIndex: 0,
        value: [at('2026-10-08T02:00:00'), 1],
        marker: '<i></i>',
      },
    ]);
    expect(text).toContain('Daylight: <strong>0 lx</strong>');
  });

  it('draws the value axis in powers of ten when asked to', () => {
    const drawn = chartOption(input({ logarithmic: true }), COLORS) as {
      yAxis: { type: string; logBase: number; min?: unknown };
    };

    expect(drawn.yAxis.type).toBe('log');
    expect(drawn.yAxis.logBase).toBe(10);
    expect(drawn.yAxis.min).toBeUndefined();
  });

  it('writes no unit where it is not known, and no space for it', () => {
    expect(option({ unit: '' }).yAxis.axisLabel.formatter(4311)).toBe('4,311');
  });

  describe('the tooltip', () => {
    const hovered = (rows: { seriesName: string; value: [number, number | null] }[]) =>
      rows.map((row) => ({ ...row, marker: '<i></i>' }));

    it('writes the decimals it is asked for', () => {
      const text = option({ unit: 'lx', decimals: 0 }).tooltip.formatter(
        hovered([{ seriesName: 'Tank', value: [at('2026-10-08T14:20:00'), 18450.4] }]),
      );

      expect(text).toContain('Tank: <strong>18,450 lx</strong>');
    });

    it('says when and what, with the unit', () => {
      const text = option().tooltip.formatter(
        hovered([{ seriesName: 'Tank', value: [at('2026-10-08T14:20:00'), 46.81] }]),
      );

      expect(text).toContain('Thu 8 Oct, 14:20');
      expect(text).toContain('Tank: <strong>46.81 °C</strong>');
    });

    it('leaves out a line that has a break there', () => {
      const text = option().tooltip.formatter(
        hovered([
          { seriesName: 'Tank', value: [at('2026-10-08T14:20:00'), null] },
          { seriesName: 'Circulation', value: [at('2026-10-08T14:20:00'), 26.4] },
        ]),
      );

      expect(text).not.toContain('Tank');
      expect(text).toContain('Circulation');
    });

    // the tooltip is HTML: a name is ours, and escaped all the same
    it('escapes the name of a line', () => {
      const text = option().tooltip.formatter(
        hovered([{ seriesName: '<img src=x>', value: [at('2026-10-08T14:20:00'), 1] }]),
      );

      expect(text).not.toContain('<img');
      expect(text).toContain('&lt;img src=x&gt;');
    });
  });
});

describe('the schedule in a tooltip', () => {
  // a period from 06:00 to 08:00 at 21 °C: two points, one at each edge
  const schedule: ChartLine = {
    key: 'schedule',
    name: 'Current schedule',
    color: 4,
    dashed: true,
    points: [
      [at('2026-10-08T06:00:00'), 21],
      [at('2026-10-08T08:00:00'), 21],
    ],
  };
  const tooltip = (hovered: { seriesName: string; value: [number, number | null] }[]) =>
    (
      chartOption(input({ lines: [TANK, schedule] }), COLORS) as {
        tooltip: { formatter(rows: unknown): string };
      }
    ).tooltip.formatter(hovered.map((row) => ({ ...row, marker: '<i></i>' })));

  // the library lists a line only near one of its points: the steps have two, hours apart
  it('says what the schedule asks for at a moment between its two edges', () => {
    const text = tooltip([{ seriesName: 'Tank', value: [at('2026-10-08T07:00:00'), 46.5] }]);

    expect(text).toContain('Tank: <strong>46.5 °C</strong>');
    expect(text).toContain('Current schedule: <strong>21.0 °C</strong>');
  });

  it('says nothing of the schedule at a moment no period is on', () => {
    const text = tooltip([{ seriesName: 'Tank', value: [at('2026-10-08T09:00:00'), 46.5] }]);

    expect(text).not.toContain('Current schedule');
  });

  // at an edge two steps can share one moment: the row of the schedule is still one
  it('lists the schedule once, whatever the library hovered of it', () => {
    const text = tooltip([
      { seriesName: 'Tank', value: [at('2026-10-08T06:00:00'), 46.5] },
      { seriesName: 'Current schedule', value: [at('2026-10-08T06:00:00'), 21] },
      { seriesName: 'Current schedule', value: [at('2026-10-08T06:00:00'), 21] },
    ]);

    expect(text.match(/Current schedule/g)).toHaveLength(1);
    expect(text).toContain('Thu 8 Oct, 06:00');
  });
});

describe('valueAt', () => {
  const line = [
    [0, 21],
    [10, 21],
    [10, null],
    [20, 22],
    [30, 24],
  ] as const;

  it('reads the value of the stretch that covers the moment', () => {
    expect(valueAt(line, 5)).toBe(21);
    expect(valueAt(line, 25)).toBe(23);
  });

  it('has no value at a break, before the line or after it', () => {
    expect(valueAt(line, 15)).toBeUndefined();
    expect(valueAt(line, -1)).toBeUndefined();
    expect(valueAt(line, 31)).toBeUndefined();
    expect(valueAt([], 5)).toBeUndefined();
  });
});

describe('axisLabel', () => {
  it('reads as a clock within two days, with the date where a day begins', () => {
    expect(axisLabel(at('2026-10-08T14:00:00'), DAY_MS, 'en-GB')).toBe('14:00');
    expect(axisLabel(at('2026-10-09T00:00:00'), DAY_MS, 'en-GB')).toBe('9 Oct');
  });

  it('reads as dates over a longer range', () => {
    expect(axisLabel(at('2026-10-08T12:00:00'), 7 * DAY_MS, 'en-GB')).toBe('8 Oct');
  });

  it('follows the language', () => {
    expect(axisLabel(at('2026-10-08T12:00:00'), 7 * DAY_MS, 'pl-PL')).toBe('8 paź');
  });
});

describe('gapSpan', () => {
  it('names the day of the end only when it is another', () => {
    expect(gapSpan(at('2026-10-08T00:00:00'), at('2026-10-08T04:00:00'), 'en-GB')).toBe(
      '(Thu 8 Oct, 00:00 – 04:00)',
    );
    expect(gapSpan(at('2026-10-08T22:00:00'), at('2026-10-09T03:00:00'), 'en-GB')).toBe(
      '(Thu 8 Oct, 22:00 – Fri 9 Oct, 03:00)',
    );
  });
});

describe('tooltipTime', () => {
  // shown as the house had it: never moved into the zone of whoever looks
  it('prints the wall clock of the house as it is', () => {
    expect(tooltipTime(at('2026-10-08T00:20:00'), 'en-GB')).toBe('Thu 8 Oct, 00:20');
  });
});

// HAS-620: the lowest - highest of every bucket as a band behind the line (the pressure of the water valve)
describe('the band of the lowest - highest', () => {
  const SPREAD: ChartSpread = {
    key: 'pressure',
    name: 'Lowest – highest',
    color: 1,
    points: [
      [at('2026-10-08T00:00:00'), 4.85, 4.95],
      [at('2026-10-08T00:05:00'), null, null],
      [at('2026-10-08T00:10:00'), 3.3, 4.9],
    ],
  };
  interface Drawn {
    legend: { data: string[] };
    series: {
      id: string;
      name: string;
      data: [number, number | null][];
      stack?: string;
      silent?: boolean;
      tooltip?: { show: boolean };
      areaStyle?: { color: string };
      lineStyle?: { opacity: number };
    }[];
    tooltip: { formatter(hovered: unknown): string };
  }
  const drawn = (spread?: ChartSpread) =>
    chartOption(input({ unit: 'bar', spread }), COLORS) as unknown as Drawn;

  it('is two series stacked after every line: the lowest drawn as nothing, the distance up to the highest shaded', () => {
    const series = drawn(SPREAD).series;

    expect(series[0].id).toBe('water');
    const [low, high] = series.slice(1);
    expect(low.id).toBe('pressure-low');
    expect(low.data).toEqual([
      [at('2026-10-08T00:00:00'), 4.85],
      [at('2026-10-08T00:05:00'), null],
      [at('2026-10-08T00:10:00'), 3.3],
    ]);
    expect(low.lineStyle?.opacity).toBe(0);
    expect(high.stack).toBe(low.stack);
    expect(
      high.data.map(([, height]) => (height === null ? null : Math.round(height * 100) / 100)),
    ).toEqual([0.1, null, 1.6]);
    expect(high.areaStyle?.color).toBe('rgb(1, 1, 1)');
    expect([low, high].every((one) => one.silent && one.tooltip?.show === false)).toBe(true);
  });

  it('has one entry in the legend, after the lines', () => {
    expect(drawn(SPREAD).legend.data).toEqual(['Tank', 'Lowest – highest']);
  });

  it('says both ends in the tooltip at a measured moment, nothing in a gap', () => {
    const tooltip = drawn(SPREAD).tooltip;
    const hovered = (when: string, reading: number | null) => [
      { seriesName: 'Tank', seriesIndex: 0, value: [at(when), reading], marker: '<i></i>' },
    ];

    expect(tooltip.formatter(hovered('2026-10-08T00:10:00', 4.45))).toContain(
      'Lowest – highest: <strong>3.3 – 4.9 bar</strong>',
    );
    expect(tooltip.formatter(hovered('2026-10-08T00:05:00', null))).not.toContain('Lowest');
  });

  it('is absent from a chart that has none, or has no bucket', () => {
    expect(drawn().series.map((one) => one.id)).toEqual(['water']);
    expect(drawn({ ...SPREAD, points: [] }).series.map((one) => one.id)).toEqual(['water']);
    expect(drawn().legend.data).toEqual(['Tank']);
  });
});
