import { execFile } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { promisify } from 'util'

const execFileAsync = promisify(execFile)

/** macOS 默认终端偏好 */
export type DefaultTerminal = 'ghostty' | 'iterm' | 'terminal'

export const DEFAULT_TERMINAL: DefaultTerminal = 'terminal'

const TERMINAL_LABELS: Record<DefaultTerminal, string> = {
  ghostty: 'Ghostty',
  iterm: 'iTerm2',
  terminal: '终端 (Terminal.app)'
}

/** 各终端在磁盘上可能的 .app 名称 */
const APP_BUNDLE_NAMES: Record<DefaultTerminal, string[]> = {
  ghostty: ['Ghostty.app'],
  iterm: ['iTerm.app', 'iTerm2.app'],
  terminal: ['Terminal.app']
}

export interface MacTerminalDeps {
  existsSync?: (p: string) => boolean
  homedir?: () => string
  execFile?: typeof execFileAsync
  getSettings?: () => { defaultTerminal?: unknown } | null | undefined
}

/**
 * 规范化 settings 中的 defaultTerminal，非法/缺省时回退 terminal
 */
export function resolveDefaultTerminal(value: unknown): DefaultTerminal {
  if (value === 'ghostty' || value === 'iterm' || value === 'terminal') {
    return value
  }
  return DEFAULT_TERMINAL
}

/**
 * 从 settings-general 文档读取默认终端
 */
export function getDefaultTerminalFromSettings(
  settings: { defaultTerminal?: unknown } | null | undefined
): DefaultTerminal {
  return resolveDefaultTerminal(settings?.defaultTerminal)
}

/**
 * 应用搜索根目录：/Applications、~/Applications，以及 Utilities / System 路径
 */
export function getTerminalAppSearchRoots(homedir: string = os.homedir()): string[] {
  return [
    '/Applications',
    path.join(homedir, 'Applications'),
    '/Applications/Utilities',
    '/System/Applications',
    '/System/Applications/Utilities'
  ]
}

/**
 * 查找首选终端 App 路径；不存在则返回 null
 */
export function findTerminalAppPath(
  preference: DefaultTerminal,
  deps: Pick<MacTerminalDeps, 'existsSync' | 'homedir'> = {}
): string | null {
  const existsSync = deps.existsSync ?? fs.existsSync
  const homedir = deps.homedir?.() ?? os.homedir()
  const roots = getTerminalAppSearchRoots(homedir)
  const names = APP_BUNDLE_NAMES[preference]

  for (const root of roots) {
    for (const name of names) {
      const candidate = path.join(root, name)
      if (existsSync(candidate)) {
        return candidate
      }
    }
  }
  return null
}

/**
 * 将多行 AppleScript 转为 osascript -e 参数列表，路径作为 argv 末项。
 */
function buildOsascriptArgv(scriptLines: string[], folderPath: string): string[] {
  const args: string[] = []
  for (const line of scriptLines) {
    args.push('-e', line)
  }
  args.push(folderPath)
  return args
}

/**
 * Terminal.app：
 * - 无窗口：do script → 新窗口并 cd
 * - 有窗口：do script in front window → 新标签并 cd
 */
export function buildTerminalOsascriptArgs(folderPath: string): string[] {
  return buildOsascriptArgv(
    [
      'on run argv',
      'set folderPath to item 1 of argv',
      'tell application "Terminal"',
      'activate',
      'if (count of windows) is 0 then',
      'do script "cd " & quoted form of folderPath',
      'else',
      'do script "cd " & quoted form of folderPath in front window',
      'end if',
      'end tell',
      'end run'
    ],
    folderPath
  )
}

/**
 * iTerm2：
 * - 无窗口：新建窗口
 * - 有窗口：在当前窗口新建标签
 * 然后在当前 session write text cd
 */
export function buildITermOsascriptArgs(folderPath: string): string[] {
  return buildOsascriptArgv(
    [
      'on run argv',
      'set folderPath to item 1 of argv',
      'tell application "iTerm"',
      'activate',
      'if (count of windows) = 0 then',
      'create window with default profile',
      'else',
      'tell current window',
      'create tab with default profile',
      'end tell',
      'end if',
      'tell current session of current window',
      'write text "cd " & quoted form of folderPath',
      'end tell',
      'end tell',
      'end run'
    ],
    folderPath
  )
}

/**
 * Ghostty（AppleScript API）：
 * - 无窗口：new window with configuration（带 initial working directory）
 * - 有窗口：new tab in front window with configuration
 */
export function buildGhosttyOsascriptArgs(folderPath: string): string[] {
  return buildOsascriptArgv(
    [
      'on run argv',
      'set folderPath to item 1 of argv',
      'tell application "Ghostty"',
      'activate',
      'set cfg to new surface configuration',
      'set initial working directory of cfg to folderPath',
      'if (count of windows) is 0 then',
      'new window with configuration cfg',
      'else',
      'new tab in front window with configuration cfg',
      'end if',
      'end tell',
      'end run'
    ],
    folderPath
  )
}

/**
 * @deprecated 保留导出名兼容旧测试；Ghostty 已改走 AppleScript 标签/窗口策略
 */
export function buildGhosttyOpenArgs(folderPath: string): string[] {
  return buildGhosttyOsascriptArgs(folderPath)
}

/**
 * 根据偏好构造打开命令（便于单测安全转义）
 * 三者均走 osascript，路径作为 argv 末项。
 */
export function buildOpenCommand(
  preference: DefaultTerminal,
  folderPath: string
): { bin: 'osascript'; args: string[] } {
  switch (preference) {
    case 'ghostty':
      return { bin: 'osascript', args: buildGhosttyOsascriptArgs(folderPath) }
    case 'iterm':
      return { bin: 'osascript', args: buildITermOsascriptArgs(folderPath) }
    case 'terminal':
    default:
      return { bin: 'osascript', args: buildTerminalOsascriptArgs(folderPath) }
  }
}

function missingAppError(preference: DefaultTerminal): Error {
  const label = TERMINAL_LABELS[preference]
  return new Error(`未找到 ${label}，请安装该应用或在设置中更换默认终端`)
}

/**
 * 按设置打开 macOS 终端并进入目标目录。
 * 已有窗口时新建标签；无窗口时新建窗口。
 * 首选 App 不存在时抛出明确错误，不静默降级。
 */
export async function openMacTerminal(
  folderPath: string,
  deps: MacTerminalDeps = {}
): Promise<void> {
  let preference: ReturnType<typeof getDefaultTerminalFromSettings>
  if (deps.getSettings) {
    preference = getDefaultTerminalFromSettings(deps.getSettings())
  } else {
    // 懒加载，避免工具模块在单测中硬依赖 Electron/LMDB
    const { default: databaseAPI } = await import('../api/shared/database')
    preference = getDefaultTerminalFromSettings(
      (databaseAPI.dbGet('settings-general') || {}) as { defaultTerminal?: unknown }
    )
  }
  const existsSync = deps.existsSync ?? fs.existsSync
  const homedir = deps.homedir ?? (() => os.homedir())
  const run = deps.execFile ?? execFileAsync

  const appPath = findTerminalAppPath(preference, { existsSync, homedir })
  if (!appPath) {
    throw missingAppError(preference)
  }

  const { bin, args } = buildOpenCommand(preference, folderPath)
  await run(bin, args)
}
