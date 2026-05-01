// scripts/setup-telegram-webhook.ts
// One-time setup: register the public webhook URL with Telegram so callbacks
// flow into /api/telegram/webhook.
//
// Usage:
//   npx tsx scripts/setup-telegram-webhook.ts <PUBLIC_BASE_URL>
//
// Examples:
//   npx tsx scripts/setup-telegram-webhook.ts https://connect2kehilla.com
//   npx tsx scripts/setup-telegram-webhook.ts https://connect2kehilla-git-main-foo.vercel.app
//
// To remove (for local debugging):
//   npx tsx scripts/setup-telegram-webhook.ts --delete

import 'dotenv/config'

async function main() {
  const arg = process.argv[2]
  if (!arg) {
    console.error('Usage: tsx scripts/setup-telegram-webhook.ts <PUBLIC_BASE_URL | --delete>')
    process.exit(1)
  }

  const token = process.env.TELEGRAM_BOT_TOKEN
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET
  if (!token) throw new Error('TELEGRAM_BOT_TOKEN not set in .env')
  if (!secret) throw new Error('TELEGRAM_WEBHOOK_SECRET not set in .env')

  const api = `https://api.telegram.org/bot${token}`

  if (arg === '--delete') {
    const r = await fetch(`${api}/deleteWebhook`, { method: 'POST' })
    console.log('deleteWebhook:', await r.json())
    return
  }

  const baseUrl = arg.replace(/\/$/, '')
  const webhookUrl = `${baseUrl}/api/telegram/webhook`

  const r = await fetch(`${api}/setWebhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url: webhookUrl,
      secret_token: secret,
      allowed_updates: ['callback_query'], // we only care about button taps
      drop_pending_updates: true,
    }),
  })
  const data = await r.json()
  console.log('setWebhook:', JSON.stringify(data, null, 2))

  // Also fetch current webhook info for confirmation
  const info = await fetch(`${api}/getWebhookInfo`)
  console.log('getWebhookInfo:', JSON.stringify(await info.json(), null, 2))

  if (!data.ok) process.exit(1)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
