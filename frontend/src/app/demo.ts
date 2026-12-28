// Dev only: `npm run dev` + `?demo` fills a fresh database with sample tasks for screenshots.
import { language } from '../i18n/i18n'
import { addTag } from '../lists/tags'
import { shrink } from '../photos/photo'
import { db, lists, photos, tasks } from './app.svelte'

const L = (en: string, de: string) => (language === 'de' ? de : en)
const day = (ahead: number) => new Date(Date.now() + ahead * 86_400_000).toLocaleDateString('sv') // YYYY-MM-DD, local

/** A drawn landscape: sun, sky and three rows of hills. */
async function landscape(hue: number, hills: number, seed: number): Promise<Blob> {
  const canvas = Object.assign(document.createElement('canvas'), { width: 900, height: 900 })
  const c = canvas.getContext('2d')!
  const sky = c.createLinearGradient(0, 0, 0, 700)
  sky.addColorStop(0, `hsl(${hue} 65% 62%)`)
  sky.addColorStop(1, `hsl(${hue + 40} 85% 86%)`)
  c.fillStyle = sky
  c.fillRect(0, 0, 900, 900)
  c.fillStyle = `hsl(${hue + 45} 95% 94%)`
  c.beginPath()
  c.arc(200 + ((seed * 190) % 520), 270, 70, 0, 7)
  c.fill()
  for (let row = 0; row < 3; row++) {
    c.fillStyle = `hsl(${hills + row * 8} 34% ${52 - row * 14}%)`
    c.beginPath()
    c.moveTo(0, 900)
    for (let x = 0; x <= 900; x += 10) c.lineTo(x, 470 + row * 130 + Math.sin(x / (150 - row * 25) + seed * 2 + row) * (75 - row * 18))
    c.lineTo(900, 900)
    c.fill()
  }
  return new Promise((done) => canvas.toBlob((blob) => done(blob!), 'image/jpeg'))
}

