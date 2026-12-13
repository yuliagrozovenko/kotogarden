import test from 'node:test'
import assert from 'node:assert/strict'
import { LEVELS, layout, fresh, start, free, pick, assist, deal, remaining, complete, readSave } from '../src/game.js'

function solve(r,cells) {
  const copy = [...r.board]
  const order = deal(r, cells)
  assert.deepEqual(r.board, copy)
  for (const id of order) {
    assert.ok(pick(r, cells, id), 'решение упёрлось в закрытую плитку или полный лоток')
    assert.ok(r.tray.length < 7)
  }
  assert.equal(remaining(r), 0)
}
test('Все уровни и 365 ежедневных задач решаются без бонусов', () => {
  const levels = Array.from({length: LEVELS}, (_,i) => i+1)
  for (let d=1;d<=365;d++) {
    const date = new Date(Date.UTC(2027,0,d))
    levels.push(Number(date.toISOString().slice(0,10).replaceAll('-','')))
  }
  for (const level of levels) {
    const run = start(level)
    assert.equal(run.board.length % 3, 0)
    solve(run,layout(level))
  }
})
test('Закрытые, повторные и неверные ходы не меняют игру, отмена возвращает тройку', () => {
  const r = start(1), c = layout(1)
  const ids = deal(r,c)
  assert.equal(pick(r,c, c.findIndex(x=>x.above.length)), null)
  assert.equal(pick(r,c,999),null)
  pick(r,c,ids[0])
  assert.equal(pick(r,c,ids[0]),null)
  pick(r,c,ids[1])
  const tray = [...r.tray]
  assert.equal(pick(r,c,ids[2]).matched,true)
  assert.deepEqual(r.tray,[])
  assert.ok(assist(r,c,'undo'))
  assert.deepEqual(r.tray,tray)
  assert.equal(assist(r,c,'undo'),false)
})
test('Перемешивание сохраняет состав, учитывает заполненный лоток, магия снимает ровно тройку', () => {
  for (let l=1;l<=LEVELS;l++) {
    const r = start(l),c = layout(l)
    for (let i=0;i<6;i++) pick(r,c,c.findIndex((_,j)=>free(c,r.board,j)))
    const n = remaining(r), items = [...r.board].sort()
    assert.ok(assist(r,c,'shuffle'))
    assert.deepEqual([...r.board].sort(),items)
    assert.ok(assist(r,c,'magic'))
    assert.equal(remaining(r),n-1)
    assist(r,c,'shuffle')
    solve(r,c)
  }
})
test('Прогресс восстанавливается, повторная победа не даёт вторую награду', () => {
  const s = fresh()
  solve(s.run,layout(1))
  assert.equal(complete(s).coins,30)
  assert.equal(complete(s).coins,0)
  assert.deepEqual(readSave(JSON.stringify(s)), s)
  s.run = start(20261212)
  solve(s.run,layout(20261212))
  assert.equal(complete(s).coins,60)
  assert.equal(complete(s).coins,0)
  assert.deepEqual(readSave(JSON.stringify(s)), s)
  s.run.board[3] = 4
  assert.equal(readSave(s),null)
  assert.equal(readSave('{'),null)
})
