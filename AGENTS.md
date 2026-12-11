
<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

<!-- Keep all Next.js-generated instructions here unchanged. -->

<!-- END:nextjs-agent-rules -->

# Codex Project Instructions

## 1. Repository Exploration
- Never scan the entire repository for ordinary tasks.
- Identify the relevant module before opening files.
- Read only files required for the task.
- Follow imports and dependencies only when necessary.
- Avoid unrelated documentation and generated files.
- Never reread unchanged files unnecessarily.

## 2. Conversation Context
- Use the current task as the primary source of truth.
- Do not retrieve previous conversations unless explicitly required.
- Avoid repeating previous investigations.
- Maintain concise implementation context.

## 3. Implementation
- Understand existing architecture before making changes.
- Make minimal, targeted code changes.
- Reuse existing components, utilities and services.
- Avoid unrelated refactoring.
- Do not introduce unnecessary dependencies.
- Preserve existing project conventions.

## 4. Next.js Development
- Follow the installed Next.js version.
- Read only relevant local documentation before implementing Next.js features.
- Respect deprecated APIs and migration guidance.
- Do not assume conventions from older Next.js versions.

## 5. Execution and Testing
- Avoid unnecessary terminal commands.
- Do not repeat successful investigations.
- Run targeted tests and type checks.
- Avoid full builds unless necessary.
- Review git diff before completing the task.

## 6. Subagents
- Do not spawn subagents for simple tasks.
- Use parallel agents only when tasks are independent and parallel execution provides meaningful value.

## 7. Final Response
- Summarize implementation briefly.
- List modified files.
- Report tests actually executed.
- Mention unresolved issues.
