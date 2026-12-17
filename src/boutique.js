import './boutique.css'
import { PRODUCT, EFFECT, UNIT, catalog, ids } from './product.js'
export function boutique({ sdk: p, save, actions, button, run, redraw, store }) {
  const buy = (id) =>
    run(async () => {
      let details = {}
      if (import.meta.env?.MODE === 'site' && p.web) {
        const mail = document.getElementById('receipt-mail')
        if (!mail?.checkValidity() || !document.getElementById('receipt-consent')?.checked)
          return 'Укажите почту для чека и подтвердите отправку'
        const codeSaved = document.getElementById('profile-saved')?.checked === true
        if (!p.linked && !codeSaved) return 'Сохраните личный код сайта или привяжите вход перед покупкой'
        details = { email: mail.value, consent: true, codeSaved }
      }
      p.changed = false
      const ok = await p.buy(id, details)
      if (!ok)
        return p.changed
          ? 'Цена изменилась. Проверьте предложение заново.'
          : p.pending
            ? 'Ожидаем подтверждение. Нажмите «Восстановить покупки».'
            : 'Покупка не завершена'
      if (id === PRODUCT && 'skin' in save) save.skin = 4
      if (id === EFFECT) save.hideEffect = false
      store(true)
      return catalog[id].amount
        ? 'Запас пополнен. Переведите валюту в игру.'
        : 'Получено · ' + catalog[id].name
    })
  const primary = () => buy(PRODUCT)
  let body = ''
  if (import.meta.env?.MODE === 'site' && p.web) {
    body += '<a href="/shop" target="_blank" rel="noopener noreferrer">О товарах и условиях покупки</a>'
    if (p.authorized) body += '<strong>Профиль сайта · ' + p.identity.slice(5, 13) + '</strong>'
    if (p.code) {
      actions.reveal = () => {
        const el = document.getElementById('my-code')
        el.hidden = !el.hidden
        el.value = el.hidden ? '' : p.code
        if (!el.hidden) el.select()
      }

      body +=
        button('reveal', 'Личный код сайта', 'blue') +
        '<input id="my-code" aria-label="Личный код" readonly hidden><small>Код открывает доступ ко всему профилю. Сохраните его перед выходом и никому не сообщайте.</small>'
    } else if (!p.authorized) {
      actions.create = () =>
        run(async () => {
          await p.signIn(null, save)
          return 'Профиль создан'
        })
      actions.enter = () =>
        run(async () => {
          const code = document.getElementById('enter-code').value.trim()
          if (!code) return 'Введите код'
          await p.signIn(code)
          return 'Профиль загружен'
        })
      body +=
        '<small>В новый профиль скопируем текущую партию. При входе в прежний профиль загрузится его партия. Гостевая копия останется здесь.</small>' +
        button('create', 'Создать профиль сайта', 'blue') +
        '<input type="password" id="enter-code" autocomplete="off" placeholder="Личный код сайта" aria-label="Личный код сайта">' +
        button('enter', 'Загрузить профиль', 'blue')
    }
    if (p.authorized) {
      actions.logout = () => run(p.logout)
      body += button('logout', 'Выйти из профиля', 'blue')
    }
    if (p.invalidCode) {
      actions.clearCode = p.clearCode
      body +=
        '<small>Сохранённый код не принят. Если он вам ещё нужен, сначала запишите его. Профиль на сервере не удалится.</small>' +
        button('clearCode', 'Забыть код на устройстве', 'blue')
    }
    if (p.providers?.length && !p.invalidCode) {
      body +=
        '<small>' +
        (p.authorized
          ? 'Добавьте способ входа на другом устройстве.'
          : 'Войти в ранее привязанный профиль. Для первого входа создайте профиль или введите код.') +
        ' Покупки других площадок не переносятся.</small>'
      for (const [provider, name] of Object.entries({
        yandex: 'Яндекс ID',
        vk: 'VK ID',
        ok: 'ОК через VK ID',
      })) {
        if (!p.providers.includes(provider)) continue
        const action = 'oauth-' + provider
        actions[action] = () => run(() => p.external(provider))
        body += button(action, (p.authorized ? 'Привязать · ' : 'Войти · ') + name, 'blue')
      }
    }
  }
  if (p.test) body += '<strong>Тестовый магазин</strong>'
  if (Object.keys(p.offers || {}).length) body += '<small>Все уровни можно пройти без покупок.</small>'
  if (import.meta.env?.MODE === 'site' && p.web && Object.keys(p.offers || {}).length)
    body +=
      '<label>Эл. почта для чека<input id="receipt-mail" type="email" required maxlength="254"></label><label><input id="receipt-consent" type="checkbox"> Разрешаю передать почту Робокассе для чека</label>'
  if (import.meta.env?.MODE === 'site' && p.web && !p.linked && Object.keys(p.offers || {}).length)
    body +=
      '<label><input id="profile-saved" type="checkbox"> Я сохранил личный код для восстановления покупок</label>'
  if (p.effect || p.offers?.[EFFECT]) {
    const effect = catalog[EFFECT]
    body +=
      '<section class="signature"><svg viewBox="0 0 96 76" aria-hidden="true"><path d="M19 27Q4 48 30 63Q45 73 66 64Q88 53 73 27L72 8L54 19H39L18 8Z M30 39l7 1M60 40l7-1M41 49q6 7 12 0"/><path d="M82 4V20M74 12H90M6 22V31M2 26H11"/></svg><div><strong>' +
      effect.name +
      '</strong><small>' +
      effect.description +
      ' · навсегда</small></div></section>'
    actions.effect = p.effect
      ? () => {
          save.hideEffect = !save.hideEffect
          store()
          redraw()
        }
      : () => buy(EFFECT)
    body += button(
      'effect',
      p.effect
        ? save.hideEffect
          ? 'Включить эффект'
          : 'Выключить эффект'
        : 'Получить · <span data-cost="' + EFFECT + '"></span>',
      'violet'
    )
  }
  const packs = ids.filter((id) => catalog[id].amount && p.offers?.[id])
  if (packs.length || p.reserve) {
    body += '<strong>Запас · ' + (p.reserve || 0) + ' ' + UNIT + '</strong>'
    if (p.reserve >= 100 && !p.conflict && (!p.pending || p.server || p.reserveVerified)) {
      actions.transfer = () =>
        run(async () =>
          (await p.transfer()) ? 'В игре +100 ' + UNIT : 'Перевод недоступен. Проверьте синхронизацию.'
        )
      body += button('transfer', 'Перевести 100 в игру', 'blue')
    } else if (p.reserve < 0)
      body += '<small>Возврат затронул потраченный запас. Обратитесь в поддержку.</small>'
    if (packs.length && p.reserve >= 0) {
      body += '<small>Разовые наборы. Перевод из запаса в игру по 100.</small><div class="packs">'
      for (const id of packs) {
        actions[id] = () => buy(id)
        body += button(id, '+' + catalog[id].amount + '<span data-cost="' + id + '"></span>', 'blue')
      }
      body += '</div>'
    }
  }
  if (p.restore) {
    actions.restore = () =>
      run(async () =>
        (await p.restore()) ? 'Покупки проверены' : 'Проверка не завершена. Попробуйте позже.'
      )
    body += button('restore', 'Восстановить покупки', 'blue')
  }
  if (p.history?.length) {
    body += '<details><summary>Последние заказы</summary><div id="order-list"></div></details>'
  }
  if (
    (import.meta.env?.MODE === 'yandex' || import.meta.env?.MODE === 'yandex-restore') &&
    p.login &&
    p.restore
  )
    body += '<small>Для восстановления войдите с Яндекс ID через меню.</small>'
  if (p.pendingItems?.length) {
    for (const id of p.pendingItems)
      if (catalog[id])
        body +=
          '<small role="status">«' +
          catalog[id].name +
          '»: ждём подтверждения площадки. Не оплачивайте повторно. Нажмите «Восстановить покупки»; если статус не меняется, обратитесь в поддержку.</small>'
  }
  if (p.pending) {
    if (p.orderStatus === 'credited') body += '<small>Валюта зачислена. Ждём подтверждения площадки.</small>'
    body +=
      '<small role="status">Проверка не завершена. Нажмите «Восстановить покупки» перед новой оплатой.</small>'
    if (p.orderStatus === 'credited' && p.reserveVerified && p.reconcile) {
      actions.reconcile = () =>
        run(async () =>
          (await p.reconcile()) ? 'Начисление подтверждено' : 'Данные ещё не совпали. Повторите сверку позже.'
        )
      body += button('reconcile', 'Завершить сверку начисления', 'blue')
    }
    if (p.orderStatus)
      body += '<small>Если статус не меняется, обратитесь в поддержку площадки. Играть можно дальше.</small>'
  }
  if (p.conflict) body += '<small>Сеанс устарел. Перезапустите игру, чтобы получить облачную версию.</small>'
  function fill() {
    const history = document.getElementById('order-list')
    if (history)
      for (const row of p.history) {
        const line = document.createElement('small')
        const status = {
          new: 'Нет подтверждения',
          paid: 'Выдано',
          declined: 'Отклонено',
          refunded: 'Возврат',
        }[row.status]
        line.textContent = [
          new Date(row.created).toLocaleDateString('ru'),
          catalog[row.sku]?.name || 'Товар',
          row.price + ' ' + (p.web ? '₽' : p.service === 'Одноклассники' ? 'ОК' : 'гол.'),
          status,
        ].join(' · ')
        history.append(line)
      }
    for (const node of document.querySelectorAll('[data-cost], #price')) {
      const entry = p.offers?.[node.dataset.cost || PRODUCT]
      if (!entry) continue
      node.textContent = entry.price
      try {
        const icon = entry.getPriceCurrencyImage?.('small')
        if (icon) {
          const img = new Image()
          img.alt = ''
          img.src = icon
          node.append(img)
        }
      } catch {
        // Текст цены с валютой доступен и без иконки SDK.
      }
      if (p.pending || p.conflict) node.closest('button').disabled = true
    }
  }
  return { html: body ? '<div class="boutique">' + body + '</div>' : '', fill, primary }
}
