export type CaptureCommandMode = 'all' | 'selected' | 'all_with_focus'

export interface CaptureConfig {
  captureCommands: CaptureCommandMode
  selectedCommands: string[]
}

export const DEFAULT_CAPTURE_CONFIG: CaptureConfig = {
  captureCommands: 'all',
  selectedCommands: []
}

export function isCaptureCommandMode(v: unknown): v is CaptureCommandMode {
  return v === 'all' || v === 'selected' || v === 'all_with_focus'
}
