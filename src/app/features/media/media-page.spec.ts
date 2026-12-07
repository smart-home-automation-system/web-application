import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { fakeQueryResource, fakeResource } from '../../../testing/fake-resource';
import { provideI18nTesting } from '../../../testing/i18n';
import { Profile } from '../../core/profile/profile';
import { ProfileStore } from '../../core/profile/profile-store';
import { MediaApi } from '../../data-access/media/media-api';
import { MediaPage } from './media-page';

const granted: Profile = {
  name: 'Celina',
  role: 'resident',
  rooms: ['bedroom'],
  permissions: ['amplifier_unlock'],
};

// HAS-517 (owner, 2026-11-27): the page of media-service - the administrator's, with every card; a member the registry
// granted amplifier_unlock sees the unlock of the amplifier alone
describe('MediaPage', () => {
  let profile: WritableSignal<Profile | undefined>;
  let fixture: ComponentFixture<MediaPage> | undefined;
  /** How many times the televisions were asked for: they are, once rendered. */
  let watched: number;

  beforeEach(() => {
    profile = signal<Profile | undefined>(granted);
    fixture = undefined;
    watched = 0;
    TestBed.configureTestingModule({
      providers: [
        provideI18nTesting(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ProfileStore, useValue: { profile, members: signal(undefined) } },
        {
          provide: MediaApi,
          useValue: {
            watchTelevisions: () => {
              watched++;
              return fakeResource();
            },
            watchTelevisionSessions: () => fakeQueryResource(),
            watchTelevisionDays: () => fakeQueryResource(),
            watchTreadmill: () => fakeResource(),
            watchAmplifiers: () => fakeResource(),
          },
        },
      ],
    });
  });

  async function page(): Promise<HTMLElement> {
    fixture ??= TestBed.createComponent(MediaPage);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  const card = async () => (await page()).querySelector('[data-testid="amplifier"]');

  it('is named after the service and shows the unlock of the amplifier', async () => {
    expect((await page()).querySelector('h1')?.textContent?.trim()).toBe('Media');
    expect(await card()).toBeTruthy();
  });

  it('takes the card away as soon as the registry takes the permission, and gives it back', async () => {
    await page();

    profile.set({ name: 'Celina', role: 'resident', rooms: ['bedroom'] });
    expect(await card()).toBeNull();

    profile.set(granted);
    expect(await card()).toBeTruthy();
  });

  // the administrator sees it without any permission - the backend blocks nothing by one
  it('shows the unlock to the administrator without the permission', async () => {
    profile.set({ name: 'Aurelia', role: 'admin', rooms: ['office'] });

    expect(await card()).toBeTruthy();
  });

  // a member without the permission sees no card (a DoD item of HAS-517)
  it.each<Profile>([
    { name: 'Borys', role: 'resident', rooms: ['loft'] },
    { name: 'Celina', role: 'resident', rooms: ['bedroom'], permissions: ['heating_switch'] },
    { name: 'Emil', role: 'resident', rooms: [], permissions: ['everything'] },
  ])('shows no card to $name without the permission', async (without) => {
    profile.set(without);

    expect(await card()).toBeNull();
  });

  // HAS-536 (owner, the preview): the televisions are the administrator's - a row per room, the amplifier in cinema
  it('shows the televisions to the administrator, above the amplifier in the row of the cinema', async () => {
    profile.set({ name: 'Aurelia', role: 'admin', rooms: ['office'] });
    const shown = await page();

    expect(shown.querySelector('app-television-cards')).toBeTruthy();
    expect(watched).toBe(1);
    const cinema = shown.querySelector('app-media-room[data-room="cinema"]');
    expect(cinema?.querySelector('[data-testid="amplifier"]')).toBeTruthy();
    expect(cinema?.querySelector('.strip__name')?.textContent?.trim()).toBe('cinema');
  });

  // a member granted amplifier_unlock sees the unlock alone - the televisions are not even asked for
  it('neither shows nor asks for the televisions for a resident with the permission', async () => {
    const shown = await page();

    expect(shown.querySelector('app-television-cards')).toBeNull();
    expect(shown.querySelector('[data-testid="televisions"]')).toBeNull();
    expect(watched).toBe(0);
  });
});
