<div align="center">

<img src="apps/desktop/store-assets/logos/Emberframe-Studio-Super-Hero-1920x1080.png" alt="Emberframe Studio ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â Build software with agents on a spatial canvas" width="100%" />

# Emberframe Studio

### Build software with AI agents on a spatial canvas.

[![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4?logo=windows11&logoColor=white)](https://apps.microsoft.com/detail/9PH93K461N3X)
[![Electron](https://img.shields.io/badge/Electron-39-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=101820)](https://react.dev/)
[![Local First](https://img.shields.io/badge/local--first-your%20machine-F97316)](#local-first-by-design)

**Emberframe Studio is a Windows-first, local-first desktop environment for orchestrating coding agents, project context, live previews, approvals, and Git workflows on one persistent canvas.**

[Features](#what-you-can-do) Ãƒâ€š |  [How it works](#how-it-works) Ãƒâ€š |  [Quick start](#quick-start) Ãƒâ€š |  [Architecture](#architecture) Ãƒâ€š |  [Microsoft Store](https://apps.microsoft.com/detail/9PH93K461N3X)

</div>

---

## See the whole build

Move beyond one agent in one chat. Arrange the development process visually, connect context to the agents that need it, run independent work in parallel, and join the results for integration and review.

<table>
  <tr>
    <td width="50%"><img src="apps/desktop/store-assets/screenshots/02-spatial-workflow.png" alt="A completed multi-agent workflow on the Emberframe spatial canvas" /></td>
    <td width="50%"><img src="apps/desktop/store-assets/screenshots/03-workflow-templates.png" alt="Reusable workflow templates in Emberframe Studio" /></td>
  </tr>
  <tr>
    <td align="center"><strong>Spatial workflows</strong><br/>Branch, join, approve, and monitor work visually.</td>
    <td align="center"><strong>Reusable templates</strong><br/>Start from proven full-stack, feature, and bug-fix layouts.</td>
  </tr>
  <tr>
    <td width="50%"><img src="apps/desktop/store-assets/screenshots/04-agent-configuration.png" alt="Per-agent model and permission configuration" /></td>
    <td width="50%"><img src="apps/desktop/store-assets/screenshots/05-structured-agent-output.png" alt="Readable structured output from a coding agent" /></td>
  </tr>
  <tr>
    <td align="center"><strong>Control every agent</strong><br/>Choose its provider, model, reasoning, permissions, and retries.</td>
    <td align="center"><strong>Readable results</strong><br/>See messages, commands, changed files, warnings, and timing.</td>
  </tr>
</table>

## What you can do

| Capability | What it gives you |
|---|---|
| **Multiple coding agents** | Run Codex, Claude Code, Gemini, or a configurable command using your existing local login. |
| **Visual workflow DAGs** | Build sequential or parallel workflows with typed control and context connections. |
| **Isolated Git runs** | Give every run its own branch and worktree so experiments never silently overwrite your main checkout. |
| **Real terminals** | Work through interactive Windows ConPTY sessions without leaving the canvas. |
| **Live previews** | Launch a local development server and inspect the app beside the agents building it. |
| **Context nodes** | Feed Markdown briefs, selected files, preview URLs, and previous step results into downstream agents. |
| **Approval gates** | Pause before elevated agent runs or sensitive Git publishing actions. |
| **Branches and joins** | Let independent agents work concurrently, then synchronize their results for integration. |
| **Recovery and resume** | Preserve completed work and retry from the failed or interrupted step. |
| **Controlled publishing** | Review the diff, merge locally, or create a draft GitHub pull request when you are ready. |

## How it works

```mermaid
flowchart LR
    Brief["Build brief"] -->|context| Plan["Planning agent"]
    Files["Project files"] -->|context| Plan
    Plan -->|control| Split{"Parallel work"}
    Split --> UI["Frontend agent"]
    Split --> API["Backend agent"]
    UI --> Join["Join"]
    API --> Join
    Join --> Review["Integration & QA"]
    Review --> Approval["Approval gate"]
    Approval --> Publish["Merge or draft PR"]

    classDef context fill:#0f766e,stroke:#5eead4,color:#fff;
    classDef agent fill:#172554,stroke:#818cf8,color:#fff;
    classDef gate fill:#4c1d1d,stroke:#fb7185,color:#fff;
    class Brief,Files context;
    class Plan,UI,API,Review agent;
    class Approval gate;
```

1. **Open a Git repository.** Studio creates a persistent canvas for it.
2. **Add nodes.** Combine agents, project files, build briefs, previews, joins, and approvals.
3. **Connect the workflow.** Control edges define execution order; context edges pass bounded inputs.
4. **Run safely.** Studio creates an isolated Git worktree and schedules reachable agents.
5. **Review and publish.** Inspect results and diffs before approving any merge, push, or pull request.

## Quick start

### Requirements

- Windows 10 or Windows 11 x64
- [Node.js](https://nodejs.org/), [pnpm](https://pnpm.io/), and [Git](https://git-scm.com/)
- At least one supported coding-agent CLI already installed and authenticated
- Optional: [GitHub CLI](https://cli.github.com/) for draft pull requests

### Run from source

```powershell
git clone https://github.com/nbobby07/emberflame-studio.git
cd emberflame-studio
pnpm install
pnpm dev
```

Then choose a local Git repository from the welcome screen. Workspace metadata is stored in Electron's user-data directory, outside the project you open.

### Useful commands

```powershell
pnpm dev            # Start the desktop app in development mode
pnpm typecheck      # Check TypeScript across the monorepo
pnpm test           # Run the test suite
pnpm build          # Create the production application build
pnpm package:win    # Build the private-alpha Windows installer
pnpm package:store  # Build the Microsoft Store AppX package
```

## Judge quick test

The latest Windows portable build is available from the [GitHub Releases page](https://github.com/nbobby07/emberflame-studio/releases/latest). Download the `.exe`, launch it, and open any local Git repository with at least one commit. No Node.js, pnpm, or source rebuild is required.

For a quick walkthrough, add a Project Files node, a Build Brief node, and an Agent node. Connect the green context ports, configure an installed agent CLI, and run the workflow. Git, agent CLIs, and GitHub CLI are optional dependencies for the features that use them.

## Architecture

```mermaid
flowchart TB
    subgraph Renderer["Sandboxed React renderer"]
        Canvas["Spatial canvas"]
        TerminalUI["Terminal & run views"]
        ReviewUI["Diff and approval UI"]
    end

    Bridge["Narrow, validated preload bridge"]

    subgraph Main["Electron main process"]
        Workflow["Workflow scheduler"]
        Adapters["Agent adapters"]
        Git["Git worktree service"]
        PTY["ConPTY terminal service"]
        Preview["Preview process manager"]
        Store["SQLite metadata store"]
    end

    Renderer <-->|"typed IPC"| Bridge
    Bridge <--> Main
    Adapters --> CLIs["Codex Ãƒâ€š |  Claude Code Ãƒâ€š |  Gemini Ãƒâ€š |  custom commands"]
    Git --> Repo["Local Git repository"]
    Preview --> Loopback["Isolated loopback preview"]
```

The repository is a pnpm TypeScript monorepo:

```text
apps/desktop/       Electron main, preload, React renderer, and desktop tests
packages/shared/    Versioned domain records, schemas, and workflow validation
```

## Local-first by design

- Your repositories and workflow data remain on your machine.
- Provider credentials are never copied into Studio; agent CLIs use their existing authentication.
- Interactive terminal scrollback is not persisted by default.
- Workflow logs are stored locally to provide a run audit trail.
- Agent changes stay inside an isolated worktree until you explicitly publish them.
- The renderer has Node integration disabled and communicates through a narrow validated API.
- Local previews are restricted to loopback processes launched for the active workspace.

## Project status

Emberframe Studio is an early Windows release. The core spatial canvas, agent execution, parallel workflows, joins, approvals, Git isolation, live previews, structured output, templates, and recovery flows are working. Expect rapid iteration and occasional rough edges while the product is hardened.

### Roadmap

- Richer workflow debugging and step inspection
- Selective diff publishing and improved conflict guidance
- Token and cost visibility
- More agent adapters and reusable templates
- Accessibility and keyboard-navigation improvements
- Optional collaboration and macOS support

## Built with

### How Codex and GPT-5.6 were used

Emberframe Studio was built collaboratively in **Codex using GPT-5.6 Sol at high reasoning effort**. Codex served as the primary engineering environment throughout the project rather than being used only for isolated code generation.

GPT-5.6 helped turn the original product concept into a working desktop application by:

- Designing the Electron, React, TypeScript, SQLite, and isolated-preload architecture
- Implementing the spatial canvas, typed connections, workflow scheduler, agent adapters, terminals, previews, and Git worktree lifecycle
- Diagnosing Windows-specific failures involving Electron packaging, ConPTY, command invocation, process cleanup, and workflow recovery
- Writing and running unit tests for graph validation, path containment, adapters, Git operations, persistence, and scheduling
- Iterating on the interface using real screenshots and observed runtime behavior
- Creating the Microsoft Store packaging configuration, product assets, submission copy, and documentation

The human developer directed the product vision, selected features and tradeoffs, tested each iteration, supplied runtime feedback, and approved all repository and publishing actions. Codex and GPT-5.6 accelerated implementation while those product and release decisions remained human-controlled.

## Technology

[Electron](https://www.electronjs.org/) Ãƒâ€š |  [React](https://react.dev/) Ãƒâ€š |  [TypeScript](https://www.typescriptlang.org/) Ãƒâ€š |  [Vite](https://vite.dev/) Ãƒâ€š |  [React Flow](https://reactflow.dev/) Ãƒâ€š |  [SQLite](https://www.sqlite.org/) Ãƒâ€š |  [xterm.js](https://xtermjs.org/) Ãƒâ€š |  [node-pty](https://github.com/microsoft/node-pty) Ãƒâ€š |  [Zod](https://zod.dev/) Ãƒâ€š |  [Git](https://git-scm.com/)

---

<div align="center">

Built by **Emberframe Software**




