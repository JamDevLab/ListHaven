import type { ListType } from './listTypes'

const opts = (keys: Record<string, [string, string]>) => ({
  options: Object.keys(keys),
  optionLabels: Object.fromEntries(Object.entries(keys).map(([k, [en, de]]) => [k, { en, de }])),
})

export const todo: ListType = {
  id: 'todo',
  name: { en: 'Task list', de: 'Aufgabenliste' },
  labels: { task: { en: 'Task', de: 'Aufgabe' }, newTask: { en: 'Add task', de: 'Aufgabe hinzufügen' } },
  fields: [],
}

export const shopping: ListType = {
  id: 'shopping',
  name: { en: 'Shopping list', de: 'Einkaufsliste' },
  labels: { task: { en: 'Item', de: 'Artikel' }, newTask: { en: 'Add item', de: 'Artikel hinzufügen' } },
  fields: [
    { key: 'quantity', kind: 'number', label: { en: 'Quantity', de: 'Menge' }, quickAdd: true },
    {
      key: 'unit',
      kind: 'choice',
      label: { en: 'Unit', de: 'Einheit' },
      options: ['pcs', 'g', 'kg', 'ml', 'l', 'pack', 'can', 'bottle'],
      optionLabels: {
        l: { en: 'L', de: 'L' }, // a small l looks like a 1
        pcs: { en: 'pcs', de: 'Stk.' },
        pack: { en: 'pack', de: 'Pkg.' },
        can: { en: 'can', de: 'Dose' },
        bottle: { en: 'bottle', de: 'Flasche' },
      },
      quickAdd: true,
    },
    {
      key: 'category',
      kind: 'choice',
      label: { en: 'Category', de: 'Kategorie' },
      // The stored values are the German names; existing lists use them, so they stay as keys.
      ...opts({
        'Obst & Gemüse': ['Fruit & vegetables', 'Obst & Gemüse'],
        'Brot & Backwaren': ['Bread & bakery', 'Brot & Backwaren'],
        'Milch & Käse': ['Milk & cheese', 'Milch & Käse'],
        'Fleisch & Fisch': ['Meat & fish', 'Fleisch & Fisch'],
        Vorrat: ['Pantry', 'Vorrat'],
        Tiefkühl: ['Frozen', 'Tiefkühl'],
        Getränke: ['Drinks', 'Getränke'],
        'Haushalt & Drogerie': ['Household & toiletries', 'Haushalt & Drogerie'],
      }),
      quickAdd: true,
    },
  ],
  groupBy: 'category',
  icons: true,
  suggestions: true,
}

export const checklist: ListType = {
  id: 'checklist',
  name: { en: 'Checklist', de: 'Checkliste' },
  labels: { task: { en: 'Item', de: 'Punkt' }, newTask: { en: 'Add item', de: 'Punkt hinzufügen' } },
  fields: [],
  doneInPlace: true,
  reset: 'manual',
}

export const packing: ListType = {
  id: 'packing',
  name: { en: 'Packing list', de: 'Packliste' },
  labels: { task: { en: 'Item', de: 'Sache' }, newTask: { en: 'Add item', de: 'Sache hinzufügen' } },
  fields: [
    { key: 'quantity', kind: 'number', label: { en: 'Quantity', de: 'Menge' }, quickAdd: true },
    {
      key: 'category',
      kind: 'choice',
      label: { en: 'Category', de: 'Kategorie' },
      ...opts({
        clothes: ['Clothes', 'Kleidung'],
        toiletries: ['Toiletries', 'Bad'],
        documents: ['Documents', 'Dokumente'],
        electronics: ['Electronics', 'Technik'],
        medicine: ['Medicine', 'Medizin'],
        other: ['Other', 'Sonstiges'],
      }),
    },
  ],
  groupBy: 'category',
  reset: 'manual',
}

export const routine: ListType = {
  id: 'routine',
  name: { en: 'Routine', de: 'Routine' },
  labels: { task: { en: 'Step', de: 'Schritt' }, newTask: { en: 'Add step', de: 'Schritt hinzufügen' } },
  fields: [],
  doneInPlace: true,
  reset: 'daily',
}

export const media: ListType = {
  id: 'media',
  name: { en: 'Reading / watch list', de: 'Lese- & Watchliste' },
  labels: { task: { en: 'Title', de: 'Titel' }, newTask: { en: 'Add title', de: 'Titel hinzufügen' } },
  fields: [
    {
      key: 'kind',
      kind: 'choice',
      label: { en: 'Kind', de: 'Art' },
      ...opts({ book: ['Book', 'Buch'], film: ['Film', 'Film'], series: ['Series', 'Serie'], podcast: ['Podcast', 'Podcast'], game: ['Game', 'Spiel'] }),
      quickAdd: true,
    },
    { key: 'link', kind: 'link', label: { en: 'Link', de: 'Link' } },
    {
      key: 'rating',
      kind: 'choice',
      label: { en: 'Rating', de: 'Bewertung' },
      ...opts({ '1': ['★', '★'], '2': ['★★', '★★'], '3': ['★★★', '★★★'], '4': ['★★★★', '★★★★'], '5': ['★★★★★', '★★★★★'] }),
    },
    { key: 'status', kind: 'choice', label: { en: 'Status', de: 'Status' }, ...opts({ planned: ['Planned', 'Geplant'], started: ['Started', 'Angefangen'] }) },
  ],
  groupBy: 'kind',
  doneLabel: { en: 'Seen / read ({n})', de: 'Gesehen / gelesen ({n})' },
}

export const collection: ListType = {
  id: 'collection',
  name: { en: 'Collection', de: 'Sammlung' },
  labels: { task: { en: 'Entry', de: 'Eintrag' }, newTask: { en: 'Add entry', de: 'Eintrag hinzufügen' } },
  fields: [],
  photoTiles: true,
}

export const board: ListType = {
  id: 'board',
  name: { en: 'Board', de: 'Board' },
  labels: todo.labels,
  fields: [{ key: 'stage', kind: 'choice', label: { en: 'Column', de: 'Spalte' }, ...opts({ open: ['To do', 'Offen'], doing: ['In progress', 'In Arbeit'] }) }],
  groupBy: 'stage',
  board: true,
  doneLabel: { en: 'Done', de: 'Erledigt' },
}

export const builtinListTypes: ListType[] = [todo, shopping, checklist, routine, packing, media, collection, board]
