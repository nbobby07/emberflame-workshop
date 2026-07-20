import { readdir } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { shell } from 'electron'
import type { FileEntry } from '@workshop/shared'
import { assertInside } from '../path-security'

export class FileService {
  async list(projectRoot: string, relativePath = ''): Promise<FileEntry[]> {
    const directory = assertInside(projectRoot, relativePath)
    const entries = await readdir(directory, { withFileTypes: true })
    return entries
      .filter((entry) => !['.git', 'node_modules', 'dist', 'out'].includes(entry.name))
      .map((entry) => {
        const path = assertInside(projectRoot, join(relative(projectRoot, directory), entry.name))
        return { name: entry.name, path, relativePath: relative(projectRoot, path), kind: entry.isDirectory() ? 'directory' as const : 'file' as const }
      })
      .sort((a, b) => a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'directory' ? -1 : 1)
  }

  async reveal(projectRoot: string, relativePath: string): Promise<void> {
    const path = assertInside(projectRoot, relativePath)
    shell.showItemInFolder(path)
  }
}
