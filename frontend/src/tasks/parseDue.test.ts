import { describe, expect, it } from 'vitest'
import { parseDue } from './parseDue'

const now = new Date(2026, 11, 23, 14, 30) // a Wednesday
const read = (text: string) => {
  const p = parseDue(text, now)
  return p && [p.title, p.date, p.time]
}

describe('dates and times in a title', () => {
  it.each([
    ['Zahnarzt morgen 16 Uhr', 'Zahnarzt', '2026-12-24', '16:00'],
    ['morgen um 16:30 Uhr Zahnarzt', 'Zahnarzt', '2026-12-24', '16:30'],
    ['Zahnarzt morgen um 9', 'Zahnarzt', '2026-12-24', '09:00'],
    ['Übermorgen Müll rausbringen', 'Müll rausbringen', '2026-12-25', undefined],
    ['Oma anrufen heute Abend', 'Oma anrufen', '2026-12-23', '19:00'],
    ['Bericht am Freitag abgeben', 'Bericht abgeben', '2026-12-25', undefined],
    ['Bericht Mittwoch', 'Bericht', '2026-12-30', undefined],
    ['Sport Montagabend', 'Sport', '2026-12-28', '19:00'],
    ['Steuer in 3 Tagen', 'Steuer', '2026-12-26', undefined],
    ['Steuer in 2 Wochen', 'Steuer', '2027-01-06', undefined],
    ['Ofen aus in 20 Minuten', 'Ofen aus', '2026-12-23', '14:50'],
    ['Auto zum TÜV am 5.1.', 'Auto zum TÜV', '2027-01-05', undefined],
    ['Auto zum TÜV 05.01.2028 8.15 Uhr', 'Auto zum TÜV', '2028-01-05', '08:15'],
    ['Geschenk 24. Dezember', 'Geschenk', '2026-12-24', undefined],
    ['Tisch reservieren 18 Uhr', 'Tisch reservieren', '2026-12-23', '18:00'],
    ['Tisch reservieren 9:15', 'Tisch reservieren', '2026-12-24', '09:15'],
    ['Call mum tomorrow at 4pm', 'Call mum', '2026-12-24', '16:00'],
    ['Report next Friday', 'Report', '2026-12-25', undefined],
    ['Pay rent on Jan 2nd', 'Pay rent', '2027-01-02', undefined],
  ])('%s', (text, title, date, time) => expect(read(text)).toEqual([title, date, time]))

  it.each([
    'Morgenlauf planen',
    'Guten Morgen Karte kaufen',
    'jeden Freitag Müll',
    'Version 1.5 testen',
    'um 3 Ecken denken',
    'Regal 80 x 30',
    'Rechnung 30.2. suchen',
    'Treffen 25:00',
    'morgen 16 Uhr',
    'Milch',
    '',
  ])('leaves "%s" alone', (text) => expect(read(text)).toBeNull())
})
