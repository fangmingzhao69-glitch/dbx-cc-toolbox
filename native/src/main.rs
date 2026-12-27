use dbx_plugin_sdk::{
    PluginEmitter, PluginError, PluginHandler, PluginMetadata, PluginServer, RequestContext,
};
use serde_json::{Value, json};
mod documents;
mod index;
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
    let data = std::env::var_os("DBX_PLUGIN_DATA_DIR")
        .ok_or_else(|| std::io::Error::other("missing DBX_PLUGIN_DATA_DIR"))?;
    let store = Store::new(std::path::PathBuf::from(data).join("cr-preview/v1"))?;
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
        ]
        .iter()
        .fold(
            PluginMetadata::new("com.cctoolbox.jsongrid.preview", env!("CARGO_PKG_VERSION")),
            |meta, action| meta.with_capability(format!("cr/{action}")),
        ),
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
