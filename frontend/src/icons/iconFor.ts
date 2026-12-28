// Picks an icon and a category for an item from the words in its name.
// The words are in words/<language>.json.

export const FALLBACK_ICON = 'basket'

const FRESH = 'Obst & Gemüse'
const BAKERY = 'Brot & Backwaren'
const DAIRY = 'Milch & Käse'
const MEAT = 'Fleisch & Fisch'
const PANTRY = 'Vorrat'
const FROZEN = 'Tiefkühl'
const DRINKS = 'Getränke'
const HOME = 'Haushalt & Drogerie'

/** Which category (a stored value of the shopping list type) the items of an icon belong to. */
const ICONS_OF: Record<string, string> = {
  [FRESH]:
    'apple banana strawberry blueberry raspberry cherry plum peach pear mango pineapple kiwi coconut grape lemon lime orange watermelon honeydew avocado tomato potato sweet-potato onion leek garlic cucumber zucchini eggplant pumpkin broccoli cauliflower asparagus kale leafy-green carrot radish beetroot lettuce salad spinach bell-pepper chili mushroom ginger herbs basil parsley cilantro mint rosemary thyme seedling',
  [BAKERY]: 'bread toast baguette bagel flatbread pretzel croissant croissant-sweet cake chocolate-cake banana-bread cheesecake cupcake brownie pie donut burger tortilla',
  [DAIRY]: 'milk cream yogurt custard butter cheese egg',
  [MEAT]: 'beef pork ham bacon lamb chicken chicken-wing turkey meatball sausage fish salmon tuna shrimp crab oyster squid',
  [PANTRY]:
    'tofu rice pasta noodles dumpling lasagna curry quinoa soup stew can peas bean corn lentil chickpea flour sugar salt spice oregano olive-oil vinegar olive jam spread pesto pickles jar ketchup mustard mayonnaise sauce honey maple-syrup oats walnut chestnut almond peanut chocolate candy lollipop cookie waffle chips popcorn',
  [FROZEN]: 'snowflake pizza fries ice-cream',
  [DRINKS]: 'coffee tea water juice soda smoothie beer wine glass-champagne cocktail spirits',
  [HOME]:
    'wash-machine spray soap sponge broom trash toilet-paper tissues lotion dental razor perfume diaper baby-bottle pill bandage battery-2 light-bulb candle flower plant dog cat',
}
export const CATEGORY = new Map(Object.entries(ICONS_OF).flatMap(([category, icons]) => icons.split(' ').map((icon) => [icon, category] as const)))

/** Words of one language: icon → words. `last`: words that say what the thing is although they stand at the end. */
interface WordPack {
  words: Record<string, string>
  last?: string
}
// One file per language, all of them used at once: a German list may well say "Peanut butter".
const PACKS = Object.values(import.meta.glob<WordPack>('./words/*.json', { eager: true, import: 'default' }))

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/ß/g, 'ss')

const WORDS = PACKS.flatMap((pack) => Object.entries(pack.words).flatMap(([icon, words]) => words.split(', ').map((word) => ({ word: normalize(word), icon }))))
const PHRASES = WORDS.filter((w) => w.word.includes(' '))
const SINGLE = WORDS.filter((w) => !w.word.includes(' '))
/** English names end with what the thing is ("tomato soup"), German ones start with it ("Joghurt Erdbeere"). */
const LAST = new Set(PACKS.flatMap((pack) => pack.last?.split(' ') ?? []))

/** The word a compound ends with says what it is: "Milchschokolade" is chocolate, "Schokoladenmilch" is milk. */
function matchWord(text: string): string | undefined {
  let best: { end: number; length: number; icon: string } | undefined
  for (const { word, icon } of SINGLE) {
    const at = text.lastIndexOf(word)
    if (at < 0) continue
    const end = at + word.length
    // Short words are often part of others: "Eis" in "Speisestärke", "tea" in "steak".
    if (word.length <= 2 ? text !== word : word.length <= 4 && at > 0 && end < text.length) continue
    if (!best || end > best.end || (end === best.end && word.length > best.length)) best = { end, length: word.length, icon }
  }
  return best?.icon
}

const matched = new Map<string, string | undefined>()
/** Remembered: a list asks for the category of every item each time it is drawn. */
function match(title: string): string | undefined {
  if (!matched.has(title)) matched.set(title, findMatch(title))
  return matched.get(title)
}

function findMatch(title: string): string | undefined {
  const words = normalize(title).split(/[^a-z]+/).filter(Boolean)
  const text = ` ${words.join(' ')}`
  const phrase = PHRASES.find((p) => text.includes(` ${p.word}`))
  if (phrase) return phrase.icon
  if (LAST.has(words.at(-1) ?? '')) words.unshift(words.at(-1)!)
  for (const word of words) {
    const icon = matchWord(word)
    if (icon) return icon
  }
  return undefined
}

export const iconFor = (title: string): string => match(title) ?? FALLBACK_ICON

/** The one of a list's categories (`options`) an item most likely belongs to. Frozen peas are frozen first, and vegetables on a list without that. */
export const categoryFor = (title: string, options: readonly string[]): string | undefined =>
  [/\b(tk|tiefkühl|frozen)\b|\btiefkühl/i.test(title) ? FROZEN : undefined, CATEGORY.get(match(title) ?? '')].find((c) => c && options.includes(c))

/** Names of the icons whose own name or words contain the query. */
export function findIcons(names: string[], query: string): string[] {
  const q = normalize(query.trim())
  const byWord = new Set(WORDS.filter((w) => w.word.includes(q)).map((w) => w.icon))
  return names.filter((n) => n.includes(q) || byWord.has(n))
}

export const ICON_NAMES = [...new Set(WORDS.map((w) => w.icon))]
