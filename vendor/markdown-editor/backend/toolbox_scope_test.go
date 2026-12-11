package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func scopedRequest(t *testing.T, scope *toolboxScope, method string, params map[string]interface{}) (interface{}, *RPCError) {
	t.Helper()
	data, err := json.Marshal(params)
	if err != nil {
		t.Fatal(err)
	}
	return scope.dispatch(Request{Method: method, Params: data})
}

func TestToolboxScopeRemembersChosenDocumentsAndFolders(t *testing.T) {
	base := t.TempDir()
	t.Setenv("DBX_PLUGIN_DATA_DIR", base)
	scope, err := newToolboxScope()
	if err != nil {
		t.Fatal(err)
	}
	folder := filepath.Join(base, "notes")
	if err := os.Mkdir(folder, 0o700); err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(folder, "example.md")
	params := map[string]interface{}{"path": file, "content": "# 示例\r\n"}
	if _, fault := scopedRequest(t, scope, "fs/write", params); fault == nil {
		t.Fatal("unselected path was writable")
	}
	if err := scope.remember(folder, "folder"); err != nil {
		t.Fatal(err)
	}
	if _, fault := scopedRequest(t, scope, "fs/write", params); fault != nil {
		t.Fatal(fault.Message)
	}
	reopened, err := newToolboxScope()
	if err != nil {
		t.Fatal(err)
	}
	result, fault := scopedRequest(t, reopened, "fs/read", map[string]interface{}{"path": file})
	if fault != nil || result.(map[string]interface{})["content"] != params["content"] {
		t.Fatalf("reopened note: %v %v", result, fault)
	}
	if _, fault := scopedRequest(t, reopened, "fs/read", map[string]interface{}{"path": filepath.Join(scope.dataDir, "chosen-paths.json")}); fault == nil {
		t.Fatal("permission metadata was exposed as a document")
	}
	target := filepath.Join(folder, "export.docx")
	if err := reopened.remember(target, "export"); err != nil {
		t.Fatal(err)
	}
	if _, fault := scopedRequest(t, reopened, "fs/writeBytes", map[string]interface{}{"path": target, "base64": "YQ=="}); fault != nil {
		t.Fatal(fault.Message)
	}
}
