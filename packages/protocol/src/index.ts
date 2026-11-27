// Tunnel wire protocol shared by the desktop tunnel client and the Go relay.
export const MAGIC = new Uint8Array([0x42, 0x53, 0x32, 0x54]) // "BS2T"
export const OP_REGISTER = 0x01
export const OP_NEW_CONN = 0x02
export const OP_DATA_CONN = 0x03

// Sent on the established control connection, with no magic prefix — magic
// appears only on a connection's first four bytes.
export const OP_PING = 0x04   // client -> relay: 0x04 | uint16 tokenLen | token
export const OP_PONG = 0x05   // relay -> client: one byte
export const OP_CLOSE = 0x06  // relay -> client: 0x06 | uint8 reason | uint16 msgLen | msg

// Why the relay is closing. The client branches on the CODE, not the message:
// the message is for the user, the code decides whether retrying can work.
export const CLOSE_REPLACED = 1        // another session registered this wildcard
export const CLOSE_TOKEN_REJECTED = 2  // the heartbeat's token no longer verifies
export const CLOSE_SHUTTING_DOWN = 3   // the relay is going down; come back
export const CLOSE_CAPACITY = 4        // the relay is full right now

export const TUNNEL_JWT_ALG = 'EdDSA'
export const TUNNEL_JWT_ISSUER = 'mineroute'

export interface TunnelClaims {
  sub: string
  wildcard: string
  iss: string
  iat: number
  exp: number
}
