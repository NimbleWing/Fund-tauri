# AGENTS.md - Fund-tauri

## Project Overview

Tauri 2.0 + React 19 + TypeScript + Vite 7 desktop application.

---

## Build Commands

```bash
pnpm install
pnpm dev          # Vite dev server
pnpm tauri dev    # Tauri dev mode (frontend + backend)
pnpm build        # Build frontend
pnpm tauri build  # Build full application

# Linting
pnpm lint         # Frontend: oxlint
pnpm lint:rust    # Backend: cargo clippy
pnpm lint:all     # Frontend + Backend

# Formatting
pnpm format       # Frontend: oxfmt
pnpm format:rust  # Backend: cargo fmt
pnpm format:all   # Frontend + Backend

# Rust (backend)
cd src-tauri && cargo build
cd src-tauri && cargo test
cd src-tauri && cargo test <name>
```

---

## Code Style

### General (.editorconfig)

- charset: utf-8
- indent: 2 spaces (no tabs)
- end_of_line: lf
- quote_type: single
- max_line_length: 100
- trim_trailing_whitespace: true
- insert_final_newline: true (except .md files)

---

## Frontend (React / TypeScript / Vite)

### UI Framework

- **HeroUI** v3 - Beautiful React UI components
- Docs: https://heroui.com/docs/react
- Requires Tailwind CSS v4
- Default theme: dark (set via `class="dark"` in `index.html`)

#### HeroUI v3 组件用法

**Select 组件（复合组件结构）**

```tsx
import { Select, Label, ListBox } from '@heroui/react';

<Select
  placeholder="请选择"
  selectedKey={value}
  onSelectionChange={(key) => setValue(key ? String(key) : '')}
>
  <Label>标签</Label>
  <Select.Trigger>
    <Select.Value />
    <Select.Indicator />
  </Select.Trigger>
  <Select.Popover>
    <ListBox>
      <ListBox.Item id="option1">选项1</ListBox.Item>
      <ListBox.Item id="option2">选项2</ListBox.Item>
    </ListBox>
  </Select.Popover>
</Select>;
```

**其他常用组件**

- **Button**: `<Button variant="primary">按钮</Button>`
- **TextField**: `<TextField><Label>标签</Label><input /></TextField>`
- **Table**: 使用 `items` 属性和 `renderEmptyState`，配合 render prop 模式
- **Spinner**: `<Spinner size="lg" />`

**Table 组件（使用 items 属性和 renderEmptyState）**

```tsx
import { Table } from '@heroui/react';

<Table aria-label="表格">
  <Table.ScrollContainer>
    <Table.Content>
      <Table.Header>
        <Table.Column>列1</Table.Column>
        <Table.Column>列2</Table.Column>
      </Table.Header>
      <Table.Body
        items={data}
        renderEmptyState={() => (
          <div className="flex h-32 items-center justify-center text-default-500">暂无数据</div>
        )}
      >
        {(item) => (
          <Table.Row id={item.id}>
            <Table.Cell>{item.name}</Table.Cell>
            <Table.Cell>{item.value}</Table.Cell>
          </Table.Row>
        )}
      </Table.Body>
    </Table.Content>
  </Table.ScrollContainer>
</Table>;
```

**重要规则**

1. HeroUI v3 组件使用复合组件模式，需要完整的子组件结构
2. Select 必须包含 Select.Trigger、Select.Popover、ListBox
3. 使用 `selectedKey` + `onSelectionChange` 进行受控模式
4. 不要使用原生 HTML `<select>` 或 `<option>`
5. **组件使用优先级**：优先使用 HeroUI 提供的组件；如果 HeroUI 没有提供所需组件，必须先与用户确认使用第三方组件还是自定义实现

### Path Aliases

| Alias           | Path               |
| --------------- | ------------------ |
| `@/*`           | `src/*`            |
| `@components/*` | `src/components/*` |
| `@features/*`   | `src/features/*`   |
| `@hooks/*`      | `src/hooks/*`      |
| `@utils/*`      | `src/utils/*`      |
| `@types/*`      | `src/types/*`      |

### File Organization

- Components: `src/components/`
- Features: `src/features/`
- Hooks: `src/hooks/`
- Types: `src/types/`
- Utils: `src/utils/`

### Naming Conventions

| Type            | Convention             | Example           |
| --------------- | ---------------------- | ----------------- |
| React Component | PascalCase             | `UserProfile.tsx` |
| Hook            | camelCase + use prefix | `useAuth.ts`      |
| Type/Interface  | PascalCase             | `UserData`        |
| CSS class       | kebab-case             | `.user-profile`   |
| Constants       | SCREAMING_SNAKE        | `MAX_RETRIES`     |

### Rules

- Use TypeScript strict mode
- Prefer `const` over `let`, avoid `var`
- Use named exports for utilities, default exports for React components
- Order imports: external packages → aliases → relative imports
- Use `"use client"` directive for client components when needed
- Avoid `any` type; use proper TypeScript types
- Handle errors with try/catch or .catch() for promises
- Use async/await over .then() chains

