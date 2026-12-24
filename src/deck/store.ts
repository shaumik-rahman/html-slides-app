import type { FileSpot } from './files'

/** A copy of work that is not in a file yet, kept in this browser. */
export interface Draft {
  id: string
  title: string
  savedAt: number
  html: string
  spot: FileSpot
}

let opened: Promise<IDBDatabase> | undefined

function open(): Promise<IDBDatabase> {
  return (opened ??= new Promise((done, fail) => {
    const request = indexedDB.open('html-slides', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('drafts', { keyPath: 'id' })
    request.onsuccess = () => done(request.result)
    request.onerror = () => fail(request.error)
  }))
}

async function run<T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const tx = (await open()).transaction('drafts', mode)
  const request = act(tx.objectStore('drafts'))
  return new Promise((done, fail) => {
    tx.oncomplete = () => done(request.result)
    tx.onerror = tx.onabort = () => fail(tx.error)
  })
}

export const putDraft = (draft: Draft) => run('readwrite', (s) => s.put(draft))
export const dropDraft = (id: string) => run('readwrite', (s) => s.delete(id))
export const clearDrafts = () => run('readwrite', (s) => s.clear())
export const listDrafts = async (): Promise<Draft[]> =>
  (await run<Draft[]>('readonly', (s) => s.getAll())).sort((a, b) => b.savedAt - a.savedAt)
