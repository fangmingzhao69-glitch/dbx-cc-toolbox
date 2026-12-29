use dbx_plugin_runtime::plugins::*;
fn main() {
    let mut args = std::env::args().skip(1);
    let name = args.next().unwrap();
    assert!(name.starts_with("c5-") && name.bytes().all(|c| c.is_ascii_alphanumeric() || c == 45));
    let dir = std::env::current_dir()
        .unwrap()
        .join("dist/cr-desktop/0.6.84")
        .join(name);
    let root = dir.join("plugins");
    let id = "com.cctoolbox.jsongrid";
    let cmd = args.next().unwrap();
    if cmd == "init" {
        assert!(!dir.exists());
        std::fs::create_dir_all(&root).unwrap();
        PluginTrustStore::save_base64_key(
            &root,
            "cctoolbox-local-2026",
            "/c3/+1FI+BT/jfMp05ZFxjoYuCRbhFKAiv+0d7Br4Qo=",
        )
        .unwrap();
        PluginRepositoryStore::new(root.clone())
            .save(PluginRepository {
                id: "cctoolbox.local".into(),
                name: "CC 工具箱自托管仓库".into(),
                kind: PluginRepositoryKind::Custom,
                catalog_url: Some(
                    "https://fangmingzhao69-glitch.github.io/dbx-cc-toolbox/catalog/index.json"
                        .into(),
                ),
                enabled: true,
                managed: false,
            })
            .unwrap();
    }
    let installer = PluginPackageInstaller::new(root.clone(), "0.6.84-beta.20261221.2").unwrap();
    if cmd == "rollback" {
        installer.rollback(id).unwrap();
    } else if cmd != "inspect" {
        assert!(cmd == "init" || cmd == "upgrade");
        let ver = args.next().expect("expected signed package version");
        assert!(ver.split('.').count() == 3 && ver.split('.').all(|s| s.parse::<u32>().is_ok()));
        let path = format!("repo/dist/plugins/{id}/{ver}/{id}-{ver}-windows-x64.signed.dbxp");
        let result = installer
            .install_file(
                std::path::Path::new(&path),
                PluginInstallPolicy::LocalSigned,
            )
            .unwrap();
        println!("{:?} {:?}", result.signature, result.previous_version);
    }
    let reg = PluginRegistry::new_with_app_version(root, "0.6.84-beta.20261221.2");
    let plugin = reg
        .list_installed()
        .unwrap()
        .into_iter()
        .find(|p| p.manifest.id == id)
        .unwrap();
    println!("active {}", plugin.manifest.version)
}
