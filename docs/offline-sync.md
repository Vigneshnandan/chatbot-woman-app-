# Offline Sync Contract

The backend exposes a batched offline-sync write path for the time-series log modules that need to work well on flaky mobile connections.

## Endpoints

- `POST /api/v1/sync/batch`
- `GET /api/v1/sync/changes?since=<cursor>`

## Batch writes

`POST /sync/batch` accepts an array of operations:

```json
{
  "operations": [
    {
      "module": "water",
      "op": "create",
      "clientGeneratedId": "8a4d4f4b-8d1e-4c7d-bdf2-1fd7ec7b38d2",
      "occurredAt": "2026-07-06T09:30:00.000Z",
      "payload": {
        "amountMl": 250
      }
    }
  ]
}
```

Supported modules:

- `water`
- `period`
- `mood`

Supported operations:

- `create`
- `update`
- `upsert`
- `delete`

### Idempotency

`clientGeneratedId` is the idempotency key for the logical record within a module and user scope. Replaying the same batch does not create duplicate rows.

### Conflict policy

The write path uses last-write-wins semantics based on `updated_at`.

- A repeated `create`/`update`/`upsert` for the same client-generated id updates the existing row.
- A `delete` is a soft delete and is also reflected in `updated_at` so it appears in later change pulls.

### Partial success

The batch is never all-or-nothing. Each item returns its own success or error entry in the response.

## Change pulls

`GET /sync/changes` returns the server-side changes newer than a cursor.

The cursor is an opaque base64url string that encodes:

- `updatedAt`
- `id`

Use the returned `nextCursor` value as the next `since` parameter.

The change feed includes the latest state for rows from:

- `period_logs`
- `water_logs`
- `mood_logs`

## Dashboard invalidation

Any successful log mutation invalidates the short-lived dashboard cache for that user so pull-to-refresh sees the new state quickly.