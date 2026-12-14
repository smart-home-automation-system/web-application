import {
  CAMERA_PLACES,
  GATE_CAMERAS,
  SAUNA_CAMERAS,
  enlargedQuality,
  frameUrl,
  hlsUrl,
  liveUrl,
} from './camera-places';

describe('camera places', () => {
  const at = (protocol: string): Location => ({ protocol, host: 'dashboard.lan' }) as Location;

  it('names the paths of the relay on the host of the dashboard', () => {
    expect(frameUrl('gate')).toBe('/camera/gate/frame.jpg');
    expect(hlsUrl('driveway')).toBe('/camera/driveway/hls/stream.m3u8');
    expect(liveUrl('garage', 'sub', at('https:'))).toBe('wss://dashboard.lan/camera/garage/live');
    expect(liveUrl('garage', 'main', at('http:'))).toBe(
      'ws://dashboard.lan/camera/garage/live-main',
    );
  });

  // the main stream of the front camera is H.265, which the relay does not serve
  it('plays the sub stream of the front camera even when the main one is asked for', () => {
    expect(liveUrl('front', 'main', at('https:'))).toBe('wss://dashboard.lan/camera/front/live');
    expect(enlargedQuality('front')).toBe('sub');
    expect(enlargedQuality('gate')).toBe('main');
  });

  it('knows the four cameras of the gate page, the front one a panorama', () => {
    expect(GATE_CAMERAS).toEqual(['gate', 'garage', 'front', 'driveway']);
    expect(CAMERA_PLACES.front.ratio).toBe(8 / 3);
    expect(CAMERA_PLACES.gate.ratio).toBe(4 / 3);
  });

  it('knows the camera of the sauna page, 16:9 with its main stream enlarged', () => {
    expect(SAUNA_CAMERAS).toEqual(['sauna']);
    expect(CAMERA_PLACES.sauna.ratio).toBe(16 / 9);
    expect(enlargedQuality('sauna')).toBe('main');
  });
});
