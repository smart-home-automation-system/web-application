import { en } from '../../i18n/en';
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

const GUIDE = en.waste.guide;
type Bag = 'paper' | 'metals' | 'glass' | 'bio' | 'textiles' | 'mixed' | 'bulky' | 'trees';

/** The texts of one part of a bag, in the order they are written in; a bag may leave a part out. */
function textsOf(bag: Bag, part: 'in' | 'out' | 'remember'): readonly MessageKey[] {
  const texts: Partial<Record<typeof part, object>> = GUIDE[bag];
  return Object.keys(texts[part] ?? {}).map(
    (name) => `waste.guide.${bag}.${part}.${name}` as MessageKey,
  );
}

function ruleOf(bag: Bag, icon: string, look: Partial<SegregationRule> = {}): SegregationRule {
  return {
    id: bag,
    title: `waste.guide.${bag}.title`,
    icon,
    colour: `var(--app-waste-${bag})`,
    goesIn: textsOf(bag, 'in'),
    staysOut: textsOf(bag, 'out'),
    remember: textsOf(bag, 'remember'),
    ...look,
  };
}

/** Paper, metals and glass are one collection of the schedule. */
const SELECTIVE = { collectedAs: 'waste.fraction.selective' } as const;

/**
 * The segregation rules of the leaflet of the collection company (HAS-628), in our own words and the order of the
 * leaflet. The rules themselves are the texts `waste.guide` (`en.ts`, `pl.ts`), grouped as the card shows them. **Only
 * what the leaflet says**: a rule is added from a leaflet, never from memory. No address of the collection point, no
 * sector and no street - the repository is public.
 */
export const SEGREGATION_RULES: readonly SegregationRule[] = [
  ruleOf('paper', 'newspaper', SELECTIVE),
  ruleOf('metals', 'water_bottle', {
    ...SELECTIVE,
    colour: 'var(--app-waste-selective)',
    onColour: 'var(--app-on-waste-selective)',
  }),
  ruleOf('glass', 'liquor', SELECTIVE),
  ruleOf('bio', 'compost'),
  ruleOf('textiles', 'apparel'),
  ruleOf('mixed', 'delete'),
  ruleOf('bulky', 'chair'),
  ruleOf('trees', 'park', { id: 'christmas-trees', colour: 'var(--app-waste-christmas-trees)' }),
];
