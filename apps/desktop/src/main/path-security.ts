import { realpathSync } from 'node:fs'
import { isAbsolute, relative, resolve } from 'node:path'

export function assertInside(root: string, candidate: string): string {
  const resolvedRoot = realpathSync(resolve(root))
  const absoluteCandidate = isAbsolute(candidate) ? candidate : resolve(resolvedRoot, candidate)
  const relativePath = relative(resolvedRoot, absoluteCandidate)
  if (relativePath.startsWith('..') || isAbsolute(relativePath)) throw new Error('Path escapes the project root')
  return absoluteCandidate
}
