// Per-machine Mod Injector settings edited in the Customize modal.
// - requireConsent: bake the in-game consent screen into the next inject.
// - consentDisclaimerAck: the owner has acknowledged the "consent off" liability
//   disclaimer at least once, so it is not shown again on future toggles.
// - messages: preset texts for the player Actions (Display / Run / Kick). Each
//   action's "send preset" button uses these; "compose" lets the owner type one
//   on the spot. Edited in Customize → Look → Messages.
export interface ModinjectActionMessages {
  displayTitle: string
  displaySubtitle: string
  displayActionbar: string
  displayChat: string
  runChat: string
  runCommand: string
  kick: string
}

export interface ModinjectSettings {
  requireConsent: boolean
  consentDisclaimerAck: boolean
  messages: ModinjectActionMessages
}

export const EMPTY_MODINJECT_MESSAGES: ModinjectActionMessages = {
  displayTitle: '',
  displaySubtitle: '',
  displayActionbar: '',
  displayChat: '',
  runChat: '',
  runCommand: '',
  kick: ''
}

export const DEFAULT_MODINJECT_SETTINGS: ModinjectSettings = {
  requireConsent: true,
  consentDisclaimerAck: false,
  messages: { ...EMPTY_MODINJECT_MESSAGES }
}

// Coerce an unknown value into a full messages object (every field a string).
export function normalizeMessages(value: unknown): ModinjectActionMessages {
  const o = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  const str = (k: keyof ModinjectActionMessages): string => (typeof o[k] === 'string' ? (o[k] as string) : '')
  return {
    displayTitle: str('displayTitle'),
    displaySubtitle: str('displaySubtitle'),
    displayActionbar: str('displayActionbar'),
    displayChat: str('displayChat'),
    runChat: str('runChat'),
    runCommand: str('runCommand'),
    kick: str('kick')
  }
}
