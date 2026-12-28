import { describe, expect, it } from 'vitest'
import { readSettings } from './settings'

describe('settings', () => {
  it('hides done subtasks by default', () => {
    expect(readSettings(null)).toEqual({ doneSubtasks: 'hide', theme: 'system', nextDays: 'show', calendarView: 'month', vibration: 'on', addStaysOpen: 'on', swipeLists: 'on', boardColumns: 'swipe', photoCache: '200', singleKeys: 'on', developer: 'off', hiddenListTypes: [], language: 'system' })
  })

  it('keeps stored choices', () => {
    expect(readSettings('{"doneSubtasks":"show"}')).toEqual({ doneSubtasks: 'show', theme: 'system', nextDays: 'show', calendarView: 'month', vibration: 'on', addStaysOpen: 'on', swipeLists: 'on', boardColumns: 'swipe', photoCache: '200', singleKeys: 'on', developer: 'off', hiddenListTypes: [], language: 'system' })
  })

  it('remembers a chosen theme', () => {
    expect(readSettings('{"theme":"dark"}').theme).toBe('dark')
  })

  it('remembers that vibration is off', () => {
    expect(readSettings('{"vibration":"off"}').vibration).toBe('off')
  })

  it('remembers which list types are hidden, whatever else is stored there', () => {
    expect(readSettings('{"hiddenListTypes":["board",5]}').hiddenListTypes).toEqual(['board'])
    expect(readSettings('{"hiddenListTypes":"board"}').hiddenListTypes).toEqual([])
  })

  it('falls back to defaults for broken or unknown values', () => {
    expect(readSettings('{"doneSubtasks":"maybe"}')).toEqual({ doneSubtasks: 'hide', theme: 'system', nextDays: 'show', calendarView: 'month', vibration: 'on', addStaysOpen: 'on', swipeLists: 'on', boardColumns: 'swipe', photoCache: '200', singleKeys: 'on', developer: 'off', hiddenListTypes: [], language: 'system' })
    expect(readSettings('not json')).toEqual({ doneSubtasks: 'hide', theme: 'system', nextDays: 'show', calendarView: 'month', vibration: 'on', addStaysOpen: 'on', swipeLists: 'on', boardColumns: 'swipe', photoCache: '200', singleKeys: 'on', developer: 'off', hiddenListTypes: [], language: 'system' })
  })
})
