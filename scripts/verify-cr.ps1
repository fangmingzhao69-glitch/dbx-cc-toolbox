param([switch]$WithRuntime,[switch]$WithPerf,[switch]$WithPlatform)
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
    npm run build:json-workbench
    if ($LASTEXITCODE) { throw 'JSON 网格构建失败' }
    npm run build:print-tools
    if ($LASTEXITCODE) { throw '票据工作台构建失败' }
    npm --prefix workbench run build
    if ($LASTEXITCODE) { throw '工作台构建失败' }
    foreach ($script in 'scripts/package-cr.mjs','test-c5-migration.mjs','test-cr.mjs','test-result-view.mjs','test-cr-large.mjs','test-cr-recovery.mjs','test-cr-filter.mjs','test-cr-tools.mjs','test-cr-markdown.mjs','test-cr-editors.mjs','test-cr-print.mjs','test-cr-print-ui.mjs') {
        node $script
        if ($LASTEXITCODE) { throw "$script 失败" }
    }
    $previousBinary=$env:CC_JSON_SIDECAR_EXE
    $priorSpool=$env:CC_CR_NO_SPOOL
    try {
        $env:CC_CR_NO_SPOOL='1'
        $env:CC_JSON_SIDECAR_EXE=(Resolve-Path native/target/release/cc-toolbox.exe).Path
        node test-invoice.mjs
        if ($LASTEXITCODE) {throw 'Rust invoice regression failed'}
        node test-dbf-sidecar.mjs
        if ($LASTEXITCODE) {throw 'Rust DBF regression failed'}
        node test-markdown-sidecar.mjs
        if ($LASTEXITCODE) {throw 'Rust Markdown regression failed'}
    } finally { $env:CC_JSON_SIDECAR_EXE=$previousBinary; $env:CC_CR_NO_SPOOL=$priorSpool }
    node scripts/package-cr.mjs --compat
    if ($LASTEXITCODE) { throw 'Compatibility package failed' }
    if ($WithRuntime) {
        & $cargo build --locked --release --manifest-path native/Cargo.toml --features framed --target-dir dist/cr-framed
        if ($LASTEXITCODE) { throw 'Framed build failed' }
        node scripts/package-cr.mjs --framed
        if ($LASTEXITCODE) { throw 'Framed packaging failed' }
        node scripts/package-cr.mjs --framed --compat
        if ($LASTEXITCODE) { throw 'Framed compatibility packaging failed' }
        & "$PSScriptRoot/test-cr-runtime.ps1"
        foreach($v in '0.6.23','0.6.84-beta.20261221.2'){
            if(Test-Path "dist/dbx-$v/crates/dbx-plugin-runtime/Cargo.toml"){
                & "$PSScriptRoot/test-cr-runtime.ps1" -Version $v
            }
        }
    }
    if ($WithPlatform) {
        node test-cr-platform.mjs
        if ($LASTEXITCODE) { throw 'Platform probe failed' }
    }
    if ($WithPerf) {
        node test-cr-perf.mjs --baseline
        if ($LASTEXITCODE) { throw 'Baseline performance measurements failed' }
        node test-cr-perf.mjs
        if ($LASTEXITCODE) { throw 'Preview performance measurements failed' }
    }
    npm test
    if ($LASTEXITCODE) { throw '既有功能回归失败' }
    Get-FileHash -LiteralPath ./dist/cc-cr-preview.dbxp -Algorithm SHA256
} finally { Pop-Location }
