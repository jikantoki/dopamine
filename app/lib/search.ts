/**
 * 検索用の文字列正規化
 * - 全角/半角の統一（NFKC）
 * - 大文字/小文字の統一
 * - カタカナ → ひらがな（「どーぱみん」で「ドーパミン」がヒットする）
 */
export const normalizeForSearch = (text: string | undefined | null) =>
  (text ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0x60),
    )

/** スペース区切りのキーワードに分割（全角スペースも可） */
export const splitKeywords = (query: string) =>
  normalizeForSearch(query)
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean)

export type SearchField = 'fileName' | 'title' | 'artist' | 'album'

export const SEARCH_FIELD_LABELS: Record<SearchField, string> = {
  fileName: 'ファイル名',
  title: 'タイトル',
  artist: 'アーティスト',
  album: 'アルバム',
}

/**
 * すべてのキーワードが、いずれかの対象フィールドに含まれていればヒット（AND 検索）
 * @returns ヒットしたフィールド一覧。ヒットしなければ null
 */
export const matchFields = (
  item: Partial<Record<SearchField, string | undefined>>,
  keywords: string[],
  fields: SearchField[],
): SearchField[] | null => {
  if (keywords.length === 0) return null
  const normalized = fields.map(
    (f) => [f, normalizeForSearch(item[f])] as const,
  )
  const hitFields = new Set<SearchField>()
  for (const kw of keywords) {
    let hit = false
    for (const [field, value] of normalized) {
      if (value.includes(kw)) {
        hit = true
        hitFields.add(field)
      }
    }
    if (!hit) return null
  }
  return [...hitFields]
}
