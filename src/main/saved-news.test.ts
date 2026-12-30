import { expect, test } from 'vitest'
import { savedNews, type By, type Saved } from './saved-news'

type Row = [file: string, by: By, asked: boolean, news: Omit<Saved, 'file' | 'by'>]
const news = (what: Saved['what'], drawn = false, hidden = false) => ({ what, drawn, hidden })

test.each<Row>([
  // The film's own files
  ['project.json', 'ai', false, news('project', true)],
  ['project.json', 'kapecut', false, news('project', true)], // captions turned on or off: the page takes them in
  ['edits.json', 'ai', false, news('file', true)],
  ['notes.json', 'ai', true, news('notes', true)],
  // What a page asked for: a Scene, or a file that any Scene may use
  ['one.html', 'ai', true, news('file', true)],
  ['kc.js', 'ai', true, news('file', true)],
  ['node_modules/three/three.js', 'ai', true, news('file', true, true)],
  ['img/logo.png', 'user', true, news('file', true)],
  // What nobody asked for
  ['two.html', 'ai', false, news('file')],
  ['script.md', 'ai', false, news('file')],
  // A sound changes the film only on the Timeline
  ['voice.wav', 'ai', true, news('file')],
  // KapeCut's own: a film it exported may be in a Scene, a page it moved to the trash is gone
  ['out.mp4', 'kapecut', true, news('file', true)],
  ['out.mp4', 'kapecut', false, news('file')],
  ['one.html', 'kapecut', true, news('file')],
  ['style', 'ai', false, news('style')],
  ['style/style.md', 'user', false, news('style')],
  ['style/fonts/a.woff2', 'ai', true, news('style', true)],
  ['style-2/style.md', 'ai', false, news('file')],
  // Hidden: the page asks for some of these itself, and no Scene is made of them
  ['.kapecut/plan.json', 'ai', true, news('plan', false, true)],
  ['.kapecut/agent.json', 'ai', true, news('handshake', false, true)],
  ['.kapecut/claude.json', 'ai', true, news('handshake', false, true)],
  ['.kapecut', 'ai', false, news('handshake', false, true)], // the folder deleted
  ['.kapecut/reference/style/style.md', 'ai', true, news('reference', false, true)],
  ['.kapecut/words.json', 'user', true, news('file', false, true)],
  ['.git/index', 'ai', false, news('file', false, true)],
  ['img/.DS_Store', 'ai', false, news('file', false, true)],
])('%s by %s, asked for: %s', (file, by, asked, is) => expect(savedNews(file, by, asked)).toEqual({ file, by, ...is }))

test.each([
  'project.json.41.tmp', 'edits.json.41.tmp', 'notes.json.41.tmp', `one.html.${process.pid}-3.tmp`, // before the rename
  'notes/note-1.png', '.kapecut/film/run.json', '.kapecut/waves/a.json', '.kapecut/small/a.jpg', '.kapecut-export-1/film.mp4', '.kapecut-style-1/style.md',
])('%s is no news', (file) => expect(savedNews(file, 'ai', true)).toBeNull())

test('only the temp files of KapeCut and of the files both write are passed over', () => {
  for (const file of ['one.html.41.tmp', 'notes.json.bak', 'notes/plan.md']) expect(savedNews(file, 'ai')).toMatchObject({ file, what: 'file' })
})
