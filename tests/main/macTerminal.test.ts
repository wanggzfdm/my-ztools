import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  resolveDefaultTerminal,
  getDefaultTerminalFromSettings,
  findTerminalAppPath,
  buildGhosttyOsascriptArgs,
  buildGhosttyOpenArgs,
  buildTerminalOsascriptArgs,
  buildITermOsascriptArgs,
  buildOpenCommand,
  openMacTerminal,
  DEFAULT_TERMINAL
} from '../../src/main/utils/macTerminal'

describe('macTerminal 偏好读取', () => {
  it('缺省 / 非法值回退 terminal', () => {
    expect(resolveDefaultTerminal(undefined)).toBe('terminal')
    expect(resolveDefaultTerminal(null)).toBe('terminal')
    expect(resolveDefaultTerminal('')).toBe('terminal')
    expect(resolveDefaultTerminal('foo')).toBe('terminal')
    expect(resolveDefaultTerminal(1)).toBe('terminal')
    expect(DEFAULT_TERMINAL).toBe('terminal')
  })

  it('接受显式 ghostty / iterm / terminal', () => {
    expect(resolveDefaultTerminal('ghostty')).toBe('ghostty')
    expect(resolveDefaultTerminal('iterm')).toBe('iterm')
    expect(resolveDefaultTerminal('terminal')).toBe('terminal')
  })

  it('从 settings 读取 defaultTerminal', () => {
    expect(getDefaultTerminalFromSettings(null)).toBe('terminal')
    expect(getDefaultTerminalFromSettings({})).toBe('terminal')
    expect(getDefaultTerminalFromSettings({ defaultTerminal: 'ghostty' })).toBe('ghostty')
    expect(getDefaultTerminalFromSettings({ defaultTerminal: 'iterm' })).toBe('iterm')
  })
})

describe('macTerminal App 检测', () => {
  it('在 /Applications 与 ~/Applications 查找', () => {
    const exists = vi.fn((p: string) => p === '/Users/test/Applications/Ghostty.app')
    const found = findTerminalAppPath('ghostty', {
      existsSync: exists,
      homedir: () => '/Users/test'
    })
    expect(found).toBe('/Users/test/Applications/Ghostty.app')
    expect(exists).toHaveBeenCalledWith('/Applications/Ghostty.app')
    expect(exists).toHaveBeenCalledWith('/Users/test/Applications/Ghostty.app')
  })

  it('iTerm 兼容 iTerm.app / iTerm2.app', () => {
    const exists = vi.fn((p: string) => p === '/Applications/iTerm2.app')
    expect(findTerminalAppPath('iterm', { existsSync: exists, homedir: () => '/Users/test' })).toBe(
      '/Applications/iTerm2.app'
    )
  })

  it('Terminal 可在 System Utilities 找到', () => {
    const exists = vi.fn((p: string) => p === '/System/Applications/Utilities/Terminal.app')
    expect(
      findTerminalAppPath('terminal', { existsSync: exists, homedir: () => '/Users/test' })
    ).toBe('/System/Applications/Utilities/Terminal.app')
  })

  it('不存在时返回 null', () => {
    expect(
      findTerminalAppPath('ghostty', {
        existsSync: () => false,
        homedir: () => '/Users/test'
      })
    ).toBeNull()
  })
})

