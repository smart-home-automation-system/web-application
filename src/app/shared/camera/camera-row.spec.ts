import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';

import { FakeCameraTransport, fakeCameraTransport } from '../../../testing/fake-camera';
import { provideI18nTesting } from '../../../testing/i18n';
import { CameraPlace, GATE_CAMERAS, SAUNA_CAMERAS } from './camera-places';
import { CameraRow } from './camera-row';
import { CAMERA_TRANSPORT } from './camera-transport';

describe('CameraRow', () => {
  let fixture: ComponentFixture<CameraRow>;
  let transport: FakeCameraTransport;
  let narrow: boolean;

  beforeEach(() => {
    narrow = false;
    vi.stubGlobal(
      'matchMedia',
      vi.fn(
        () =>
          ({
            matches: narrow,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            // the breakpoints of the CDK still listen the old way
            addListener: vi.fn(),
            removeListener: vi.fn(),
          }) as unknown as MediaQueryList,
      ),
    );
    transport = fakeCameraTransport();
    TestBed.configureTestingModule({
      providers: [
        provideI18nTesting(),
        { provide: CAMERA_TRANSPORT, useValue: transport },
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
  });

  afterEach(() => {
    TestBed.inject(MatDialog).closeAll();
    fixture?.destroy();
    vi.unstubAllGlobals();
  });

  async function render(places: readonly CameraPlace[] = GATE_CAMERAS): Promise<void> {
    fixture = TestBed.createComponent(CameraRow);
    fixture.componentRef.setInput('places', places);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const all = (selector: string, root: ParentNode = fixture.nativeElement as HTMLElement) => [
    ...root.querySelectorAll<HTMLElement>(selector),
  ];

  it('gives every camera of a desktop a card that grows by the ratio of its picture', async () => {
    await render();

    const cards = all('[data-testid="camera-card"]');
    expect(cards.map((card) => card.dataset['place'])).toEqual(GATE_CAMERAS);
    expect(cards.map((card) => card.style.flexGrow)).toEqual([
      String(4 / 3),
      String(4 / 3),
      String(8 / 3),
      String(4 / 3),
    ]);
    expect(transport.frames.map((frame) => frame.place)).toEqual(GATE_CAMERAS);
  });

  it('gives a phone one card with the choice of the camera, reading the chosen one alone', async () => {
    narrow = true;
    await render();

    expect(all('[data-testid="camera-card"]')).toHaveLength(1);
    expect(all('[data-testid="camera-picture"]').map((view) => view.dataset['place'])).toEqual([
      'gate',
    ]);

    all('[data-testid="camera-choice"] button')
      .find((button) => button.textContent?.includes('Driveway'))
      ?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(all('[data-testid="camera-picture"]').map((view) => view.dataset['place'])).toEqual([
      'driveway',
    ]);
    // the frame of the camera left behind is given up with its view
    expect(transport.frames[0].signal.aborted).toBe(true);
    expect(transport.frames.at(-1)?.place).toBe('driveway');
  });

  it('gives a phone one card under the name of a single camera, with no choice', async () => {
    narrow = true;
    await render(SAUNA_CAMERAS);

    expect(all('[data-testid="camera-choice"]')).toHaveLength(0);
    expect(all('mat-card-title').map((title) => title.textContent?.trim())).toEqual([
      'Sauna camera',
    ]);
  });

  it('enlarges a camera into a window that plays its main stream, the front camera its sub stream', async () => {
    await render();
    transport.frames.forEach((frame) => frame.answer());
    fixture.detectChanges();
    await fixture.whenStable();

    const front = all('[data-testid="camera-card"]').find(
      (card) => card.dataset['place'] === 'front',
    );
    front?.querySelector<HTMLElement>('[data-testid="camera-enlarge"]')?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const window = document.querySelector<HTMLElement>('[data-testid="camera-dialog"]');
    expect(window).not.toBeNull();
    expect(document.querySelector('.camera-dialog__title')?.textContent).toContain('Front');
    expect(
      all('[data-testid="camera-picture"]', window ?? document).map(
        (view) => view.dataset['place'],
      ),
    ).toEqual(['front']);

    document.querySelector<HTMLElement>('[data-testid="camera-dialog-close"]')?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.querySelector('[data-testid="camera-dialog"]')).toBeNull();
  });
});
