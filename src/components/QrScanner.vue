<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue'

// Show with v-if: it starts the camera when it is created and stops it when it is removed.
const emit = defineEmits<{ scan: [text: string]; close: [] }>()

interface Detector {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>
}
interface DetectorClass {
  new (options: { formats: ['qr_code'] }): Detector
  getSupportedFormats(): Promise<readonly string[]>
}

const SCAN_EVERY_MS = 150

const video = useTemplateRef('video')
const message = ref('Starting the camera…')
const isRunning = ref(false)
const hasFailed = ref(false)
let stream: MediaStream | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let closed = false

/** The browser's own decoder, or ours where there is none, as on iPhones. */
async function createDetector(): Promise<Detector> {
  const native = (window as { BarcodeDetector?: DetectorClass }).BarcodeDetector
  const formats = await native?.getSupportedFormats().catch(() => null)
  const isUsable = native && formats?.includes('qr_code')
  const Class = isUsable ? native : (await import('qr/decode.js')).BarcodeDetector
  return new Class({ formats: ['qr_code'] })
}

function problemText(error: unknown): string {
  const name = error instanceof Error ? error.name : ''
  if (name === 'NotAllowedError') {
    return 'This page may not use the camera. Allow it in the settings of your browser or phone.'
  }
  if (name === 'NotReadableError') return 'The camera is in use by another app.'
  return 'No camera was found.'
}

async function start() {
  try {
    if (!navigator.mediaDevices) throw new DOMException('', 'NotFoundError')
    const camera = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
    })
    stream = camera
    // The permission may be given long after leaving.
    if (closed || !video.value) return stop()
    video.value.srcObject = camera
    await video.value.play()
    const detector = await createDetector()
    if (closed) return
    message.value = 'Point the camera at the code.'
    isRunning.value = true
    void scan(detector, false)
  } catch (error) {
    if (closed) return
    stop()
    hasFailed.value = true
    message.value = `${problemText(error)} You can also scan the code with your phone’s camera app, or paste the link.`
  }
}

async function scan(detector: Detector, isFallback: boolean) {
  if (closed || !video.value) return
  try {
    const codes = await detector.detect(video.value)
    if (closed) return
    const link = codes.map(({ rawValue }) => rawValue).find((text) => text.includes('#/join?'))
    if (link) {
      stop()
      return emit('scan', link)
    }
    if (codes.length) message.value = 'This code is not an invite from this app.'
  } catch {
    // Some Android phones offer the native decoder without being able to run it.
    if (!isFallback) {
      const { BarcodeDetector } = await import('qr/decode.js')
      return void scan(new BarcodeDetector({ formats: ['qr_code'] }), true)
    }
  }
  timer = setTimeout(() => scan(detector, isFallback), SCAN_EVERY_MS)
}

function stop() {
  closed = true
  isRunning.value = false
  clearTimeout(timer)
  stream?.getTracks().forEach((track) => track.stop())
  stream = null
}

function closeWhenHidden() {
  if (document.hidden) emit('close')
}
onMounted(() => {
  document.addEventListener('visibilitychange', closeWhenHidden)
  void start()
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', closeWhenHidden)
  stop()
})
</script>

<template>
  <section class="scanner">
    <video v-show="isRunning" ref="video" muted playsinline aria-label="Camera" />
    <p role="status">{{ message }}</p>
    <button type="button" class="btn" @click="emit('close')">
      {{ hasFailed ? 'Close' : 'Stop scanning' }}
    </button>
  </section>
</template>

<style scoped>
.scanner {
  margin-block: 0 24px;
}
video {
  display: block;
  width: min(400px, 100%);
  aspect-ratio: 1;
  border-radius: 12px;
  background: #000;
  object-fit: cover;
}
</style>
