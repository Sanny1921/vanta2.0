// The server answers with kebab-case codes ('room-not-found'), while the client has always
// compared uppercase names ('ROOM_NOT_FOUND'). Nothing matched, so people saw raw codes like
// "room-not-found" in a toast. Normalise once, here, and compare against this everywhere.
export const normalizeErrorCode = (err) =>
  typeof err === 'string' ? err.trim().toUpperCase().replace(/[\s-]+/g, '_') : '';

export const ROOM_GONE_CODES = ['ROOM_NOT_FOUND', 'ROOM_EXPIRED'];
