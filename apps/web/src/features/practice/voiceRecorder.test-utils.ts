import { vi } from 'vitest'

export class TestRecorder {
  static instances: TestRecorder[] = []
  static isTypeSupported = vi.fn((type: string) => type.startsWith('audio/webm'))
  state: RecordingState = 'inactive'
  mimeType: string
  ondataavailable: ((event: BlobEvent) => void) | null = null
  onstop: (() => void) | null = null
  onerror: (() => void) | null = null
  finalData = new Blob(['test encoded audio'])
  start = vi.fn(() => { this.state = 'recording' })
  stop = vi.fn(() => {
    this.state = 'inactive'
    queueMicrotask(() => { this.emit(this.finalData); this.onstop?.() })
  })
  constructor(_stream: MediaStream, options: MediaRecorderOptions) {
    this.mimeType = options.mimeType!; TestRecorder.instances.push(this)
  }
  emit(data: Blob) { this.ondataavailable?.({ data } as BlobEvent) }
}

export function installRecordingBrowser() {
  TestRecorder.instances = []
  TestRecorder.isTypeSupported.mockReset().mockImplementation(type => type.startsWith('audio/webm'))
  const track = Object.assign(new EventTarget(), { stop: vi.fn() })
  const stream = { getTracks: () => [track] } as unknown as MediaStream
  const getUserMedia = vi.fn().mockResolvedValue(stream)
  vi.stubGlobal('MediaRecorder', TestRecorder)
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { mediaDevices: { getUserMedia } }))
  return { track, stream, getUserMedia, recorder: () => TestRecorder.instances.at(-1)! }
}
