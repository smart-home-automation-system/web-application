import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FakeResource, answer, fail, fakeResource } from '../../../testing/fake-resource';
import { provideI18nTesting } from '../../../testing/i18n';
import { ApiError } from '../../core/api/api-error';
import { Room } from '../../data-access/heating/heating-api';
import { RoomView, toRoomViews } from '../../shared/room-heating/room-views';
import { groupByFloor } from './floors';
import { RoomsStrip } from './rooms-strip';

const radiator = (rest: object = {}) => ({ type: 'radiator', schedules: [], ...rest });
const reading = (value: number) => ({ value, updatedAt: '2026-10-08T14:27:00' });

const HOUSE: readonly Room[] = [
  { name: 'garden', temperature: reading(-3.25), heaters: [] },
  {
    name: 'office',
    temperature: reading(19),
    heaters: [radiator({ working: true, scheduledTemperature: 21 })],
  },
  { name: 'living room', temperature: reading(0), heaters: [radiator({ working: false })] },
  { name: 'kitchen', heaters: [radiator({ working: false })] },
];

describe('RoomsStrip', () => {
  let rooms: FakeResource<readonly Room[] | null>;
  let fixture: ComponentFixture<RoomsStrip>;

  beforeEach(() => {
    rooms = fakeResource();
    TestBed.configureTestingModule({ providers: [provideI18nTesting()] });
    fixture = TestBed.createComponent(RoomsStrip);
  });

  const words = (element: Element | null | undefined) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

  async function strip(systemOn?: boolean): Promise<HTMLElement> {
    fixture.componentRef.setInput('rooms', rooms);
    fixture.componentRef.setInput('floors', groupByFloor(toRoomViews(rooms.value())));
    fixture.componentRef.setInput('systemOn', systemOn);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  const tile = (host: HTMLElement, room: string) =>
    host.querySelector<HTMLButtonElement>(`[data-strip-room="${room}"]`)!;

  it('shows every room under its floor, what is outside last', async () => {
    answer(rooms, HOUSE);

    const floors = [...(await strip()).querySelectorAll('[data-testid="strip-floor"]')].map(
      (floor) => [
        words(floor.querySelector('.group__name')),
        [...floor.querySelectorAll('.glance__name')].map(words),
      ],
    );

    expect(floors.map(([name]) => name)).toEqual(['Ground floor', 'Upper floor', 'Outside']);
    expect(floors[1]).toEqual(['Upper floor', ['office']]);
    expect(floors[2]).toEqual(['Outside', ['garden']]);
  });

  it('tells the temperature and the state of a room, in words too', async () => {
    answer(rooms, HOUSE);
    const host = await strip(true);

    expect(words(tile(host, 'office'))).toContain('19.0 °C');
    expect(words(tile(host, 'office').querySelector('.visually-hidden'))).toBe('Heating');
    expect(tile(host, 'office').dataset['heatingState']).toBe('heating');
    // zero degrees is a reading
    expect(words(tile(host, 'living room'))).toContain('0.0 °C');
  });

  it('says that a room has no reading, never a temperature', async () => {
    answer(rooms, HOUSE);
    const kitchen = tile(await strip(true), 'kitchen');

    expect(words(kitchen)).toContain('no reading');
    expect(words(kitchen)).not.toContain('°C');
  });

  it('says once that the heating of the house is off, and only when it is known to be', async () => {
    answer(rooms, HOUSE);

    expect((await strip(undefined)).querySelector('[data-testid="heating-off"]')).toBeNull();
    const host = await strip(false);
    expect(host.querySelectorAll('[data-testid="heating-off"]')).toHaveLength(1);
    expect(tile(host, 'office').dataset['heatingState']).toBe('systemOff');
  });

  it('hands over the room whose tile was pressed', async () => {
    answer(rooms, HOUSE);
    const picked: RoomView[] = [];
    fixture.componentInstance.picked.subscribe((room) => picked.push(room));

    tile(await strip(), 'office').click();

    expect(picked.map((room) => room.name)).toEqual(['office']);
  });

  it('keeps the tiles next to the failure of the next call', async () => {
    answer(rooms, HOUSE);
    fail(rooms, new ApiError('server', 502));
    const host = await strip();

    expect(host.querySelectorAll('[data-testid="strip-room"]')).toHaveLength(4);
    expect(host.querySelectorAll('[role="alert"]')).toHaveLength(1);
  });
});
