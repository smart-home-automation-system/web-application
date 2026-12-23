import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { provideI18nTesting } from '../../../testing/i18n';
import { SegregationPage } from './segregation-page';
import { SEGREGATION_RULES } from './segregation-rules';

describe('SegregationPage', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideI18nTesting(), provideRouter([])] });
  });

  // the order and the headings of the leaflet
  it('shows a card per bag of the leaflet, with every rule of it', async () => {
    const fixture = TestBed.createComponent(SegregationPage);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const cards = [...host.querySelectorAll<HTMLElement>('[data-testid="segregation-card"]')];

    expect(cards.map((card) => card.dataset['rule'])).toEqual([
      'paper',
      'metals',
      'glass',
      'bio',
      'textiles',
      'mixed',
      'bulky',
      'christmas-trees',
    ]);
    cards.forEach((card, index) => {
      const { goesIn, staysOut, remember } = SEGREGATION_RULES[index];
      expect(card.querySelectorAll('.in li'), card.dataset['rule']).toHaveLength(goesIn.length);
      expect(card.querySelectorAll('.out li'), card.dataset['rule']).toHaveLength(staysOut.length);
      expect(card.querySelectorAll('.remember li')).toHaveLength(remember.length);
    });
  });

  it('has every rule of the leaflet', () => {
    expect(
      SEGREGATION_RULES.map(({ goesIn, staysOut, remember }) => [
        goesIn.length,
        staysOut.length,
        remember.length,
      ]),
    ).toEqual([
      [6, 6, 3],
      [9, 7, 3],
      [3, 8, 3],
      [4, 7, 1],
      [6, 4, 1],
      [7, 7, 1],
      [4, 3, 1],
      [1, 3, 0],
    ]);
  });

  it('names no rule twice within a bag', () => {
    for (const { id, goesIn, staysOut, remember } of SEGREGATION_RULES) {
      const all = [...goesIn, ...staysOut, ...remember];
      expect(new Set(all).size, id).toBe(all.length);
    }
  });
});
