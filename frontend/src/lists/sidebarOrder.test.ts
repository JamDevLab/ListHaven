import { expect, it } from 'vitest'
import type { ListGroup } from '../db/db'
import { sidebarOrder, type ListEntry } from './listStore'

it('orders lists like the sidebar: without a group first, then group by group, archived ones left out', () => {
  const entry = (id: string, groupId?: string, archived = false) => ({ list: { id }, member: { groupId, archived } }) as ListEntry
  const groups = [{ id: 'g1' }, { id: 'g2' }] as ListGroup[]
  const entries = [entry('a', 'g2'), entry('b'), entry('c', 'g1'), entry('d', 'g1', true), entry('e', 'deleted group')]
  expect(sidebarOrder(entries, groups).map((e) => e.list.id)).toEqual(['b', 'e', 'c', 'a'])
})
