/**
 * ローカル音楽ライブラリの保存先（IndexedDB）
 *
 * - tracks : 曲のメタデータ（一覧表示・検索に使う軽いデータ）
 * - files  : 音声ファイル本体の Blob
 * - covers : カバー画像のサムネイル Blob
 *
 * Web でも Android(WebView) でも同じ仕組みで動くよう、ファイル本体は IndexedDB にコピーして保持する。
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { LocalTrackMeta } from './types'

interface DopamineDB extends DBSchema {
  tracks: {
    key: string
    value: LocalTrackMeta
    indexes: { folder: string }
  }
  files: {
    key: string
    value: Blob
  }
  covers: {
    key: string
    value: Blob
  }
}

const DB_NAME = 'dopamine-library'
const DB_VERSION = 1

let dbPromise: Promise<IDBPDatabase<DopamineDB>> | null = null

export const getDb = () => {
  if (!dbPromise) {
    dbPromise = openDB<DopamineDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('tracks')) {
          const store = db.createObjectStore('tracks', { keyPath: 'id' })
          store.createIndex('folder', 'folder')
        }
        if (!db.objectStoreNames.contains('files')) {
          db.createObjectStore('files')
        }
        if (!db.objectStoreNames.contains('covers')) {
          db.createObjectStore('covers')
        }
      },
    })
  }
  return dbPromise
}

export const getAllTracks = async () => {
  const db = await getDb()
  return db.getAll('tracks')
}

export const putTrack = async (
  meta: LocalTrackMeta,
  file: Blob,
  cover?: Blob | null,
) => {
  const db = await getDb()
  const tx = db.transaction(['tracks', 'files', 'covers'], 'readwrite')
  await Promise.all([
    tx.objectStore('files').put(file, meta.id),
    cover ? tx.objectStore('covers').put(cover, meta.id) : Promise.resolve(),
    tx.objectStore('tracks').put(meta),
    tx.done,
  ])
}

export const updateTrackMeta = async (meta: LocalTrackMeta) => {
  const db = await getDb()
  await db.put('tracks', meta)
}

export const getTrackFile = async (id: string) => {
  const db = await getDb()
  return db.get('files', id)
}

export const getCover = async (id: string) => {
  const db = await getDb()
  return db.get('covers', id)
}

export const deleteTracks = async (ids: string[]) => {
  const db = await getDb()
  const tx = db.transaction(['tracks', 'files', 'covers'], 'readwrite')
  await Promise.all([
    ...ids.flatMap((id) => [
      tx.objectStore('tracks').delete(id),
      tx.objectStore('files').delete(id),
      tx.objectStore('covers').delete(id),
    ]),
    tx.done,
  ])
}

export const clearLibrary = async () => {
  const db = await getDb()
  const tx = db.transaction(['tracks', 'files', 'covers'], 'readwrite')
  await Promise.all([
    tx.objectStore('tracks').clear(),
    tx.objectStore('files').clear(),
    tx.objectStore('covers').clear(),
    tx.done,
  ])
}

/** ブラウザが把握しているストレージ使用量（バイト） */
export const estimateStorage = async () => {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return null
  }
  const { usage, quota } = await navigator.storage.estimate()
  return { usage: usage ?? 0, quota: quota ?? 0 }
}

/** 端末にデータを消されにくくする（対応ブラウザのみ） */
export const requestPersistentStorage = async () => {
  try {
    if (navigator.storage?.persist) {
      return await navigator.storage.persist()
    }
  } catch {
    // ignore
  }
  return false
}
