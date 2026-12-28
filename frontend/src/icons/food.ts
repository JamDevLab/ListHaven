// What a shopping list needs, in colour: all icons of Iconito Food (MIT, public/iconito-license.txt). What it lacks comes from
// Microsoft's Fluent Emoji Flat (fluent.json; MIT, public/fluent-emoji-license.txt). What both lack is in drawn.json: drawn
// for ListHaven, or one of theirs in other colours.
import set from '@iconify-json/iconito/icons.json'
import type { Component } from 'svelte'
import drawn from './drawn.json'
import FoodIcon from './FoodIcon.svelte'
import fluent from './fluent.json'
import type { IconProps } from './ui'

const icon =
  (body: string, grid: number): Component<IconProps> =>
  (internals, props) =>
    FoodIcon(internals, { ...props, body, grid })

export const FOOD_ICONS: Record<string, Component<IconProps>> = Object.fromEntries([
  ...Object.entries(set.icons).map(([name, { body }]) => [name, icon(body, set.height)]),
  ...Object.entries({ ...fluent, ...drawn }).map(([name, body]) => [name, icon(body, 32)]),
])

/** Icons that had another name; items and lists still store it → the one that shows the same. */
export const RENAMED: Record<string, string> = {
  'lemon-2': 'orange',
  melon: 'watermelon',
  pepper: 'bell-pepper',
  meat: 'beef',
  'bowl-chopsticks': 'rice-bowl',
  'bowl-spoon': 'oats',
  nut: 'walnut',
  'glass-full': 'wine',
  'glass-cocktail': 'cocktail',
  oil: 'olive-oil',
  leaf: 'herbs',
  tube: 'lotion',
}
