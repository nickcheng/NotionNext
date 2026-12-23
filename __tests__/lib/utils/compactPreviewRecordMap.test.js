import { compactPreviewRecordMap } from '@/lib/utils/compactPreviewRecordMap'

const wrap = value => ({
  spaceId: 'space',
  value: { role: 'reader', value }
})

const makeMap = () => ({
  __version__: 3,
  block: {
    post: wrap({
      id: 'post',
      type: 'page',
      parent_table: 'collection',
      parent_id: 'collection',
      content: ['text'],
      crdt_data: { editor: 'state' }
    }),
    parent: wrap({
      id: 'parent',
      type: 'collection_view_page',
      collection_id: 'collection',
      view_ids: ['view']
    }),
    text: wrap({
      id: 'text',
      type: 'text',
      properties: { title: [['Text', [['a', 'https://example.com/']]]] },
      crdt_data: { editor: 'state' },
      crdt_format_version: 1
    })
  },
  collection: { collection: { schema: {} } },
  collection_view: { view: { value: { id: 'view' } } },
  notion_user: {},
  collection_query: {},
  signed_urls: { image: 'https://example.com/image' },
  custom_emoji: { emoji: {} }
})

describe('compactPreviewRecordMap', () => {
  test('removes only unrendered editor data and parent view definitions in a simple preview', () => {
    const map = makeMap()
    const original = JSON.stringify(map)
    const result = compactPreviewRecordMap(map, 'post')

    expect(result.collection_view).toEqual({})
    expect(result.block.post.value.value.crdt_data).toBeUndefined()
    expect(result.block.text.value.value.crdt_format_version).toBeUndefined()
    expect(result.block.text.value.value.properties).toEqual(
      map.block.text.value.value.properties
    )
    expect(result.block.post.value.value.content).toEqual(['text'])
    expect(Object.keys(result.block)).toEqual(Object.keys(map.block))
    expect(result.collection).toBe(map.collection)
    expect(result.signed_urls).toBe(map.signed_urls)
    expect(result.custom_emoji).toBe(map.custom_emoji)
    expect(JSON.stringify(map)).toBe(original)
  })

  test('supports legacy value wrappers', () => {
    const map = makeMap()
    map.block.text = { value: map.block.text.value.value, role: 'reader' }
    const result = compactPreviewRecordMap(map, 'post')
    expect(result.block.text.value.crdt_data).toBeUndefined()
    expect(result.block.text.role).toBe('reader')
  })

  test.each([
    'collection_view',
    'collection_view_page',
    'transclusion_reference',
    'unknown'
  ])(
    'keeps view metadata when an article includes a complex block (%s)',
    type => {
      const map = makeMap()
      map.block.extra = wrap({ id: 'extra', type, collection_id: 'other' })
      map.block.post.value.value.content.push('extra')
      const result = compactPreviewRecordMap(map, 'post')
      expect(result.collection_view).toBe(map.collection_view)
      expect(result.block.extra).toEqual(map.block.extra)
    }
  )

  test('keeps views when the parent itself is included in preview content', () => {
    const map = makeMap()
    map.block.post.value.value.content.push('parent')
    expect(compactPreviewRecordMap(map, 'post').collection_view).toBe(
      map.collection_view
    )
  })

  test('keeps metadata for views not owned by the parent', () => {
    const map = makeMap()
    map.collection_view.other = { value: { id: 'other' } }
    expect(compactPreviewRecordMap(map, 'post').collection_view).toBe(
      map.collection_view
    )
  })

  test('does not touch unknown map structures or non-article roots', () => {
    const map = makeMap()
    expect(compactPreviewRecordMap(null, 'post')).toBeNull()
    expect(compactPreviewRecordMap(map, 'missing')).toBe(map)
    expect(compactPreviewRecordMap(map, 'parent')).toBe(map)
  })
})
