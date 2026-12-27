$ErrorActionPreference='Stop'
Push-Location (Split-Path $PSScriptRoot -Parent)
$priorBinary=$env:CC_JSON_SIDECAR_EXE
try {
    $env:CC_JSON_SIDECAR_EXE=(Resolve-Path 'bin/win-x64/cc-invoice-sidecar.exe').Path
    foreach ($suite in 'test:route-b','test:split-editor') {
        npm run $suite
        if ($LASTEXITCODE) { throw "$suite failed" }
    }
    foreach ($suite in 'test-json-sidecar.mjs','test-json-host.mjs','test-invoice.mjs','test-markdown-sidecar.mjs','test-dbf-sidecar.mjs'){
        node $suite
        if ($LASTEXITCODE) { throw "$suite failed" }
    }
    $server = Start-Process node -ArgumentList '_serve.cjs','ui','5199' -WindowStyle Hidden -PassThru
    try {
        Start-Sleep -Milliseconds 600
        if ($server.HasExited) { throw 'Cannot start test server' }
        npm run test:ui
        if ($LASTEXITCODE) { throw 'UI suite failed' }
    } finally { if (!$server.HasExited) { Stop-Process -InputObject $server } }
} finally { $env:CC_JSON_SIDECAR_EXE=$priorBinary; Pop-Location }
