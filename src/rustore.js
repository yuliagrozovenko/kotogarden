// Это автономный клиент, не авторизация и не интеграция с платёжным провайдером.
import { PRODUCT, EFFECT, catalog, ids } from './product.js'
import { today } from './game.js'

export function mobileControls({ pause, modal, settings, busy }) {
  // Мост односторонний: WebView вызывает две функции, у страницы нет доступа к Java.
  window.kotoAndroid = {
    pause: (value) => pause('android', value === true),
    back() {
      if (busy() || modal.inert) return true
      if (!modal.open) {
        settings()
        return true
      }
      const nested = modal.querySelector(
        '[data-act="back-records"],[data-act="back-rules"],[data-act="cancel-fit"],[data-act="cancel-demo"],[data-act="map"],.glade-footer [data-act="back"]'
      )
      if (nested) nested.click()
      else if (modal.querySelector('[data-act="restart"]') || !modal.querySelector('[data-act="close"]'))
        return false // Из настроек и с неотменяемого экрана результата — системный выход.
      else modal.dispatchEvent(new Event('cancel', { cancelable: true }))
      return true
    },
  }
}
function owned(save, id) {
  return save.androidDemo?.[id] === true
}
export function syncDemo(sdk, save) {
  sdk.golden = owned(save, PRODUCT)
  sdk.effect = owned(save, EFFECT)
}
// Имитация выдачи — одна атомарная запись текущего тестового слота.
// Нет чеков, валюты магазина, сетевых запросов, резервов или переноса в другую сборку.
export function grantDemo(save, sku, persist, day = today()) {
  const reward = sku === 'daily_demo'
  if (reward ? owned(save, PRODUCT) || save.androidDemo?.reward === day : !ids.includes(sku)) return false
  const amount = reward ? 40 : catalog[sku].amount
  if ((!amount && owned(save, sku)) || !Number.isSafeInteger(save.coins + amount)) return false
  const old = save.androidDemo
  const next = { ...old }
  if (reward) next.reward = day
  else if (!amount) next[sku] = true
  save.androidDemo = next
  save.coins += amount
  if (persist(true) === 'cached') return true
  save.coins -= amount
  if (old === undefined) delete save.androidDemo
  else save.androidDemo = old
  return false
}
export function demoPanel({ sdk, save, persist, show, shop, update, action, handlers }) {
  let html =
    '<h2>Демо · без списаний</h2><p class="small">Только в этом приложении. Никаких платежей и рекламы.</p>'
  const actions = owned(save, PRODUCT) || save.androidDemo?.reward === today() ? ids : [...ids, 'daily_demo']
  for (const id of actions) {
    const reward = id === 'daily_demo'
    const name = reward ? 'Пробный бонус · 40 монет' : catalog[id].name
    if (!reward && !catalog[id].amount && owned(save, id)) {
      html += '<p class="small">' + name + ' · получено</p>'
      continue
    }
    const label = reward
      ? 'Бонус доступен раз в день, ролик не показывается.'
      : id === PRODUCT
        ? 'Восьмое место в лотке. Пробный бонус перестанет предлагаться.'
        : catalog[id].description || 'Монеты сразу добавятся в игру.'
    const key = 'demo-' + id
    html += action(key, name, 'violet')
    handlers[key] = () => {
      let pending = true
      show(
        name,
        '<p>' +
          label +
          '</p><p class="small">Тест на этом устройстве. Денег не спишем.</p>' +
          action('confirm-demo', 'Получить бесплатно') +
          action('cancel-demo', 'Отмена', 'blue'),
        {
          'cancel-demo': () => shop(),
          'confirm-demo': () => {
            if (!pending) return
            pending = false
            const granted = grantDemo(save, id, persist)
            syncDemo(sdk, save)
            update()
            shop(granted ? 'Получено · ' + name : 'Не удалось сохранить бонус')
          },
        }
      )
    }
  }
  return html
}
