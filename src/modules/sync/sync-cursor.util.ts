export interface SyncCursor {
  updatedAt: string;
  id: string;
}

export function encodeSyncCursor(cursor: SyncCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

export function decodeSyncCursor(cursor: string): SyncCursor {
  return JSON.parse(
    Buffer.from(cursor, 'base64url').toString('utf8'),
  ) as SyncCursor;
}
