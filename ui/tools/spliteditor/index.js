import template from "./template.js";
import {
  DEFAULT_RATIO, RATIO_MIN, RATIO_MAX, clampRatio, normalizeText, textStats, lineColumnAt,
  mapOffset, gutterRows, mapScroll, safeFileName, sanitizeSession, buildSession,
} from "./core.js";

const STORAGE_KEY = "cc-toolbox-spliteditor";
const SIDES = ["left", "right"];
const OTHER = { left: "right", right: "left" };
const LABEL = { left: "左侧", right: "右侧" };
const DEFAULT_NAMES = { left: "未命名-左.txt", right: "未命名-右.txt" };
const MAX_FILE_BYTES = 64 * 1024 * 1024;
const MAX_SESSION_CHARS = 8_000_000;
const SAVE_DELAY = 400;
const DEFAULT_HINT = "就绪：左右并排编辑两份文本，拖动中间分隔条调整宽度";

const SAMPLE = {
  left: {
    name: "示例-使用说明.md",
    text: [
      "# 拆分编辑器（Split Editor）",
      "",
      "把两份文本放在同一个窗口里，左右并排，互不遮挡。",
      "",
      "## 可以做什么",
      "- 左侧放原始材料，右侧写整理后的结论",
      "- 拖动中间的分隔条，调整两栏宽度",
      "- 打开「同步滚动」，对照阅读更轻松",
      "- 两侧各有文件名，可以分别打开和保存",
      "",
      "## 小提示",
      "- 打开「镜像编辑」后，修改任意一侧，另一侧会立即同步",
      "- 修改会自动保存在本机，下次打开继续编辑",
    ].join("\n"),
  },
  right: {
    name: "示例-整理稿.txt",
    text: [
      "拆分编辑器 · 整理稿",
      "",
      "01  左侧：原始材料",
      "02  右侧：整理结论",
      "03  分隔条：拖动调整宽度，双击恢复 50 / 50",
      "04  同步滚动：按位置比例对齐两侧",
      "05  镜像编辑：开启前先确认以哪一侧为准",
      "06  打开 / 保存：每个编辑区各自独立",
      "",
      "把常用文本分栏摆放，抄写、对照、改写都在一个窗口里完成。",
    ].join("\n"),
  },
};

