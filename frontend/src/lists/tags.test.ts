import { describe, expect, it } from 'vitest'
import type { Task } from '../tasks/task'
import { hasTags, mergeTags, tagsOf, toggleTag, translateTags, type Tag } from './tags'

const bug: Tag = { id: 'b', name: 'Bug', color: 'red' }
const prod: Tag = { id: 'p', name: 'Ready', color: 'green' }
const task = (id: string, tags?: unknown): Task => ({ id, listId: 'l', parentId: null, title: id, done: false, position: id, attrs: { tags } })

describe('tags', () => {
  it('shows known tags in the order of the list and survives broken values', () => {
    expect(tagsOf(task('a', ['p', 'gone', 'b']), [bug, prod])).toEqual([bug, prod])
    expect([tagsOf(task('a', 'b'), [bug]), tagsOf(task('a'), [bug]), tagsOf(task('a', ['b']))]).toEqual([[], [], []])
  })

  it('adds and removes a tag; none left removes the value', () => {
    expect(toggleTag(undefined, 'b')).toEqual(['b'])
    expect(toggleTag(['b', 'p'], 'b')).toEqual(['p'])
    expect(toggleTag(['p'], 'p')).toBeUndefined()
  })

  it('finds the tag with the same name in the other list and keeps the rest', () => {
    expect(translateTags(['b', 'p'], [bug, prod], [{ id: 'x', name: 'bug', color: 'blue' }])).toEqual(['x', 'p'])
    expect(translateTags(['gone'], [], [bug])).toEqual(['gone'])
  })

  it('joins tags of the same name from several lists and finds tasks that have all chosen ones', () => {
    const lists = [{ tags: [prod, bug] }, {}, { tags: [{ id: 'x', name: 'BUG', color: 'blue' as const }] }]
    expect(mergeTags(lists)).toEqual([{ ...bug, id: 'bug' }, { ...prod, id: 'ready' }])
    expect(hasTags(task('a', ['x']), lists[2].tags, ['bug'])).toBe(true)
    expect([hasTags(task('a', ['b', 'p']), lists[0].tags, ['bug', 'ready']), hasTags(task('a', ['b']), lists[0].tags, ['bug', 'ready'])]).toEqual([true, false])
    expect(hasTags(task('a', ['b']), undefined, ['bug'])).toBe(false)
  })
})
