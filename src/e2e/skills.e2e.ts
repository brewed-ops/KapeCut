import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { delimiter, dirname, join, resolve } from 'node:path'
import { writeZip } from '../main/zip'
import { fakeAgent } from './fake-agent'
import { launch } from './launch'

// Skills for the AI (ADR 0038): picked on this computer, chosen as a file or a folder, or dropped; then in the film and in what the AI is told.
const card = (name: string) => `---\nname: ${name}\ndescription: How ${name} moves\n---\nMove slowly.`
const put = (file: string, text: string | Buffer) => (mkdirSync(dirname(file), { recursive: true }), writeFileSync(file, text), file)

/** Drops files from disk on the middle of an element. */
async function drop(page: Page, on: string, ...paths: string[]) {
  await page.evaluate(() => document.body.append(Object.assign(document.createElement('input'), { type: 'file', id: 'from-disk', multiple: true, hidden: true })))
  await page.locator('#from-disk').setInputFiles(paths)
  await page.locator(on).evaluate((el) => {
    const input = document.getElementById('from-disk') as HTMLInputElement
    const dataTransfer = new DataTransfer()
    for (const f of input.files!) dataTransfer.items.add(f)
    input.remove()
    const { left, top, width, height } = el.getBoundingClientRect()
    for (const type of ['dragover', 'drop']) el.dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true, clientX: left + width / 2, clientY: top + height / 2 }))
  })
}
const answerOpen = (app: ElectronApplication, path: string) => app.evaluate(({ dialog }, path) => void (dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as typeof dialog.showOpenDialog), path)

