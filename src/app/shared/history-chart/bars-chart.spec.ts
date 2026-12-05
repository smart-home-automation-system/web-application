import { barsOption } from './bars-chart';
import { ChartColors } from './chart-option';

const COLORS: ChartColors = {
  lines: ['#111111', '#222222', '#333333', '#444444', '#555555'],
  text: '#666666',
  strongText: '#777777',
  grid: '#888888',
  surface: '#999999',
  fontFamily: 'sans-serif',
};

interface Drawn {
  readonly color: string[];
  readonly xAxis: { readonly type: string; readonly data: string[] };
  readonly yAxis: { readonly min: number };
  readonly series: { readonly type: string; readonly name: string; readonly data: unknown[] }[];
  readonly tooltip: { readonly formatter: (hovered: unknown) => string };
}

describe('the bars of a chart', () => {
  const drawn = () =>
    barsOption(
      {
        categories: ['1 Nov', '2 Nov'],
        series: [
          { key: 'production', name: 'Produced', color: 1, values: [12.4, null] },
          { key: 'exported', name: '<b>Returned</b>', color: 5, values: [3, 0] },
        ],
        unit: 'kWh',
        decimals: 1,
        locale: 'en-GB',
      },
      COLORS,
    ) as unknown as Drawn;

  it('draws a bar per category and series, from nothing, in the colours of the theme', () => {
    const option = drawn();
    expect(option.xAxis).toMatchObject({ type: 'category', data: ['1 Nov', '2 Nov'] });
    expect(option.yAxis.min).toBe(0);
    expect(option.color).toEqual(['#111111', '#555555']);
    expect(option.series.map((series) => series.data)).toEqual([
      [12.4, null],
      [3, 0],
    ]);
  });

  // a value not known has no bar and no row; 0 is a value; a name is escaped in the HTML of the tooltip
  it('tells in the tooltip what is known of a day, the names escaped', () => {
    const tooltip = drawn().tooltip.formatter([
      { seriesIndex: 0, dataIndex: 1, marker: '' },
      { seriesIndex: 1, dataIndex: 1, marker: '' },
    ]);
    expect(tooltip).toBe('2 Nov<br>&lt;b&gt;Returned&lt;/b&gt;: <strong>0.0 kWh</strong>');
  });

  // HAS-541: a line of our own under the bars of a category - the energy of a day of the treadmill - escaped too
  it('puts the note of a category under its bars, none where it has none', () => {
    const option = barsOption(
      {
        categories: ['1 Nov', '2 Nov'],
        series: [{ key: 'treadmill', name: 'Treadmill', color: 2, values: [42, 0] }],
        unit: 'min',
        decimals: 0,
        locale: 'en-GB',
        notes: ['Energy: <285> Wh', undefined],
      },
      COLORS,
    ) as unknown as Drawn;

    expect(option.tooltip.formatter([{ seriesIndex: 0, dataIndex: 0, marker: '' }])).toBe(
      '1 Nov<br>Treadmill: <strong>42 min</strong><br>Energy: &lt;285&gt; Wh',
    );
    expect(option.tooltip.formatter([{ seriesIndex: 0, dataIndex: 1, marker: '' }])).toBe(
      '2 Nov<br>Treadmill: <strong>0 min</strong>',
    );
  });
});
