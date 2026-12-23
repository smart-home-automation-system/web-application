import { Route } from '@angular/router';

import { routes } from './app.routes';
import { NAV_ITEMS } from './core/layout/navigation';
import { profileGuard } from './core/profile/profile-guard';

function allPaths(list: readonly Route[], prefix = ''): string[] {
  return list.flatMap((route) => {
    const path = [prefix, route.path].filter(Boolean).join('/');
    return [path, ...allPaths(route.children ?? [], path)];
  });
}

// every page of the application is a child of the shell; the tag page alone stands beside it
const shell: Route = routes.find((route) => route.canActivateChild !== undefined) ?? {};

describe('routes', () => {
  // the ingress sends /home to the API gateway: a page under it would never reach the application
  it('keep clear of the /home prefix, which belongs to the backend', () => {
    const clashing = allPaths(routes).filter((path) => path === 'home' || path.startsWith('home/'));

    expect(clashing).toEqual([]);
  });

  // HAS-611: the ingress sends /camera to the camera relay - the same holds for its prefix
  it('keep clear of the /camera prefix, which belongs to the camera relay', () => {
    const clashing = allPaths(routes).filter(
      (path) => path === 'camera' || path.startsWith('camera/'),
    );

    expect(clashing).toEqual([]);
  });

  it('exist for every navigation entry', () => {
    const paths = allPaths(routes);

    for (const item of NAV_ITEMS) {
      expect(paths).toContain(item.path.replace(/^\//, ''));
    }
  });

  it('end with the catch-all, so an unknown address shows the not-found page', () => {
    const children = shell.children ?? [];

    expect(children.at(-1)?.path).toBe('**');
  });

  // the error page is where a navigation ends when a lazy chunk cannot be downloaded any more -
  // it would be unreachable exactly then if it were a lazy chunk itself
  it('load the error page with the application, not on demand', () => {
    const error = (shell.children ?? []).find((route) => route.path === 'error');

    expect(error?.component).toBeDefined();
    expect(error?.loadComponent).toBeUndefined();
  });

  // `data` has an index signature, so a misspelled key would type-check and the view would
  // silently show the plain glow
  it.each([
    ['overview', 'home'],
    ['heating', 'heating'],
    ['water', 'water'],
    ['boiler', 'boiler'],
    ['weather', 'weather'],
    ['presence', 'presence'],
    ['household', 'household'],
    ['devices', 'devices'],
  ])('name the photo of /%s under the key the background layer reads', (path, photo) => {
    const page = (shell.children ?? []).find((route) => route.path === path);

    expect(page?.data).toEqual({ background: photo });
  });

  // The tag page (HAS-346) is opened by a phone held to an appliance, in a browser that may know
  // nobody: it asks who holds the phone itself. It is the one page outside the shell and its guard -
  // adding another is a decision, written down here.
  it('put every page behind the guard of the profiles but the tag page', () => {
    expect(shell.canActivateChild).toEqual([profileGuard]);
    expect(routes.filter((route) => route !== shell).map((route) => route.path)).toEqual(['t']);
  });

  // A page that says nothing is the administrator's. This list is everything somebody else can
  // open: adding to it is a decision, and the test is where it is written down.
  it('open to others than the administrator exactly the pages meant for them', () => {
    const open = (shell.children ?? [])
      .filter((route) => route.data?.['access'] !== undefined)
      .map((route) => [route.path, route.data?.['access']]);

    // HAS-438 (owner, 2026-11-13): a resident's own pages - the appliances, the requests, the heating of the
    // house (with its permission, below) and the settings - besides their room; the gate since HAS-454, the waste
    // collections since HAS-627, their segregation sheet since HAS-628
    expect(open).toEqual([
      ['appliances', 'member'],
      ['gate', 'member'],
      ['requests', 'member'],
      ['waste', 'member'],
      ['waste/segregation', 'member'],
      ['house-heating', 'member'],
      ['room', 'member'],
      ['settings', 'member'],
      ['profiles', 'chooser'],
      ['u/:member', 'anyone'],
      ['error', 'anyone'],
    ]);
  });

  // the navigation must not offer what the guard turns away, nor hide what it lets through
  it('offer every navigation entry to exactly those who may open its page', () => {
    const children = shell.children ?? [];

    for (const item of NAV_ITEMS) {
      const route = children.find((candidate) => `/${candidate.path}` === item.path);

      expect(route?.data?.['access'] ?? 'admin', item.path).toBe(item.access);
      expect(route?.data?.['permission'], item.path).toBe(item.permission);
      expect(route?.data?.['openedBy'], item.path).toBe(item.openedBy);
    }
  });

  // HAS-438: a permission of the registry beyond the access is asked by one page alone so far
  it('ask for a permission on the heating of the whole house alone', () => {
    const asking = (shell.children ?? [])
      .filter((route) => route.data?.['permission'] !== undefined)
      .map((route) => [route.path, route.data?.['permission']]);

    expect(asking).toEqual([['house-heating', 'heating_switch']]);
  });

  // HAS-517 (owner, 2026-11-27): a page of the administrator a permission opens to a member too - the media page
  it('open a page of the administrator by a permission on the media page alone', () => {
    const opened = (shell.children ?? [])
      .filter((route) => route.data?.['openedBy'] !== undefined)
      .map((route) => [route.path, route.data?.['access'] ?? 'admin', route.data?.['openedBy']]);

    expect(opened).toEqual([['media', 'admin', 'amplifier_unlock']]);
  });

  it('give every page a title', () => {
    const untitled = (shell.children ?? []).filter(
      (route) => !route.redirectTo && route.title === undefined,
    );

    expect(untitled).toEqual([]);
  });
});
