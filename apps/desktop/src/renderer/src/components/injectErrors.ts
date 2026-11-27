// Friendly messages for the injector engine's typed error codes. The main
// process rethrows InjectError as `Error("<Code>: <message>")`, so we match on
// the leading code and fall back to the raw message for anything unmapped.
export const INJECT_MESSAGES: Record<string, string> = {
  NotFabric: "That file isn't a Fabric mod. Pick a .jar with a fabric.mod.json.",
  NoPayloadForVersion: "No moderation payload is published for that mod's Minecraft version yet.",
  ManifestUnavailable: 'Could not reach the artifact manifest. Check your connection and try again.',
  ArtifactFetchFailed: 'Could not download the payload artifact. Try again in a moment.',
  MintFailed: 'Could not mint an owner token. Make sure you are signed in and try again.',
  BadConfig: 'The payload could not be configured. Please report this.',
  WriteFailed: 'Could not write the injected jar to that location. Pick another path.'
}

export function friendlyInjectError(message: string): string {
  const code = message.split(':', 1)[0]?.trim() ?? ''
  return INJECT_MESSAGES[code] ?? message
}
