import { HttpRequest } from '@angular/common/http';

/**
 * What the shell reads on every page: the weather of its strip, for everybody, the appliances
 * the fire detectors and the waste collections of its notices, for a member with a profile (the technical monitor of the detectors for
 * the administrator). A test that
 * renders pages through the real routes lets it through with `isShellRead`.
 */
export const SHELL_READS: readonly string[] = [
  '/home/weather/current',
  // HAS-634: the rain of the strip and of the weather tile
  '/home/weather/rain',
  // HAS-282: the appliances of the notice, for a member with a profile
  '/home/appliance',
  // HAS-469: the fire detectors of the banner, for a member with a profile - and the technical monitor of the
  // administrator
  '/home/safety',
  '/home/safety/status',
  // HAS-627: the waste collections of the strip and who it is for, for a member with a profile
  '/home/household/waste/collections',
  '/home/household/waste/recipients',
];

/**
 * What the overview reads when it is opened: one call per tile, `GET` only. A test that renders
 * pages through the real routes passes by the overview of the administrator, and lets exactly
 * these through - a call that is not in the list still fails the test.
 */
export const OVERVIEW_READS: readonly string[] = [
  '/home/heating',
  '/home/heating/rooms',
  '/home/heating/temperature/sensors',
  '/home/water/status/temperature',
  '/home/boiler/status',
  '/home/presence/residents/presence',
  '/home/weather/current',
  // HAS-634: the rain of the strip and of the weather tile
  '/home/weather/rain',
  '/home/blinds',
  // HAS-268: the lights tile, two calls
  '/home/light',
  '/home/light/empty-house',
  // HAS-282: the appliance tile - the resource of the notice of the shell
  '/home/appliance',
  // HAS-341: the energy tile, three calls
  '/home/energy/flows',
  '/home/energy/battery',
  '/home/energy/status',
  // HAS-373: tomorrow of the forecast on the energy tile
  '/home/energy/forecast',
  // HAS-496: the work mode on the energy tile - the reserve and the charge
  '/home/energy/battery/reserve',
  '/home/energy/battery/charge',
  // HAS-322: the water tile - the valve and the water of today
  '/home/water/valve',
  '/home/water/consumption',
  // HAS-402: the salt of the softener on the water tile
  '/home/water/softener',
  // HAS-394: the air conditioning tile, two calls
  '/home/aircon',
  '/home/aircon/automation',
  // HAS-454: the gate tile, two calls
  '/home/gate/garage',
  '/home/gate',
  // HAS-469: the safety tile - the resource of the banner of the shell
  '/home/safety',
  // HAS-604: the sauna tile - the state, the cabin and the preheat of one call
  '/home/sauna',
  // HAS-627: the waste tile - the resource of the strip of the shell
  '/home/household/waste/collections',
];

export function isShellRead(request: HttpRequest<unknown>): boolean {
  return request.method === 'GET' && SHELL_READS.includes(request.url);
}

/** HAS-438: the requests tile reads the list of the member of the profile - by name. */
const OVERVIEW_REQUESTS = /^\/home\/household\/member\/[^/]+\/requests$/;

export function isOverviewRead(request: HttpRequest<unknown>): boolean {
  return (
    request.method === 'GET' &&
    (OVERVIEW_READS.includes(request.url) || OVERVIEW_REQUESTS.test(request.url))
  );
}
