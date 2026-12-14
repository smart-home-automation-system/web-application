import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FakeCameraTransport, fakeCameraTransport } from '../../../testing/fake-camera';
import { provideI18nTesting } from '../../../testing/i18n';
import { CameraPlace } from './camera-places';
import { CAMERA_TRANSPORT } from './camera-transport';
import {
  CameraView,
  FRAME_EVERY_MS,
  FRAME_STALE_MS,
  FRAME_TIMEOUT_MS,
  LIVE_STALL_MS,
  LIVE_START_MS,
} from './camera-view';

describe('CameraView', () => {
  let fixture: ComponentFixture<CameraView>;
  let transport: FakeCameraTransport;

  beforeEach(() => {
    vi.useFakeTimers({
      now: Date.parse('2026-12-13T12:00:00Z'),
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
    });
    transport = fakeCameraTransport();
    TestBed.configureTestingModule({
      providers: [provideI18nTesting(), { provide: CAMERA_TRANSPORT, useValue: transport }],
    });
  });

  afterEach(() => {
    fixture?.destroy();
    vi.useRealTimers();
  });

  async function render(
    place: CameraPlace = 'gate',
    inputs: Partial<Record<'autoplay' | 'enlargeable', boolean>> = {},
  ): Promise<void> {
    fixture = TestBed.createComponent(CameraView);
    fixture.componentRef.setInput('place', place);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    await flush();
  }

  /** Lets the timers run `ms` on, then renders what changed. */
  async function flush(ms = 0): Promise<void> {
    await vi.advanceTimersByTimeAsync(ms);
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
  }

  const page = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const byTestId = (testId: string): HTMLElement | null =>
    page().querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  /** What a reader reads: the words without the ligatures of the icons beside them. */
  const words = (testId: string): string => {
    const element = byTestId(testId)?.cloneNode(true) as HTMLElement | undefined;
    element?.querySelectorAll('mat-icon').forEach((icon) => icon.remove());
    return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  };
  const live = (): string | undefined => byTestId('camera-picture')?.dataset['live'];

  it('shows the frame it read with the time it arrived', async () => {
    await render();
    expect(words('camera-time')).toBe('Reading the camera…');

    transport.frames[0].answer('data:image/jpeg;base64,AAAA');
    await flush();

    expect(byTestId('camera-frame')?.getAttribute('src')).toBe('data:image/jpeg;base64,AAAA');
    expect(words('camera-time')).toMatch(/^Frame of \d\d:00:00$/);
    expect(byTestId('camera-missing')).toBeNull();
  });

  it('reads the frame again, releasing the one it replaced', async () => {
    await render();
    transport.frames[0].answer('first');
    await flush(FRAME_EVERY_MS);

    expect(transport.frames).toHaveLength(2);
    transport.frames[1].answer('second');
    await flush();

    expect(byTestId('camera-frame')?.getAttribute('src')).toBe('second');
    expect(transport.released).toEqual(['first']);
  });

  it('tells a silent camera in words, never a picture', async () => {
    await render();
    transport.frames[0].fail();
    await flush();

    expect(byTestId('camera-frame')).toBeNull();
    expect(words('camera-missing')).toBe('No picture from the camera No frame yet');
  });

  it('gives up on a frame that does not come within its bound', async () => {
    await render();
    await flush(FRAME_TIMEOUT_MS);

    expect(transport.frames[0].signal.aborted).toBe(true);
    expect(words('camera-missing')).toContain('No picture from the camera');
  });

  it('takes away a frame older than its bound, keeping its time in the words', async () => {
    await render();
    transport.frames[0].answer();
    await flush(FRAME_EVERY_MS);
    transport.frames[1].fail();
    await flush();

    // the frame of ten seconds ago still stands, with the words beside it
    expect(byTestId('camera-frame')).not.toBeNull();
    expect(words('camera-missing')).toMatch(/^No picture from the camera Last frame \d\d:00:00$/);

    await flush(FRAME_STALE_MS);

    expect(byTestId('camera-frame')).toBeNull();
    expect(words('camera-missing')).toMatch(/Last frame \d\d:00:00$/);
  });

  it('plays the stream on a tap and stops it on another, reading frames only meanwhile', async () => {
    await render();
    transport.frames[0].answer();
    await flush();

    byTestId('camera-tap')?.click();
    await flush();
    expect(live()).toBe('starting');
    expect(transport.streams[0]).toMatchObject({ place: 'gate', quality: 'sub' });

    transport.streams[0].events.playing();
    await flush(FRAME_EVERY_MS / 2);
    expect(live()).toBe('playing');
    expect(words('camera-live')).toBe('Live');
    // no frame is read while the stream plays
    expect(transport.frames).toHaveLength(1);

    byTestId('camera-tap')?.click();
    await flush();
    expect(live()).toBe('off');
    expect(transport.streams[0].stopped).toBe(true);
    expect(transport.frames).toHaveLength(2);
  });

  it('does not take a frame for silence because a long stream kept it from being read', async () => {
    await render();
    transport.frames[0].answer();
    await flush();
    byTestId('camera-tap')?.click();
    await flush();
    transport.streams[0].events.playing();
    for (let played = 0; played < 60_000; played += 1_000) {
      fixture.nativeElement.querySelector('video').currentTime = played / 1_000;
      await flush(1_000);
    }

    byTestId('camera-tap')?.click();
    await flush(FRAME_EVERY_MS / 10);

    expect(byTestId('camera-missing')).toBeNull();
    expect(byTestId('camera-frame')).not.toBeNull();
  });

  it('tells a stream that does not move within its bound, and stops it', async () => {
    await render();
    transport.frames[0].answer();
    await flush();
    byTestId('camera-tap')?.click();
    await flush(LIVE_START_MS);

    expect(live()).toBe('off');
    expect(transport.streams[0].stopped).toBe(true);
    expect(words('camera-missing')).toContain('The live picture did not start');
  });

  it('tells a stream whose picture stood still as broken off', async () => {
    await render();
    transport.frames[0].answer();
    await flush();
    byTestId('camera-tap')?.click();
    await flush();
    transport.streams[0].events.playing();
    // the video of a unit test never moves
    await flush(LIVE_STALL_MS + 2_000);

    expect(live()).toBe('off');
    expect(words('camera-missing')).toContain('The live picture broke off');
  });

  it('stops the stream when the tab goes to the background', async () => {
    await render();
    transport.frames[0].answer();
    await flush();
    byTestId('camera-tap')?.click();
    await flush();

    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();

    expect(transport.streams[0].stopped).toBe(true);
    expect(live()).toBe('off');
    Reflect.deleteProperty(document, 'hidden');
  });

  it('stops the stream when the view is destroyed', async () => {
    await render();
    transport.frames[0].answer();
    await flush();
    byTestId('camera-tap')?.click();
    await flush();

    fixture.destroy();

    expect(transport.streams[0].stopped).toBe(true);
  });

  describe('a camera without power', () => {
    it('reads nothing and says why, calmly, with nothing to press', async () => {
      fixture = TestBed.createComponent(CameraView);
      fixture.componentRef.setInput('place', 'sauna');
      fixture.componentRef.setInput('autoplay', true);
      fixture.componentRef.setInput('enlargeable', true);
      fixture.componentRef.setInput('off', 'camera.offWithPreheat');
      await flush(FRAME_EVERY_MS * 3);

      expect(transport.frames).toHaveLength(0);
      expect(transport.streams).toHaveLength(0);
      expect(words('camera-off')).toBe('The camera is off with the preheat of the vestibule');
      expect(byTestId('camera-missing')).toBeNull();
      expect(byTestId('camera-tap')).toBeNull();
      expect(byTestId('camera-enlarge')).toBeNull();
      expect(words('camera-time')).toBe('');
    });

    it('ends a playing stream and drops the last frame when the power goes, reading again when it comes back', async () => {
      await render('sauna', { autoplay: true });
      transport.frames[0].answer('before');
      await flush();
      transport.streams[0].events.playing();
      await flush();

      fixture.componentRef.setInput('off', 'camera.offWithPreheat');
      await flush();
      expect(transport.streams[0].stopped).toBe(true);
      expect(live()).toBe('off');
      expect(byTestId('camera-frame')).toBeNull();
      expect(transport.released).toEqual(['before']);
      expect(transport.frames).toHaveLength(1);

      fixture.componentRef.setInput('off', undefined);
      await flush();
      expect(byTestId('camera-off')).toBeNull();
      expect(transport.frames).toHaveLength(2);
    });
  });

  describe('playing by itself', () => {
    it('starts after the first frame', async () => {
      await render('gate', { autoplay: true });
      expect(transport.streams).toHaveLength(0);

      transport.frames[0].answer();
      await flush();

      expect(transport.streams).toHaveLength(1);
    });

    it('does not try the stream of a camera that gives no frame', async () => {
      await render('gate', { autoplay: true });
      transport.frames[0].fail();
      await flush(FRAME_EVERY_MS);

      expect(transport.streams).toHaveLength(0);
      expect(words('camera-missing')).toContain('No picture from the camera');

      transport.frames[1].answer();
      await flush();
      expect(transport.streams).toHaveLength(1);
    });

    it('stays stopped after a tap stopped it', async () => {
      await render('gate', { autoplay: true });
      transport.frames[0].answer();
      await flush();
      transport.streams[0].events.playing();
      await flush();

      byTestId('camera-tap')?.click();
      await flush(FRAME_STALE_MS * 2);

      expect(transport.streams).toHaveLength(1);
      expect(live()).toBe('off');
    });

    it('tries once more only after the words of a failure have stood their time', async () => {
      await render('gate', { autoplay: true });
      transport.frames[0].answer();
      await flush();
      transport.streams[0].events.failed();
      await flush();
      expect(words('camera-missing')).toContain('The live picture did not start');

      // the frames keep coming meanwhile
      const answerFrames = () =>
        transport.frames.slice(1).forEach((frame) => frame.signal.aborted || frame.answer());
      for (let waited = 0; waited < FRAME_STALE_MS - 5_000; waited += FRAME_EVERY_MS / 2) {
        answerFrames();
        await flush(FRAME_EVERY_MS / 2);
      }
      expect(transport.streams).toHaveLength(1);

      answerFrames();
      await flush(10_000);
      expect(transport.streams).toHaveLength(2);
    });

    it('plays again once the enlarged window gave the picture back', async () => {
      await render('gate', { autoplay: true, enlargeable: true });
      const enlarged = vi.fn();
      fixture.componentInstance.enlarge.subscribe(enlarged);
      transport.frames[0].answer();
      await flush();

      byTestId('camera-enlarge')?.click();
      await flush();
      expect(enlarged).toHaveBeenCalled();
      expect(transport.streams[0].stopped).toBe(true);
      expect(transport.streams).toHaveLength(1);

      fixture.componentInstance.resume();
      await flush();
      expect(transport.streams).toHaveLength(2);
    });
  });
});
