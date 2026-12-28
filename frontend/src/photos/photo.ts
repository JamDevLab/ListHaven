// The photo of a task. Its value syncs with the task: an id for the large picture, and a preview small enough to be
// part of the task, so every device has it at once and offline (ADR 0006).
import type { Task } from '../tasks/task'

export interface Photo {
  id: string
  /** `data:image/jpeg;base64,…` */
  thumb: string
}

/** Longest side of the large picture, and side of the square preview, in pixels. */
const SIDE = 1280
const THUMB_SIDE = 144
const AVATAR_SIDE = 96

export const isPhoto = (v: unknown): v is Photo => {
  const { id, thumb } = (v ?? {}) as Record<string, unknown>
  return typeof id === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(id) && typeof thumb === 'string' && thumb.length <= 30_000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(thumb)
}

/** Other people's apps write it too, so only a real one is shown. */
export const photoOf = (task: Partial<Pick<Task, 'attrs'>>): Photo | undefined => (isPhoto(task.attrs?.photo) ? task.attrs.photo : undefined)

export class NoPicture extends Error {}

/** A title for a photo from the name of its file; empty when that is only what a camera or phone calls it. */
export function titleOfFile(name: string): string {
  const title = name.replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[_\s]+/g, ' ').trim().slice(0, 200)
  const words = title.replace(/\b(img|dsc[nf]?|pxl|mvimg|image|photo|foto|bild|screenshot|whatsapp|signal|wa|at|um|jpe?g)(?!\p{L})/giu, '')
  // What is left of a camera's name is numbers, or the hexadecimal digits of a random id.
  return /\p{L}{2}/u.test(words.replace(/\b[0-9a-f-]*\d[0-9a-f-]*\b/gi, '')) ? title : ''
}

/** The picture with a way to draw a part of it at another size; `done` frees its memory. */
async function open(file: Blob) {
  // SVG is a document that can hold scripts, not a photo.
  if (file.type === 'image/svg+xml') throw new NoPicture()
  const picture = await createImageBitmap(file).catch(() => {
    throw new NoPicture()
  })
  const { width, height } = picture
  const draw = (w: number, h: number, x = 0, y = 0, cutW = width, cutH = height) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h })
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff' // JPEG has no transparency
    ctx.fillRect(0, 0, w, h)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(picture, x, y, cutW, cutH, 0, 0, w, h)
    return canvas
  }
  /** The middle of the picture as a small square. */
  const square = (side: number) => {
    const cut = Math.min(width, height)
    const url = draw(side, side, (width - cut) / 2, (height - cut) / 2, cut, cut).toDataURL('image/jpeg', 0.7)
    if (!url.startsWith('data:image/jpeg')) throw new NoPicture()
    return url
  }
  return { width, height, draw, square, done: () => picture.close() }
}

/** The picture of a person, a few KB. */
export async function avatarImage(file: Blob): Promise<string> {
  const picture = await open(file)
  try {
    return picture.square(AVATAR_SIDE)
  } finally {
    picture.done()
  }
}

/**
 * Draws the picture anew at a smaller size. The result holds only the drawn pixels: the place where it was taken,
 * the camera and anything hidden in the file stay behind.
 */
export async function shrink(file: Blob): Promise<{ large: Blob; thumb: string }> {
  const { width, height, draw, square, done } = await open(file)
  try {
    const scale = Math.min(1, SIDE / Math.max(width, height))
    const canvas = draw(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)))
    const large = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8))
    if (!large) throw new NoPicture()
    return { large, thumb: square(THUMB_SIDE) }
  } finally {
    done()
  }
}
