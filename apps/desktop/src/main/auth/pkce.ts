import { createHash, randomBytes } from 'node:crypto'

export function sha256Base64Url(input: string): string {
  return createHash('sha256').update(input).digest('base64url')
}

export function computeChallenge(verifier: string): string {
  return sha256Base64Url(verifier)
}

export function randomVerifier(): string {
  return randomBytes(32).toString('hex')
}
