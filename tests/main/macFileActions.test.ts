import { describe, it, expect, vi } from 'vitest'
import {
  parseFinderSelectionOutput,
  isProbablyTextFile,
  safeJoinFileName,
  createEmptyFile,
  findVSCodeAppPath,
  openInVSCode
} from '../../src/main/utils/macFileActions'

describe('parseFinderSelectionOutput', () => {
  it('空串返回空数组', () => {
    expect(parseFinderSelectionOutput('')).toEqual([])
    expect(parseFinderSelectionOutput('   ')).toEqual([])
  })

  it('按行拆分并 trim', () => {
    expect(parseFinderSelectionOutput('/tmp/a.txt\n/tmp/b.md\n')).toEqual([
      '/tmp/a.txt',
      '/tmp/b.md'
    ])
    expect(parseFinderSelectionOutput('  /tmp/a.txt  \n\n /tmp/b  ')).toEqual([
      '/tmp/a.txt',
      '/tmp/b'
    ])
  })
})

describe('isProbablyTextFile', () => {
  it('识别常见文本扩展名', () => {
    expect(isProbablyTextFile('/a/b/c.txt')).toBe(true)
    expect(isProbablyTextFile('/a/b/README.md')).toBe(true)
    expect(isProbablyTextFile('/a/b/app.vue')).toBe(true)
    expect(isProbablyTextFile('/a/b/index.ts')).toBe(true)
    expect(isProbablyTextFile('/a/b/config.json')).toBe(true)
  })

  it('拒绝二进制常见扩展名', () => {
    expect(isProbablyTextFile('/a/b/photo.png')).toBe(false)
    expect(isProbablyTextFile('/a/b/video.mp4')).toBe(false)
    expect(isProbablyTextFile('/a/b/archive.zip')).toBe(false)
    expect(isProbablyTextFile('/a/b/doc.pdf')).toBe(false)
  })

  it('识别无扩展名常见文本文件名', () => {
    expect(isProbablyTextFile('/proj/README')).toBe(true)
    expect(isProbablyTextFile('/proj/Makefile')).toBe(true)
    expect(isProbablyTextFile('/proj/Dockerfile')).toBe(true)
    expect(isProbablyTextFile('/proj/randomname')).toBe(false)
  })
})

describe('safeJoinFileName', () => {
  it('只用 basename，防路径穿越', () => {
    expect(safeJoinFileName('/Users/me/Docs', 'note.txt')).toBe('/Users/me/Docs/note.txt')
    expect(safeJoinFileName('/Users/me/Docs', '../etc/passwd')).toBe('/Users/me/Docs/passwd')
    expect(safeJoinFileName('/Users/me/Docs', '/abs/evil.txt')).toBe('/Users/me/Docs/evil.txt')
  })

  it('拒绝空/非法文件名', () => {
    expect(() => safeJoinFileName('/tmp', '  ')).toThrow('文件名无效')
    expect(() => safeJoinFileName('/tmp', '..')).toThrow('文件名无效')
  })
})

describe('createEmptyFile', () => {
  it('写入空内容', async () => {
    const writeFile = vi.fn(async () => undefined)
    await createEmptyFile('/tmp/demo/new.txt', {
      existsSync: (p) => p === '/tmp/demo',
      writeFile
    })
    expect(writeFile).toHaveBeenCalledWith('/tmp/demo/new.txt', '', 'utf-8')
  })

  it('父目录不存在时抛错', async () => {
    await expect(
      createEmptyFile('/no/such/dir/f.txt', {
        existsSync: () => false,
        writeFile: async () => undefined
      })
    ).rejects.toThrow('目录不存在')
  })
})

describe('findVSCodeAppPath', () => {
  it('在 /Applications 找到 VS Code', () => {
    const exists = vi.fn((p: string) => p === '/Applications/Visual Studio Code.app')
    expect(findVSCodeAppPath({ existsSync: exists, homedir: () => '/Users/test' })).toBe(
      '/Applications/Visual Studio Code.app'
    )
  })

  it('回退到 ~/Applications 与 Insiders', () => {
    const exists = vi.fn(
      (p: string) => p === '/Users/test/Applications/Visual Studio Code - Insiders.app'
    )
    expect(findVSCodeAppPath({ existsSync: exists, homedir: () => '/Users/test' })).toBe(
      '/Users/test/Applications/Visual Studio Code - Insiders.app'
    )
  })

  it('找不到返回 null', () => {
    expect(findVSCodeAppPath({ existsSync: () => false, homedir: () => '/Users/test' })).toBeNull()
  })
})

describe('openInVSCode', () => {
  it('用 open -a 打开已安装的 VS Code', async () => {
    const execFile = vi.fn(async () => ({ stdout: '', stderr: '' }))
    await openInVSCode('/tmp/hello.md', {
      existsSync: (p) => p === '/tmp/hello.md' || p === '/Applications/Visual Studio Code.app',
      statSync: () => ({ isDirectory: () => false }) as any,
      execFile: execFile as any,
      homedir: () => '/Users/test'
    })
    expect(execFile).toHaveBeenCalledWith('open', [
      '-a',
      '/Applications/Visual Studio Code.app',
      '/tmp/hello.md'
    ])
  })

  it('非文本文件拒绝', async () => {
    await expect(
      openInVSCode('/tmp/a.png', {
        existsSync: () => true,
        statSync: () => ({ isDirectory: () => false }) as any,
        execFile: async () => ({ stdout: '', stderr: '' }) as any
      })
    ).rejects.toThrow('文本/代码')
  })

  it('未安装 VS Code 时抛明确错误', async () => {
    await expect(
      openInVSCode('/tmp/a.txt', {
        existsSync: (p) => p === '/tmp/a.txt',
        statSync: () => ({ isDirectory: () => false }) as any,
        execFile: async () => {
          throw new Error('not found')
        },
        homedir: () => '/Users/test'
      })
    ).rejects.toThrow('未找到 Visual Studio Code')
  })

  it('目录拒绝', async () => {
    await expect(
      openInVSCode('/tmp/folder', {
        existsSync: () => true,
        statSync: () => ({ isDirectory: () => true }) as any,
        execFile: async () => ({ stdout: '', stderr: '' }) as any
      })
    ).rejects.toThrow('文件夹')
  })
})
