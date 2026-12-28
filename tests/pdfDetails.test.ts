import { describe, expect, it } from 'vitest'

import { DEFAULT_AUTHOR, NOTHING_TYPED, resolveDetails } from '../src/lib/pdfDetails'

describe('resolveDetails', () => {
  it('fills in the name, title and author when nothing is typed', () => {
    expect(resolveDetails(NOTHING_TYPED, "Learner's Handbook")).toEqual({
      fileName: "Learner's Handbook",
      details: {
        title: "Learner's Handbook",
        author: DEFAULT_AUTHOR,
        subject: '',
        keywords: ''
      }
    })
  })

  it('an emptied field goes back to the suggestion', () => {
    const typed = { ...NOTHING_TYPED, fileName: '  ', title: '', author: ' ' }
    const { fileName, details } = resolveDetails(typed, 'Handbook')
    expect([fileName, details.title, details.author]).toEqual([
      'Handbook',
      'Handbook',
      DEFAULT_AUTHOR
    ])
  })

  it('a new file name leaves the title alone', () => {
    const typed = { ...NOTHING_TYPED, fileName: 'handbook_final_3' }
    expect(resolveDetails(typed, 'Handbook').details.title).toBe('Handbook')
  })

  it('tidies the keywords', () => {
    const typed = { ...NOTHING_TYPED, keywords: ' teaching ,, PgCTL,' }
    expect(resolveDetails(typed, 'x').details.keywords).toBe('teaching, PgCTL')
  })
})
