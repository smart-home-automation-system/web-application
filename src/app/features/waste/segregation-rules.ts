import { MessageKey } from '../../i18n/messages';

/** One bag, bin or pile of the leaflet: what goes in, what does not, and what to remember. */
export interface SegregationRule {
  readonly id: string;
  readonly title: MessageKey;
  readonly icon: string;
  /** The colour of its bag on the leaflet, a variable of `_seasons.scss`, and of the icon on it. */
  readonly colour: string;
  readonly onColour?: string;
  /** The word the schedule has for the collection it goes with, where that is another one than the title. */
  readonly collectedAs?: MessageKey;
  readonly goesIn: readonly MessageKey[];
  readonly staysOut: readonly MessageKey[];
  readonly remember: readonly MessageKey[];
}

/**
 * The segregation rules of the leaflet of the collection company (HAS-628), in our own words and the order of the
 * leaflet. **Only what the leaflet says**: a rule is added from a leaflet, never from memory. No address of the
 * collection point, no sector and no street - the repository is public.
 */
export const SEGREGATION_RULES: readonly SegregationRule[] = [
  {
    id: 'paper',
    title: 'waste.guide.paper.title',
    icon: 'newspaper',
    colour: 'var(--app-waste-paper)',
    collectedAs: 'waste.fraction.selective',
    goesIn: [
      'waste.guide.paper.press',
      'waste.guide.paper.catalogues',
      'waste.guide.paper.books',
      'waste.guide.paper.office',
      'waste.guide.paper.bags',
      'waste.guide.paper.cardboard',
    ],
    staysOut: [
      'waste.guide.paper.greasy',
      'waste.guide.paper.coated',
      'waste.guide.paper.cartons',
      'waste.guide.paper.receipts',
      'waste.guide.paper.tissues',
      'waste.guide.paper.sacks',
    ],
    remember: ['waste.guide.paper.strip', 'waste.guide.paper.flatten', 'waste.guide.paper.dry'],
  },
  {
    id: 'metals',
    title: 'waste.guide.metals.title',
    icon: 'water_bottle',
    colour: 'var(--app-waste-selective)',
    onColour: 'var(--app-on-waste-selective)',
    collectedAs: 'waste.fraction.selective',
    goesIn: [
      'waste.guide.metals.bottles',
      'waste.guide.metals.cosmetics',
      'waste.guide.metals.food',
      'waste.guide.metals.caps',
      'waste.guide.metals.film',
      'waste.guide.metals.cans',
      'waste.guide.metals.scrap',
      'waste.guide.metals.foil',
      'waste.guide.metals.cartons',
    ],
    staysOut: [
      'waste.guide.metals.dangerous',
      'waste.guide.metals.oils',
      'waste.guide.metals.medical',
      'waste.guide.metals.paint',
      'waste.guide.metals.batteries',
      'waste.guide.metals.appliances',
      'waste.guide.metals.carParts',
    ],
    remember: [
      'waste.guide.metals.empty',
      'waste.guide.metals.crush',
      'waste.guide.metals.unscrew',
    ],
  },
  {
    id: 'glass',
    title: 'waste.guide.glass.title',
    icon: 'liquor',
    colour: 'var(--app-waste-glass)',
    collectedAs: 'waste.fraction.selective',
    goesIn: ['waste.guide.glass.bottles', 'waste.guide.glass.jars', 'waste.guide.glass.cosmetics'],
    staysOut: [
      'waste.guide.glass.china',
      'waste.guide.glass.tableware',
      'waste.guide.glass.panes',
      'waste.guide.glass.heatproof',
      'waste.guide.glass.candles',
      'waste.guide.glass.pots',
      'waste.guide.glass.bulbs',
      'waste.guide.glass.car',
    ],
    remember: ['waste.guide.glass.empty', 'waste.guide.glass.unscrew', 'waste.guide.glass.whole'],
  },
  {
    id: 'bio',
    title: 'waste.guide.bio.title',
    icon: 'compost',
    colour: 'var(--app-waste-bio)',
    goesIn: [
      'waste.guide.bio.peelings',
      'waste.guide.bio.eggshells',
      'waste.guide.bio.garden',
      'waste.guide.bio.bark',
    ],
    staysOut: [
      'waste.guide.bio.meat',
      'waste.guide.bio.liquidFood',
      'waste.guide.bio.soil',
      'waste.guide.bio.ash',
      'waste.guide.bio.droppings',
      'waste.guide.bio.oils',
      'waste.guide.bio.boards',
    ],
    remember: ['waste.guide.bio.loose'],
  },
  {
    id: 'textiles',
    title: 'waste.guide.textiles.title',
    icon: 'apparel',
    colour: 'var(--app-waste-textiles)',
    goesIn: [
      'waste.guide.textiles.clothes',
      'waste.guide.textiles.hats',
      'waste.guide.textiles.shoes',
      'waste.guide.textiles.bedding',
      'waste.guide.textiles.curtains',
      'waste.guide.textiles.plush',
    ],
    staysOut: [
      'waste.guide.textiles.dirty',
      'waste.guide.textiles.contaminated',
      'waste.guide.textiles.electronicToys',
      'waste.guide.textiles.hardToys',
    ],
    remember: ['waste.guide.textiles.label'],
  },
  {
    id: 'mixed',
    title: 'waste.guide.mixed.title',
    icon: 'delete',
    colour: 'var(--app-waste-mixed)',
    goesIn: [
      'waste.guide.mixed.rest',
      'waste.guide.mixed.hygiene',
      'waste.guide.mixed.tissues',
      'waste.guide.mixed.paper',
      'waste.guide.mixed.meat',
      'waste.guide.mixed.china',
      'waste.guide.mixed.ash',
    ],
    staysOut: [
      'waste.guide.mixed.batteries',
      'waste.guide.mixed.electronics',
      'waste.guide.mixed.medicines',
      'waste.guide.mixed.lamps',
      'waste.guide.mixed.construction',
      'waste.guide.mixed.tyres',
      'waste.guide.mixed.lighters',
    ],
    remember: ['waste.guide.mixed.less'],
  },
  {
    id: 'bulky',
    title: 'waste.guide.bulky.title',
    icon: 'chair',
    colour: 'var(--app-waste-bulky)',
    goesIn: [
      'waste.guide.bulky.furniture',
      'waste.guide.bulky.everyday',
      'waste.guide.bulky.toys',
      'waste.guide.bulky.prams',
    ],
    staysOut: [
      'waste.guide.bulky.renovation',
      'waste.guide.bulky.appliances',
      'waste.guide.bulky.tyres',
    ],
    remember: ['waste.guide.bulky.point'],
  },
  {
    id: 'christmas-trees',
    title: 'waste.guide.trees.title',
    icon: 'park',
    colour: 'var(--app-waste-christmas-trees)',
    goesIn: ['waste.guide.trees.live'],
    staysOut: ['waste.guide.trees.film', 'waste.guide.trees.pots', 'waste.guide.trees.decorations'],
    remember: [],
  },
];
