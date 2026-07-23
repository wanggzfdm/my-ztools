/**
 * macOS 应用本地化语言标签映射（纯函数，无 Electron/原生依赖）
 * 将 BCP 47 标签转换为 lproj 目录名 / loctable key 候选列表
 */

export interface ParsedBcp47 {
  lang: string
  script?: string
  region?: string
}

/**
 * 解析 BCP 47 语言标签（大小写不敏感）。
 * 例如: "zh-CN" / "zh-cn" / "zh-Hans-CN" / "en-US"
 *
 * 中文缺 script 时按 region 推断简繁体，兼容系统返回 zh-CN 而非 zh-Hans-CN 的情况。
 */
export function parseBcp47(tag: string): ParsedBcp47 {
  const parts = tag.split('-').filter(Boolean)
  const lang = (parts[0] || '').toLowerCase()
  let script: string | undefined
  let region: string | undefined

  for (let i = 1; i < parts.length; i++) {
    const p = parts[i]
    if (/^[A-Za-z]{4}$/.test(p)) {
      // Script subtag: Title case (Hans, Hant)
      script = p[0].toUpperCase() + p.slice(1).toLowerCase()
    } else if (/^[A-Za-z]{2}$/.test(p) || /^[0-9]{3}$/.test(p)) {
      // Region subtag: uppercase (CN, TW, US)
      region = p.toUpperCase()
    }
  }

  // 中文缺 script 时按 region 推断简繁体
  if (lang === 'zh' && !script && region) {
    if (region === 'CN' || region === 'SG') {
      script = 'Hans'
    } else if (region === 'TW' || region === 'HK' || region === 'MO') {
      script = 'Hant'
    }
  }

  return { lang, script, region }
}

// 将 BCP 47 语言标签转换为 macOS lproj 目录名候选列表
// 例如: "zh-Hans-CN" → ["zh-Hans", "zh-Hans_CN", "zh_CN", "zh"]
//       "zh-CN"      → ["zh-Hans", "zh-Hans_CN", "zh_CN", "zh"]  （关键修复）
//       "en-CN"      → ["en_CN", "en", "English"]
//       "ja-JP"      → ["ja_JP", "ja", "Japanese"]
export function bcp47ToLprojNames(tag: string): string[] {
  const candidates: string[] = []
  const { lang, script, region } = parseBcp47(tag)

  // 中文需要 script 信息来区分简繁体
  if (lang === 'zh' && script) {
    candidates.push(`zh-${script}`) // zh-Hans, zh-Hant
    if (region) {
      candidates.push(`zh-${script}_${region}`) // zh-Hans_CN
      candidates.push(`zh_${region}`) // zh_CN
    } else if (script === 'Hans') {
      candidates.push('zh_CN')
      candidates.push('zh_SG')
    } else if (script === 'Hant') {
      candidates.push('zh_TW')
      candidates.push('zh_HK')
      candidates.push('zh_MO')
    }
  }

  // 常见语言的传统 lproj 名称映射
  const legacyNames: Record<string, string> = {
    ja: 'Japanese',
    ko: 'Korean',
    fr: 'French',
    de: 'German',
    es: 'Spanish',
    it: 'Italian',
    pt: 'Portuguese',
    nl: 'Dutch',
    sv: 'Swedish',
    da: 'Danish',
    fi: 'Finnish',
    nb: 'Norwegian',
    pl: 'Polish',
    ru: 'Russian',
    en: 'English'
  }

  if (region) {
    candidates.push(`${lang}_${region}`) // en_US, ja_JP
  }
  candidates.push(lang) // en, ja, zh
  if (legacyNames[lang]) {
    candidates.push(legacyNames[lang]) // Japanese, English
  }

  return [...new Set(candidates)]
}

export function bcp47ToLoctableKeys(tag: string): string[] {
  const candidates: string[] = []
  const { lang, script, region } = parseBcp47(tag)

  if (lang === 'zh' && script) {
    if (region) {
      candidates.push(`zh_${region}`)
    }

    if (script === 'Hans') {
      candidates.push('zh_CN', 'zh_SG')
    } else if (script === 'Hant') {
      candidates.push('zh_TW', 'zh_HK', 'zh_MO')
    }

    // 部分 loctable 也可能使用 script 形式
    candidates.push(`zh-${script}`)
  } else if (region) {
    candidates.push(`${lang}_${region}`)
  }

  candidates.push(lang)
  return [...new Set(candidates)]
}
