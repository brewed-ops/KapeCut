import { serviceOf, type KeyProblem, type ServiceId } from '../../renderer/connect/services'
import { keyProblemSays } from '../../renderer/connect/words'
import { Refused } from './chat'
import { addressOf, isHere, type KeyStore, type Service } from './store'

/** What is typed in the key's own window (window.ts). address and model: for a service of the user's own. */
export type Typed = { service: unknown; key: unknown; address: unknown; model: unknown }

/** Tries the key with one tiny question, and keeps it when the service takes it. A key that is kept is never looked at: another address needs it typed again. */
export async function takeKey(o: { only?: ServiceId; store: Pick<KeyStore, 'put'>; try: (service: Service, sees: boolean | null) => Promise<{ sees: boolean }> }, typed: Typed): Promise<'ready' | KeyProblem> {
  const service = serviceOf(typed.service)
  if (!service || (o.only ? service.id !== o.only : service.id === 'elevenlabs')) throw new Error('KapeCut does not know that service')
  const word = (v: unknown, most: number) => (typeof v === 'string' ? v.trim().slice(0, most) : '')
  const other = service.id === 'other'
  const address = addressOf(other ? typed.address : service.address)
  if (!address) return 'address'
  const key = word(typed.key, 1000)
  const known = service.models.find((m) => m.id === typed.model) ?? service.models[0]
  const model = other ? word(typed.model, 200) : known.id
  if (!model) return 'model'
  if ((!key && !isHere(address)) || /[^\x21-\x7e]/.test(key)) return 'key'
  const kept = { service: service.id, address, model, key }
  try {
    const { sees } = await o.try({ ...kept, sees: true }, other ? null : !known.blind)
    await o.store.put({ ...kept, sees })
  } catch (e) {
    if (!(e instanceof Refused)) throw new Error('Your key could not be saved. Check that your disk has room')
    return e.why === 'long' || e.why === 'pictures' ? 'unknown' : e.why
  }
  return 'ready'
}

/** The models of the service of the key that is kept, and another one of them with that key (ADR 0036): tried first, so the one that works stays when it is refused. */
export const keyModels = (o: { store: Pick<KeyStore, 'info' | 'get' | 'put'>; try: (service: Service, sees: boolean | null) => Promise<{ sees: boolean }> }) => {
  const models = () => {
    const info = o.store.info()
    return info && info.service !== 'other' ? serviceOf(info.service)!.models : []
  }
  return {
    all: () => {
      const info = o.store.info()
      return { models: models().map(({ id, says }) => ({ id, name: id, efforts: [], ...(says && { says }) })), chosen: info ? { model: info.model } : {} }
    },
    async use(model: string) {
      const [now, next] = [await o.store.get(), models().find((m) => m.id === model)]
      if (!now || !next) throw new Error('This computer did not give KapeCut your API key. Put it in once more')
      if (now.model === model) return
      try {
        await o.try({ ...now, model, sees: true }, !next.blind)
      } catch (e) {
        throw e instanceof Refused ? new Error(keyProblemSays(e.why === 'long' || e.why === 'pictures' ? 'unknown' : e.why, serviceOf(now.service)!.name).replace(/\.$/, '')) : e
      }
      await o.store.put({ ...now, model, sees: !next.blind })
    },
  }
}
