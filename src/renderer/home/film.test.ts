import { expect, it } from 'vitest'
import { lengthSays, openedSays, sizeSays } from './film'

it('says a length as a clock does', () => expect([0.2, 5, 32.4, 725, 3723].map(lengthSays)).toEqual(['0:01', '0:05', '0:32', '12:05', '1:02:03']))

it('says when a film was opened by the calendar, not by 24 hours', () => {
  const now = new Date(2026, 0, 10, 0, 30).getTime()
  const at = (...d: [number, number, number, number]) => openedSays(new Date(...d).getTime(), now)
  expect([at(2026, 0, 10, 0), at(2026, 0, 9, 23), at(2026, 0, 7, 12), at(2026, 0, 3, 12), at(2025, 11, 31, 12)]).toEqual(['Opened today', 'Opened yesterday', 'Opened 3 days ago', 'Opened 3 Jan', 'Opened 31 Dec 2025'])
  expect(at(2026, 0, 11, 9)).toBe('Opened today') // a clock that was put back
})

it('says a size in round numbers', () => expect([10, 3.4e6, 340e6, 1.23e9].map(sizeSays)).toEqual(['less than 1 MB', '3 MB', '340 MB', '1.2 GB']))
