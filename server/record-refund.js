import { readFileSync } from 'node:fs'
import { createService } from './service.js'
import { site } from './web.js'

// Команда только для оператора с доступом к БД. Получает запись по stdin, не выводит идентификаторы.
if (process.argv[2] !== '--confirmed') {
  throw Error('Сначала получите подтверждение возврата от оператора. См. docs/DEPLOY.md')
}
const service = createService(process.env, { web: site(process.env) })
try {
  console.log(service.recordRefund(JSON.parse(readFileSync(0, 'utf8'))))
} finally {
  service.close()
}
