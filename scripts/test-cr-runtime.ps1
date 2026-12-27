param([ValidatePattern('^0\.6\.\d+(-beta\.\d+\.\d+)?$')][string]$Version='0.6.54')
$ErrorActionPreference = 'Stop'
$priorVersion = $env:CC_RUNTIME_VERSION
$root = Split-Path $PSScriptRoot -Parent
Push-Location $root
try {
    $source = if ($Version -eq '0.6.54') { '_references/dbx' } else { "dist/dbx-$Version" }
    if (-not (Test-Path "$source/crates/dbx-plugin-runtime/Cargo.toml")) {
        throw '需要本地 DBX 参考源码，验证版本见 native/vendor/README.md'
    }
    $cargo = (Get-Command cargo -ErrorAction SilentlyContinue).Source
    if (-not $cargo) { $cargo = Join-Path $HOME '.cargo/bin/cargo.exe' }
    New-Item -ItemType Directory -Force dist/cr-runtime/src | Out-Null
    $manifest = @'
[package]
name="cc-cr-runtime-test"
version="0.1.0"
edition="2021"
[dependencies]
dbx-plugin-runtime={ path="../../DBX_SOURCE/crates/dbx-plugin-runtime" }
tempfile="3"
tokio={version="1",features=["rt","macros"]}
serde_json="1"
'@
    $manifest.Replace('DBX_SOURCE',$source) | Set-Content dist/cr-runtime/Cargo.toml -Encoding utf8
    @'
use dbx_plugin_runtime::plugins::*;
use serde_json::{Value,json};
// 0.6.23 returned (), later releases expose shutdown errors.
trait CheckedStop { fn checked(self); }
impl CheckedStop for () {fn checked(self){}}
impl<E:std::fmt::Debug> CheckedStop for Result<(),E>{fn checked(self){self.unwrap()}}
#[tokio::main(flavor="current_thread")]
async fn main() {
    let version=env!("CC_RUNTIME_VERSION");
    for package in ["dist/cc-cr-preview.dbxp","dist/cc-cr-framed.dbxp"] {
    let file=if version=="0.6.23"{package.replace(".dbxp","-compat.dbxp")}else{package.to_string()};
    let package=file.as_str();
    let root=tempfile::tempdir().unwrap();
    let id="com.cctoolbox.jsongrid.preview";
    let installer=PluginPackageInstaller::new(root.path().join("plugins"),version).unwrap();
    installer.install_file(std::path::Path::new(package),PluginInstallPolicy::LocalDevelopment).unwrap();
    let reg=PluginRegistry::new_with_app_version(root.path().join("plugins"),version);
    assert_eq!(reg.list_installed().unwrap().len(),1);
    assert!(reg.plugin_data_dir(id).starts_with(root.path()));
    reg.read_ui_entry(id).unwrap();
    let host=PluginHost::new(reg);
    let session=host.activate(id).await.unwrap();
    let info:Value=session.invoke("cr/info",json!({"name":"json"})).await.unwrap();
    assert_eq!(info["rev"],0);
    let (a,b)=tokio::join!(
        session.invoke::<Value>("cr/info",json!({"name":"csv"})),
        session.invoke::<Value>("cr/info",json!({"name":"left"}))
    );
    assert_eq!(a.unwrap(),b.unwrap());
    if package.contains("framed"){
        let mut receiver=session.subscribe_binary();
        let bytes=(0..65536).map(|i|(i%256) as u8).collect::<Vec<_>>();
        session.send_binary("cr.probe",&bytes).await.unwrap();
        let reply=tokio::time::timeout(std::time::Duration::from_secs(3),receiver.recv()).await.unwrap().unwrap();
        assert_eq!(reply.data.as_ref(),bytes);
    }
    for (method,params) in [
        ("cr/begin",json!({"name":"json","id":7,"rev":0,"size":2})),
        ("cr/chunk",json!({"name":"json","id":7,"offset":0,"data":"W10="})),
        ("cr/commit",json!({"name":"json","id":7,"rev":0})),
        ("cr/begin",json!({"name":"json","id":8,"rev":1,"size":4})),
        ("cr/chunk",json!({"name":"json","id":8,"offset":0,"data":"e30="})),
    ] {session.invoke::<Value>(method,params).await.unwrap();}
    session.shutdown().await.checked();
    let reopened=host.activate(id).await.unwrap();
    let saved:Value=reopened.invoke("cr/info",json!({"name":"json"})).await.unwrap();
    assert_eq!(saved,json!({"rev":1,"size":2}));
    let content:Value=reopened.invoke("cr/read",json!({"name":"json","rev":1,"offset":0})).await.unwrap();
    assert_eq!(content,"W10=");
    reopened.shutdown().await.checked();
    println!("{package} {version}: isolated install, UI entry, handshake, concurrent RPC and restart passed");
    }
}
'@ | Set-Content dist/cr-runtime/src/main.rs -Encoding utf8
    $env:CC_RUNTIME_VERSION=$Version
    & $cargo run --manifest-path dist/cr-runtime/Cargo.toml --quiet
    if ($LASTEXITCODE -ne 0) { throw 'DBX 运行时验证失败' }
} finally { $env:CC_RUNTIME_VERSION=$priorVersion; Pop-Location }
