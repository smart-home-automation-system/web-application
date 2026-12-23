import { LANGUAGES } from '../core/i18n/languages';
import { en } from './en';
import { pl } from './pl';

interface Tree {
  readonly [key: string]: string | Tree;
}

/** `{ a: { b: 'x' } }` -> `{ 'a.b': 'x' }` */
function flatten(tree: Tree, prefix = ''): Record<string, string> {
  return Object.entries(tree).reduce<Record<string, string>>((flat, [key, value]) => {
    const path = prefix + key;
    return typeof value === 'string'
      ? { ...flat, [path]: value }
      : { ...flat, ...flatten(value, `${path}.`) };
  }, {});
}

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((match) => match[1]).sort();
}

const texts: Record<string, Record<string, string>> = { en: flatten(en), pl: flatten(pl) };

describe('translations', () => {
  it('exist for every language the interface offers', () => {
    expect(Object.keys(texts).sort()).toEqual(LANGUAGES.map((language) => language.code).sort());
  });

  // the compiler checks this too (pl.ts is typed with the keys of en.ts); the test is what
  // still holds when somebody loosens that type, and what names the key in its failure
  it('have exactly the same keys in English and Polish', () => {
    expect(Object.keys(texts['pl']).sort()).toEqual(Object.keys(texts['en']).sort());
  });

  it('are never empty', () => {
    for (const [language, flat] of Object.entries(texts)) {
      const empty = Object.keys(flat).filter((key) => flat[key].trim() === '');

      expect(empty, `empty texts in "${language}"`).toEqual([]);
    }
  });

  // a placeholder renamed or dropped in one language shows up on screen as "{{ time }}"
  it('use the same placeholders in both languages', () => {
    const different = Object.keys(texts['en']).filter(
      (key) =>
        placeholders(texts['en'][key]).join() !== placeholders(texts['pl'][key] ?? '').join(),
    );

    expect(different).toEqual([]);
  });

  // an untranslated text is usually a copy of the English one; these are the same on purpose
  it('are translated: Polish differs from English except where it is meant to be the same', () => {
    const sameOnPurpose = [
      'about.commit',
      'profiles.role.admin',
      'presence.duration.minutes',
      'appliances.page.minutes',
      'hotWater.circulation.duration',
      // names of products and of a technology, and an abbreviation both languages use
      'devices.device.generation',
      'devices.device.bluetooth',
      'devices.device.gree',
      'devices.device.blebox',
      'devices.device.hikvision',
      'devices.device.xsense',
      'aircon.page.plugs.sanctum',
      'devices.vendor.shelly',
      'devices.vendor.eaton',
      'devices.vendor.gree',
      'devices.vendor.blebox',
      'devices.vendor.hikvision',
      'devices.vendor.xsense',
      // HAS-536: the vendors of the televisions, HDMI, minutes and the dash of no input
      'television.vendor.lg',
      'television.vendor.samsung',
      'television.inputNone',
      'television.hdmi',
      'television.duration.minutes',
      // HAS-394: a temperature, and the words of the remote of a Gree unit both languages use
      'aircon.target',
      'aircon.mode.auto',
      'aircon.fan.auto',
      'aircon.turbo',
      'devices.binding.bthome',
      // a number, and the word of the button of a blind both languages use
      'rooms.pieces',
      'blindControl.position',
      'rooms.lights.brightness',
      'lights.light.brightness',
      'lights.rule.periodBrightness',
      'lights.occupancy.lux',
      'blindControl.stop',
      // a number of minutes and a sign
      'blinds.schedule.end.after',
      'blinds.schedule.end.before',
      // the names of the two inverters, and a word both languages use (HAS-341)
      'energy.cards.solax',
      'energy.cards.sofar',
      'energy.source.solax',
      'energy.source.sofar',
      'energy.alerts.kind.alarm',
      // a per cent of salt, written the same in both languages (HAS-402)
      'softener.salt.value',
      // the names of the particulate matter, the same in both languages (HAS-431)
      'weather.metric.pm1',
      'weather.metric.pm10',
      'weather.charts.pm1.title',
      'weather.charts.pm10.title',
      // an alarm of a garage gate and a length in minutes, the same words in both languages (HAS-454)
      'gate.alert.alarm',
      'gate.duration.minutes',
      // an alarm of a detector, a model and the name of a technology, the same in both languages (HAS-469)
      'safety.state.alarm',
      'safety.detector.model',
      'safety.base.wifi',
      // the name of a work mode of the SOLAX and of its setting, the same in both languages (HAS-519)
      'energy.workMode.real.backUp',
      // the units of the draw and the energy of the treadmill and the dash of an energy not known (HAS-541)
      'treadmill.usage.watts',
      'treadmill.usage.wh',
      'treadmill.usage.kwh',
      'treadmill.usage.energyUnknown',
      // the name of the page of the sauna, the same word in both languages (HAS-599)
      'nav.sauna',
      // and its tile on the overview (HAS-604)
      'overview.sauna.title',
      // the brand of the AV receiver (HAS-580)
      'amplifiers.vendor.denon',
      // a length in hours and minutes and a period of the furnace as times, a state and a length (HAS-575)
      'furnaceHistory.hoursMinutes',
      'furnaceHistory.minutes',
      'furnaceHistory.period',
      // a fraction of the waste, the same word in both languages (HAS-627)
      'waste.fraction.bio',
      // and its card of the segregation sheet (HAS-628)
      'waste.guide.bio.title',
    ];
    const untranslated = Object.keys(texts['en']).filter(
      (key) => texts['en'][key] === texts['pl'][key] && !sameOnPurpose.includes(key),
    );

    expect(untranslated).toEqual([]);
  });

  describe('the comparison itself', () => {
    it('notices a key missing from one language', () => {
      const complete = flatten({ group: { first: 'a', second: 'b' } });
      const incomplete = flatten({ group: { first: 'a' } });

      expect(Object.keys(incomplete).sort()).not.toEqual(Object.keys(complete).sort());
    });

    it('notices a placeholder that differs', () => {
      expect(placeholders('Switched on: {{ time }}')).not.toEqual(
        placeholders('Włączono: {{czas}}'),
      );
      expect(placeholders('{{ a }} of {{b}}')).toEqual(['a', 'b']);
    });
  });
});
