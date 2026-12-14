import { MessageKey } from '../../i18n/messages';

/**
 * A camera of the house as the dashboard knows it (HAS-611, epic HAS-608): by its place alone. The camera relay of
 * `deployment-tools` (HAS-610) serves fixed paths per place on the host of the dashboard - no address, model or MAC of
 * a camera is ever in this public repository. A new place is a release of the relay and an entry here.
 */
export type CameraPlace = 'gate' | 'garage' | 'front' | 'driveway' | 'sauna';

/** Which stream of a camera is played: the sub stream on a card, the main one in the enlarged window. */
export type CameraQuality = 'sub' | 'main';

export interface CameraPlaceInfo {
  /** The name of the camera on its card. */
  readonly name: MessageKey;
  /** The ratio of its picture, as `aspect-ratio` takes it: 4:3, the front camera a panorama of 8:3, the sauna 16:9. */
  readonly ratio: number;
  /**
   * The relay serves its main stream (`/live-main`): not for the front camera, whose main stream is H.265, which a
   * browser does not play - its enlarged window plays the sub stream (1536 x 576).
   */
  readonly main: boolean;
}

export const CAMERA_PLACES: Readonly<Record<CameraPlace, CameraPlaceInfo>> = {
  gate: { name: 'camera.place.gate', ratio: 4 / 3, main: true },
  garage: { name: 'camera.place.garage', ratio: 4 / 3, main: true },
  front: { name: 'camera.place.front', ratio: 8 / 3, main: false },
  driveway: { name: 'camera.place.driveway', ratio: 4 / 3, main: true },
  // HAS-600: the camera of the sauna (HAS-598), powered by the preheat plug of the vestibule until HAS-613
  sauna: { name: 'camera.place.sauna', ratio: 16 / 9, main: true },
};

/** The cameras of the gate page, in their order (owner, HAS-611). */
export const GATE_CAMERAS: readonly CameraPlace[] = ['gate', 'garage', 'front', 'driveway'];

/** The camera of the sauna page (HAS-600). */
export const SAUNA_CAMERAS: readonly CameraPlace[] = ['sauna'];

/** The stream the enlarged window plays: the main one where the relay has it. */
export function enlargedQuality(place: CameraPlace): CameraQuality {
  return CAMERA_PLACES[place].main ? 'main' : 'sub';
}

/** The prefix of the relay on the host of the dashboard - no route of the application may start with it. */
export const CAMERA_PREFIX = '/camera';

/** The still frame: a JPEG taken when it is asked for, `no-store`. */
export function frameUrl(place: CameraPlace): string {
  return `${CAMERA_PREFIX}/${place}/frame.jpg`;
}

/** The MSE WebSocket of go2rtc behind the relay, on the host the page came from (the relay checks the origin). */
export function liveUrl(place: CameraPlace, quality: CameraQuality, location: Location): string {
  const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const path = quality === 'main' && CAMERA_PLACES[place].main ? 'live-main' : 'live';
  return `${scheme}//${location.host}${CAMERA_PREFIX}/${place}/${path}`;
}

/** The fMP4 HLS of the sub stream, for a browser without MSE (an iPhone below iOS 17.1). */
export function hlsUrl(place: CameraPlace): string {
  return `${CAMERA_PREFIX}/${place}/hls/stream.m3u8`;
}
