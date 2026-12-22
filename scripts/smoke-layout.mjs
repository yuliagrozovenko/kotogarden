import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launchBrowser } from './browser.mjs'
import { fresh, start, LEVELS, gardens } from '../src/game.js'

const browser = await launchBrowser()
const errors = []
const sizes = process.argv.slice(2)
const extended = sizes.length > 0
const profile = {
  ...fresh(),
  stars: Array(LEVELS - 1).fill(3),
  run: start(LEVELS),
  coins: 55555,
  boosters: { undo: 285, shuffle: 32, magic: 1234 },
}
try {
  const page = await browser.newPage({ hasTouch: true, reducedMotion: 'reduce' })
  page.on('pageerror', (err) => errors.push(err.message))
  await page.addInitScript((seed) => {
    localStorage.setItem('kotogarden_v2:browser', JSON.stringify(seed))
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === 'webgl2' ? null : get.call(this, type, ...args)
    }
  }, profile)
  await page.goto(pathToFileURL(resolve('release/Kotogarden.html')).href)
  await page.waitForSelector('#game')
  await page.tap('.welcome-play')
  await page.evaluate(() => document.fonts.ready)
  for (const size of extended ? sizes : ['280x500', '320x568', '480x320', '568x320', '412x915']) {
    const sweep = extended || size === '412x915'
    const [width, height] = size.split('x').map(Number)
    await page.setViewportSize({ width, height })
    await page.tap('#shop')
    const issues = await page.evaluate(() => {
      const dialog = document.querySelector('dialog')
      const issues = []
      const edge = dialog.getBoundingClientRect().right - 6
      if (dialog.scrollWidth > dialog.clientWidth + 1) issues.push('horizontal scroll')
      for (const row of dialog.querySelectorAll('.shoprow')) {
        const label = row.querySelector('div')
        const price = row.querySelector('button').getBoundingClientRect()
        const badge = row.querySelector('.tilebtn')
        const style = getComputedStyle(badge, '::after')
        const canvas = document.createElement('canvas').getContext('2d')
        canvas.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily
        const n = badge.dataset.count
        const available =
          parseFloat(style.width) - 2 * (parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth))
        if (canvas.measureText(n).width > available + 1) issues.push('badge ' + n)
        if (
          badge.getBoundingClientRect().right - parseFloat(style.right) >
          label.getBoundingClientRect().left + 1
        )
          issues.push('badge over text')
        const range = document.createRange()
        range.selectNodeContents(label.firstChild)
        if (
          range.getClientRects().length > 1 ||
          range.getBoundingClientRect().right > price.left ||
          price.right > edge
        )
          issues.push(label.firstChild.textContent)
      }
      return issues
    })
    assert.deepEqual(issues, [], size + ': ' + issues.join(', '))
    assert.equal(await page.getAttribute('.shoprow .tilebtn', 'data-count'), '285')
    assert.equal(await page.getAttribute('#magic', 'aria-label'), 'Собрать три · 1234')
    assert.equal(await page.getAttribute('#magic .tilebtn', 'data-count'), '999+')
    await page.tap('.close')
    // Одно нажатие с поля не должно сразу отменить только что открытый dialog.
    const settings = page.locator('dialog[open] [data-act="resume"]')
    for (let i = 0; i < 3; i++) {
      await page.keyboard.down('Escape')
      assert.ok(await settings.isVisible(), size + ': настройки закрылись, Escape №' + (i + 1))
      assert.equal(await page.textContent('#modal-title'), 'Котосад')
    }
    await page.keyboard.up('Escape')
    await page.keyboard.press('Escape')
    await page.locator('dialog[open]').waitFor({ state: 'hidden' })
    await page.tap('#heading')
    const title = await page.locator('#modal-title').boundingBox()
    const close = await page.locator('.close').boundingBox()
    assert.ok(title.x + title.width <= close.x, 'Крестик перекрывает заголовок: ' + size)
    await page.tap('.close')
    if (sweep) {
      await page.tap('#map')
      // Не меняем партию: обходим карточки через предпросмотр и возврат к карте.
      const count = await page.evaluate(
        ({ levels, chapters }) => {
          const modal = document.querySelector('dialog')
          const press = (name) => modal.querySelector('[data-act="' + name + '"]:enabled').click()
          const check = (label) => {
            if (modal.scrollWidth > modal.clientWidth + 1) throw Error('Горизонтальная прокрутка: ' + label)
            for (const row of modal.querySelectorAll('.level-goal')) {
              const text = row.querySelector('div')
              const badge = row.querySelector('.goal-value')
              if (
                text.scrollWidth > text.clientWidth + 1 ||
                (badge && text.getBoundingClientRect().right > badge.getBoundingClientRect().left)
              )
                throw Error('Текст цели: ' + label + ' ' + text.textContent)
            }
          }
          let count = 0
          press('area-0')
          for (let i = 0; i < chapters; i++) {
            check('глава ' + (i + 1))
            const cards = [...modal.querySelectorAll('.level:enabled')]
            const grid = modal.querySelector('.lvls').getBoundingClientRect()
            for (const card of cards) {
              const tile = card.getBoundingClientRect()
              const stars = card.querySelector(':scope > span')?.getBoundingClientRect()
              if (tile.left < grid.left - 1 || tile.right > grid.right + 1)
                throw Error('Карточка выходит из сетки: ' + card.dataset.act)
              if (stars && (stars.left < tile.left - 1 || stars.right > tile.right + 1))
                throw Error('Звёзды выходят из карточки: ' + card.dataset.act)
            }
            const ids = cards.map((b) => Number(b.dataset.act))
            for (const id of ids) {
              if (id !== count + 1) throw Error('Порядок карт ' + id)
              press(id)
              if (!modal.querySelector('.goal-context')?.textContent.startsWith('Уровень ' + id + ' · '))
                throw Error('Цели ' + id)
              check(id)
              press('map')
              count++
            }
            if (count < levels) press('next')
          }
          return count
        },
        { levels: LEVELS, chapters: gardens.length }
      )
      assert.equal(count, LEVELS)
      await page.tap('.close')
    }
    console.log(size, 'shop, badges, Escape and goals OK', sweep ? LEVELS + ' previews' : '')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
