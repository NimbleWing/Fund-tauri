$ErrorActionPreference = "Stop"

$KEY_PATH = "$env:USERPROFILE\.tauri\test.key"

if (-not (Test-Path $KEY_PATH)) {
    Write-Host "Error: Signing key not found at $KEY_PATH"
    exit 1
}

$env:TAURI_SIGNING_PRIVATE_KEY_PATH = $KEY_PATH
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ""

Write-Host "Building release with signing..."

Push-Location "D:\NimbleWing\Fund-tauri"
try {
    pnpm tauri build
} finally {
    Pop-Location
}

Write-Host "`n=== Release Build Complete ==="
Write-Host "Find installers in:"
Write-Host "  - src-tauri/target/release/bundle/msi/"
Write-Host "  - src-tauri/target/release/bundle/nsis/"