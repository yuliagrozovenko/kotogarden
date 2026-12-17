import { readFileSync } from 'node:fs'
import { createService } from './service.js'
import { createOrders } from './orders.js'

// Только после документированного отказа у провайдера; не вызывается клиентом.
if (process.argv[2] !== '--provider-confirmed-terminal')
  throw Error('Требуется подтверждённый окончательный отказ')
const event = JSON.parse(readFileSync(0, 'utf8'))
const env = process.env
const service =
  event.legacy === true
    ? createOrders({
        appId: env.VK_APP_ID,
        secret: env.VK_SECRET || env.VK_APP_SECRET,
        price: Number(env.VK_PRICE),
        path: env.VK_DATABASE,
        mode: env.VK_MODE,
      })
    : createService(env)
try {
  console.log(service.recordTerminal(event))
} finally {
  service.close()
}
