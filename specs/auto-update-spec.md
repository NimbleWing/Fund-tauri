# Spec: Auto-Update Feature for Fund-tauri

## Objective

Implement a manual-check auto-update system that allows users to trigger update checks from the Settings page. The system will:

- Check for updates on startup
- Check for updates every 4 hours while the app is running
- Allow manual update checks via a "检查更新" button in Settings
- Download updates from GitHub Releases (public repo)
- Support Windows platform only (MSI/NSIS installers)
- Display update progress with a modal dialog
- Prompt user to restart when update is ready

**User Stories:**

1. As a user, I want to manually check for updates from Settings
2. As a user, I want to see update progress during download
3. As a user, I want to be prompted to restart when an update is ready
4. As a user, I want the app to automatically check for updates on startup and periodically

## Tech Stack

- **Backend**: Tauri v2.10.3, Rust
- **Plugin**: `tauri-plugin-updater` v2.x (official Tauri v2 updater)
- **Frontend**: React 19, TypeScript, HeroUI
- **Update Server**: GitHub Releases (https://github.com/NimbleWing/Fund-tauri)
- **Build Targets**: Windows x64 (MSI + NSIS)

## Commands

```bash
# Development
pnpm dev

# Build
pnpm build
pnpm tauri build

# Build Windows installers only
pnpm tauri build --bundles msi,nsis

# Test build with specific version
pnpm tauri build -- --target x86_64-pc-windows-msvc

# Lint
pnpm lint:all
pnpm format:all

# Type check (if available)
pnpm tsc --noEmit
```

## Project Structure

```
src-tauri/
├── src/
│   ├── commands/
│   │   ├── mod.rs              # Update: add updater module
│   │   └── updater.rs          # NEW: Update check/install commands
│   ├── lib.rs                  # Update: register updater plugin & commands
│   └── setup.rs                # Update: add periodic update check scheduler
├── Cargo.toml                  # Update: add tauri-plugin-updater dependency
└── tauri.conf.json             # Update: configure updater endpoint

src/
├── features/
│   └── settings/
│       └── SettingsPage.tsx    # Update: add Updates section with check button
├── components/
│   └── UpdateModal.tsx         # NEW: Modal for update progress & restart prompt
├── hooks/
│   └── useUpdater.ts           # NEW: Update state management hook
└── api/
    └── updater.ts              # NEW: Tauri command wrappers

specs/
└── auto-update-spec.md         # NEW: This specification document
```

## Code Style

### Rust (Tauri Commands)

```rust
// src-tauri/src/commands/updater.rs
use tauri::{AppHandle, Manager};
use tauri_plugin_updater::{UpdaterExt, Update};

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    version: String,
    current_version: String,
    notes: Option<String>,
    pub_date: Option<String>,
}

#[derive(serde::Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum UpdateStatus {
    Checking,
    Available { info: UpdateInfo },
    NotAvailable,
    Downloading { progress: u64, total: u64 },
    Downloaded,
    Error { message: String },
}

#[tauri::command]
pub async fn check_for_updates(app: AppHandle) -> Result<Option<UpdateInfo>, String> {
    let updater = app.updater().map_err(|e| e.to_string())?;
    let update = updater.check().await.map_err(|e| e.to_string())?;

    Ok(update.map(|u| UpdateInfo {
        version: u.version().to_string(),
        current_version: app.package_info().version.to_string(),
        notes: u.body().map(|s| s.to_string()),
        pub_date: u.date().map(|s| s.to_string()),
    }))
}

#[tauri::command]
pub async fn download_update(app: AppHandle, window: tauri::WebviewWindow) -> Result<(), String> {
    let updater = app.updater().map_err(|e| e.to_string())?;
    let update = updater.check().await.map_err(|e| e.to_string())?
        .ok_or("No update available")?;

    update.download_and_install(
        |progress, total| {
            let _ = window.emit("update-progress", UpdateStatus::Downloading { progress, total });
        },
        || {
            let _ = window.emit("update-progress", UpdateStatus::Downloaded);
        }
    ).await.map_err(|e| e.to_string())?;

    Ok(())
}
```

### TypeScript (React Components)

```tsx
// src/components/UpdateModal.tsx
import { Modal, ModalContent, ModalHeader, ModalBody, Progress, Button } from '@heroui/react';
import { useUpdater } from '@/hooks/useUpdater';

export function UpdateModal() {
  const { status, progress, total, closeModal } = useUpdater();

  const progressPercent = total > 0 ? Math.round((progress / total) * 100) : 0;

  return (
    <Modal isOpen={status !== 'idle'} onClose={closeModal}>
      <ModalContent>
        <ModalHeader>
          {status === 'checking' && '检查更新中...'}
          {status === 'available' && '发现新版本'}
          {status === 'downloading' && '正在下载更新'}
          {status === 'downloaded' && '更新已就绪'}
        </ModalHeader>
        <ModalBody>
          {status === 'downloading' && <Progress value={progressPercent} className="w-full" />}
          {status === 'downloaded' && (
            <Button color="primary" onPress={handleRestart}>
              立即重启
            </Button>
          )}
        </ModalBody>
      </ModalContent>
    </Modal>
  );
}
```

```tsx
// src/hooks/useUpdater.ts
import { useState, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { showSuccess, showError } from '@/utils/toast';

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'error';

interface UpdaterState {
  status: UpdateStatus;
  info: UpdateInfo | null;
  progress: number;
  total: number;
}

export function useUpdater() {
  const [state, setState] = useState<UpdaterState>({
    status: 'idle',
    info: null,
    progress: 0,
    total: 0,
  });

  const checkUpdates = useCallback(async () => {
    setState((prev) => ({ ...prev, status: 'checking' }));
    try {
      const info = await invoke<UpdateInfo | null>('check_for_updates');
      if (info) {
        setState({ status: 'available', info, progress: 0, total: 0 });
      } else {
        setState((prev) => ({ ...prev, status: 'idle' }));
        showSuccess('已是最新版本');
      }
    } catch (e) {
      setState({ status: 'error', info: null, progress: 0, total: 0 });
      showError(`检查更新失败: ${e}`);
    }
  }, []);

  const downloadAndInstall = useCallback(async () => {
    try {
      const unlisten = await listen('update-progress', (event) => {
        const data = event.payload as UpdateStatus;
        setState((prev) => ({ ...prev, status: data }));
      });

      await invoke('download_update');
      unlisten();
    } catch (e) {
      showError(`下载失败: ${e}`);
    }
  }, []);

  return { ...state, checkUpdates, downloadAndInstall };
}
```

## Testing Strategy

### Unit Tests

- **Rust**: Test version comparison logic, error handling in update commands
- **TypeScript**: Test useUpdater hook state transitions

### Integration Tests

- Mock GitHub API responses for different scenarios:
  - Update available
  - No update available
  - Network error
  - Invalid release assets

### Manual Tests

1. **Happy path**: Publish a new release, verify app detects and installs it
2. **No update**: Verify "已是最新版本" toast appears
3. **Network error**: Disconnect network, verify error message
4. **Cancel during download**: Close modal, verify download stops
5. **Restart prompt**: Verify app restarts correctly after update

### Coverage Requirements

- Focus on error handling paths (network failures, invalid responses)
- Test state transitions in useUpdater hook
- Test Rust command error handling

## Boundaries

### Always

- Test update flow with mock releases before production deployment
- Handle network errors gracefully with user-friendly messages
- Show progress indication during download
- Validate version before installing (prevent downgrade)
- Log update events for debugging

### Ask First

- Changing GitHub repository URL or release asset naming
- Adding beta/dev update channels
- Changing update check interval (currently 4 hours)
- Modifying the modal UI design

### Never

- Force restart without user confirmation
- Store GitHub tokens in code (public repo doesn't need them)
- Skip version validation before installing
- Remove error handling for network failures
- Edit auto-generated Tauri configuration without understanding

## Success Criteria

- [ ] User can manually trigger update check from Settings > Updates section
- [ ] App checks for updates on startup automatically
- [ ] App checks for updates every 4 hours while running
- [ ] Update progress shows percentage downloaded (0-100%)
- [ ] User sees modal dialog when update is found
- [ ] User is prompted to restart when update is downloaded
- [ ] Failed checks show appropriate Chinese error messages
- [ ] Works with GitHub Releases at https://github.com/NimbleWing/Fund-tauri
- [ ] Windows MSI and NSIS installers are supported
- [ ] Release assets follow naming: `fund-tauri_{version}_x64-setup.exe` (NSIS) and `fund-tauri_{version}_x64_en-US.msi` (MSI)

## Implementation Plan

### Phase 1: Backend Setup (Rust)

**Component: Update Commands**

1. Add `tauri-plugin-updater` to `Cargo.toml` dependencies
2. Create `src-tauri/src/commands/updater.rs` with:
   - `check_for_updates` command
   - `download_update` command with progress events
3. Update `src-tauri/src/lib.rs`:
   - Register updater plugin
   - Register updater commands in invoke_handler
4. Configure `tauri.conf.json`:
   - Add `plugins.updater.endpoints` for GitHub Releases
   - Set `plugins.updater.windows.installMode` to "passive"

**Component: Periodic Check** 5. Update `src-tauri/src/setup.rs`:

- Add `spawn_update_checker` function
- Check on startup
- Schedule 4-hour interval checks using tokio timer

### Phase 2: Frontend Setup (React)

**Component: Update Modal**

1. Create `src/components/UpdateModal.tsx`:
   - Modal with progress bar
   - "立即重启" button when ready
   - Handle download progress events

**Component: Updater Hook** 2. Create `src/hooks/useUpdater.ts`:

- State management for update status
- `checkUpdates` function
- `downloadAndInstall` function
- Listen to `update-progress` events

**Component: API Wrapper** 3. Create `src/api/updater.ts`:

- Type definitions for UpdateInfo
- Wrapper functions for Tauri commands

**Component: Settings UI** 4. Update `src/features/settings/SettingsPage.tsx`:

- Add "更新" section at bottom
- Add "检查更新" button
- Display current version (from package.json)
- Show update status indicators

### Phase 3: Integration & Testing

**Integration: Connect Components**

1. Import and render `UpdateModal` in `src/App.tsx`
2. Wire up Settings button to call `useUpdater.checkUpdates()`
3. Test startup check triggers modal if update available

**Testing: Manual Verification** 4. Create test release on GitHub:

- Tag: v0.1.1
- Assets: fund-tauri_0.1.1_x64-setup.exe, fund-tauri_0.1.1_x64_en-US.msi

5. Run through all manual test scenarios
6. Verify Chinese localization for all messages

### Phase 4: CI/CD Updates

**GitHub Actions**

1. Update build workflow to:
   - Create release assets with correct naming
   - Upload to GitHub Releases automatically
   - Generate release notes

### Verification Checkpoints

**After Phase 1:**

- [ ] `cargo build` succeeds
- [ ] No Rust compilation warnings
- [ ] `pnpm lint:rust` passes

**After Phase 2:**

- [ ] `pnpm build` succeeds
- [ ] TypeScript compiles without errors
- [ ] `pnpm lint:all` passes

**After Phase 3:**

- [ ] Manual test: Check for updates button works
- [ ] Manual test: Progress bar displays correctly
- [ ] Manual test: Restart prompt appears

**After Phase 4:**

- [ ] GitHub Actions workflow creates release assets
- [ ] Assets are named correctly
- [ ] Release appears on GitHub Releases page

## Risks & Mitigation

| Risk                                                   | Mitigation                                                  |
| ------------------------------------------------------ | ----------------------------------------------------------- |
| GitHub API rate limits (60 req/hr for unauthenticated) | Add startup check delay, use conditional requests with ETag |
| Network failures during download                       | Show error, allow retry, implement resume if supported      |
| User closes modal during download                      | Cancel download, show notification that update is available |
| Downgrade prevention                                   | Validate version number before installing                   |
| Windows SmartScreen warnings                           | Sign executables with code signing certificate (future)     |

## Open Questions

All questions have been answered:

1. ✅ GitHub Repository: https://github.com/NimbleWing/Fund-tauri
2. ✅ Repository visibility: Public (no authentication needed)
3. ✅ Release asset naming: Use recommended convention
4. ✅ Settings UI placement: New "更新" section at bottom
5. ✅ Update notification style: Modal dialog

## Next Steps

1. Review and approve this spec
2. Proceed to Phase 1: Backend Setup
3. Test each phase before moving to next
4. Create first test release for validation