import { expect, test } from 'vitest'
import { clipChange, clipState, flipped, turnedBy } from './clip-values'
import { boxFor, FITS, MOVES } from './place'

const [film, wide] = [{ w: 1080, h: 1920 }, { w: 1920, h: 1080 }]
const start = { ...boxFor('blur', wide, film), turn: 0, flip: '' as const }

test('each fit with each move is known again from the values it gave', () => {
  for (const fit of FITS)
    for (const move of [null, ...MOVES]) {
      const values = { ...start, ...clipChange(start, true, { fit, move }, wide, film) }
      expect(clipState(values, fit === 'blur', wide, film), `${fit} ${move}`).toMatchObject({ fit, move })
    }
})
test('a quarter turn keeps the fit; a place of the user\'s own stays', () => {
  const turned = { ...start, ...clipChange(start, true, { turn: 90 }, wide, film) }
  expect(clipState(turned, true, wide, film)).toMatchObject({ fit: 'fill', turn: 90 }) // on its side it has the shape of the film
  const own = { ...start, x: 40, y: 50 }
  expect(clipChange(own, true, { turn: 90 }, wide, film)).toEqual({ turn: 90 })
  expect(clipState(own, true, wide, film)).toEqual({ move: null, turn: 0, flip: '' })
})
test('turns go round, and mirrors go on and off', () => {
  expect([turnedBy(270, 90), turnedBy(0, -90), turnedBy(12, 90)]).toEqual([0, 270, 90])
  expect([flipped('', 'x'), flipped('x', 'y'), flipped('xy', 'x')]).toEqual(['x', 'xy', 'y'])
})