export async function fillDemo(): Promise<void> {
  if ((await db.lists.count()) > 0) return
  const work = await lists.create({ name: L('Tasks', 'Aufgaben'), listType: 'todo' })
  const shop = await lists.create({ name: L('Groceries', 'Einkauf'), listType: 'shopping' })
  const home = await lists.create({ name: L('Home', 'Wohnung'), listType: 'todo' })
  await lists.setPinned(shop.id, true)
  await lists.setPinned(work.id, true)
  await lists.changeTags(work.id, (tags) => addTag(addTag(tags, L('Family', 'Familie')), L('Phone calls', 'Anrufe')))
  const [family, calls] = (await db.lists.get(work.id))!.tags!
  const add = (listId: string, title: string, extra = {}) => tasks.add(listId, { title, ...extra }, { at: 'bottom' })

  const tax = await add(work.id, L('File tax return', 'Steuererklärung abgeben'), { dueDate: day(4), note: L('Receipts from the “2025” folder', 'Belege aus dem Ordner „2025“') })
  await tasks.add(work.id, { title: L('Find donation receipts', 'Spendenquittungen suchen'), parentId: tax.id }, { at: 'bottom' })
  await tasks.add(work.id, { title: L('Check the online login', 'Elster-Zugang prüfen'), parentId: tax.id }, { at: 'bottom' })
  await add(work.id, L('Call the dentist', 'Zahnarzt anrufen'), { dueDate: day(0), dueTime: '18:00', attrs: { tags: [calls.id] } })
  const gift = await add(work.id, L('Present for Mia', 'Geschenk für Mia'), { dueDate: day(6), attrs: { tags: [family.id] } })
  await tasks.setStar(gift.id, true)
  await add(work.id, L('Bike service', 'Fahrrad zur Inspektion'), { dueDate: day(9) })
  await add(work.id, L('Book the holiday flat', 'Ferienwohnung buchen'), { attrs: { tags: [family.id] } })
  const done = await add(work.id, L('Fit winter tyres', 'Winterreifen montieren'))
  await tasks.setDone(done.id, true)

  const item = (title: string, category: string, quantity?: number, unit?: string) =>
    add(shop.id, title, { attrs: { category, ...(quantity && { quantity }), ...(unit && { unit }) } })
  await item(L('Oat milk', 'Hafermilch'), 'Milch & Käse', 2, 'l')
  await item('Gouda', 'Milch & Käse', 200, 'g')
  await item(L('Apples', 'Äpfel'), 'Obst & Gemüse', 6, 'pcs')
  await item(L('Carrots', 'Karotten'), 'Obst & Gemüse', 1, 'kg')
  await item(L('Wholegrain bread', 'Vollkornbrot'), 'Brot & Backwaren')
  await item(L('Dish soap', 'Spülmittel'), 'Haushalt & Drogerie')
  await item(L('Coffee', 'Kaffee'), 'Vorrat', 500, 'g')
  const bought = await item(L('Eggs', 'Eier'), 'Milch & Käse', 10, 'pcs')
  await tasks.setDone(bought.id, true)

  await add(home.id, L('Bleed the radiators', 'Heizung entlüften'), { dueDate: day(1) })
  await add(home.id, L('Replace the hallway lamp', 'Lampe im Flur tauschen'), { dueDate: day(6) })

  /** One list of another type; a row is [title, attributes, done]. */
  const fill = async (name: string, listType: string, rows: [string, Record<string, unknown>?, boolean?][]) => {
    const { id } = await lists.create({ name, listType })
    for (const [title, attrs, isDone] of rows) {
      const task = await add(id, title, attrs && { attrs })
      if (isDone) await tasks.setDone(task.id, true)
    }
  }
  await fill(L('Garden shed', 'Gartenhaus'), 'board', [
    [L('Choose the paint', 'Farbe aussuchen'), { stage: 'open' }],
    [L('Order roofing felt', 'Dachpappe bestellen'), { stage: 'open' }],
    [L('Put up shelves', 'Regale aufbauen'), { stage: 'open' }],
    [L('Lay the floor', 'Boden verlegen'), { stage: 'doing' }],
    [L('Fit the window', 'Fenster einsetzen'), { stage: 'doing' }],
    [L('Pour the foundation', 'Fundament gießen'), {}, true],
    [L('Get the building permit', 'Genehmigung einholen'), {}, true],
  ])
  await fill(L('Morning routine', 'Morgenroutine'), 'routine', [
    [L('Drink a glass of water', 'Ein Glas Wasser trinken'), {}, true],
    [L('Stretch for 10 minutes', '10 Minuten dehnen'), {}, true],
    [L('Water the plants', 'Blumen gießen')],
    [L('Pack lunch', 'Brotdose packen')],
    [L('Take vitamins', 'Vitamine nehmen')],
  ])
  await fill(L('Weekend trip', 'Wochenendtrip'), 'packing', [
    [L('T-shirts', 'T-Shirts'), { category: 'clothes', quantity: 3 }],
    [L('Rain jacket', 'Regenjacke'), { category: 'clothes' }],
    [L('Toothbrush', 'Zahnbürste'), { category: 'toiletries' }],
    [L('Sunscreen', 'Sonnencreme'), { category: 'toiletries' }],
    [L('Train tickets', 'Zugtickets'), { category: 'documents' }],
    [L('Charger', 'Ladegerät'), { category: 'electronics' }],
    [L('Headphones', 'Kopfhörer'), { category: 'electronics' }],
    [L('Plasters', 'Pflaster'), { category: 'medicine' }, true],
  ])
  await fill(L('Before a holiday', 'Vor dem Urlaub'), 'checklist', [
    [L('Empty the fridge', 'Kühlschrank leeren'), {}, true],
    [L('Take the rubbish out', 'Müll rausbringen'), {}, true],
    [L('Turn the heating down', 'Heizung runterdrehen')],
    [L('Close all windows', 'Alle Fenster schließen')],
    [L('Give the neighbour a key', 'Schlüssel zu den Nachbarn bringen')],
  ])
  await fill(L('Books & films', 'Bücher & Filme'), 'media', [
    [L('The Time Machine', 'Die Zeitmaschine'), { kind: 'book', status: 'started' }],
    ['Frankenstein', { kind: 'book', status: 'planned' }],
    ['Metropolis', { kind: 'film', status: 'planned' }],
    ['Nosferatu', { kind: 'film', status: 'planned', rating: '4' }],
    [L('A podcast about space', 'Ein Podcast über das Weltall'), { kind: 'podcast', status: 'started' }],
    ['Dracula', { kind: 'book', rating: '5' }, true],
  ])
  const trips = await lists.create({ name: L('Places to go', 'Ausflugsziele'), listType: 'collection' })
  const places: [string, number, number][] = [[L('Lake at sunrise', 'See am Morgen'), 20, 195], [L('Green valley', 'Grünes Tal'), 190, 105], [L('Evening ridge', 'Abend am Kamm'), 330, 255], [L('Blue mountains', 'Blaue Berge'), 215, 210], [L('Autumn hills', 'Herbsthügel'), 35, 22], [L('Heath in bloom', 'Blühende Heide'), 290, 305], [L('Coast path', 'Küstenweg'), 180, 150], [L('Desert dunes', 'Dünen'), 10, 38]]
  for (const [i, [title, hue, hills]] of places.entries()) await add(trips.id, title, { attrs: { photo: await photos.add(await shrink(await landscape(hue, hills, i + 1))) } })
}
