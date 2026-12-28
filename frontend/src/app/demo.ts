// Dev only: `npm run dev` + `?demo` fills a fresh database with sample tasks for screenshots.
import { language } from '../i18n/i18n'
import { addTag } from '../lists/tags'
import { db, lists, tasks } from './app.svelte'

const L = (en: string, de: string) => (language === 'de' ? de : en)
const day = (ahead: number) => new Date(Date.now() + ahead * 86_400_000).toLocaleDateString('sv') // YYYY-MM-DD, local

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
}
