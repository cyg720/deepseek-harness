/**
 * Shared filesystem path helpers for DeepSeek Harness user data.
 *
 * DeepSeek Harness 用户数据共用的文件系统路径助手。
 *
 * @module @deepseek-ai/dsh-home-paths
 */

import { opendir, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'

/**
 * Directory name for the default DeepSeek Harness home under the OS home.
 * 操作系统用户主目录下默认 DeepSeek Harness 主目录的目录名。
 */
export const DSH_HOME_DIR_NAME = '.dsh'

/**
 * Stable user-facing display form for the default DeepSeek Harness home.
 * 默认 DeepSeek Harness 主目录稳定的用户可见展示形式。
 */
export const DEFAULT_DSH_HOME_DISPLAY = `~/${DSH_HOME_DIR_NAME}`

/**
 * Environment variable that overrides the default DeepSeek Harness home.
 * 覆盖默认 DeepSeek Harness 主目录的环境变量。
 */
export const DSH_HOME_ENV = 'DSH_HOME'

/**
 * Directory name for the default shared agent configuration root under the OS home.
 * 操作系统用户主目录下默认共享 agent 配置根的目录名。
 */
export const AGENTS_HOME_DIR_NAME = '.agents'

/**
 * Stable user-facing display form for the default shared agent configuration root.
 * 默认共享 agent 配置根稳定的用户可见展示形式。
 */
export const DEFAULT_AGENTS_HOME_DISPLAY = `~/${AGENTS_HOME_DIR_NAME}`

/**
 * Environment variable that overrides the default shared agent configuration root.
 * 覆盖默认共享 agent 配置根的环境变量。
 */
export const AGENTS_HOME_ENV = 'DSH_AGENTS_HOME'

/**
 * Give a native filesystem watcher one canonical spelling of a path, even
 * when its final components do not exist yet. The deepest existing ancestor
 * is resolved through {@link realpath}; when a suffix is missing, that
 * ancestor is also proved to be an enumerable directory before the suffix is
 * restored. This prevents Windows from treating a regular-file ancestor as
 * ordinary absence, and prevents short-name aliases from being mixed with
 * long paths emitted by the native watcher backend.
 *
 * 为原生文件系统监视器给出路径的唯一规范拼写，即使末尾组件尚不存在。
 * 最深的存在祖先目录通过 {@link realpath} 解析；后缀缺失时，还会先证明该
 * 祖先目录是可枚举目录，再恢复后缀。这样可避免 Windows 把普通文件祖先当作
 * 普通缺失处理，也可避免短名别名与原生监视后端输出的长路径混用。
 *
 * @param path - Watch target or root, resolved against the current directory.
 * 监视目标或根目录，按当前目录解析。
 * @returns the target with its existing ancestor canonicalized.
 * 已存在祖先目录被规范化后的目标路径。
 * @throws when ancestor traversal encounters an error other than absence, or
 * the existing ancestor of a missing suffix is not an enumerable directory.
 * 当遍历祖先目录遇到“不存在”以外的错误，或缺失后缀的已存在祖先目录不是可枚举目录时抛出。
 */
export async function canonicalizeWatchPath(path: string): Promise<string> {
  let current = resolve(path)
  const missing: string[] = []
  while (true) {
    try {
      const canonical = await realpath(current)
      if (missing.length > 0) {
        // A Windows file-as-parent probe reports ENOENT. Opening the resolved
        // ancestor preserves the cross-platform directory requirement.
        // Windows 下“父路径是普通文件”的探测会报 ENOENT；打开解析后的祖先目录，
        // 才能保留跨平台要求的“必须是目录”这一条件。
        const directory = await opendir(canonical)
        await directory.close()
      }
      return join(canonical, ...missing.reverse())
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      const parent = dirname(current)
      // 文件系统根一定存在，因此遍历会在到达该守卫之前结束。
      /* v8 ignore next -- a filesystem root exists, so traversal resolves before this guard */
      if (parent === current) throw error
      missing.push(basename(current))
      current = parent
    }
  }
}

/**
 * Resolve the default DeepSeek Harness home using Node's platform path rules.
 * 使用 Node 的平台路径规则解析默认的 DeepSeek Harness 主目录。
 * @returns the absolute default harness home path.
 * 默认 harness 主目录的绝对路径。
 */
export function defaultDshHome(): string {
  return join(homedir(), DSH_HOME_DIR_NAME)
}

/**
 * Resolve the default shared agent configuration root using Node's platform path rules.
 * 使用 Node 的平台路径规则解析默认的共享 agent 配置根。
 * @returns the absolute default shared agent configuration root.
 * 默认共享 agent 配置根的绝对路径。
 */
export function defaultAgentsHome(): string {
  return join(homedir(), AGENTS_HOME_DIR_NAME)
}

/**
 * Expand supported tilde prefixes against the operating-system home.
 * 按操作系统用户主目录展开受支持的波浪号前缀。
 * @param path - configured path that may begin with `~`, `~/`, or `~\`.
 * 可能以 `~`、`~/` 或 `~\` 开头的配置路径。
 * @returns the expanded path, or the original value when no supported prefix is present.
 * 展开后的路径；没有受支持的前缀时返回原值。
 */
export function expandHomePath(path: string): string {
  if (path === '~') return homedir()
  if (path.startsWith('~/') || path.startsWith('~\\')) return join(homedir(), path.slice(2))
  return path
}

/**
 * Resolve one user-data root from an explicit path, an environment override, and a default.
 * 依据显式路径、环境变量覆盖和默认值，解析一个用户数据根目录。
 * @param configured - explicit path, which has highest precedence.
 * 显式路径，优先级最高。
 * @param env - environment mapping to read.
 * 用于读取环境变量的映射。
 * @param envName - environment variable that overrides the default.
 * 覆盖默认值的环境变量名。
 * @param fallback - default root, used when neither the explicit path nor the environment provides one.
 * 默认根目录；显式路径和环境变量都未提供时使用。
 * @returns the normalized absolute root.
 * 规范化后的绝对根目录路径。
 */
function resolveRoot(
  configured: string | undefined,
  env: Record<string, string | undefined>,
  envName: string,
  fallback: () => string,
): string {
  const fromEnv = env[envName]
  const selected = configured ?? (fromEnv !== undefined && fromEnv.trim().length > 0 ? fromEnv : fallback())
  return resolve(expandHomePath(selected))
}

/**
 * Label one resolved user-data root symbolically for user-facing display.
 * 以符号形式标记一个已解析的用户数据根目录，供用户可见展示。
 * @param resolvedRoot - absolute path returned by the matching resolver.
 * 对应解析函数返回的绝对路径。
 * @param defaultRoot - absolute default root whose symbolic label applies to a match.
 * 与解析结果匹配时套用符号标签的默认根目录绝对路径。
 * @param defaultLabel - symbolic label for the default root.
 * 默认根目录的符号标签。
 * @param envName - environment variable name that labels any other root.
 * 用于标记其他根目录的环境变量名。
 * @returns the symbolic label.
 * 符号标签。
 */
function rootDisplay(resolvedRoot: string, defaultRoot: string, defaultLabel: string, envName: string): string {
  return resolvedRoot === resolve(defaultRoot) ? defaultLabel : `$${envName}`
}

/**
 * Resolve the single-root DeepSeek Harness home.
 *
 * Precedence, highest first: an explicit configured path, `$DSH_HOME`, then
 * `~/.dsh`. The harness keeps all user data under one root. An empty or
 * whitespace-only `$DSH_HOME` is treated as unset, so a blank override never
 * resolves the home to the current working directory.
 *
 * 解析单根目录的 DeepSeek Harness 主目录。
 *
 * 优先级由高到低：显式配置的路径、`$DSH_HOME`、`~/.dsh`。harness 把所有用户
 * 数据保存在同一个根目录下。空字符串或仅含空白的 `$DSH_HOME` 视为未设置，
 * 因此空覆盖值绝不会把主目录解析到当前工作目录。
 *
 * @param configured - explicit harness-home override, which has highest precedence.
 * 显式的 harness 主目录覆盖值，优先级最高。
 * @param env - environment mapping used to read `DSH_HOME`.
 * 用于读取 `DSH_HOME` 的环境变量映射。
 * @returns the normalized absolute harness home path.
 * 规范化后的绝对 harness 主目录路径。
 */
export function resolveDshHome(configured?: string, env: Record<string, string | undefined> = process.env): string {
  return resolveRoot(configured, env, DSH_HOME_ENV, defaultDshHome)
}

/**
 * Resolve the shared agent configuration root.
 *
 * Precedence, highest first: an explicit configured path, `$DSH_AGENTS_HOME`,
 * then `~/.agents`. The root holds configuration shared with other agent tools,
 * so it stays independent of the DeepSeek Harness home. An empty or
 * whitespace-only `$DSH_AGENTS_HOME` is treated as unset, so a blank override
 * never resolves the root to the current working directory.
 *
 * 解析共享 agent 配置根。
 *
 * 优先级由高到低：显式配置的路径、`$DSH_AGENTS_HOME`、`~/.agents`。该根目录
 * 存放与其他 agent 工具共享的配置，因此独立于 DeepSeek Harness 主目录。
 * 空字符串或仅含空白的 `$DSH_AGENTS_HOME` 视为未设置，因此空覆盖值绝不会把
 * 该根目录解析到当前工作目录。
 *
 * @param configured - explicit shared-root override, which has highest precedence.
 * 显式的共享根目录覆盖值，优先级最高。
 * @param env - environment mapping used to read `DSH_AGENTS_HOME`.
 * 用于读取 `DSH_AGENTS_HOME` 的环境变量映射。
 * @returns the normalized absolute shared agent configuration root.
 * 规范化后的绝对共享 agent 配置根路径。
 */
export function resolveAgentsHome(configured?: string, env: Record<string, string | undefined> = process.env): string {
  return resolveRoot(configured, env, AGENTS_HOME_ENV, defaultAgentsHome)
}

/**
 * Join path segments onto the resolved DeepSeek Harness home. It addresses the
 * existing top-level entries; a new path uses {@link dshPath} with its category.
 * 把路径片段拼接到已解析的 DeepSeek Harness 主目录上。它面向已存在的顶层条目；
 * 新路径应改用带类别的 {@link dshPath}。
 * @param segments - path segments appended to the Harness home; an empty list returns the home itself.
 * 追加到 harness 主目录后的路径片段；传入空列表时返回主目录本身。
 * @returns the normalized absolute joined path.
 * 规范化后的绝对拼接路径。
 */
export function dshHomePath(...segments: string[]): string {
  return join(resolveDshHome(), ...segments)
}

/**
 * Join path segments onto the resolved Harness home's `cache` directory without
 * creating it; no arguments returns the directory itself.
 * 把路径片段拼接到已解析 harness 主目录的 `cache` 目录，且不会创建它；
 * 无参数时返回该目录本身。
 * @param optionsOrSegment - explicit home override, or the first path segment;
 * omission uses the default home resolution.
 * 显式的 home 覆盖值，或第一个路径片段；省略时使用默认的 home 解析。
 * @param segments - additional path segments after the first child, if any.
 * 第一个子项之后的其他路径片段（如有）。
 * @returns the normalized absolute cache path.
 * 规范化后的绝对 cache 路径。
 */
export function dshCachePath(optionsOrSegment: { dshHome?: string } | string = {}, ...segments: string[]): string {
  if (typeof optionsOrSegment === 'string') return dshPath('cache', optionsOrSegment, ...segments)
  return dshPath({ category: 'cache', dshHome: optionsOrSegment.dshHome }, ...segments)
}

/**
 * Category directory under the Harness home, named after the XDG Base Directory
 * kinds. A new file kept under `$DSH_HOME` belongs to exactly one category, and
 * the category directory name equals the category. Existing top-level entries,
 * such as `sessions/`, `profiles/`, and `.credentials.yaml`, keep their current
 * locations; the
 * [home path categories proposal](../../../../.agents/notes/proposed/architecture/2026-11-04-dsh-home-path-categories.md)
 * lists every path and its category:
 *
 * - `config`: files a person writes or edits to configure the harness.
 * - `data`: durable records whose loss loses user work, sign-ins, or installed
 *   software, such as Sessions, profiles, attachments, credentials, and runtimes.
 * - `state`: records that persist across runs but whose loss only resets
 *   history or derived indexes, such as logs, upload indexes, and ids.
 * - `cache`: content that can be rebuilt or downloaded again.
 * - `backup`: backup archives the harness writes; deleting them never affects
 *   a running harness or the records they copy.
 *
 * harness 主目录下的类别目录，名称沿用 XDG Base Directory 的种类。放在
 * `$DSH_HOME` 下的新文件恰好属于一个类别，且类别目录名与类别同名。已有的顶层
 * 条目，例如 `sessions/`、`profiles/` 和 `.credentials.yaml`，保留当前位置；
 * [home 路径类别提案](../../../../.agents/notes/proposed/architecture/2026-11-04-dsh-home-path-categories.md)
 * 列出了每条路径及其所属类别：
 *
 * - `config`：由人编写或修改、用于配置 harness 的文件。
 * - `data`：一旦丢失就会丢失用户工作、登录信息或已安装软件的持久记录，
 *   例如 Session、profile、附件、凭据和运行时。
 * - `state`：跨多次运行保留、但丢失只会重置历史或派生索引的记录，
 *   例如日志、上传索引和标识。
 * - `cache`：可以重新构建或重新下载的内容。
 * - `backup`：harness 写入的备份归档；删除它们绝不影响正在运行的 harness
 *   或它们所复制的记录。
 */
export type DshHomeCategory = 'config' | 'data' | 'state' | 'cache' | 'backup'

/**
 * A category directory under an explicitly configured Harness home.
 * 显式配置的 harness 主目录下的类别目录。
 */
export interface DshPathLocation {
  /**
   * Category directory to join under.
   * 要拼接其下的类别目录。
   */
  category: DshHomeCategory
  /**
   * Explicit harness-home override, resolved by {@link resolveDshHome}; omission uses `$DSH_HOME`, then `~/.dsh`.
   * 显式的 harness 主目录覆盖值，由 {@link resolveDshHome} 解析；省略时依次使用 `$DSH_HOME`、`~/.dsh`。
   */
  dshHome?: string | undefined
}

/**
 * Join path segments onto one category directory of the Harness home without
 * creating it. An owner passes its own directory name, normally its package
 * name without the `@deepseek-ai/dsh-` prefix, as the first segment.
 * 把路径片段拼接到 harness 主目录的某个类别目录下，且不会创建它。所有者把自己的
 * 目录名作为第一个片段传入，通常是去掉 `@deepseek-ai/dsh-` 前缀的包名。
 * @param location - category under the resolved home, or a category with an explicit home override.
 * 已解析主目录下的类别，或带显式 home 覆盖值的类别。
 * @param segments - path segments appended to the category directory; an empty list returns the directory itself.
 * 追加到类别目录后的路径片段；传入空列表时返回该目录本身。
 * @returns the normalized absolute path.
 * 规范化后的绝对路径。
 */
export function dshPath(location: DshHomeCategory | DshPathLocation, ...segments: string[]): string {
  const { category, dshHome } = typeof location === 'string' ? { category: location, dshHome: undefined } : location
  return join(resolveDshHome(dshHome), category, ...segments)
}

/**
 * Describe a resolved harness home symbolically for user-facing display.
 *
 * It never returns an absolute machine path: the default home is labelled
 * `~/.dsh`, and any configured home is labelled `$DSH_HOME`.
 *
 * 以符号形式描述已解析的 harness 主目录，供用户可见展示。
 *
 * 它绝不返回机器上的绝对路径：默认主目录标记为 `~/.dsh`，任何配置过的主目录
 * 标记为 `$DSH_HOME`。
 *
 * @param resolvedHome - the absolute path returned by {@link resolveDshHome}.
 * {@link resolveDshHome} 返回的绝对路径。
 * @returns `~/.dsh` for the default home, otherwise `$DSH_HOME`.
 * 默认主目录返回 `~/.dsh`，否则返回 `$DSH_HOME`。
 */
export function dshHomeDisplay(resolvedHome: string): string {
  return rootDisplay(resolvedHome, defaultDshHome(), DEFAULT_DSH_HOME_DISPLAY, DSH_HOME_ENV)
}

/**
 * Describe a resolved shared agent configuration root symbolically for user-facing display.
 *
 * It never returns an absolute machine path: the default root is labelled
 * `~/.agents`, and any configured root is labelled `$DSH_AGENTS_HOME`.
 *
 * 以符号形式描述已解析的共享 agent 配置根，供用户可见展示。
 *
 * 它绝不返回机器上的绝对路径：默认根目录标记为 `~/.agents`，任何配置过的根目录
 * 标记为 `$DSH_AGENTS_HOME`。
 *
 * @param resolvedHome - the absolute path returned by {@link resolveAgentsHome}.
 * {@link resolveAgentsHome} 返回的绝对路径。
 * @returns `~/.agents` for the default root, otherwise `$DSH_AGENTS_HOME`.
 * 默认根目录返回 `~/.agents`，否则返回 `$DSH_AGENTS_HOME`。
 */
export function agentsHomeDisplay(resolvedHome: string): string {
  return rootDisplay(resolvedHome, defaultAgentsHome(), DEFAULT_AGENTS_HOME_DISPLAY, AGENTS_HOME_ENV)
}