describe('macTerminal 命令构造与路径安全', () => {
  const trickyPaths = [
    '/tmp/my folder',
    "/tmp/it's here",
    '/tmp/say "hello"',
    `/tmp/mix ' " spaces`
  ]

  function expectSafeArgv(args: string[], folderPath: string): void {
    expect(args[args.length - 1]).toBe(folderPath)
    // 路径不得被嵌入 -e 脚本字符串中
    expect(args.slice(0, -1).join(' ')).not.toContain(folderPath)
  }

  it('Terminal：无窗口新建窗口、有窗口新建标签；路径作为 argv 末项', () => {
    for (const p of trickyPaths) {
      const args = buildTerminalOsascriptArgs(p)
      expectSafeArgv(args, p)
      const script = args.join('\n')
      expect(script).toContain('quoted form of folderPath')
      expect(script).toContain('if (count of windows) is 0 then')
      expect(script).toContain('do script "cd " & quoted form of folderPath in front window')
    }
  })

  it('iTerm：无窗口新建窗口、有窗口新建标签', () => {
    for (const p of trickyPaths) {
      const args = buildITermOsascriptArgs(p)
      expectSafeArgv(args, p)
      const script = args.join('\n')
      expect(script).toContain('tell application "iTerm"')
      expect(script).toContain('create window with default profile')
      expect(script).toContain('create tab with default profile')
      expect(script).toContain('write text "cd " & quoted form of folderPath')
    }
  })

  it('Ghostty：无窗口 new window、有窗口 new tab，并设置 working directory', () => {
    for (const p of trickyPaths) {
      const args = buildGhosttyOsascriptArgs(p)
      expectSafeArgv(args, p)
      const script = args.join('\n')
      expect(script).toContain('tell application "Ghostty"')
      expect(script).toContain('new surface configuration')
      expect(script).toContain('set initial working directory of cfg to folderPath')
      expect(script).toContain('new window with configuration cfg')
      expect(script).toContain('new tab in front window with configuration cfg')
    }
    // 兼容旧导出名
    expect(buildGhosttyOpenArgs('/tmp/a')).toEqual(buildGhosttyOsascriptArgs('/tmp/a'))
  })

  it('buildOpenCommand 三者均走 osascript', () => {
    expect(buildOpenCommand('ghostty', '/tmp/a').bin).toBe('osascript')
    expect(buildOpenCommand('iterm', '/tmp/a').bin).toBe('osascript')
    expect(buildOpenCommand('terminal', '/tmp/a').bin).toBe('osascript')
    expect(buildOpenCommand('ghostty', '/tmp/a').args).toEqual(buildGhosttyOsascriptArgs('/tmp/a'))
    expect(buildOpenCommand('iterm', '/tmp/a').args).toEqual(buildITermOsascriptArgs('/tmp/a'))
    expect(buildOpenCommand('terminal', '/tmp/a').args).toEqual(
      buildTerminalOsascriptArgs('/tmp/a')
    )
  })
})

describe('openMacTerminal 分发与错误', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('按 ghostty 偏好调用 osascript（标签/窗口策略）', async () => {
    const execFile = vi.fn(async () => ({ stdout: '', stderr: '' }))
    await openMacTerminal('/tmp/my dir', {
      getSettings: () => ({ defaultTerminal: 'ghostty' }),
      existsSync: (p) => p.endsWith('Ghostty.app'),
      homedir: () => '/Users/test',
      execFile: execFile as never
    })
    expect(execFile).toHaveBeenCalledTimes(1)
    const [bin, args] = execFile.mock.calls[0]
    expect(bin).toBe('osascript')
    expect(args).toEqual(buildGhosttyOsascriptArgs('/tmp/my dir'))
  })

  it('按 iterm 偏好调用 osascript', async () => {
    const execFile = vi.fn(async () => ({ stdout: '', stderr: '' }))
    await openMacTerminal(`/tmp/it's "quoted"`, {
      getSettings: () => ({ defaultTerminal: 'iterm' }),
      existsSync: (p) => p.endsWith('iTerm.app'),
      homedir: () => '/Users/test',
      execFile: execFile as never
    })
    const [bin, args] = execFile.mock.calls[0]
    expect(bin).toBe('osascript')
    expect(args).toEqual(buildITermOsascriptArgs(`/tmp/it's "quoted"`))
  })

  it('缺省偏好走 Terminal.app', async () => {
    const execFile = vi.fn(async () => ({ stdout: '', stderr: '' }))
    await openMacTerminal('/Users/me/Projects', {
      getSettings: () => ({}),
      existsSync: (p) => p.endsWith('Terminal.app'),
      homedir: () => '/Users/test',
      execFile: execFile as never
    })
    const [bin, args] = execFile.mock.calls[0]
    expect(bin).toBe('osascript')
    expect(args).toEqual(buildTerminalOsascriptArgs('/Users/me/Projects'))
  })

  it('首选 App 不存在时抛出明确错误，不静默降级', async () => {
    const execFile = vi.fn(async () => ({ stdout: '', stderr: '' }))
    await expect(
      openMacTerminal('/tmp', {
        getSettings: () => ({ defaultTerminal: 'ghostty' }),
        existsSync: () => false,
        homedir: () => '/Users/test',
        execFile: execFile as never
      })
    ).rejects.toThrow(/未找到 Ghostty/)
    expect(execFile).not.toHaveBeenCalled()
  })

  it('iTerm 不存在时错误信息包含 iTerm2', async () => {
    await expect(
      openMacTerminal('/tmp', {
        getSettings: () => ({ defaultTerminal: 'iterm' }),
        existsSync: () => false,
        homedir: () => '/Users/test',
        execFile: vi.fn() as never
      })
    ).rejects.toThrow(/iTerm2/)
  })
})
