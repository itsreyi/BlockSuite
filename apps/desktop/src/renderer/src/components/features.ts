export type FeatureKey = 'reverse-proxy' | 'mod-injector' | 'profile'

export const NAV_FEATURES: { key: FeatureKey; label: string }[] = [
  { key: 'reverse-proxy', label: 'Reverse Proxy' },
  { key: 'mod-injector', label: 'Mod Injector' }
]
