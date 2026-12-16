import { catalog } from '../src/product.js'

const text = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  )
export function publicShop(env, web) {
  const prices = web.publicPrices
  const sale = Object.keys(prices).length !== 0
  return `<!doctype html><html lang="ru"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Котосад · Товары и условия</title><style>body{background:#f3f8e9;color:#203e34;font:18px/1.5 system-ui;margin:0 auto;padding:24px;max-width:42rem;overflow-wrap:anywhere}h1,h2{line-height:1.15}article{padding:1em;background:white;border-radius:20px;margin:12px 0}article p{margin-bottom:0}a{color:#145344}small{display:block}</style></head>
<body><main><a href="/">← К игре</a><h1>Котосад · Магазин сайта</h1>
<p>Во все 500 уровней можно играть бесплатно. Предметы действуют только в исходном профиле сайта. На другие площадки они не переносятся.</p>
${sale ? '' : '<p><b>Продажи сейчас закрыты.</b> Деньги не принимаются.</p>'}
${Object.entries(catalog)
  .filter(([id, c]) => !c.amount && (!sale || prices[id]))
  .map(
    ([id, c]) =>
      `<article><strong>${text(c.name)}${sale ? ' · ' + prices[id] + ' ₽' : ''}</strong><p>${text(c.description)} · бессрочно.</p></article>`
  )
  .join('')}
<h2>Как получить покупку</h2><p>Откройте магазин с монетами в игре, войдите в свой профиль, укажите почту для чека и подтвердите оплату в Robokassa. Товар появится после подтверждения от платёжной системы. Если его нет, выберите «Восстановить покупки» в том же профиле. Не платите повторно.</p>
<h2>Продавец и поддержка</h2><p>${text(env.WEB_SELLER || 'Оператор пока не указан')}<br>${text(env.WEB_SUPPORT || 'Контакты появятся до начала продаж')}</p>
<h2>Возвраты</h2><p>При обращении укажите товар, дату и сумму. Никому не передавайте личный код, токены или данные карты.</p>
<p>${text(env.WEB_REFUNDS || 'Порядок возврата будет опубликован до начала продаж.')}</p>
<h2>Данные</h2><p>Профиль хранит прогресс и заказы. Для чека почта передаётся платёжной системе. Привязка входа добровольна. На чужом устройстве выйдите из профиля после игры.</p>
<p>${text(env.WEB_PRIVACY || 'Условия обработки данных требуют подтверждения владельца.')}</p>
<p>${text(env.WEB_TERMS || 'Условия продажи не опубликованы.')}</p></main></body></html>`
}
