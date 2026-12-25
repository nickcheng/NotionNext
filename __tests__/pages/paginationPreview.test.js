import { getStaticProps } from '@/pages/page/[page]'
import { fetchGlobalAllData, getPostBlocks } from '@/lib/db/SiteDataApi'

jest.mock('@/lib/db/SiteDataApi', () => ({
  fetchGlobalAllData: jest.fn(),
  getPostBlocks: jest.fn()
}))
jest.mock('@/lib/config', () => ({
  siteConfig: (key, fallback, config) => config?.[key] ?? fallback
}))
jest.mock('@/themes/theme', () => ({ DynamicLayout: () => null }))

const post = (id, extra = {}) => ({
  id,
  type: 'Post',
  status: 'Published',
  ...extra
})
const wrap = value => ({ value: { value } })
const mapFor = (id, complex = false) => ({
  block: {
    [id]: wrap({
      id,
      type: 'page',
      parent_id: 'db',
      parent_table: 'collection',
      content: ['text'],
      crdt_data: { editor: 1 }
    }),
    parent: wrap({
      id: 'parent',
      type: 'collection_view_page',
      collection_id: 'db',
      view_ids: ['view']
    }),
    text: wrap({
      id: 'text',
      type: complex ? 'collection_view' : 'text',
      properties: { title: [['Preview']] },
      crdt_data: { editor: 1 }
    })
  },
  collection: { db: { schema: {} } },
  collection_view: { view: { value: { id: 'view' } } },
  signed_urls: { image: 'https://example.com/image' }
})

const fixture = (withPreview = true) => ({
  NOTION_CONFIG: {
    POST_LIST_PREVIEW: withPreview,
    POSTS_PER_PAGE: 7,
    POST_PREVIEW_LINES: 8,
    NEXT_REVALIDATE_SECOND: 60
  },
  allPages: [
    ...Array.from({ length: 7 }, (_, i) => post(`first-${i}`)),
    post('hidden', { status: 'Draft' }),
    ...Array.from({ length: 7 }, (_, i) =>
      post(`second-${i}`, i === 2 ? { password: 'hash' } : {})
    ),
    post('third-0')
  ]
})

describe('ordinary pagination preview compaction', () => {
  test('compacts every eligible preview, keeps order and does not mutate the full map', async () => {
    const input = fixture()
    const maps = new Map(
      input.allPages.map(p => [p.id, mapFor(p.id, p.id === 'second-6')])
    )
    const originals = JSON.stringify([...maps])
    fetchGlobalAllData.mockResolvedValue(input)
    getPostBlocks.mockImplementation(id => Promise.resolve(maps.get(id)))
    const result = await getStaticProps({ params: { page: '2' }, locale: 'en' })
    expect(fetchGlobalAllData).toHaveBeenCalledWith({
      from: 'page-2',
      locale: 'en'
    })
    expect(result.props.posts.map(p => p.id)).toEqual(
      Array.from({ length: 7 }, (_, i) => `second-${i}`)
    )
    expect(getPostBlocks).toHaveBeenCalledTimes(6)
    expect(getPostBlocks).not.toHaveBeenCalledWith(
      'second-2',
      expect.anything(),
      expect.anything()
    )
    expect(result.props.posts[2].blockMap).toBeUndefined()
    expect(
      result.props.posts[5].blockMap.block['second-5'].value.value.crdt_data
    ).toBeUndefined()
    expect(result.props.posts[5].blockMap.collection_view).toEqual({})
    expect(result.props.posts[6].blockMap.collection_view).toEqual(
      maps.get('second-6').collection_view
    )
    expect(result.props.posts[0].blockMap.signed_urls).toBe(
      maps.get('second-0').signed_urls
    )
    expect(
      result.props.posts[0].blockMap.block.text.value.value.properties
    ).toEqual(maps.get('second-0').block.text.value.value.properties)
    expect(JSON.stringify([...maps])).toBe(originals)
    expect(result.props.allPages).toBeUndefined()
    expect(result.revalidate).toBe(60)
  })

  test('preview disabled does not fetch any maps', async () => {
    fetchGlobalAllData.mockResolvedValue(fixture(false))
    const result = await getStaticProps({
      params: { page: '2' },
      locale: 'zh-CN'
    })
    expect(getPostBlocks).not.toHaveBeenCalled()
    expect(result.props.posts).toHaveLength(7)
    expect(result.props.posts.every(p => p.blockMap === undefined)).toBe(true)
  })
})
