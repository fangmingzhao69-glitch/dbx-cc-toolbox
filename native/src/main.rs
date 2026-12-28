use dbx_plugin_sdk::{
    PluginEmitter, PluginError, PluginHandler, PluginMetadata, PluginServer, RequestContext,
};
use serde_json::{Value, json};
mod dbf;
mod documents;
mod filter;
mod index;
mod markdown;
mod migration;
mod print;
use documents::Store;

impl PluginHandler for Store {
    #[cfg(feature = "framed")]
    fn handle_binary(
        &self,
        channel: &str,
        data: Vec<u8>,
        emitter: &PluginEmitter,
    ) -> Result<(), PluginError> {
        if channel != "cr.probe" || data.len() > 65536 {
            return Err(PluginError::new(-32602, "Invalid probe"));
        }
        emitter.binary(channel, &data)
    }
    fn handle(
        &self,
        _: RequestContext,
        method: &str,
        params: Value,
        _: &PluginEmitter,
    ) -> Result<Value, PluginError> {
        self.request(method, &params)
            .map_err(|e| PluginError::new(-32010, e))
    }
}
fn main() -> std::io::Result<()> {
    if std::env::args().nth(1).as_deref() == Some("--cc-pdf") {
        return print::pdf_worker().map_err(std::io::Error::other);
    }
    if std::env::args().nth(1).as_deref() == Some("--cc-filter") {
        filter::worker();
        return Ok(());
    }
    let data = std::env::var_os("DBX_PLUGIN_DATA_DIR")
        .ok_or_else(|| std::io::Error::other("missing DBX_PLUGIN_DATA_DIR"))?;
    let store = Store::new(std::path::PathBuf::from(data))?;
    let metadata = [
        "app/dataDir",
        "fs/read",
        "fs/write",
        "fs/stat",
        "fs/list",
        "fs/readDir",
        "fs/rename",
        "fs/copy",
        "fs/delete",
        "fs/mkdir",
        "fs/readImage",
        "fs/writeBytes",
        "fs/pickFile",
        "fs/pickSaveFile",
        "fs/pickDir",
        "export/pdf",
        "stream",
        "revoke",
    ]
    .iter()
    .fold(
        PluginMetadata::new("com.cctoolbox.jsongrid", env!("CARGO_PKG_VERSION")),
        |m, s| m.with_capability(format!("markdown/{s}")),
    );
    let metadata = print::METHODS
        .iter()
        .fold(metadata, |m, k| m.with_capability(format!("invoice/{k}")));
    PluginServer::new(
        [
            "info",
            "read",
            "begin",
            "chunk",
            "commit",
            "cancel",
            "page",
            "release",
            "export",
            "reopen",
            "locate",
            "list",
            "preview",
            "checkpoint",
            "migration",
            "legacyView",
            "filter",
            "delete",
        ]
        .iter()
        .fold(metadata, |meta, action| {
            meta.with_capability(format!("cr/{action}"))
        })
        .with_capability("connection/test")
        .with_capability("connection/connect")
        .with_capability("connection/disconnect")
        .with_capability("dbf/info")
        .with_capability("dbf/read")
        .with_capability("dbf/write-begin")
        .with_capability("dbf/write-chunk")
        .with_capability("dbf/write-commit")
        .with_capability("dbf/write-abort"),
        store,
    )
    .transport(if cfg!(feature = "framed") {
        dbx_plugin_sdk::PluginTransport::Framed
    } else {
        dbx_plugin_sdk::PluginTransport::JsonLines
    })
    .worker_threads(4)
    .work_queue_capacity(16)
    .serve()
}
