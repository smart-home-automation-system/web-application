import { ComponentFixture, TestBed } from '@angular/core/testing';

import { fakeQueryResource } from '../../../testing/fake-resource';
import { provideI18nTesting } from '../../../testing/i18n';
import { HeatingApi } from '../../data-access/heating/heating-api';
import { historyPeriod } from '../../shared/history-chart/history-period';
import { toRoomViews } from '../../shared/room-heating/room-views';
import { RoomCard } from './room-card';

const [OFFICE] = toRoomViews([
  {
    name: 'office',
    temperature: { value: 20.4, updatedAt: '2026-10-08T14:27:00' },
    heaters: [{ type: 'radiator', working: true, scheduledTemperature: 21, schedules: [] }],
  },
]);

/** HAS-642: the lines of a card are tested with the rooms (rooms.spec); here when it asks for its history. */
describe('RoomCard', () => {
  let fixture: ComponentFixture<RoomCard>;
  let look: (onScreen: boolean) => Promise<void>;
  let asked: (() => boolean) | undefined;

  beforeEach(async () => {
    asked = undefined;
    let tell: (entries: { isIntersecting: boolean }[]) => void = () => undefined;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: typeof tell) {
          tell = callback;
        }
        observe(): void {
          // told by the test
        }
        disconnect(): void {
          // nothing is held
        }
      },
    );
    TestBed.configureTestingModule({
      providers: [
        provideI18nTesting(),
        {
          provide: HeatingApi,
          useValue: {
            watchRoomHistory: (_room: unknown, _range: unknown, whileShown: () => boolean) => {
              asked = whileShown;
              return fakeQueryResource();
            },
          },
        },
      ],
    });
    fixture = TestBed.createComponent(RoomCard);
    fixture.componentRef.setInput('room', OFFICE);
    fixture.componentRef.setInput(
      'period',
      TestBed.runInInjectionContext(() => historyPeriod()),
    );
    await fixture.whenStable();
    look = async (onScreen) => {
      tell([{ isIntersecting: onScreen }]);
      await fixture.whenStable();
    };
  });

  afterEach(() => vi.unstubAllGlobals());

  const host = () => fixture.nativeElement as HTMLElement;

  it('makes its chart when it is first seen, and keeps it without asking once it is not', async () => {
    expect(host().querySelector('app-room-history')).toBeNull();
    expect(asked).toBeUndefined();

    await look(true);
    const history = host().querySelector('app-room-history');
    expect(history).toBeTruthy();
    expect(asked?.()).toBe(true);

    await look(false);
    expect(host().querySelector('app-room-history')).toBe(history);
    expect(asked?.()).toBe(false);
  });

  it('is neutral, with no distance to the target, while the heating of the house is off', async () => {
    const card = () => host().querySelector<HTMLElement>('[data-testid="room-card"]')!;
    const temperature = () => host().querySelector('[data-testid="room-temperature"]')!;
    expect(card().dataset['heatingState']).toBe('heating');
    expect(temperature().hasAttribute('data-distance')).toBe(true);

    fixture.componentRef.setInput('systemOn', false);
    await fixture.whenStable();

    expect(card().dataset['heatingState']).toBe('systemOff');
    expect(temperature().hasAttribute('data-distance')).toBe(false);
  });

  it('asks for the schedule of its room with its button', () => {
    let opened = 0;
    fixture.componentInstance.schedule.subscribe(() => opened++);

    host().querySelector<HTMLButtonElement>('[data-testid="room-schedule"]')!.click();

    expect(opened).toBe(1);
  });
});
