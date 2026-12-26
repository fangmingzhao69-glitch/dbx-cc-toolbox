param([switch]$WithRuntime)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
Push-Location $root
try {
    $cargo = (Get-Command cargo -ErrorAction SilentlyContinue).Source
    if (-not $cargo) { $cargo = Join-Path $HOME '.cargo/bin/cargo.exe' }
    & $cargo test --locked --manifest-path native/Cargo.toml
    if ($LASTEXITCODE) { throw 'Rust 单元测试失败' }
    & $cargo build --locked --release --manifest-path native/Cargo.toml
    if ($LASTEXITCODE) { throw 'Rust 编译失败' }
    npm --prefix workbench run build
    if ($LASTEXITCODE) { throw '工作台构建失败' }
    foreach ($script in 'scripts/package-cr.mjs','test-cr.mjs','test-cr-large.mjs') {
        node $script
        if ($LASTEXITCODE) { throw "$script 失败" }
    }
    if ($WithRuntime) { & "$PSScriptRoot/test-cr-runtime.ps1" }
    npm test
    if ($LASTEXITCODE) { throw '既有功能回归失败' }
    Get-FileHash -LiteralPath ./dist/cc-cr-preview.dbxp -Algorithm SHA256
} finally { Pop-Location }
