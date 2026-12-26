$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
Push-Location $root
try {
    if (-not (Test-Path '_references/dbx/crates/dbx-plugin-runtime/Cargo.toml')) {
        throw '需要本地 DBX 参考源码，验证版本见 native/vendor/README.md'
    }
    $cargo = (Get-Command cargo -ErrorAction SilentlyContinue).Source
    if (-not $cargo) { $cargo = Join-Path $HOME '.cargo/bin/cargo.exe' }
    New-Item -ItemType Directory -Force dist/cr-runtime/src | Out-Null
    @'
[package]
name="cc-cr-runtime-test"
version="0.1.0"
edition="2021"
[dependencies]
dbx-plugin-runtime={ path="../../_references/dbx/crates/dbx-plugin-runtime" }
tempfile="3"
tokio={version="1",features=["rt","macros"]}
serde_json="1"
'@ | Set-Content dist/cr-runtime/Cargo.toml -Encoding utf8
    @'
use dbx_plugin_runtime::plugins::*;
use serde_json::{Value,json};
#[tokio::main(flavor="current_thread")]
async fn main() {
    let root=tempfile::tempdir().unwrap();
    let id="com.cctoolbox.jsongrid.preview";
    let installer=PluginPackageInstaller::new(root.path().join("plugins"),"0.6.84").unwrap();
    installer.install_file(std::path::Path::new("dist/cc-cr-preview.dbxp"),PluginInstallPolicy::LocalDevelopment).unwrap();
    let reg=PluginRegistry::new_with_app_version(root.path().join("plugins"),"0.6.84");
    assert_eq!(reg.list_installed().unwrap().len(),1);
    assert!(reg.plugin_data_dir(id).starts_with(root.path()));
    reg.read_ui_entry(id).unwrap();
    let host=PluginHost::new(reg);
    let session=host.activate(id).await.unwrap();
    let info:Value=session.invoke("cr/info",json!({"name":"json"})).await.unwrap();
    assert_eq!(info["rev"],0);
    for (method,params) in [
        ("cr/begin",json!({"name":"json","id":7,"rev":0,"size":2})),
        ("cr/chunk",json!({"name":"json","id":7,"offset":0,"data":"W10="})),
        ("cr/commit",json!({"name":"json","id":7,"rev":0})),
        ("cr/begin",json!({"name":"json","id":8,"rev":1,"size":4})),
        ("cr/chunk",json!({"name":"json","id":8,"offset":0,"data":"e30="})),
    ] {session.invoke::<Value>(method,params).await.unwrap();}
    session.shutdown().await.unwrap();
    let reopened=host.activate(id).await.unwrap();
    let saved:Value=reopened.invoke("cr/info",json!({"name":"json"})).await.unwrap();
    assert_eq!(saved,json!({"rev":1,"size":2}));
    let content:Value=reopened.invoke("cr/read",json!({"name":"json","rev":1,"offset":0})).await.unwrap();
    assert_eq!(content,"W10=");
    reopened.shutdown().await.unwrap();
    println!("DBX runtime: isolated install, UI entry, handshake, RPC and shutdown passed");
}
'@ | Set-Content dist/cr-runtime/src/main.rs -Encoding utf8
    & $cargo run --manifest-path dist/cr-runtime/Cargo.toml --quiet
    if ($LASTEXITCODE -ne 0) { throw 'DBX 运行时验证失败' }
} finally { Pop-Location }
