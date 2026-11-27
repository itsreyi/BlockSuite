// Generates the committed tunnel-token test vector (TEST keypair only — not a secret).
import { generateKeyPair, exportPKCS8, exportJWK, SignJWT } from 'jose'
import { writeFileSync } from 'node:fs'

const { publicKey, privateKey } = await generateKeyPair('EdDSA', { crv: 'Ed25519', extractable: true })
const pem = await exportPKCS8(privateKey)
const jwk = await exportJWK(publicKey)
const publicKeyBase64 = Buffer.from(jwk.x, 'base64url').toString('base64')

const claims = { sub: 'test-user', wildcard: 'test123', iss: 'mineroute' }
const exp = Math.floor(new Date('2099-01-01T00:00:00Z').getTime() / 1000)
const iat = Math.floor(Date.now() / 1000)
const token = await new SignJWT({ wildcard: claims.wildcard })
  .setProtectedHeader({ alg: 'EdDSA' })
  .setSubject(claims.sub).setIssuer(claims.iss).setIssuedAt(iat).setExpirationTime(exp)
  .sign(privateKey)

writeFileSync(new URL('../testvectors/tunnel-token.json', import.meta.url),
  JSON.stringify({ publicKeyBase64, privateKeyPkcs8Pem: pem, token, claims: { ...claims, iat, exp } }, null, 2) + '\n')
console.log('wrote testvectors/tunnel-token.json')
