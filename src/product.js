export const GAME = 'kotogarden'
export const PRODUCT = 'golden_tray'
export const EFFECT = 'firefly_garden'
export const BALANCE = 'coins'
export const UNIT = 'монет'
// amount — размер пополнения; ноль обозначает постоянное право, а не бесплатный товар.
export const catalog = Object.freeze({
  [PRODUCT]: {
    name: 'Золотой лоток',
    description: 'Восьмое место и отключение предложения рекламы',
    amount: 0,
  },
  [EFFECT]: { name: 'Светлячки', description: 'Вечерний сад, сияющие светлячки и янтарный лоток', amount: 0 },
  kotogarden_100: { name: '100 монет', amount: 100 },
  kotogarden_500: { name: '500 монет', amount: 500 },
})
export const ids = Object.keys(catalog)