export default function mountSplitEditor(ctx, panel) {
  const host = ctx || {};
  const { preferences, saveFile } = host;
  const doc = panel.ownerDocument;
  const win = doc.defaultView;
  panel.innerHTML = template;

  const find = selector => panel.querySelector(selector);
  const hint = find("#se-hint");
  const notice = find("#se-notice");
  const split = find("#se-split");
  const divider = find("#se-divider");
  const saveState = find("#se-save-state");
  const buttons = {
    swap: find("#se-swap"), sync: find("#se-sync"), wrap: find("#se-wrap"), mirror: find("#se-mirror"),
    reset: find("#se-reset"), sample: find("#se-sample"), clear: find("#se-clear"),
    noticeLeft: find("#se-notice-left"), noticeRight: find("#se-notice-right"), noticeCancel: find("#se-notice-cancel"),
  };
  const editors = {};
  for (const side of SIDES) {
    editors[side] = {
      pane: find("#se-pane-" + side),
      name: find("#se-name-" + side),
      text: find("#se-text-" + side),
      gutter: find("#se-gutter-" + side),
      pos: find("#se-pos-" + side),
      stats: find("#se-stats-" + side),
      dirty: find("#se-dirty-" + side),
      open: find("#se-open-" + side),
      save: find("#se-save-" + side),
      file: find("#se-file-" + side),
    };
  }

  const state = {
    docs: {
      left: { name: DEFAULT_NAMES.left, text: "", saved: "" },
      right: { name: DEFAULT_NAMES.right, text: "", saved: "" },
    },
    ratio: DEFAULT_RATIO,
    wrap: true,
    sync: true,
    mirror: false,
  };

  const lifetime = new AbortController();
  const { signal } = lifetime;
  const scrollMarks = { left: null, right: null };
  const gutterFrames = { left: 0, right: 0 };
  const measureCanvas = doc.createElement("canvas");
  const measure = measureCanvas.getContext("2d");
  let ready = false;
  let touched = false;
  let disposed = false;
  let saveTimer = 0;
  let dragging = false;
  let resizeObserver = null;

  // ---------- 视图刷新 ----------

  function setHint(message, tone) {
    hint.textContent = message;
    hint.classList.toggle("error", tone === "error");
    hint.classList.toggle("ok", tone === "ok");
  }

  function setSaveState(message) {
    saveState.textContent = message;
    saveState.title = message;
  }

  function isDirty(side) {
    return state.docs[side].text !== state.docs[side].saved;
  }

  function updateDirty(side) {
    editors[side].dirty.hidden = !isDirty(side);
    editors[side].pane.classList.toggle("se-unsaved", isDirty(side));
  }

  function updatePosition(side) {
    const textarea = editors[side].text;
    const at = lineColumnAt(textarea.value, textarea.selectionStart ?? 0);
    const selected = Math.abs((textarea.selectionEnd ?? 0) - (textarea.selectionStart ?? 0));
    editors[side].pos.textContent = "第 " + at.line + " 行，第 " + at.column + " 列"
      + (selected ? " · 已选 " + selected + " 字符" : "");
  }

  function refreshSide(side) {
    const ed = editors[side];
    const stats = textStats(ed.text.value);
    ed.stats.textContent = stats.lines + " 行 · " + stats.chars + " 字符";
    updateDirty(side);
    updatePosition(side);
    scheduleGutter(side);
  }

  function applyRatio() {
    split.style.setProperty("--se-left", state.ratio + "%");
    divider.setAttribute("aria-valuenow", String(state.ratio));
    divider.setAttribute("aria-valuetext", "左侧 " + state.ratio + "%");
  }

  function setRatio(value) {
    state.ratio = clampRatio(value);
    applyRatio();
  }

  function applyOptions() {
    for (const side of SIDES) editors[side].text.classList.toggle("se-wrap", state.wrap);
    buttons.sync.setAttribute("aria-pressed", String(state.sync));
    buttons.wrap.setAttribute("aria-pressed", String(state.wrap));
    buttons.mirror.setAttribute("aria-pressed", String(state.mirror));
  }

  function drawGutter(side) {
    if (disposed) return;
    const ed = editors[side];
    const value = ed.text.value;
    const plain = () => value.split("\n").map((_, index) => String(index + 1));
    let rows;
    if (!state.wrap) {
      rows = plain();
    } else {
      const style = win.getComputedStyle(ed.text);
      measure.font = style.font || [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(" ");
      const spacing = Number.parseFloat(style.letterSpacing) || 0;
      const available = ed.text.clientWidth - (Number.parseFloat(style.paddingLeft) || 0)
        - (Number.parseFloat(style.paddingRight) || 0) - 2;
      if (available > 24) {
        rows = gutterRows(value, line => {
          const shown = line.replace(/\t/g, "  ");
          return measure.measureText(shown).width + shown.length * spacing;
        }, available);
      } else {
        rows = plain();
      }
    }
    ed.gutter.textContent = rows.join("\n");
    ed.gutter.scrollTop = ed.text.scrollTop;
  }

  function scheduleGutter(side) {
    if (disposed || gutterFrames[side]) return;
    gutterFrames[side] = win.requestAnimationFrame(() => {
      gutterFrames[side] = 0;
      drawGutter(side);
    });
  }

  // ---------- 编辑 ----------

  function onInput(side) {
    const ed = editors[side];
    const next = ed.text.value;
    if (next === state.docs[side].text) return;
    state.docs[side].text = next;
    touched = true;
    refreshSide(side);
    if (state.mirror) propagateMirror(side);
    scheduleSave();
  }

  function propagateMirror(source) {
    if (!state.mirror) return;
    const target = OTHER[source];
    const next = state.docs[source].text;
    const previous = state.docs[target].text;
    if (previous === next) return;
    const ed = editors[target];
    const start = mapOffset(previous, next, ed.text.selectionStart ?? 0);
    const end = mapOffset(previous, next, ed.text.selectionEnd ?? 0);
    state.docs[target].text = next;
    ed.text.value = next;
    ed.text.setSelectionRange(Math.min(start, end), Math.max(start, end));
    refreshSide(target);
    scheduleGutter(target);
  }

  function onScroll(side) {
    const ed = editors[side];
    ed.gutter.scrollTop = ed.text.scrollTop;
    const mark = scrollMarks[side];
    if (mark) scrollMarks[side] = null;
    if (mark && Math.abs(ed.text.scrollTop - mark.top) < 1 && Math.abs(ed.text.scrollLeft - mark.left) < 1) return;
    if (!state.sync) return;
    const targetSide = OTHER[side];
    const target = editors[targetSide].text;
    const top = mapScroll(ed.text.scrollTop, ed.text.scrollHeight - ed.text.clientHeight,
      target.scrollHeight - target.clientHeight);
    const left = mapScroll(ed.text.scrollLeft, ed.text.scrollWidth - ed.text.clientWidth,
      target.scrollWidth - target.clientWidth);
    if (Math.abs(target.scrollTop - top) < 1 && Math.abs(target.scrollLeft - left) < 1) return;
    scrollMarks[targetSide] = { top, left };
    target.scrollTop = top;
    target.scrollLeft = left;
  }

  // ---------- 镜像编辑 ----------

  function hideNotice() {
    notice.hidden = true;
  }

  function showNotice() {
    notice.hidden = false;
    buttons.noticeLeft.focus({ preventScroll: true });
  }

  function enableMirror() {
    state.mirror = true;
    touched = true;
    hideNotice();
    applyOptions();
    setHint("镜像编辑已开启：修改任意一侧，另一侧实时同步", "ok");
    scheduleSave();
  }

  function disableMirror(message) {
    state.mirror = false;
    touched = true;
    hideNotice();
    applyOptions();
    if (message) setHint(message);
    scheduleSave();
  }

  function adoptMirror(source) {
    const target = OTHER[source];
    const text = state.docs[source].text;
    state.docs[target].text = text;
    editors[target].text.value = text;
    editors[target].text.setSelectionRange(0, 0);
    refreshSide(target);
    state.mirror = true;
    touched = true;
    hideNotice();
    applyOptions();
    setHint("已开启镜像编辑：" + LABEL[target] + "已同步为" + LABEL[source] + "内容", "ok");
    scheduleSave();
  }

  // ---------- 文档操作 ----------

  function applyDoc(side, name, text, saved) {
    const ed = editors[side];
    const value = normalizeText(text);
    state.docs[side] = { name, text: value, saved: normalizeText(saved ?? value) };
    ed.name.value = name;
    ed.text.value = value;
    ed.text.scrollTop = 0;
    ed.text.scrollLeft = 0;
    ed.text.setSelectionRange(0, 0);
    refreshSide(side);
  }

  function swapSides() {
    const previous = state.docs;
    state.docs = { left: previous.right, right: previous.left };
    for (const side of SIDES) {
      const ed = editors[side];
      ed.name.value = state.docs[side].name;
      ed.text.value = state.docs[side].text;
      ed.text.scrollTop = 0;
      ed.text.scrollLeft = 0;
      refreshSide(side);
    }
    scrollMarks.left = null;
    scrollMarks.right = null;
    hideNotice();
    touched = true;
    setHint("已交换左右两侧");
    scheduleSave();
  }

  function clearBoth() {
    for (const side of SIDES) applyDoc(side, state.docs[side].name, "", "");
    scrollMarks.left = null;
    scrollMarks.right = null;
    hideNotice();
    touched = true;
    setHint("已清空两侧文本（文件名保留）");
    scheduleSave();
  }

  function loadSample() {
    if (state.mirror) {
      state.mirror = false;
      hideNotice();
      applyOptions();
    }
    for (const side of SIDES) {
      applyDoc(side, SAMPLE[side].name, SAMPLE[side].text, SAMPLE[side].text);
    }
    scrollMarks.left = null;
    scrollMarks.right = null;
    touched = true;
    setHint("已载入示例");
    scheduleSave();
  }

  async function loadFile(side, file) {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setHint("文件超过 64 MiB，未打开：" + file.name, "error");
      return;
    }
    let text;
    try {
      text = normalizeText(await file.text());
    } catch (error) {
      setHint("打开失败：" + (error && error.message || error), "error");
      return;
    }
    if (disposed) return;
    const name = file.name || DEFAULT_NAMES[side];
    applyDoc(side, name, text, text);
    if (state.mirror) propagateMirror(side);
    hideNotice();
    touched = true;
    setHint("已打开：" + name);
    scheduleSave();
  }

  async function saveSide(side) {
    const ed = editors[side];
    const name = safeFileName(ed.name.value, DEFAULT_NAMES[side]);
    ed.name.value = name;
    state.docs[side].name = name;
    const text = ed.text.value;
    state.docs[side].text = text;
    if (typeof saveFile !== "function") {
      setHint("当前环境不支持保存文件", "error");
      return;
    }
    try {
      const saved = await saveFile(name, "text/plain;charset=utf-8", text);
      if (saved === false) {
        setHint("已取消保存：" + name);
        return;
      }
      state.docs[side].saved = text;
      updateDirty(side);
      touched = true;
      setHint("已保存：" + name, "ok");
      scheduleSave();
    } catch (error) {
      setHint("保存失败：" + (error && error.message || error), "error");
    }
  }

  // ---------- 持久化 ----------

  function scheduleSave(delay) {
    if (!ready || disposed) return;
    win.clearTimeout(saveTimer);
    saveTimer = win.setTimeout(() => {
      saveTimer = 0;
      void persist();
    }, delay ?? SAVE_DELAY);
  }

  async function persist() {
    if (!preferences) return;
    const payload = buildSession(state);
    let serialized;
    try { serialized = JSON.stringify(payload); } catch { return; }
    if (serialized.length > MAX_SESSION_CHARS) {
      setSaveState("内容较大，未自动保存");
      setHint("内容超过 8 MB，不自动保存会话；请使用「保存」导出文本", "error");
      return;
    }
    try {
      await preferences.write(STORAGE_KEY, payload);
      setSaveState("已自动保存");
    } catch (error) {
      setSaveState("自动保存失败");
      setHint("自动保存失败：" + (error && error.message || error) + "；请使用「保存」导出文本", "error");
    }
  }

  function flushSave() {
    if (!ready) return;
    if (saveTimer) { win.clearTimeout(saveTimer); saveTimer = 0; }
    void persist();
  }

  async function restore() {
    let raw = null;
    if (preferences && typeof preferences.read === "function") {
      try { raw = await preferences.read(STORAGE_KEY, null); }
      catch (error) {
        if (!disposed) setHint("读取上次会话失败：" + (error && error.message || error), "error");
      }
    }
    if (disposed) return;
    const restored = touched ? null : sanitizeSession(raw);
    if (restored) {
      state.docs = restored.docs;
      state.ratio = restored.ratio;
      state.wrap = restored.wrap;
      state.sync = restored.sync;
      state.mirror = restored.mirror;
      for (const side of SIDES) {
        editors[side].name.value = state.docs[side].name;
        editors[side].text.value = state.docs[side].text;
        editors[side].text.setSelectionRange(0, 0);
      }
      applyOptions();
      applyRatio();
      for (const side of SIDES) refreshSide(side);
      setSaveState("");
      setHint("已恢复上次会话 · 修改会自动保存");
    } else if (!touched) {
      setHint(DEFAULT_HINT);
    }
    ready = true;
    if (touched) scheduleSave(0);
  }

  // ---------- 初始状态 ----------

  applyRatio();
  applyOptions();
  for (const side of SIDES) refreshSide(side);

  // ---------- 事件 ----------

  for (const side of SIDES) {
    const ed = editors[side];
    ed.text.addEventListener("input", () => onInput(side), { signal });
    ed.text.addEventListener("scroll", () => onScroll(side), { signal, passive: true });
    ed.text.addEventListener("keydown", event => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
      if ((event.key || "").toLowerCase() !== "s") return;
      event.preventDefault();
      void saveSide(side);
    }, { signal });
    ed.open.addEventListener("click", () => ed.file.click(), { signal });
    ed.save.addEventListener("click", () => { void saveSide(side); }, { signal });
    ed.file.addEventListener("change", () => {
      const file = ed.file.files && ed.file.files[0];
      ed.file.value = "";
      if (file) void loadFile(side, file);
    }, { signal });
    ed.name.addEventListener("input", () => {
      state.docs[side].name = ed.name.value;
      touched = true;
      scheduleSave();
    }, { signal });
    ed.name.addEventListener("blur", () => {
      if (ed.name.value.trim()) return;
      ed.name.value = DEFAULT_NAMES[side];
      state.docs[side].name = ed.name.value;
      touched = true;
      scheduleSave();
    }, { signal });
    ed.name.addEventListener("keydown", event => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      ed.name.blur();
    }, { signal });

    const hasFiles = event => Array.from(event.dataTransfer && event.dataTransfer.types || []).includes("Files");
    ed.pane.addEventListener("dragenter", event => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      ed.pane.classList.add("se-dropping");
    }, { signal });
    ed.pane.addEventListener("dragover", event => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      try { event.dataTransfer.dropEffect = "copy"; } catch {}
    }, { signal });
    ed.pane.addEventListener("dragleave", event => {
      if (!ed.pane.contains(event.relatedTarget)) ed.pane.classList.remove("se-dropping");
    }, { signal });
    ed.pane.addEventListener("drop", event => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      ed.pane.classList.remove("se-dropping");
      const file = event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) void loadFile(side, file);
    }, { signal });
  }

  buttons.wrap.addEventListener("click", () => {
    state.wrap = !state.wrap;
    touched = true;
    applyOptions();
    for (const side of SIDES) { drawGutter(side); }
    setHint(state.wrap ? "已开启自动换行" : "已关闭自动换行，长行可横向滚动");
    scheduleSave();
  }, { signal });

  buttons.sync.addEventListener("click", () => {
    state.sync = !state.sync;
    touched = true;
    applyOptions();
    setHint(state.sync ? "已开启同步滚动" : "已关闭同步滚动");
    scheduleSave();
  }, { signal });

  buttons.mirror.addEventListener("click", () => {
    if (state.mirror) { disableMirror("已关闭镜像编辑"); return; }
    if (!notice.hidden) { hideNotice(); setHint(DEFAULT_HINT); return; }
    if (state.docs.left.text === state.docs.right.text) { enableMirror(); return; }
    showNotice();
    setHint("两侧内容不同：请选择以哪一侧为准开启镜像编辑");
  }, { signal });

  buttons.noticeLeft.addEventListener("click", () => adoptMirror("left"), { signal });
  buttons.noticeRight.addEventListener("click", () => adoptMirror("right"), { signal });
  buttons.noticeCancel.addEventListener("click", () => {
    hideNotice();
    setHint("已取消开启镜像编辑");
  }, { signal });

  buttons.swap.addEventListener("click", swapSides, { signal });
  buttons.clear.addEventListener("click", clearBoth, { signal });
  buttons.sample.addEventListener("click", loadSample, { signal });
  buttons.reset.addEventListener("click", () => {
    setRatio(DEFAULT_RATIO);
    touched = true;
    setHint("已恢复 50 / 50 分栏");
    scheduleSave();
  }, { signal });

  divider.addEventListener("mousedown", event => {
    if (event.button !== 0) return;
    dragging = true;
    touched = true;
    divider.classList.add("dragging");
    doc.body.classList.add("se-resizing");
    event.preventDefault();
  }, { signal });

  win.addEventListener("mousemove", event => {
    if (!dragging) return;
    const rect = split.getBoundingClientRect();
    if (rect.width <= 0) return;
    setRatio(((event.clientX - rect.left) / rect.width) * 100);
  }, { signal });

  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    divider.classList.remove("dragging");
    doc.body.classList.remove("se-resizing");
    scheduleSave();
  };
  win.addEventListener("mouseup", endDrag, { signal });
  win.addEventListener("blur", endDrag, { signal });

  divider.addEventListener("dblclick", () => {
    setRatio(DEFAULT_RATIO);
    touched = true;
    setHint("已恢复 50 / 50 分栏");
    scheduleSave();
  }, { signal });

  divider.addEventListener("keydown", event => {
    const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const step = event.shiftKey ? 10 : 2;
    const next = event.key === "Home" ? RATIO_MIN
      : event.key === "End" ? RATIO_MAX
        : state.ratio + (event.key === "ArrowLeft" ? -step : step);
    setRatio(next);
    touched = true;
    setHint("左侧 " + state.ratio + "%，右侧 " + (100 - state.ratio) + "%");
    scheduleSave();
  }, { signal });

  doc.addEventListener("selectionchange", () => {
    if (disposed) return;
    for (const side of SIDES) if (doc.activeElement === editors[side].text) updatePosition(side);
  }, { signal });

  if (win.ResizeObserver) {
    resizeObserver = new win.ResizeObserver(() => { for (const side of SIDES) scheduleGutter(side); });
    resizeObserver.observe(split);
    for (const side of SIDES) resizeObserver.observe(editors[side].text);
  }
  win.addEventListener("resize", () => { for (const side of SIDES) scheduleGutter(side); }, { signal });

  if (preferences && typeof preferences.read === "function") {
    void restore().catch(error => {
      if (disposed) return;
      ready = true;
      setHint("读取上次会话失败：" + (error && error.message || error), "error");
      if (touched) scheduleSave(0);
    });
  } else {
    ready = true;
    setHint(DEFAULT_HINT);
  }


  return {
    show() {
      if (!disposed) for (const side of SIDES) scheduleGutter(side);
    },
    hide() {
      flushSave();
    },
    dispose() {
      if (disposed) return;
      if (saveTimer) { win.clearTimeout(saveTimer); saveTimer = 0; }
      const done = ready && preferences ? persist().catch(() => {}) : Promise.resolve();
      disposed = true;
      lifetime.abort();
      if (resizeObserver) resizeObserver.disconnect();
      for (const side of SIDES) {
        if (gutterFrames[side]) win.cancelAnimationFrame(gutterFrames[side]);
        gutterFrames[side] = 0;
      }
      if (dragging) {
        dragging = false;
        divider.classList.remove("dragging");
        doc.body.classList.remove("se-resizing");
      }
      return Promise.resolve(done).then(() => preferences && preferences.flush && preferences.flush()).catch(() => {});
    },
  };
}
