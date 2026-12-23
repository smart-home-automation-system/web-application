import { MessageKey } from '../../i18n/messages';
import { Access } from '../profile/access';
import { MemberPermission } from '../profile/profile';

export interface NavItem {
  readonly path: string;
  /** Key of the label; the shell translates it. */
  readonly label: MessageKey;
  /**
   * Key of a shorter word for the bottom bar of a phone, where the full name does not fit (HAS-438:
   * "Zapotrzebowania" and "Ogrzewanie domu" took the places beside them); the side list and the title
   * of the page keep the full name, and so does the name of the link for a screen reader.
   */
  readonly shortLabel?: MessageKey;
  /** Name of a Material Symbols icon. */
  readonly icon: string;
  /** Who is offered the entry - the same as `data.access` of its route (a test compares them). */
  readonly access: Access;
  /**
   * The permission of the registry the entry asks for beyond its access - the same as
   * `data.permission` of its route (a test compares them); only a member granted it is offered
   * the entry, the administrator included (HAS-438).
   */
  readonly permission?: MemberPermission;
  /**
   * The permission that opens an entry of the administrator to a member too - the same as `data.openedBy` of its route
   * (a test compares them); the administrator is always offered it (HAS-517, the media page).
   */
  readonly openedBy?: MemberPermission;
}

/**
 * Destinations of the main navigation, in display order. A feature adds its entry here together
 * with its route. The shell lists only the entries the active profile may open.
 *
 * The order matters on a phone: its bottom bar holds five places. Up to five entries are all
 * shown; from the sixth on the bar shows the first four and a "More" button that lists the rest
 * (`splitForBottomBar`). So what is looked at most goes first, and what is opened once in a
 * while - the settings, the build - last. The owner's order (2026-10-17, HAS-232): the overview,
 * my room, the weather and the rooms of the house first, the rest as it was; the energy after the
 * weather since HAS-341 (the task's order), which moves the rooms behind "More" on a phone; the air
 * conditioning after the energy since HAS-395; the rooms just above the devices since HAS-438 (owner
 * 2026-11-13).
 *
 * A resident is offered what is theirs (HAS-438, owner 2026-11-13): their room, the appliances, the
 * requests, the settings of this device - and the heating of the whole house with its permission. At
 * most five entries, so all of them stand on the bottom bar of a phone. The requests and the heating of
 * the house come after the appliances, which keeps the first places of the administrator as they were.
 *
 * The safety page right after the air conditioning (HAS-469, the administrator's). The sauna right after the media,
 * before the heating (HAS-599, the administrator's).
 *
 * The gate right after my room, for every member (HAS-454, owner 2026-11-19): opened every day and the target of
 * the push of a ring. It is a sixth entry for a resident with the heating of the house, whose bar then shows four
 * and "More".
 *
 * The waste collections after the requests, for every member (HAS-627): the first four places of a resident stay, and
 * the page - looked at now and then, the strip of the shell does the rest - stands behind "More" with the settings.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { path: '/overview', label: 'nav.overview', icon: 'dashboard', access: 'admin' },
  { path: '/room', label: 'nav.myRoom', icon: 'bed', access: 'member' },
  { path: '/gate', label: 'nav.gate', icon: 'fence', access: 'member' },
  { path: '/weather', label: 'nav.weather', icon: 'partly_cloudy_day', access: 'admin' },
  { path: '/energy', label: 'nav.energy', icon: 'solar_power', access: 'admin' },
  { path: '/aircon', label: 'nav.aircon', icon: 'ac_unit', access: 'admin' },
  { path: '/safety', label: 'nav.safety', icon: 'detector_smoke', access: 'admin' },
  { path: '/blinds', label: 'nav.blinds', icon: 'blinds', access: 'admin' },
  { path: '/lights', label: 'nav.lights', icon: 'lightbulb', access: 'admin' },
  { path: '/appliances', label: 'nav.appliances', icon: 'local_laundry_service', access: 'member' },
  {
    path: '/requests',
    label: 'nav.requests',
    shortLabel: 'nav.requestsShort',
    icon: 'checklist',
    access: 'member',
  },
  { path: '/waste', label: 'nav.waste', icon: 'recycling', access: 'member' },
  {
    path: '/house-heating',
    label: 'nav.houseHeating',
    shortLabel: 'nav.houseHeatingShort',
    icon: 'thermostat',
    access: 'member',
    permission: 'heating_switch',
  },
  {
    path: '/media',
    label: 'nav.media',
    shortLabel: 'nav.mediaShort',
    icon: 'speaker_group',
    access: 'admin',
    openedBy: 'amplifier_unlock',
  },
  { path: '/sauna', label: 'nav.sauna', icon: 'sauna', access: 'admin' },
  { path: '/heating', label: 'nav.heating', icon: 'mode_heat', access: 'admin' },
  { path: '/water', label: 'nav.water', icon: 'water_drop', access: 'admin' },
  { path: '/boiler', label: 'nav.boilerRoom', icon: 'water_heater', access: 'admin' },
  { path: '/presence', label: 'nav.presence', icon: 'location_home', access: 'admin' },
  { path: '/household', label: 'nav.household', icon: 'group', access: 'admin' },
  { path: '/rooms', label: 'nav.rooms', icon: 'meeting_room', access: 'admin' },
  { path: '/devices', label: 'nav.devices', icon: 'devices_other', access: 'admin' },
  { path: '/settings', label: 'nav.settings', icon: 'settings', access: 'member' },
  { path: '/about', label: 'nav.about', icon: 'info', access: 'admin' },
];

/** How many places the bottom bar of a phone has. */
export const BOTTOM_BAR_PLACES = 5;

/**
 * What the bottom bar shows of the entries somebody may open: all of them while they fit, and
 * otherwise all but the last place, which becomes the "More" button for the rest.
 */
export function splitForBottomBar(items: readonly NavItem[]): {
  readonly bar: readonly NavItem[];
  readonly more: readonly NavItem[];
} {
  if (items.length <= BOTTOM_BAR_PLACES) {
    return { bar: items, more: [] };
  }
  return { bar: items.slice(0, BOTTOM_BAR_PLACES - 1), more: items.slice(BOTTOM_BAR_PLACES - 1) };
}
