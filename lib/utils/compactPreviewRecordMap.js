// Compact only the record map serialized into the homepage's article previews.
// Keep the cached/full article map untouched. CRDT editor state isn't used by
// react-notion-x's read-only renderer (formatNotionBlock also strips it).
const SIMPLE_PREVIEW_TYPES = new Set([
  'text',
  'header',
  'sub_header',
  'sub_sub_header',
  'bulleted_list',
  'numbered_list',
  'quote',
  'callout',
  'to_do',
  'divider',
  'bookmark',
  'image',
  'column',
  'column_list',
  'code',
  'equation'
])

function valueOf(record) {
  return record?.value?.value?.id ? record.value.value : record?.value
}

function compactBlock(record) {
  const value = valueOf(record)
  if (!value?.id || !value?.type) return record

  const { crdt_data, crdt_format_version, ...rest } = value
  if (crdt_data === undefined && crdt_format_version === undefined)
    return record

  return record.value === value
    ? { ...record, value: rest }
    : { ...record, value: { ...record.value, value: rest } }
}

export function compactPreviewRecordMap(map, postId) {
  if (!map?.block || !postId) return map
  const root = valueOf(map.block[postId])
  // Unknown records and non-article roots are left untouched.
  if (root?.type !== 'page' || root.id !== postId) return map

  const records = Object.entries(map.block)
  const block = Object.fromEntries(
    records.map(([id, record]) => [id, compactBlock(record)])
  )

  // A database-backed article usually includes its parent database and all of
  // its view definitions, even though the preview never renders those views.
  // Only drop view definitions for simple article previews. For inline
  // databases, linked/synced pages, unknown blocks, or other complex maps,
  // preserve the definitions (and all collection/schema and media metadata).
  const rootChildren = new Set(Array.isArray(root.content) ? root.content : [])
  const parents = records.filter(([id, record]) => {
    const value = valueOf(record)
    return (
      value?.type === 'collection_view_page' &&
      !rootChildren.has(id) &&
      (id === root.parent_id ||
        (root.parent_table === 'collection' &&
          value.collection_id === root.parent_id))
    )
  })
  const [parentId, parentRecord] = parents.length === 1 ? parents[0] : []
  const parentViews = valueOf(parentRecord)?.view_ids
  const parentViewIds = new Set(Array.isArray(parentViews) ? parentViews : [])
  const isSimple =
    Boolean(parentId) &&
    Array.isArray(parentViews) &&
    (root.content == null || Array.isArray(root.content)) &&
    records.every(([id, record]) => {
      const value = valueOf(record)
      return (
        id === postId ||
        id === parentId ||
        (SIMPLE_PREVIEW_TYPES.has(value?.type) &&
          (value.content == null ||
            (Array.isArray(value.content) &&
              !value.content.includes(parentId))))
      )
    }) &&
    Object.keys(map.collection_view || {}).every(id => parentViewIds.has(id))

  return {
    ...map,
    block,
    ...(isSimple && map.collection_view ? { collection_view: {} } : {})
  }
}