### Error Handling

- Use try/catch, return Result patterns, proper error boundaries
- Never swallow errors silently
- Log errors with console.error

---

## Backend (Rust / Tauri)

### File Organization

- Lib: `src-tauri/src/lib.rs`
- Commands: group in `src-tauri/src/commands/` module

### Naming Conventions

| Type        | Convention | Example         |
| ----------- | ---------- | --------------- |
| Struct/Enum | PascalCase | `ConfigData`    |
| Function    | snake_case | `get_user_data` |

### Rules

- Prefer `Result<T, E>` for error handling
- Use `?` operator for error propagation
- Add doc comments (`///`) for public APIs
- Match Tauri conventions for commands (`#[tauri::command]`)
- Use serde derive macros for serialization

### Error Handling

- Use `Result<T, E>` with `thiserror` or `anyhow` for error types
- Never swallow errors silently
- Log errors with tracing/log

### Tauri-Specific

- Frontend-Backend communication via `@tauri-apps/api/core` `invoke()`
- Commands registered with `#[tauri::command]` macro
- **参数命名**: Rust snake_case (`fund_type`) → 前端 camelCase (`fundType`)
- Use Tauri plugins for system integration
- Permissions configured in `src-tauri/capabilities/`

---

## Risk Metrics Calculation

风险指标计算在 `src/components/analysis/RiskMetrics.tsx` 中实现。

### 计算公式

| 指标     | 公式                                            | 说明                       |
| -------- | ----------------------------------------------- | -------------------------- |
| 累计收益 | `(末期总资产 - 首期总资产) / 首期总资产 × 100%` | 投资期间总收益率           |
| 年化收益 | `(1 + 累计收益率)^(1/投资年数) - 1`             | 复合年化收益率             |
| 最大回撤 | `max((峰值 - 当前值) / 峰值 × 100%)`            | 历史最大亏损幅度           |
| 波动率   | `日收益率标准差 × √252`                         | 年化波动率（使用样本方差） |
| 夏普比率 | `(年化收益率 - 无风险利率) / 年化波动率`        | 风险调整后收益             |
| 胜率     | `盈利天数 / 总交易天数 × 100%`                  | 盈利天数占比               |

### 关键假设

- **无风险利率**: 2%（参考一年期存款利率约1.5%）
- **年交易日数**: 252天
- **方差计算**: 使用样本方差（n-1）而非总体方差（n）

### 数据来源

- **数据表**: `portfolio_snapshots`（投资组合历史快照）
- **数据字段**: `total_assets`（总资产）、`date`（日期）
- **获取方式**: 通过 Tauri 命令 `get_portfolio_history` 获取

### 注意事项

1. 日收益率为空时（仅1个快照），波动率和夏普比率为0
2. 累计收益率 ≤ -100% 时，年化收益率使用累计收益率直接返回
3. 最大回撤计算时检查峰值 > 0，防止除零错误

---

## Testing

```bash
# Frontend - not configured yet
# pnpm test

# Backend
cd src-tauri && cargo test
```

---

## Pre-commit Hooks

### lint-staged (automatic formatting)

- `*.{ts,tsx}`: oxlint --fix → oxfmt --write
- `*.rs`: cargo fmt --check

### husky hooks

- `pre-commit`: runs `pnpm lint:rust` (clippy) for Rust lint check
- `commit-msg`: validates commit message against Angular convention (commitlint)

---

## Git Conventions

### Commit Messages

Format: Conventional commits (Angular convention)

```
<type>(<scope>): <subject>

<body>

<footer>
```

- **type**: feat, fix, docs, style, refactor, test, chore, perf, ci, build, revert
- **scope**: affected module (optional)
- **subject**: short description (≤50 chars, imperative mood)

### Examples

```
feat(auth): add user login with OAuth2

- Implement Google OAuth2 authentication flow
- Add token refresh mechanism

Closes #123
```

### Branch Naming

- `feature/`, `fix/`, `chore/`

### Never Commit

- `node_modules/`, `target/`, `.env`, secrets

---

## Commit Workflow (AI Agent)

当用户请求 commit 时，必须遵循以下流程：

1. **分析变更** - 使用 git status 和 git diff 查看所有变更内容
2. **生成建议** - 根据变更内容生成 Angular commit message 格式的建议
3. **等待确认** - 将建议展示给用户，由用户决定是否提交
4. **执行提交** - 仅在用户明确确认后执行 git commit

### Commit 触发词规则

**必须**在以下明确词语出现时才执行 commit：

- "确认"
- "是"
- "执行"

**禁止**在以下情况下自动 commit：

- 用户回复模糊词汇如 "继续"、"好的"、"ok"、"OK"
- 执行其他命令（如 amend、reset 等）时自动触发的 hook 完成后
- 任何未明确说 "确认"/"是"/"执行" 的情况

### 自动操作后的 commit

当执行 amend、squash、rebase 等操作时，如果触发了 pre-commit hook 并成功：

- **禁止**自动执行 commit
- **必须**重新展示 commit message 建议并等待确认