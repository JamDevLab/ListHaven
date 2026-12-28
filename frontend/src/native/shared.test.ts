import { describe, expect, it } from 'vitest'
import { sharedToWeb, taskFromShare } from './shared'

const link = 'https://example.org/a?b=1'

describe('taskFromShare', () => {
  it.each([
    ['page title and link (browser)', { subject: 'A recipe', text: link }, { title: 'A recipe', note: '', link }],
    ['words and link in one text', { text: `Look at this: ${link}` }, { title: 'Look at this:', note: '', link }],
    ['link only', { text: link }, { title: 'example.org', note: '', link }],
    ['plain words', { text: 'Milk' }, { title: 'Milk', note: '' }],
    ['several lines', { text: 'Trip\ntent\nstove' }, { title: 'Trip', note: 'tent\nstove' }],
    ['subject repeated in the text', { subject: 'Trip', text: `Trip\n${link}` }, { title: 'Trip', note: '', link }],
    ['link first, words after', { text: `${link}\nnice` }, { title: 'nice', note: '', link }],
    ['link inside a sentence', { subject: 'Tip', text: `See ${link}, it is good` }, { title: 'Tip', note: `See ${link}, it is good`, link }],
    ['two links', { subject: 'Tip', text: `${link}\nhttps://example.com` }, { title: 'Tip', note: 'https://example.com', link }],
    ['nothing', {}, { title: '', note: '' }],
  ])('%s', (_name, shared, task) => expect(taskFromShare(shared)).toEqual(task))

  it('keeps the whole text in the note when the title is cut', () => {
    const text = 'word '.repeat(100).trim()
    const { title, note } = taskFromShare({ text })
    expect(title).toHaveLength(200)
    expect(note).toBe(text)
  })
})

describe('sharedToWeb', () => {
  it.each([
    ['page as title and address', '?title=A+recipe&url=https%3A%2F%2Fexample.org%2Fa%3Fb%3D1', { title: 'A recipe', note: '', link }],
    ['address in the text and on its own', `?text=${encodeURIComponent(link)}&url=${encodeURIComponent(link)}`, { title: 'example.org', note: '', link }],
    ['words only', '?title=&text=Milk&url=', { title: 'Milk', note: '' }],
  ])('%s', (_name, search, task) => expect(taskFromShare(sharedToWeb(search)!)).toEqual(task))

  it('leaves other addresses alone', () => expect(['', '?demo', '?title=&text='].map(sharedToWeb)).toEqual([null, null, null]))
})
