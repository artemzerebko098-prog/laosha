# Channel autopost publisher

The Laosha app server can publish queued posts to Telegram `@laosha_cn` and MAX `channel_Laosha_cn` at 09:00, 13:00, 17:00 and 21:00 Moscow time. The publisher is **off by default**. Another publisher can keep running until cutover.

Persistent files live in `/data/autopost` on Amvera (`persistenceMount: /data`). User SQLite data is never modified.

## Environment

| Variable | Required | Purpose |
|---|---|---|
| `AUTOPOST_ADMIN_TOKEN` | yes, to use the API | Dedicated admin secret. If unset, `/api/autopost/*` returns 404. |
| `TELEGRAM_BOT_TOKEN` | yes, to send | Existing bot token. |
| `MAX_BOT_TOKEN` | yes, to send | Existing MAX bot token. |
| `AUTOPOST_ENABLED` | no | Set to `1` to arm sending from env. Default off. |
| `TELEGRAM_CHAT_ID` | no | Default `-1005802599331`. |
| `MAX_CHAT_ID` | no | Default `-82677652718851`. |
| `TELEGRAM_API_BASE` | no | Default `https://api.telegram.org`. Override if Telegram needs a reachable base URL from Moscow hosting. |
| `MAX_API_BASE` | no | Default `https://platform-api2.max.ru`. |
| `AUTOPOST_DATA_DIR` | no | Override storage directory. Default `/data/autopost` when `/data` is writable. |
| `AUTOPOST_LATE_WINDOW_MS` | no | Late publish window. Default `7200000` (2 hours). |

Tokens are never logged or returned by the API.

## Auth

Send `Authorization: Bearer $AUTOPOST_ADMIN_TOKEN` or `X-Autopost-Token`. Comparison is constant-time.

## API

All routes are under `https://app.laosha-cn.ru`.

```bash
# Status, remaining stock, pause flag
curl -sS -H "Authorization: Bearer $AUTOPOST_ADMIN_TOKEN" \
  https://app.laosha-cn.ru/api/autopost/status

# Upload a photo or video (videos up to 50 MB, photos up to 10 MB)
curl -sS -X PUT -H "Authorization: Bearer $AUTOPOST_ADMIN_TOKEN" \
  --data-binary @card.jpg \
  https://app.laosha-cn.ru/api/autopost/media/card.jpg

# Upsert a batch. Re-uploading the same ids never republishes delivered posts.
curl -sS -X POST -H "Authorization: Bearer $AUTOPOST_ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  --data-binary @posts.json \
  https://app.laosha-cn.ru/api/autopost/batch

# Replace one future post
curl -sS -X PUT -H "Authorization: Bearer $AUTOPOST_ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  --data-binary @post.json \
  https://app.laosha-cn.ru/api/autopost/posts/2026-12-31-0900

# Cancel a future post that has not been sent
curl -sS -X DELETE -H "Authorization: Bearer $AUTOPOST_ADMIN_TOKEN" \
  https://app.laosha-cn.ru/api/autopost/posts/2026-12-31-0900

# Queue and delivery log (Telegram message id/URL, MAX mid/URL, errors)
curl -sS -H "Authorization: Bearer $AUTOPOST_ADMIN_TOKEN" \
  https://app.laosha-cn.ru/api/autopost/queue
curl -sS -H "Authorization: Bearer $AUTOPOST_ADMIN_TOKEN" \
  https://app.laosha-cn.ru/api/autopost/log

# Pause / resume / arm / disarm without redeploy
curl -sS -X POST -H "Authorization: Bearer $AUTOPOST_ADMIN_TOKEN" \
  https://app.laosha-cn.ru/api/autopost/pause
curl -sS -X POST -H "Authorization: Bearer $AUTOPOST_ADMIN_TOKEN" \
  https://app.laosha-cn.ru/api/autopost/resume
curl -sS -X POST -H "Authorization: Bearer $AUTOPOST_ADMIN_TOKEN" \
  https://app.laosha-cn.ru/api/autopost/enable
curl -sS -X POST -H "Authorization: Bearer $AUTOPOST_ADMIN_TOKEN" \
  https://app.laosha-cn.ru/api/autopost/disable

# Dry-run: checks both tokens, channel access, and Telegram post permission; posts nothing
curl -sS -X POST -H "Authorization: Bearer $AUTOPOST_ADMIN_TOKEN" \
  https://app.laosha-cn.ru/api/autopost/preflight
```

Media files are stored privately and are not served by the public site.

Invalid batches are rejected at load time: missing media, caption over 1024, poll length limits, unsafe HTML.

## CLI

From another Linux machine, with Node 22+:

```bash
export AUTOPOST_ADMIN_TOKEN=...
export AUTOPOST_BASE_URL=https://app.laosha-cn.ru

node scripts/autopost-cli.mjs status
node scripts/autopost-cli.mjs upload-media ./card.jpg
node scripts/autopost-cli.mjs upload-batch ./posts.json --media-dir ./media
node scripts/autopost-cli.mjs preflight
node scripts/autopost-cli.mjs pause
node scripts/autopost-cli.mjs resume
```

The CLI uses only Node built-ins.

## Cutover

1. Deploy this code. Leave `AUTOPOST_ENABLED` unset. Confirm the app `/api/health` is still OK.
2. Set `AUTOPOST_ADMIN_TOKEN` on the server. Confirm `/api/autopost/status` works with the token and returns 401 without it.
3. Upload media, then the batch. Confirm validation errors are empty and `stockDays` looks right.
4. Run preflight. Both Telegram and MAX must report channel access. If Telegram is unreachable, set `TELEGRAM_API_BASE` to a working base URL and retry preflight.
5. Keep the old publisher running. The new publisher stays idle until enabled.
6. Stop the old publisher at a slot boundary.
7. Arm the new publisher: `POST /api/autopost/enable` or set `AUTOPOST_ENABLED=1` and restart.
8. Watch `/api/autopost/log` for the next slot. If a send is marked `review`, check the channel before any manual retry.
9. If something looks wrong, `POST /api/autopost/pause` immediately. Pause does not require a redeploy.
