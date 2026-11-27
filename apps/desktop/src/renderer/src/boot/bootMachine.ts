export type BootState = 'connecting' | 'updating' | 'login' | 'preparing' | 'ready' | 'error'

export type BootEvent =
  | { type: 'CONNECTIVITY_OK' }
  | { type: 'CONNECTIVITY_FAIL' }
  | { type: 'UPDATE_NONE' }
  | { type: 'UPDATE_REQUIRED' }
  | { type: 'HAS_SESSION' }
  | { type: 'NO_SESSION' }
  | { type: 'LOGIN_OK' }
  | { type: 'ARTIFACTS_OK' }
  | { type: 'ARTIFACTS_FAIL' }
  | { type: 'RETRY' }

export const initialState: BootState = 'connecting'

export function bootReducer(state: BootState, event: BootEvent): BootState {
  // A fatal connectivity failure can surface at any point in the gate
  // sequence (not only while 'connecting') — e.g. a session lookup that
  // rejects mid-boot. Route to the error/retry screen unconditionally so
  // the gate is never stuck.
  if (event.type === 'CONNECTIVITY_FAIL') return 'error'
  switch (state) {
    case 'connecting':
      if (event.type === 'CONNECTIVITY_OK') return 'updating'
      return state
    case 'updating':
      if (event.type === 'UPDATE_NONE') return 'login'
      if (event.type === 'UPDATE_REQUIRED') return 'updating'
      return state
    case 'login':
      if (event.type === 'HAS_SESSION' || event.type === 'LOGIN_OK') return 'preparing'
      if (event.type === 'NO_SESSION') return 'login'
      return state
    case 'preparing':
      if (event.type === 'ARTIFACTS_OK') return 'ready'
      if (event.type === 'ARTIFACTS_FAIL') return 'error'
      return state
    case 'error':
      if (event.type === 'RETRY') return 'connecting'
      return state
    case 'ready':
    default:
      return state
  }
}
