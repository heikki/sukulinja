// The drawing of the Scan viewer while an Image comes. It shows the blurred
// thumbnail until the decode of the full Image, which then fades in over it. It
// also keeps the frame of the view.
//
// Images come in any order, and some fail. So the viewer draws only the latest
// requested Image. The last Image stays until the new Image is ready, because
// WebKit draws an <img> blank while its new src loads or decodes.
//
// The element keeps the pan and zoom. This module tells it when an arrival must
// fit, rescale or clear the view.

import type { ReactiveController, ReactiveControllerHost } from 'lit';

import type { Viewport } from '@/client/pan-zoom';

import type { ViewChange } from '../box-stage/stage';
import { frameForFull, frameForThumb } from './frame';
import type { Frame, Loading } from './frame';

// A thumbnail that showed for less time than this goes immediately. The full
// Image was almost there, and a fade would only flash the blur.
const FADE_AFTER_MS = 100;
// After a step, a thumbnail waits this long before it replaces the last Image.
// A cached Image completes its decode in this time, and the blur would only
// flash.
export const THUMB_GRACE_MS = 120;

interface Clock {
  now: () => number;
  later: (ms: number, run: () => void) => void;
}

const REAL_CLOCK: Clock = {
  now: () => performance.now(),
  later: (ms, run) => {
    setTimeout(run, ms);
  }
};

// Loads and decodes the Image at `url` at full size. This also prevents a stall
// of the first zoom in on a scaled-down decode. It rejects on a failure.
async function decodeImage(url: string): Promise<Viewport> {
  const img = new Image();
  img.src = url;
  await img.decode();
  return { width: img.naturalWidth, height: img.naturalHeight };
}

interface ArrivalPorts {
  imageUrl: (volumeId: string, image: number, retry: number) => string;
  thumbUrl: (volumeId: string, image: number) => string;
  prefetch: {
    want: (urls: string[]) => void;
    keep: (urls: string[]) => void;
  };
  placeView: (change: ViewChange | null) => void;
  // The full Image failed. Astia possibly scanned the Volume again.
  failed: () => void;
  decode?: (url: string) => Promise<Viewport>;
  clock?: Clock;
}

// The existing Images next to `n`. The Image in the direction of `step` comes
// first.
export function neighbours(n: number, count: number | null, step: 1 | -1) {
  const beside = [n + step, n - step];
  return beside.filter((i) => i >= 1 && (count === null || i <= count));
}

export class ImageArrival implements ReactiveController {
  loading: Loading = 'loading';
  // The thumbnail of the shown Image, after it replaces the last Image. It
  // shows blurred until the full Image comes.
  thumb: { url: string; size: Viewport } | null = null;
  // The full Image during its fade in over the thumbnail.
  fading = false;
  // The drawn full Image, after its load and decode. The last Image stays until
  // the next is ready.
  drawnUrl: string | null = null;
  frame: Frame | null = null;

  private readonly decode: (url: string) => Promise<Viewport>;
  private readonly clock: Clock;
  private volumeId: string | null = null;
  private image = 1;
  private count: number | null = null;
  private retries = 0;
  // The first Image of a new Volume gets a new fit. Until a part of it comes,
  // the Image of the last Volume stays.
  private refit = false;
  // The requested full Image and thumbnail. An arrival of any other Image is
  // late.
  private wanted: string | null = null;
  private wantedThumb: string | null = null;
  // The direction of the last step, so the prefetch gets that neighbour first.
  private step: 1 | -1 = 1;
  // The time of the step to the Image, and the time when its thumbnail replaced
  // the last Image.
  private steppedAt = 0;
  private thumbAt = 0;

  constructor(
    private readonly host: ReactiveControllerHost,
    private readonly ports: ArrivalPorts
  ) {
    this.decode = ports.decode ?? decodeImage;
    this.clock = ports.clock ?? REAL_CLOCK;
    host.addController(this);
  }

  hostDisconnected() {
    this.ports.prefetch.keep([]);
    this.wanted = null;
    this.wantedThumb = null;
  }

