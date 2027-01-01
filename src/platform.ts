/** True in a browser tab on an iPhone or iPad. The installed app has its own, separate storage. */
export function isIosBrowser(): boolean {
  const { userAgent, platform, maxTouchPoints } = navigator
  // iPads pretend to be Macs, but no Mac has a touchscreen.
  const isIos =
    /iPhone|iPad|iPod/.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1)
  return isIos && !window.matchMedia('(display-mode: standalone)').matches
}

/** False without HTTPS or in very old browsers. */
export function canSyncLive(): boolean {
  return typeof RTCPeerConnection === 'function' && !!globalThis.crypto?.subtle
}

/** Address of this app, without a hash. */
export function appUrl(): string {
  return location.origin + location.pathname
}

/** Returns false if the browser doesn't allow it, e.g. without HTTPS. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

/** Opens the share sheet. Returns false if that isn't possible; cancelling counts as done. */
export async function tryShare(data: ShareData): Promise<boolean> {
  // canShare() alone isn't enough: Chrome only checks the file type when really sharing.
  if (!navigator.canShare?.(data)) return false
  try {
    await navigator.share(data)
    return true
  } catch (error) {
    // InvalidStateError: the share sheet is already open, after a double tap.
    return error instanceof DOMException && ['AbortError', 'InvalidStateError'].includes(error.name)
  }
}

export function download(file: File) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  // Safari still reads the file after the click.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
