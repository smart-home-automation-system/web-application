import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { answer, fakeResource } from '../../../testing/fake-resource';
import { provideI18nTesting } from '../../../testing/i18n';
import { LightApi, RoomLights as LightRoom } from '../../data-access/light/light-api';
import { SaunaLightsCard, toLedViews } from './sauna-lights-card';

const ROOM: LightRoom = {
  room: 'sauna',
  lights: [
    { id: 127, name: 'Main', room: 'sauna', kind: 'rgbw', on: true, color: { rgb: [255, 98, 24] } },
    {
      id: 128,
      name: 'Cooling',
      room: 'sauna',
      kind: 'rgbw',
      on: false,
      color: { rgb: [40, 120, 255] },
    },
  ],
} as LightRoom;

describe('toLedViews', () => {
  it('shows a colour only while a light is on, and a light not heard of as not known', () => {
    expect(
      toLedViews([
        { id: 127, name: 'Main', on: true, color: { rgb: [255, 98, 24] } },
        { id: 128, name: 'Cooling', on: false, color: { rgb: [40, 120, 255] } },
        { id: 129, name: '' },
      ]),
    ).toEqual([
      { id: 127, name: 'Main', state: 'on', color: 'rgb(255, 98, 24)', rgb: '255, 98, 24' },
      { id: 128, name: 'Cooling', state: 'off', color: undefined, rgb: undefined },
      { id: 129, name: '–', state: 'unknown', color: undefined, rgb: undefined },
    ]);
  });

  it('reads no list as not known', () => {
    expect(toLedViews(undefined)).toBeUndefined();
  });
});

// HAS-599: the lights of the sauna - on and off of each, and both off at once, sent at once and read back
describe('SaunaLightsCard', () => {
  let room: ReturnType<typeof fakeResource<LightRoom | null>>;
  let turn: ReturnType<typeof vi.fn>;
  let roomTurn: ReturnType<typeof vi.fn>;
  let refresh: ReturnType<typeof vi.fn>;
  let fixture: ComponentFixture<SaunaLightsCard>;

  beforeEach(() => {
    room = fakeResource<LightRoom | null>();
    refresh = vi.fn(() => Promise.resolve());
    turn = vi.fn(() => of(undefined));
    roomTurn = vi.fn(() => of({ room: 'sauna', turn: 'off', failed: [] }));
    TestBed.configureTestingModule({
      providers: [
        provideI18nTesting(),
        {
          provide: LightApi,
          useValue: { watchRoom: () => ({ ...room, refresh }), turn, roomTurn },
        },
      ],
    });
    fixture = TestBed.createComponent(SaunaLightsCard);
  });

  const words = (element: Element | null | undefined) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

  async function card(): Promise<HTMLElement> {
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows each light with its state pressed, and both off only once the lights are known', async () => {
    expect((await card()).querySelector('[data-testid="sauna-lights-off"]')).toBeNull();

    answer(room, ROOM);
    const shown = await card();
    const leds = [...shown.querySelectorAll('[data-testid="sauna-led"]')];

    expect(leds.map((led) => led.getAttribute('data-state'))).toEqual(['on', 'off']);
    expect(
      leds[0].querySelector('[data-testid="sauna-led-on"]')!.getAttribute('aria-pressed'),
    ).toBe('true');
    expect(
      leds[1].querySelector('[data-testid="sauna-led-off"]')!.getAttribute('aria-pressed'),
    ).toBe('true');
    expect(words(shown.querySelector('[data-testid="sauna-lights-off"]'))).toContain(
      'Turn both off',
    );
  });

  it('switches one light at once, with no question, and reads the lights again', async () => {
    answer(room, ROOM);
    (await card()).querySelector<HTMLButtonElement>('[data-testid="sauna-led-off"]')!.click();
    await fixture.whenStable();

    expect(turn).toHaveBeenCalledExactlyOnceWith(127, false);
    expect(refresh).toHaveBeenCalled();
    expect(document.querySelector('mat-dialog-container')).toBeNull();
  });

  it('turns both off by the room, and names a light it could not switch', async () => {
    roomTurn.mockReturnValue(
      of({
        room: 'sauna',
        turn: 'off',
        failed: [{ id: 128, name: 'Cooling', code: 'DEVICE_FAILED' }],
      }),
    );
    answer(room, ROOM);
    (await card()).querySelector<HTMLButtonElement>('[data-testid="sauna-lights-off"]')!.click();
    await fixture.whenStable();

    expect(roomTurn).toHaveBeenCalledExactlyOnceWith('sauna', false);
    expect(refresh).toHaveBeenCalled();
    expect(words((await card()).querySelector('[data-testid="sauna-lights-room-failure"]'))).toBe(
      'Not switched off: Cooling',
    );
  });

  it('says when light-service knows no light there', async () => {
    answer(room, { room: 'sauna', lights: [] } as LightRoom);

    expect((await card()).querySelector('[data-testid="sauna-lights-none"]')).toBeTruthy();
    expect((await card()).querySelector('[data-testid="sauna-lights-off"]')).toBeNull();
  });
});
