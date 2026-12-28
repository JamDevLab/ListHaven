import { expect, it } from 'vitest'
import { shopping } from '../listtypes/builtin'
import { CATEGORY, categoryFor, findIcons, ICON_NAMES, iconFor } from './iconFor'
import { FOOD_ICONS, RENAMED } from './food'
import { ICON_GROUPS, iconNamed, ICONS, itemIcon } from './icons'

it.each([
  ['Hafermilch', 'milk'],
  ['Oat milk', 'milk'],
  ['ÄPFEL', 'apple'],
  ['Skyr', 'yogurt'],
  ['Joghurt Erdbeere', 'yogurt'],
  ['strawberry yogurt', 'yogurt'],
  // The end of a German compound says what it is.
  ['Milchschokolade', 'chocolate'],
  ['Kartoffelchips', 'chips'],
  ['Kartoffeln', 'potato'],
  ['Apfelsaft', 'juice'],
  ['Tomato soup', 'soup'],
  // Short words inside others.
  ['Speisestärke', 'flour'],
  ['Preiselbeeren', 'blueberry'],
  ['Steak', 'beef'],
  ['Reis', 'rice'],
  ['Eis', 'ice-cream'],
  ['Ei', 'egg'],
  ['Rucola', 'lettuce'],
  ['Schweinefilet', 'pork'],
  ['Zahnpasta', 'dental'],
  ['Shampoo', 'soap'],
  ['Öl', 'olive-oil'],
  ['Alufolie', 'tissues'],
  ['Himbeeren', 'raspberry'],
  ['Erdbeeren', 'strawberry'],
  ['Brombeeren', 'blueberry'],
  ['Muscheln', 'oyster'],
  ['Apfelmus', 'jar'],
  ['Tortellini', 'dumpling'],
  ['Kaffeebohnen', 'coffee'],
  ['Zuckerschoten', 'peas'],
  ['Vanillezucker', 'spice'],
  ['Paprika', 'bell-pepper'],
  ['Erdäpfel', 'potato'],
  ['Pastinaken', 'radish'],
  ['Rösti', 'fries'],
  ['Hefezopf', 'bread'],
  ['Paprikapulver', 'spice'],
  ['Tomatenmark', 'can'],
  ['Passierte Tomaten', 'can'],
  ['Honigmelone', 'honeydew'],
  ['Süßkartoffeln', 'sweet-potato'],
  ['Peanut butter', 'spread'],
  ['Eistee', 'soda'],
  ['Kartoffelsalat', 'salad'],
  ['Olivenöl', 'olive-oil'],
  ['Oliven', 'olive'],
  ['Hühnerbrühe', 'soup'],
  ['Erdnussbutter', 'spread'],
  ['Birnen', 'pear'],
  ['Ananas', 'pineapple'],
  ['Pineapple', 'pineapple'],
  ['Kokosmilch', 'can'],
  ['Erbsen', 'peas'],
  ['Xyz', 'basket'],
  ['', 'basket'],
])('%s → %s', (title, icon) => expect(iconFor(title)).toBe(icon))

const ALL = shopping.fields.find((f) => f.key === 'category')!.options!
it('guesses the category too, or none', () => {
  expect(categoryFor('TK-Himbeeren', ['Obst & Gemüse'])).toBe('Obst & Gemüse')
  expect(categoryFor('Skyr', ALL)).toBe('Milch & Käse')
  expect(categoryFor('Pizza', ALL)).toBe('Tiefkühl')
  expect(categoryFor('TK-Himbeeren', ALL)).toBe('Tiefkühl')
  expect(categoryFor('Sushi', ALL)).toBeUndefined()
  expect(categoryFor('Xyz', ALL)).toBeUndefined()
})

it('only uses icons and categories that exist', () => {
  expect(ICON_NAMES.filter((n) => !ICONS[n])).toEqual([])
  const known = shopping.fields.find((f) => f.key === 'category')!.options!
  for (const title of ['Apfel', 'Brot', 'Milch', 'Fisch', 'Reis', 'Bier', 'Seife']) expect(known).toContain(categoryFor(title, ALL))
})

it('has a coloured icon for everything with a category', () => {
  expect([...CATEGORY.keys()].filter((n) => !FOOD_ICONS[n])).toEqual([])
})

it('shows every icon once in the dialog', () => {
  expect(ICON_GROUPS.flatMap((g) => g.names).sort()).toEqual(Object.keys(ICONS).sort())
})

it('finds icons in the picker by German and English words', () => {
  expect(findIcons(Object.keys(ICONS), 'Müsli')).toEqual(['oats'])
  expect(findIcons(Object.keys(ICONS), 'yog')).toEqual(['yogurt'])
  expect(findIcons(Object.keys(ICONS), ' ')).toHaveLength(Object.keys(ICONS).length)
})

it('still shows icons stored under an old name', () => {
  expect(Object.entries(RENAMED).filter(([old, now]) => ICONS[old] || !ICONS[now])).toEqual([])
  expect(iconNamed('meat')).toBe(ICONS.beef)
  expect(itemIcon({ title: 'Milch', icon: 'from-a-newer-version' })).toBe(ICONS.milk)
})
