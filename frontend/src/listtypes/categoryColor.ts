import { TAG_COLORS, type TagColor } from '../lists/tags'

const KNOWN: Record<string, TagColor> = {
  'Obst & Gemüse': 'green',
  'Brot & Backwaren': 'orange',
  'Milch & Käse': 'blue',
  'Fleisch & Fisch': 'red',
  Vorrat: 'yellow',
  Tiefkühl: 'blue',
  Getränke: 'teal',
  'Haushalt & Drogerie': 'purple',
}

/** The colour of a category in the tile view; an own category always gets the same one from its id. */
export function categoryColor(id: unknown): TagColor {
  if (typeof id !== 'string' || !id) return 'grey'
  return KNOWN[id] ?? TAG_COLORS[[...id].reduce((sum, ch) => sum + ch.codePointAt(0)!, 0) % (TAG_COLORS.length - 1)]
}
