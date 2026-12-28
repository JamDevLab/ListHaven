import type { List } from '../db/db'
import { iconNamed, ICONS } from '../icons/icons'

const names: Record<string, string> = { todo: 'list-check', shopping: 'shopping-cart', checklist: 'clipboard-check', packing: 'luggage', routine: 'repeat', media: 'books', collection: 'camera', board: 'layout-kanban' }

/** Icon name of a list type; unknown (e.g. synced custom) types get the todo icon. */
export const typeIconName = (listType: string) => names[listType] ?? names.todo
export const typeIcon = (listType: string) => ICONS[typeIconName(listType)]

/** The icon chosen for the list, else that of its type; also when a newer app version chose one this one does not have. */
export const listIcon = (list: Pick<List, 'listType' | 'icon'>) => iconNamed(list.icon) ?? typeIcon(list.listType)
