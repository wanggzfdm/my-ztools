import { execFile } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { promisify } from 'util'

const execFileAsync = promisify(execFile)

/** 常见文本/代码扩展名（小写，不含点） */
export const TEXT_FILE_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'json',
  'jsonc',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'ts',
  'tsx',
  'vue',
  'svelte',
  'css',
  'scss',
  'less',
  'sass',
  'html',
  'htm',
  'xml',
  'yaml',
  'yml',
  'toml',
  'ini',
  'cfg',
  'conf',
  'env',
  'log',
  'csv',
  'tsv',
  'py',
  'rb',
  'go',
  'rs',
  'java',
  'kt',
  'kts',
  'c',
  'cc',
  'cpp',
  'h',
  'hpp',
  'cs',
  'swift',
  'm',
  'mm',
  'php',
  'sh',
  'bash',
  'zsh',
  'fish',
  'ps1',
  'bat',
  'cmd',
  'sql',
  'graphql',
  'gql',
  'r',
  'pl',
  'pm',
  'lua',
  'dart',
  'scala',
  'clj',
  'edn',
  'ex',
  'exs',
  'erl',
  'hrl',
  'hs',
  'elm',
  'nim',
  'zig',
  'cmake',
  'make',
  'makefile',
  'dockerfile',
  'gitignore',
  'gitattributes',
  'editorconfig',
  'npmrc',
  'prettierrc',
  'eslintrc',
  'babelrc',
  'lock',
  'plist',
  'strings',
  'properties',
  'gradle',
  'pom',
  'svg',
  'rtf',
  'tex',
  'rst',
  'adoc',
  'org'
])

/** VS Code 相关 .app 名称（按优先级） */
export const VSCODE_APP_NAMES = [
  'Visual Studio Code.app',
  'Visual Studio Code - Insiders.app',
  'Code.app'
] as const

export interface MacFileActionDeps {
  existsSync?: (p: string) => boolean
  statSync?: (p: string) => fs.Stats
  writeFile?: (p: string, data: string, encoding: BufferEncoding) => Promise<void>
  execFile?: typeof execFileAsync
  homedir?: () => string
}

/**
 * 解析 Finder selection 脚本 stdout 为绝对路径列表
 * 空串 / 仅空白 → []
 */
export function parseFinderSelectionOutput(stdout: string): string[] {
  if (!stdout || !stdout.trim()) {
    return []
  }
  return stdout
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
}

/**
 * 是否像文本文件（按扩展名；无扩展名时视为文本以便打开 README 等）
 */
export function isProbablyTextFile(filePath: string): boolean {
  const base = path.basename(filePath)
  // 无扩展名：常见无后缀文本名
  if (!base.includes('.')) {
    const lower = base.toLowerCase()
    return (
      lower === 'readme' ||
      lower === 'license' ||
      lower === 'makefile' ||
      lower === 'dockerfile' ||
      lower === 'gemfile' ||
      lower === 'rakefile' ||
      lower === 'procfile' ||
      lower === 'changelog' ||
      lower === 'authors' ||
      lower === 'copying'
    )
  }

  // 处理 .eslintrc / .prettierrc 等以点开头的配置
  if (base.startsWith('.') && !base.slice(1).includes('.')) {
    const name = base.slice(1).toLowerCase()
    return TEXT_FILE_EXTENSIONS.has(name) || name.endsWith('rc')
  }

  const ext = path.extname(filePath).slice(1).toLowerCase()
  if (!ext) return false
  return TEXT_FILE_EXTENSIONS.has(ext)
}

/**
 * 安全拼接目录与用户给定文件名，防止路径穿越
 */
export function safeJoinFileName(dir: string, fileName: string): string {
  const base = path.basename(fileName.trim())
  if (!base || base === '.' || base === '..') {
    throw new Error('文件名无效')
  }
  return path.join(dir, base)
}

/**
 * 创建空文件；若已存在则抛错（SaveDialog 通常已处理覆盖确认）
 */
export async function createEmptyFile(
  filePath: string,
  deps: Pick<MacFileActionDeps, 'writeFile' | 'existsSync'> = {}
): Promise<void> {
  const writeFile =
    deps.writeFile ?? ((p, data, encoding) => fs.promises.writeFile(p, data, encoding))
  const existsSync = deps.existsSync ?? fs.existsSync

  const parent = path.dirname(filePath)
  if (!existsSync(parent)) {
    throw new Error(`目录不存在: ${parent}`)
  }

  await writeFile(filePath, '', 'utf-8')
}

/**
 * 在常见安装位置查找 VS Code.app
 */
export function findVSCodeAppPath(
  deps: Pick<MacFileActionDeps, 'existsSync' | 'homedir'> = {}
): string | null {
  const existsSync = deps.existsSync ?? fs.existsSync
  const homedir = deps.homedir?.() ?? os.homedir()
  const roots = ['/Applications', path.join(homedir, 'Applications')]

  for (const root of roots) {
    for (const name of VSCODE_APP_NAMES) {
      const candidate = path.join(root, name)
      if (existsSync(candidate)) {
        return candidate
      }
    }
  }
  return null
}

/**
 * 用 VS Code 打开文件（macOS）
 * 优先 open -a <app>，回退 PATH 中的 code / code-insiders
 */
export async function openInVSCode(filePath: string, deps: MacFileActionDeps = {}): Promise<void> {
  if (!filePath || typeof filePath !== 'string') {
    throw new Error('文件路径无效')
  }

  const existsSync = deps.existsSync ?? fs.existsSync
  const statSync = deps.statSync ?? fs.statSync
  const run = deps.execFile ?? execFileAsync

  if (!existsSync(filePath)) {
    throw new Error(`文件不存在: ${filePath}`)
  }

  try {
    const st = statSync(filePath)
    if (st.isDirectory()) {
      throw new Error('请选择文件而非文件夹')
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('请选择')) {
      throw error
    }
    throw new Error(`无法读取文件: ${filePath}`)
  }

  if (!isProbablyTextFile(filePath)) {
    throw new Error('当前仅支持打开文本/代码类文件')
  }

  const appPath = findVSCodeAppPath({
    existsSync,
    homedir: deps.homedir
  })

  if (appPath) {
    // open -a 接受 .app 路径或名称
    await run('open', ['-a', appPath, filePath])
    return
  }

  // 回退 CLI
  for (const bin of ['code', 'code-insiders']) {
    try {
      await run(bin, [filePath])
      return
    } catch {
      // try next
    }
  }

  throw new Error('未找到 Visual Studio Code，请先安装或将 code 命令加入 PATH')
}
