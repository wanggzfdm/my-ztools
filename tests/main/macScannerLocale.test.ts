import { describe, it, expect } from 'vitest'
import {
  parseBcp47,
  bcp47ToLprojNames,
  bcp47ToLoctableKeys
} from '../../src/main/core/commandScanner/macScannerLocale'

describe('parseBcp47', () => {
  it('应解析带 script 与 region 的标签', () => {
    expect(parseBcp47('zh-Hans-CN')).toEqual({ lang: 'zh', script: 'Hans', region: 'CN' })
    expect(parseBcp47('zh-Hant-TW')).toEqual({ lang: 'zh', script: 'Hant', region: 'TW' })
  })

  it('应在中文仅有 region 时推断 script', () => {
    expect(parseBcp47('zh-CN')).toEqual({ lang: 'zh', script: 'Hans', region: 'CN' })
    expect(parseBcp47('zh-SG')).toEqual({ lang: 'zh', script: 'Hans', region: 'SG' })
    expect(parseBcp47('zh-TW')).toEqual({ lang: 'zh', script: 'Hant', region: 'TW' })
    expect(parseBcp47('zh-HK')).toEqual({ lang: 'zh', script: 'Hant', region: 'HK' })
    expect(parseBcp47('zh-MO')).toEqual({ lang: 'zh', script: 'Hant', region: 'MO' })
  })

  it('应大小写不敏感', () => {
    expect(parseBcp47('zh-cn')).toEqual({ lang: 'zh', script: 'Hans', region: 'CN' })
    expect(parseBcp47('ZH-HANS-CN')).toEqual({ lang: 'zh', script: 'Hans', region: 'CN' })
    expect(parseBcp47('en-us')).toEqual({ lang: 'en', script: undefined, region: 'US' })
  })
})

describe('bcp47ToLprojNames', () => {
  it('zh-CN / zh-cn 应包含 zh-Hans 与 zh_CN', () => {
    for (const tag of ['zh-CN', 'zh-cn']) {
      const names = bcp47ToLprojNames(tag)
      expect(names).toContain('zh-Hans')
      expect(names).toContain('zh_CN')
      expect(names).toContain('zh')
      // 应优先考虑简体 script 形式
      expect(names.indexOf('zh-Hans')).toBeLessThan(names.indexOf('zh'))
    }
  })

  it('zh-TW 应包含 zh-Hant 与 zh_TW', () => {
    const names = bcp47ToLprojNames('zh-TW')
    expect(names).toContain('zh-Hant')
    expect(names).toContain('zh_TW')
    expect(names).toContain('zh')
  })

  it('zh-Hans-CN 既有行为应保留', () => {
    const names = bcp47ToLprojNames('zh-Hans-CN')
    expect(names).toContain('zh-Hans')
    expect(names).toContain('zh-Hans_CN')
    expect(names).toContain('zh_CN')
    expect(names).toContain('zh')
  })

  it('zh-Hant 无 region 时应回退到常见繁体区域', () => {
    const names = bcp47ToLprojNames('zh-Hant')
    expect(names).toContain('zh-Hant')
    expect(names).toContain('zh_TW')
    expect(names).toContain('zh_HK')
    expect(names).toContain('zh_MO')
  })

  it('en-US 不受影响', () => {
    const names = bcp47ToLprojNames('en-US')
    expect(names).toContain('en_US')
    expect(names).toContain('en')
    expect(names).toContain('English')
    expect(names).not.toContain('zh-Hans')
    expect(names).not.toContain('zh_CN')
  })

  it('ja-JP 应保留 legacy 名称', () => {
    const names = bcp47ToLprojNames('ja-JP')
    expect(names).toContain('ja_JP')
    expect(names).toContain('ja')
    expect(names).toContain('Japanese')
  })
})

describe('bcp47ToLoctableKeys', () => {
  it('zh-CN 应映射到 zh_CN / zh 等简体 key', () => {
    const keys = bcp47ToLoctableKeys('zh-CN')
    expect(keys).toContain('zh_CN')
    expect(keys).toContain('zh')
    expect(keys).toContain('zh-Hans')
  })

  it('zh-cn 大小写不敏感', () => {
    const keys = bcp47ToLoctableKeys('zh-cn')
    expect(keys).toContain('zh_CN')
    expect(keys).toContain('zh')
  })

  it('zh-TW 应映射到繁体 key', () => {
    const keys = bcp47ToLoctableKeys('zh-TW')
    expect(keys).toContain('zh_TW')
    expect(keys).toContain('zh')
    expect(keys).toContain('zh-Hant')
  })

  it('zh-Hans-CN 既有行为应保留', () => {
    const keys = bcp47ToLoctableKeys('zh-Hans-CN')
    expect(keys).toContain('zh_CN')
    expect(keys).toContain('zh_SG')
    expect(keys).toContain('zh')
  })

  it('en-US 不受影响', () => {
    const keys = bcp47ToLoctableKeys('en-US')
    expect(keys).toContain('en_US')
    expect(keys).toContain('en')
    expect(keys).not.toContain('zh_CN')
  })
})
