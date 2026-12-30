import type { Size, Start } from '../viewer/project'
import { isNineSixteen, nameOf, PLATFORMS, readPlatforms, WIDE_PLATFORMS, type PlatformId } from '../zone/zone'

// What the first screen of a new Project asks (#113): where the film will be posted and its shape. Pure; main reads SHAPES too.
export type Shape = 'tall' | 'wide' | 'square'
export type Choice = { platforms: readonly PlatformId[]; shape: Shape }

export const SHAPES: readonly { id: Shape; name: string; ratio: string; size: Size }[] = [
  { id: 'tall', name: 'Tall', ratio: '9:16', size: { w: 1080, h: 1920 } },
  { id: 'wide', name: 'Wide', ratio: '16:9', size: { w: 1920, h: 1080 } },
  { id: 'square', name: 'Square', ratio: '1:1', size: { w: 1080, h: 1080 } },
]
export const shapeOf = (id: Shape) => SHAPES.find((s) => s.id === id)!

export const FIRST: Choice = { platforms: ['tiktok'], shape: 'tall' }

/** The choice after a press on a Platform; null is Somewhere else. The tall ones go together, a wide one stands alone, and one stays picked: a press on it alone does nothing. */
export function withPlatform({ platforms, shape }: Choice, id: PlatformId | null): Choice {
  if (!id) return { platforms: [], shape }
  if (platforms.length === 1 && platforms[0] === id) return { platforms, shape }
  if (WIDE_PLATFORMS.some((p) => p.id === id)) return { platforms: [id], shape: 'wide' }
  const tall = platforms.filter((p) => PLATFORMS.some((t) => t.id === p))
  if (tall.includes(id) && tall.length > 1) return { platforms: tall.filter((p) => p !== id), shape }
  return { platforms: readPlatforms([...tall, id]), shape: 'tall' }
}

const listed = (ids: readonly PlatformId[]) => ids.map(nameOf).join(' and ')
const words = (shape: Shape) => `${shapeOf(shape).name} ${shapeOf(shape).ratio}`

/** What the dashed line in the preview is, or why there is none. */
export function zoneSays({ platforms, shape }: Choice) {
  const say = (text: string) => `${words(shape)}. ${text}`
  if (!isNineSixteen(shapeOf(shape).size)) return say('No safe zone: the apps give no numbers for this shape.')
  if (!platforms.length) return say('No safe zone: that depends on the app.')
  if (!platforms.some((id) => PLATFORMS.some((p) => p.id === id))) return say(`No safe zone: ${listed(platforms)} gives no numbers for this shape.`)
  if (platforms.length > 2) return say(`The dashed line is what all ${platforms.length} apps leave free.`)
  return say(`The dashed line is what ${listed(platforms)} ${platforms.length > 1 ? 'leave' : 'leaves'} free.`)
}

export const saysOf = ({ platforms, shape }: Choice) => words(shape) + (platforms.length > 2 ? `, for ${platforms.length} apps` : platforms.length ? `, for ${listed(platforms)}` : '')

/** The choice a started Project has. A size of the Agent's own counts as the shape it is nearest to. */
export const asChoice = ({ size, platforms = [] }: Start): Choice => ({ platforms, shape: size.w === size.h ? 'square' : size.w > size.h ? 'wide' : 'tall' })