  // Sets the Image of the viewer, in a Volume with `count` Images if known. A
  // new Volume or Image starts a new arrival over the last Image. The result is
  // true when it started.
  show(volumeId: string | null, image: number, count: number | null) {
    const fresh = volumeId !== this.volumeId || image !== this.image;
    if (volumeId !== this.volumeId) {
      this.refit = true;
      if (volumeId === null) this.clearFrame();
      this.ports.prefetch.keep([]);
    } else if (image !== this.image) {
      this.step = image < this.image ? -1 : 1;
      // The current Image can already be in a request. The others are not
      // necessary.
      if (volumeId !== null) this.keepNear(volumeId, image);
    }
    this.volumeId = volumeId;
    this.image = image;
    this.count = count;
    if (fresh) {
      this.reset();
      this.loadThumb();
    }
    this.load();
    return fresh;
  }

  // Asks for the full Image again, after the answer of the last attempt.
  retry() {
    this.retries += 1;
    this.loading = 'loading';
    this.load();
    this.host.requestUpdate();
  }

  fadeEnded() {
    this.fading = false;
    this.host.requestUpdate();
  }

  private reset() {
    this.steppedAt = this.clock.now();
    this.loading = 'loading';
    this.retries = 0;
    this.thumb = null;
    this.fading = false;
  }

  private keepNear(volumeId: string, image: number) {
    const near = [image, ...neighbours(image, null, 1)];
    this.ports.prefetch.keep(
      near.map((i) => this.ports.imageUrl(volumeId, i, 0))
    );
  }

  private prefetchNeighbours() {
    const { volumeId } = this;
    if (volumeId === null) return;
    const near = neighbours(this.image, this.count, this.step);
    this.ports.prefetch.want(
      near.map((i) => this.ports.imageUrl(volumeId, i, 0))
    );
  }

  // Starts the request of the full Image, unless it already runs.
  private load() {
    const { volumeId } = this;
    const url =
      volumeId === null
        ? null
        : this.ports.imageUrl(volumeId, this.image, this.retries);
    if (url === this.wanted) return;
    this.wanted = url;
    if (url !== null) void this.loadFull(url);
  }

  private async loadFull(url: string) {
    const size = await this.decode(url).catch(() => null);
    if (this.wanted !== url) return;
    if (size === null) this.onError();
    else this.onFull(url, size);
  }

  private loadThumb() {
    const { volumeId } = this;
    const url =
      volumeId === null ? null : this.ports.thumbUrl(volumeId, this.image);
    this.wantedThumb = url;
    if (url !== null) void this.decodeThumb(url);
  }

  // A failed thumbnail leaves the last Image until the full Image comes.
  private async decodeThumb(url: string) {
    const size = await this.decode(url).catch(() => null);
    if (size !== null && this.wantedThumb === url) this.onThumb(url, size);
  }

  // Over the last Image, it waits for the grace time, because the full Image
  // can come first.
  private onThumb(url: string, size: Viewport) {
    if (this.loading !== 'loading') return;
    const wait =
      this.frame === null
        ? 0
        : this.steppedAt + THUMB_GRACE_MS - this.clock.now();
    if (wait <= 0) {
      this.showThumb(url, size);
      return;
    }
    this.clock.later(wait, () => {
      if (this.wantedThumb === url && this.loading === 'loading') {
        this.showThumb(url, size);
      }
    });
  }

  private clearFrame() {
    this.frame = null;
    this.ports.placeView(null);
  }

  // The frame of a new Image. The first Image of a new Volume has none.
  private takeFrame() {
    const last = this.refit ? null : this.frame;
    this.refit = false;
    return last;
  }

  private showThumb(url: string, size: Viewport) {
    const { frame, fit } = frameForThumb(this.takeFrame(), size);
    this.frame = frame;
    this.ports.placeView({ fit, rescale: 1 });
    this.thumb = { url, size };
    this.thumbAt = this.clock.now();
    this.host.requestUpdate();
  }

  private onFull(url: string, size: Viewport) {
    const { frame, fit, rescale } = frameForFull(this.takeFrame(), size);
    this.frame = frame;
    this.ports.placeView({ fit, rescale });
    // Over a thumbnail, it fades in. A cached Image appears immediately.
    this.fading =
      this.thumb !== null && this.clock.now() - this.thumbAt > FADE_AFTER_MS;
    this.drawnUrl = url;
    this.loading = 'shown';
    this.prefetchNeighbours();
    this.host.requestUpdate();
  }

  // A failure of a new Volume removes the last Image. No Image draws again
  // while the next loads. Else steps past failed Images would flash it.
  private onError() {
    if (this.refit) this.clearFrame();
    this.drawnUrl = null;
    this.loading = 'failed';
    this.ports.failed();
    this.host.requestUpdate();
  }
}
