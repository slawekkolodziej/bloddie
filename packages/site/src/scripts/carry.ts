/** Carries a file from the front page to Try. It stays in the browser, and is gone from there once Try has it. */
const NAME = 'bloddie', KEY = 'mine'

const store = () => new Promise<IDBDatabase>((done, lost) => {
  const it = indexedDB.open(NAME)
  it.onupgradeneeded = () => it.result.createObjectStore(KEY)
  it.onsuccess = () => done(it.result)
  it.onerror = () => lost(it.error)
})
async function use<T>(what: (all: IDBObjectStore) => IDBRequest<T>) {
  const base = await store()
  return new Promise<T>((done, lost) => {
    const all = base.transaction(KEY, 'readwrite'), it = what(all.objectStore(KEY))
    all.oncomplete = () => { base.close(); done(it.result) }
    all.onabort = all.onerror = () => { base.close(); lost(all.error) }
  })
}
interface Packed { name: string; bytes: ArrayBuffer }
/** Its bytes, since private windows of Firefox and Safari keep no files there. */
export const give = async (file: File) => { const it: Packed = { name: file.name, bytes: await file.arrayBuffer() }; await use((all) => all.put(it, KEY)) }
export async function take() {
  const it = await use<Packed | undefined>((all) => all.get(KEY))
  await use((all) => all.clear())
  return it && new File([it.bytes], it.name)
}
