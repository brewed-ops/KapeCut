/** A skill (GLOSSARY): directions for the user's AI. id: its folder. about: its own one line, '' without one. */
export type Skill = { id: string; name: string; about: string; /** it comes with KapeCut */ ready?: true }
/** One that was copied into the film. left: what of it stayed behind, as an AI has no use for it. */
export type Added = { name: string; left: string[] }
export const MOST_SKILLS = 5 // those that come with KapeCut are not counted
export const counted = (all: Skill[]) => all.filter((s) => !s.ready).length

/** Those whose name or line has every one of these words. */
export function findSkills(all: Skill[], words: string): Skill[] {
  const wanted = words.toLowerCase().split(/\s+/).filter(Boolean)
  return all.filter((s) => wanted.every((w) => `${s.name} ${s.about}`.toLowerCase().includes(w)))
}
/** What the control says of those with the film. */
export const withSays = (all: Skill[]) => (all.length ? `Skill${all.length > 1 ? 's' : ''}: ${all.map((s) => s.name).join(', ')}` : 'No skill added.')
export const addedSays = ({ name, left }: Added) => `Added ${name}.${left.length ? ` Left out, as your AI has no use for it: ${left.slice(0, 3).join(', ')}${left.length > 3 ? ' and more' : ''}.` : ''}`
