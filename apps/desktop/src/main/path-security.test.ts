import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { assertInside } from './path-security'

const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

describe('assertInside', () => {
  it('accepts descendants of the project root', () => {
    const root = mkdtempSync(join(tmpdir(), 'workshop-path-'))
    roots.push(root)
    mkdirSync(join(root, 'src'))
    writeFileSync(join(root, 'src', 'index.ts'), '')
    expect(assertInside(root, 'src/index.ts')).toBe(join(root, 'src', 'index.ts'))
  })

  it('rejects traversal outside the project root', () => {
    const root = mkdtempSync(join(tmpdir(), 'workshop-path-'))
    roots.push(root)
    expect(() => assertInside(root, '..')).toThrow('Path escapes the project root')
  })
})