test('a skill comes in each way, stays with the film, and the AI is told of it at Start and at a later change', async () => {
  test.setTimeout(90_000)
  const root = mkdtempSync(join(tmpdir(), 'kapecut-skills-e2e-'))
  const at = (name: string) => join(root, name)
  for (const d of ['Film', 'bin']) mkdirSync(at(d))
  fakeAgent(at('bin'), resolve('src/main/stand-in-agent.mjs'))
  cpSync(join(homedir(), '.claude'), at('home/.claude'), { recursive: true }) // that of the tests, with KapeCut's own skill
  put(at('home/.claude/skills/ink/SKILL.md'), card('ink'))
  put(at('home/.agents/skills/wash/SKILL.md'), card('wash'))
  put(at('from/clay/SKILL.md'), card('clay'))
  put(at('from/clay/pictures/a.png'), 'x')
  const zip = async (name: string, skill: string) => put(at(`from/${name}`), await writeZip(new Map([[`${skill}/SKILL.md`, Buffer.from(card(skill))]])))
  const [paper, stone] = [await zip('paper.zip', 'paper'), await zip('stone.skill', 'stone')]
  const words = put(at('from/words.txt'), 'x')
  const film = at('Film')
  const there = () => (existsSync(join(film, '.kapecut/skills')) ? readdirSync(join(film, '.kapecut/skills')).sort() : [])

  const { app, page } = await launch({ project: film, waitForExport: false, env: { HOME: at('home'), USERPROFILE: at('home'), PATH: at('bin') + delimiter + process.env.PATH, STAND_IN: 'film' } })
  try {
    await page.getByRole('button', { name: /^From scratch/ }).click({ timeout: 15_000 })
    const says = page.locator('.skills-row p')
    const list = page.locator('.skills-pop:popover-open')
    const trust = page.locator('#trust-skill')
    await expect(says).toHaveText('No skill added.')

    // On this computer: no question
    await page.getByRole('button', { name: 'Add a skill' }).click()
    // The one that comes with KapeCut: there to pick, and gone again with one press
    const ours = list.getByRole('list', { name: 'Ready in KapeCut' }).getByRole('button', { name: 'HyperFrames motion' })
    await ours.click()
    await expect(says).toHaveText('Skill: HyperFrames motion')
    await expect(ours).toBeHidden()
    expect(there()).toEqual(['hyperframes-motion'])
    await expect(trust).toBeHidden()
    await page.screenshot({ path: '.scratch/motion-on.png' })
    await list.getByRole('button', { name: 'Take off HyperFrames motion' }).click()
    await expect(says).toHaveText('No skill added.')
    await expect(ours).toBeVisible()
    await page.screenshot({ path: '.scratch/motion-off.png' })
    await expect(list.getByRole('button', { name: 'wash' })).toBeVisible()
    await expect(list.getByRole('button', { name: 'kapecut' })).toHaveCount(0)
    await list.getByRole('button', { name: 'ink' }).click()
    await expect(says).toHaveText('Skill: ink')
    await expect(trust).toBeHidden()

    // A file: the line about people you trust, once
    await answerOpen(app, paper)
    await list.getByRole('button', { name: 'Choose a file' }).click()
    await expect(trust).toContainText('from people you trust')
    await page.keyboard.press('Enter') // Cancel has the focus
    await expect(trust).toBeHidden()
    expect(there()).toEqual(['ink'])
    await page.getByRole('button', { name: 'Change the skills' }).click()
    await list.getByRole('button', { name: 'Choose a file' }).click()
    await trust.getByRole('button', { name: 'Go on' }).click()
    await expect(says).toHaveText('Skills: ink, paper')
    await expect(list.getByRole('status')).toHaveText('Added paper.')

    // A folder
    await answerOpen(app, at('from/clay'))
    await list.getByRole('button', { name: 'Choose a folder' }).click()
    await expect(says).toHaveText('Skills: clay, ink, paper')
    expect(readFileSync(join(film, '.kapecut/skills/clay/pictures/a.png'), 'utf8')).toBe('x')

    // Dropped anywhere on the screen, and what is no skill goes on to the user's files
    await page.keyboard.press('Escape')
    await expect(list).toBeHidden()
    await drop(page, '#follow [data-box="footage"]', stone)
    await expect(says).toHaveText('Skills: clay, ink, paper, stone')
    await expect(list).toBeVisible()
    await page.keyboard.press('Escape')
    await drop(page, '#follow [data-box="footage"]', words)
    await expect(page.locator('#follow [data-box="footage"] .says')).toContainText('words.txt')

    await page.getByRole('button', { name: 'Change the skills' }).click()
    await list.getByRole('button', { name: 'Take off paper' }).click()
    await expect(says).toHaveText('Skills: clay, ink, stone')
    expect(there()).toEqual(['clay', 'ink', 'stone'])
    await page.keyboard.press('Escape')

    await page.getByRole('textbox', { name: 'What is your video about?' }).fill('coffee')
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await expect.poll(() => existsSync(join(film, 'got.json')), { timeout: 20_000 }).toBe(true)
    await expect.poll(() => { try { return JSON.parse(readFileSync(join(film, 'got.json'), 'utf8')).text } catch { return '' } }).toMatch(/# Skills the user added[\s\S]*"\.kapecut\/skills\/clay\/SKILL\.md"[\s\S]*ink[\s\S]*stone/)

    // In the ask box, while it works and after
    const small = page.locator('#ask-bar').getByRole('button', { name: 'Skills: clay, ink, stone. Change' })
    await expect(small).toBeVisible({ timeout: 20_000 })
    writeFileSync(join(film, 'go-on.txt'), ''), writeFileSync(join(film, 'end.txt'), '')
    await expect(page.locator('#run-stop')).toBeHidden({ timeout: 30_000 })
    await small.click()
    for (const name of ['clay', 'ink']) await list.getByRole('button', { name: `Take off ${name}` }).click()
    await expect(list.getByRole('button', { name: 'Take off stone' })).toBeVisible()
    await list.getByRole('button', { name: 'wash' }).click()
    await expect(page.locator('#ask-bar .skills-pick')).toContainText('2 skills')
    await page.keyboard.press('Escape')
    await page.getByRole('textbox', { name: 'Ask for a change' }).fill('make it warmer')
    await page.keyboard.press('Enter')
    const asked = () => (existsSync(join(film, 'changes.jsonl')) ? readFileSync(join(film, 'changes.jsonl'), 'utf8') : '')
    await expect.poll(asked, { timeout: 20_000 }).toContain('.kapecut/skills/wash/SKILL.md')
    expect(asked()).not.toContain('.kapecut/skills/ink/')
  } finally {
    await app.close()
  }
})
