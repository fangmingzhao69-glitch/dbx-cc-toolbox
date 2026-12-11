package main

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

type toolboxScope struct {
	dataDir string
	grants  map[string]string
}

func newToolboxScope() (*toolboxScope, error) {
	base := os.Getenv("DBX_PLUGIN_DATA_DIR")
	if base == "" {
		user, err := os.UserConfigDir()
		if err != nil {
			return nil, err
		}
		base = filepath.Join(user, "com.cctoolbox.jsongrid")
	}
	dir := filepath.Join(base, "markdown-editor")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	dir, err := canonicalPath(dir)
	if err != nil {
		return nil, err
	}
	scope := &toolboxScope{dataDir: dir, grants: make(map[string]string)}
	if data, err := os.ReadFile(filepath.Join(dir, "chosen-paths.json")); err == nil {
		var saved map[string]string
		if json.Unmarshal(data, &saved) == nil {
			for path, kind := range saved {
				if kind == "folder" || kind == "document" {
					scope.grants[path] = kind
				}
			}
		}
	}
	return scope, nil
}

// Resolve the existing part of a path, including links and junctions, before
// comparing it with user-selected paths. Keep new file names below that parent.
func canonicalPath(path string) (string, error) {
	if !filepath.IsAbs(path) {
		return "", errors.New("需要本地绝对路径")
	}
	clean, err := validatePath(path)
	if err != nil {
		return "", err
	}
	if runtime.GOOS == "windows" && (strings.HasPrefix(clean, `\\?\`) || strings.HasPrefix(clean, `\\.\`) ||
		strings.Contains(clean[len(filepath.VolumeName(clean)):], ":")) {
		return "", errors.New("不支持设备路径或备用数据流")
	}
	var tail []string
	for {
		resolved, err := filepath.EvalSymlinks(clean)
		if err == nil {
			for i := len(tail) - 1; i >= 0; i-- {
				resolved = filepath.Join(resolved, tail[i])
			}
			return filepath.Clean(resolved), nil
		}
		parent := filepath.Dir(clean)
		_, statErr := os.Lstat(clean)
		if !os.IsNotExist(err) || !os.IsNotExist(statErr) || parent == clean {
			return "", err
		}
		tail = append(tail, filepath.Base(clean))
		clean = parent
	}
}

func within(root, path string) bool {
	rel, err := filepath.Rel(root, path)
	return err == nil && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

func samePath(a, b string) bool { return within(a, b) && within(b, a) }

func pathKind(path string) string {
	switch strings.ToLower(filepath.Ext(path)) {
	case ".md", ".markdown", ".mdown", ".mkd", ".txt":
		return "document"
	case ".png", ".jpeg", ".jpg", ".gif", ".svg", ".webp", ".bmp", ".ico":
		return "image"
	case ".pdf", ".docx", ".html", ".htm":
		return "export"
	}
	return ""
}

func (s *toolboxScope) remember(path, kind string) error {
	resolved, err := canonicalPath(path)
	if err != nil {
		return err
	}
	s.grants[resolved] = kind
	if kind == "export" {
		return nil
	}
	durable := make(map[string]string)
	for path, kind := range s.grants {
		if kind != "export" {
			durable[path] = kind
		}
	}
	data, err := json.Marshal(durable)
	if err != nil {
		return err
	}
	target := filepath.Join(s.dataDir, "chosen-paths.json")
	tmp, err := os.CreateTemp(s.dataDir, ".paths-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	_, writeErr := tmp.Write(data)
	closeErr := tmp.Close()
	if err := errors.Join(writeErr, closeErr); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), target)
}

func (s *toolboxScope) allowed(method, path string) bool {
	leaf := filepath.Base(path)
	if within(s.dataDir, path) {
		return samePath(filepath.Dir(path), s.dataDir) &&
			(leaf == "settings.json" || leaf == "session.json") &&
			(method == "fs/read" || method == "fs/write" || method == "fs/delete" || method == "fs/stat")
	}
	kind := pathKind(path)
	for root, grant := range s.grants {
		if grant == "folder" && within(root, path) {
			if method == "fs/readDir" || method == "fs/list" || method == "fs/mkdir" || method == "fs/stat" {
				return true
			}
			if samePath(path, root) {
				continue
			}
			switch method {
			case "fs/read":
				if kind == "document" {
					return true
				}
			case "fs/readImage":
				if kind == "image" {
					return true
				}
			case "fs/delete", "fs/rename", "fs/copy":
				if kind == "document" || kind == "image" || kind == "" {
					return true
				}
			case "fs/write":
				if kind == "document" {
					return true
				}
			case "fs/writeBytes":
				if kind == "image" {
					return true
				}
			}
		}
		if grant == "document" {
			if samePath(root, path) {
				return method == "fs/read" || method == "fs/stat" || method == "fs/write"
			}
			if kind == "image" && within(filepath.Dir(root), path) {
				if method == "fs/readImage" {
					return true
				}
				if method == "fs/writeBytes" && samePath(filepath.Dir(path), filepath.Dir(root)) {
					return true
				}
			}
		}
		if grant == "export" && samePath(root, path) {
			return method == "export/pdf" || method == "fs/writeBytes" || method == "fs/write" || method == "fs/stat"
		}
		if grant == "export" && method == "fs/writeBytes" && strings.EqualFold(filepath.Ext(root), ".png") &&
			strings.EqualFold(filepath.Ext(path), ".png") && samePath(filepath.Dir(root), filepath.Dir(path)) {
			prefix := strings.TrimSuffix(filepath.Base(root), filepath.Ext(root)) + "-"
			number := strings.TrimPrefix(strings.TrimSuffix(leaf, filepath.Ext(leaf)), prefix)
			if strings.HasPrefix(leaf, prefix) && number != "" && strings.Trim(number, "0123456789") == "" {
				return true
			}
		}
	}
	return false
}

func (s *toolboxScope) dispatch(req Request) (interface{}, *RPCError) {
	switch req.Method {
	case "app/dataDir":
		return map[string]interface{}{"dir": s.dataDir}, nil
	case "plugin/initialize", "clipboard/readImage":
		return dispatch(req)
	case "fs/pickFile", "fs/pickDir", "fs/pickSaveFile":
		result, fault := dispatch(req)
		if fault != nil {
			return result, fault
		}
		path, _ := result.(map[string]interface{})["path"].(string)
		if path != "" {
			grant := "document"
			if req.Method == "fs/pickDir" {
				grant = "folder"
			} else if pathKind(path) != "document" {
				grant = "export"
			}
			if err := s.remember(path, grant); err != nil {
				return nil, extraErr(err)
			}
		}
		return result, nil
	}
	fields := map[string][]string{
		"fs/read": {"path"}, "fs/write": {"path"}, "fs/stat": {"path"}, "fs/list": {"dir"},
		"fs/readDir": {"path"}, "fs/readImage": {"path"}, "fs/mkdir": {"path"}, "fs/delete": {"path"},
		"fs/rename": {"path", "newPath"}, "fs/copy": {"sourcePath", "targetPath"},
		"fs/writeBytes": {"path"}, "export/pdf": {"target"},
	}[req.Method]
	if len(fields) == 0 {
		return nil, &RPCError{Code: -32601, Message: "Markdown 操作不可用"}
	}
	var data map[string]json.RawMessage
	if err := json.Unmarshal(req.Params, &data); err != nil {
		return nil, extraErr(err)
	}
	for _, name := range fields {
		var path string
		if err := json.Unmarshal(data[name], &path); err != nil {
			return nil, extraErr(err)
		}
		path, err := canonicalPath(path)
		if err != nil {
			return nil, extraErr(err)
		}
		if !s.allowed(req.Method, path) {
			return nil, &RPCError{Code: -32000, Message: "请先在 Markdown 编辑器中打开对应文件、文件夹或保存位置"}
		}
		data[name], _ = json.Marshal(path)
	}
	req.Params, _ = json.Marshal(data)
	return dispatch(req)
}
