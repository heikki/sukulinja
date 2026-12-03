// A cookie keeps it (prefs/cookie.ts).

import { keepCookie, readCookie } from '@/client/common/data/prefs/cookie';

export interface PanelSize {
  width: number;
  height: number;
}

const COOKIE = 'sl-corner-size';

const DEFAULT_SIZE: PanelSize = { width: 576, height: 576 };
const MIN: PanelSize = { width: 320, height: 280 };

export function fitted(size: PanelSize, room: PanelSize): PanelSize {
  return {
    width: Math.round(
      Math.max(MIN.width, Math.min(size.width, room.width - 32))
    ),
    height: Math.round(
      Math.max(MIN.height, Math.min(size.height, room.height - 80))
    )
  };
}

export function readSize(raw: string | undefined): PanelSize | null {
  const m = /^(?<w>\d+)x(?<h>\d+)$/u.exec(raw ?? '');
  if (m?.groups === undefined) return null;
  return { width: Number(m.groups.w), height: Number(m.groups.h) };
}

export function panelSize(): PanelSize {
  return readSize(readCookie(COOKIE)) ?? DEFAULT_SIZE;
}

export function setPanelSize(size: PanelSize) {
  keepCookie(COOKIE, `${size.width}x${size.height}`);
}
