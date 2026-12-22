// 自定义名称（文件名 / 目录名）应用逻辑测试
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import {
  parseUriList,
  isBitTorrentUri,
  getOutOptionIgnoreReason,
  canApplyOutOption,
  omitOutOption,
  getCustomNameTarget,
  joinDirName,
  applyCustomName
} from '../src/shared/utils/taskOptions'

describe('parseUriList', () => {
  it('splits lines, trims whitespace and drops blank lines', () => {
    assert.deepEqual(
      parseUriList('  https://a.com/1.zip  \n\n  \nhttps://b.com/2.zip\n'),
      ['https://a.com/1.zip', 'https://b.com/2.zip']
    )
  })

  it('returns an empty list for blank input', () => {
    assert.deepEqual(parseUriList(''), [])
    assert.deepEqual(parseUriList('   \n\t\n'), [])
  })
})

describe('isBitTorrentUri', () => {
  it('recognizes magnet links case-insensitively and ignores surrounding whitespace', () => {
    assert.equal(isBitTorrentUri('magnet:?xt=urn:btih:abc'), true)
    assert.equal(isBitTorrentUri('  MAGNET:?xt=urn:btih:abc '), true)
  })

  it('rejects non-magnet links', () => {
    assert.equal(isBitTorrentUri('https://example.com/file.torrent'), false)
    assert.equal(isBitTorrentUri('ftp://example.com/file.zip'), false)
  })
})

describe('getOutOptionIgnoreReason', () => {
  it('allows a single HTTP link and an empty list', () => {
    assert.equal(getOutOptionIgnoreReason(['https://example.com/a.zip']), null)
    assert.equal(getOutOptionIgnoreReason([]), null)
  })

  it('reports multiple links, regardless of protocol', () => {
    assert.equal(
      getOutOptionIgnoreReason(['https://example.com/a.zip', 'https://example.com/b.zip']),
      'multipleUris'
    )
  })

  it('reports a single magnet link as BitTorrent', () => {
    assert.equal(getOutOptionIgnoreReason(['magnet:?xt=urn:btih:abc']), 'bitTorrent')
  })

  it('prefers the multiple-links reason when several magnets are given', () => {
    assert.equal(
      getOutOptionIgnoreReason(['magnet:?xt=urn:btih:a', 'magnet:?xt=urn:btih:b']),
      'multipleUris'
    )
  })
})

describe('canApplyOutOption', () => {
  it('is the negation of an ignore reason', () => {
    assert.equal(canApplyOutOption(['https://example.com/a.zip']), true)
    assert.equal(canApplyOutOption(['https://example.com/a.zip', 'https://example.com/b.zip']), false)
    assert.equal(canApplyOutOption(['magnet:?xt=urn:btih:abc']), false)
  })
})

describe('omitOutOption', () => {
  it('removes out while keeping every other option untouched', () => {
    const original = { dir: '/downloads', out: 'renamed.zip', split: '8' }
    const result = omitOutOption(original)

    assert.deepEqual(result, { dir: '/downloads', split: '8' })
    assert.equal('out' in result, false)
  })

  it('does not mutate the original options object', () => {
    const original = { dir: '/downloads', out: 'renamed.zip' }
    omitOutOption(original)

    assert.deepEqual(original, { dir: '/downloads', out: 'renamed.zip' })
  })

  it('returns the same object when out is absent', () => {
    const original = { dir: '/downloads' }
    assert.equal(omitOutOption(original), original)
  })
})

describe('getCustomNameTarget', () => {
  it('targets the file name only for exactly one non-magnet link', () => {
    assert.equal(getCustomNameTarget(['https://example.com/a.zip']), 'file')
  })

  it('targets a directory for multiple links or magnet links', () => {
    assert.equal(getCustomNameTarget(['https://example.com/a.zip', 'https://example.com/b.zip']), 'directory')
    assert.equal(getCustomNameTarget(['magnet:?xt=urn:btih:abc']), 'directory')
  })

  it('defaults to the file name before any link is entered', () => {
    assert.equal(getCustomNameTarget([]), 'file')
  })
})

describe('joinDirName', () => {
  it('appends one level under dir and strips trailing slashes', () => {
    assert.equal(joinDirName('/downloads', 'movies'), '/downloads/movies')
    assert.equal(joinDirName('/downloads/', 'movies'), '/downloads/movies')
    assert.equal(joinDirName('/downloads///', 'movies'), '/downloads/movies')
  })

  it('returns the bare name when dir is empty', () => {
    assert.equal(joinDirName('', 'movies'), 'movies')
  })
})

describe('applyCustomName', () => {
  it('writes a file target into out and trims the name', () => {
    const result = applyCustomName({ dir: '/downloads', split: '8' }, '  renamed.zip  ', 'file', '/downloads')

    assert.deepEqual(result, { dir: '/downloads', split: '8', out: 'renamed.zip' })
  })

  it('writes a directory target as a subdirectory of the given dir', () => {
    const result = applyCustomName({ dir: '/data' }, 'batch-01', 'directory', '/downloads')

    assert.deepEqual(result, { dir: '/data/batch-01' })
    assert.equal('out' in result, false)
  })

  it('falls back to the base dir when dir is blank or missing', () => {
    assert.deepEqual(applyCustomName({ dir: '' }, 'batch', 'directory', '/downloads'), { dir: '/downloads/batch' })
    assert.deepEqual(applyCustomName({}, 'batch', 'directory', '/downloads'), { dir: '/downloads/batch' })
  })

  it('drops a stale out option when targeting a directory', () => {
    const result = applyCustomName({ dir: '/data', out: 'old.zip' }, 'batch', 'directory', '/downloads')

    assert.deepEqual(result, { dir: '/data/batch' })
  })

  it('returns the options untouched for a blank name', () => {
    const options = { dir: '/data', out: 'keep.zip' }

    assert.equal(applyCustomName(options, '   ', 'file', '/downloads'), options)
    assert.equal(applyCustomName(options, '', 'directory', '/downloads'), options)
  })

  it('never mutates the input options', () => {
    const original = { dir: '/data', out: 'old.zip' }
    applyCustomName(original, 'batch', 'directory', '/downloads')

    assert.deepEqual(original, { dir: '/data', out: 'old.zip' })
  })
})
