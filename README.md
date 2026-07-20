# Emberframe Workshop

Emberframe Workshop is a Windows-first, local-first spatial environment for coding-agent terminals, live web previews, project files, notes, executable DAG workflows, and GitHub publishing.

Arrange Codex, Claude Code, Gemini, and custom command agents on a persistent canvas. Connect context and control paths, run parallel branches in isolated Git worktrees, review structured results, and approve when completed work is published.

## Development

```powershell
pnpm install
pnpm dev
```

Open a local Git repository from the welcome screen. Workspace state is saved outside the repository in Electron's user-data directory.

## Checks

```powershell
pnpm typecheck
pnpm test
pnpm build
```

The private-alpha NSIS installer is produced with `pnpm package:win`.

The Microsoft Store AppX package is produced with `pnpm package:store`. Its manifest is bound to the **Emberframe Workshop** Store product identity; the output in `apps/desktop/release` is intentionally unsigned because Microsoft signs it during Store certification.
