$ErrorActionPreference = "Stop"

$KEY_PATH = "$env:USERPROFILE\.tauri\test.key"

if (-not (Test-Path $KEY_PATH)) {
    Write-Host "Error: Signing key not found at $KEY_PATH"
    Write-Host "Generate it with: pnpm tauri signer generate -w $KEY_PATH --ci"
    exit 1
}

$env:TAURI_SIGNING_PRIVATE_KEY_PATH = $KEY_PATH

Write-Host "Building release..."
pnpm tauri build

Write-Host "`nRelease build complete!"
Write-Host "Find installers in: src-tauri/target/release/bundle/"