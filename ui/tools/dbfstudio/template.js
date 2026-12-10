/* DBF Studio markup and styles adapted under the MIT license in this directory. */
export const markup = `<svg class="sprite" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">
  <symbol id="i-open" viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M3 11h18"/></symbol>
  <symbol id="i-save" viewBox="0 0 24 24"><path d="M5 3h11l3 3v15H5z"/><path d="M8 3v6h7V3"/><path d="M8 21v-7h8v7"/></symbol>
  <symbol id="i-export" viewBox="0 0 24 24"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></symbol>
  <symbol id="i-import" viewBox="0 0 24 24"><path d="M12 15V3"/><path d="m7 8 5-5 5 5"/><path d="M5 21h14"/></symbol>
  <symbol id="i-print" viewBox="0 0 24 24"><path d="M7 8V3h10v5"/><path d="M5 8h14a1 1 0 0 1 1 1v7h-4v5H8v-5H4V9a1 1 0 0 1 1-1Z"/><path d="M8 13h8v8H8z"/></symbol>
  <symbol id="i-table" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M3 9.5h18M3 15h18M9 4v16"/></symbol>
  <symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></symbol>
  <symbol id="i-trash" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/></symbol>
  <symbol id="i-restore" viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 3-6.2"/><path d="M4 4v5h5"/></symbol>
  <symbol id="i-first" viewBox="0 0 24 24"><path d="M6 5v14M19 5l-9 7 9 7z"/></symbol>
  <symbol id="i-prev" viewBox="0 0 24 24"><path d="M15 5 8 12l7 7z"/></symbol>
  <symbol id="i-next" viewBox="0 0 24 24"><path d="m9 5 7 7-7 7z"/></symbol>
  <symbol id="i-last" viewBox="0 0 24 24"><path d="M18 5v14M5 5l9 7-9 7z"/></symbol>
  <symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></symbol>
  <symbol id="i-filter" viewBox="0 0 24 24"><path d="M3 5h18l-7 8v6l-4 2v-8Z"/></symbol>
  <symbol id="i-columns" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M9.5 4v16M15 4v16"/></symbol>
  <symbol id="i-info" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.6v.6"/></symbol>
  <symbol id="i-structure" viewBox="0 0 24 24"><path d="M4 6h16M4 12h10M4 18h13"/><circle cx="19" cy="12" r="1.4"/><circle cx="20" cy="18" r="1.4"/></symbol>
  <symbol id="i-refresh" viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/></symbol>
  <symbol id="i-close" viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></symbol>
  <symbol id="i-copy" viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="1.5"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></symbol>
  <symbol id="i-more" viewBox="0 0 24 24"><circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/></symbol>
  <symbol id="i-edit" viewBox="0 0 24 24"><path d="M4 20h4l10-10-4-4L4 16z"/><path d="m14.5 5.5 4 4"/></symbol>
  <symbol id="i-check" viewBox="0 0 24 24"><path d="m5 13 4 4L19 6"/></symbol>
  <symbol id="i-warn" viewBox="0 0 24 24"><path d="M12 3 2.5 20h19Z"/><path d="M12 9v5M12 17v.6"/></symbol>
  <symbol id="i-memo" viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><path d="M9 12h6M9 16h4"/></symbol>
  <symbol id="i-image" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="m4 18 5-5 4 4 3-3 4 4"/></symbol>
  <symbol id="i-lang" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 3 2.6 15 0 18M12 3c-2.6 3-2.6 15 0 18"/></symbol>
  <symbol id="i-help" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.6 2.6 0 1 1 3.7 2.4c-.8.4-1.2 1-1.2 1.9M12 17v.6"/></symbol>
</svg>

<div id="app" class="app is-empty" data-density="normal">

  <header class="topbar">
    <div class="brand">
      <span class="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 32 32"><rect x="2" y="4" width="28" height="24" rx="4"/><path d="M2 11h28M2 18h28M11 4v24"/></svg>
      </span>
      <span class="brand-text">
        <span class="brand-name" data-i18n="app.name">DBF Studio</span>
        <span class="brand-tag" data-i18n="app.tagline">证券登记结算 DBF 数据工作台</span>
      </span>
    </div>

    <div class="file-chip" id="fileChip" hidden>
      <span class="file-name" id="fileName">—</span>
      <span class="badge" id="fileVersion">dBase III</span>
      <button class="chip-btn" id="encodingBtn" type="button" title="编码">
        <span id="encodingLabel">GBK</span>
      </button>
      <button class="chip-btn ghost" id="fileCloseBtn" type="button" data-i18n-title="btn.close" aria-label="关闭">
        <svg class="ico"><use href="#i-close"/></svg>
      </button>
    </div>

    <div class="topbar-spacer"></div>

    <div class="topbar-actions">
      <button class="btn primary" id="openBtn" type="button">
        <svg class="ico"><use href="#i-open"/></svg><span data-i18n="btn.openFile">打开 DBF</span>
      </button>
      <button class="btn" id="saveBtn" type="button" disabled>
        <svg class="ico"><use href="#i-save"/></svg><span data-i18n="btn.save">保存</span>
      </button>
      <div class="split">
        <button class="btn" id="exportBtn" type="button" disabled>
          <svg class="ico"><use href="#i-export"/></svg><span data-i18n="btn.export">导出</span>
        </button>
        <button class="btn caret" id="exportMenuBtn" type="button" disabled aria-haspopup="menu" aria-expanded="false">
          <svg class="ico chev"><use href="#i-next"/></svg>
        </button>
      </div>
      <button class="btn icon-only" id="printBtn" type="button" disabled data-i18n-title="btn.print">
        <svg class="ico"><use href="#i-print"/></svg>
      </button>
      <div class="split">
        <button class="btn icon-only" id="moreBtn" type="button" aria-haspopup="menu" aria-expanded="false" data-i18n-title="btn.settings">
          <svg class="ico"><use href="#i-more"/></svg>
        </button>
      </div>
    </div>
  </header>

  <div class="toolbar" id="toolbar">
    <div class="nav-cluster" role="group" aria-label="records">
      <button class="btn icon-only" id="navFirst" type="button" data-i18n-title="nav.first"><svg class="ico"><use href="#i-first"/></svg></button>
      <button class="btn icon-only" id="navPrev" type="button" data-i18n-title="nav.prev"><svg class="ico"><use href="#i-prev"/></svg></button>
      <div class="record-input">
        <input id="recordNo" inputmode="numeric" value="1" aria-label="record" />
        <span class="record-total" id="recordTotal">/ 0</span>
      </div>
      <button class="btn icon-only" id="navNext" type="button" data-i18n-title="nav.next"><svg class="ico"><use href="#i-next"/></svg></button>
      <button class="btn icon-only" id="navLast" type="button" data-i18n-title="nav.last"><svg class="ico"><use href="#i-last"/></svg></button>
    </div>

    <div class="sep"></div>

    <div class="edit-cluster" role="group" aria-label="edit">
      <button class="btn icon-only" id="addRowBtn" type="button" data-i18n-title="nav.add" disabled><svg class="ico"><use href="#i-plus"/></svg></button>
      <button class="btn icon-only danger" id="delRowBtn" type="button" data-i18n-title="nav.delete" disabled><svg class="ico"><use href="#i-trash"/></svg></button>
      <button class="btn icon-only" id="restoreRowBtn" type="button" data-i18n-title="nav.restore" disabled><svg class="ico"><use href="#i-restore"/></svg></button>
      <button class="btn icon-only" id="commitBtn" type="button" data-i18n-title="nav.commit" disabled><svg class="ico"><use href="#i-check"/></svg></button>
    </div>

    <div class="sep"></div>

    <div class="search-cluster">
      <span class="search-box">
        <svg class="ico"><use href="#i-search"/></svg>
        <input id="searchInput" type="search" data-i18n-ph="search.placeholder" autocomplete="off" />
        <select id="searchField" class="mini-select" aria-label="field"></select>
        <button class="sb-opts" id="searchOptsBtn" type="button" data-i18n-title="search.options" aria-haspopup="menu"><svg class="ico"><use href="#i-more"/></svg></button>
      </span>
      <button class="btn icon-only" id="searchNextBtn" type="button" data-i18n-title="search.next"><svg class="ico"><use href="#i-next"/></svg></button>
      <span class="search-hits" id="searchHits"></span>
    </div>

    <div class="sep"></div>

    <span class="search-box filter-box">
      <svg class="ico"><use href="#i-filter"/></svg>
      <input id="filterInput" type="search" data-i18n-ph="filter.placeholder" autocomplete="off" />
      <button class="mini-x" id="filterClear" type="button" hidden aria-label="clear"><svg class="ico"><use href="#i-close"/></svg></button>
    </span>

    <div class="topbar-spacer"></div>

    <label class="toggle" id="showDeletedWrap"><input type="checkbox" id="showDeleted" /><span data-i18n="view.showDeleted">显示已删除</span></label>
    <button class="btn icon-only" id="columnsBtn" type="button" data-i18n-title="col.settings"><svg class="ico"><use href="#i-columns"/></svg></button>
    <button class="btn tiny fields-toggle" id="fieldsToggle" type="button" data-i18n="panel.structure">字段结构</button>
    <button class="btn icon-only" id="panelToggle" type="button" data-i18n-title="panel.record"><svg class="ico"><use href="#i-info"/></svg></button>
  </div>

  <main class="workspace">
    <aside class="sidebar" id="sidebar">
      <nav class="side-tabs" role="tablist">
        <button class="side-tab is-active" data-side-tab="structure" role="tab"><svg class="ico"><use href="#i-structure"/></svg><span data-i18n="panel.structure">字段结构</span></button>
        <button class="side-tab" data-side-tab="info" role="tab"><svg class="ico"><use href="#i-info"/></svg><span data-i18n="panel.info">文件信息</span></button>
      </nav>
      <div class="side-body">
        <section class="side-pane is-active" data-side-pane="structure">
          <div class="pane-actions">
            <button class="btn tiny" id="addFieldBtn" type="button" disabled><svg class="ico"><use href="#i-plus"/></svg><span data-i18n="field.add">添加字段</span></button>
          </div>
          <ul class="field-list" id="fieldList"></ul>
        </section>
        <section class="side-pane" data-side-pane="info">
          <dl class="info-list" id="infoList"></dl>
          <div class="info-note" id="infoNote" hidden></div>
        </section>
      </div>
    </aside>

    <section class="grid-area">
      <div class="grid-scroll" id="gridScroll" tabindex="0" aria-label="DBF 数据表">
        <table class="grid" id="grid">
          <thead id="gridHead"></thead>
          <tbody id="gridBody"></tbody>
        </table>
        <div class="empty-state" id="emptyState">
          <div class="drop-card">
            <svg class="ico big"><use href="#i-table"/></svg>
            <h2 data-i18n="msg.noFile.title">尚未打开数据表</h2>
            <p data-i18n="msg.noFile.body">点击“打开”选择 DBF 文件，或把 DBF 文件（可整目录）拖入此窗口。</p>
            <div class="empty-actions">
              <button class="btn primary" id="emptyOpenBtn" type="button"><svg class="ico"><use href="#i-open"/></svg><span data-i18n="btn.openFile">打开 DBF</span></button>
              <button class="btn" id="emptyNewBtn" type="button"><svg class="ico"><use href="#i-plus"/></svg><span data-i18n="btn.newTable">新建表</span></button>
              <button class="btn" id="emptyCsvBtn" type="button"><svg class="ico"><use href="#i-import"/></svg><span data-i18n="btn.importCsv">导入 CSV</span></button>
            </div>
            <div class="sample-row" id="sampleRow"></div>
          </div>
        </div>
      </div>
      <div class="pager" id="pager" hidden>
        <span class="pager-info" id="pagerInfo"></span>
        <div class="topbar-spacer"></div>
        <select id="pageSize" class="mini-select">
          <option value="100">100</option>
          <option value="200">200</option>
          <option value="500" selected>500</option>
          <option value="1000">1000</option>
          <option value="2000">2000</option>
          <option value="5000">5000</option>
          <option value="0">全部</option>
        </select>
        <button class="btn icon-only" id="pagePrev" type="button"><svg class="ico"><use href="#i-prev"/></svg></button>
        <button class="btn icon-only" id="pageNext" type="button"><svg class="ico"><use href="#i-next"/></svg></button>
      </div>
    </section>

    <aside class="detail" id="detail">
      <div class="detail-head">
        <nav class="side-tabs compact" role="tablist">
          <button class="side-tab is-active" data-detail-tab="record" role="tab" data-i18n="panel.record">记录详情</button>
          <button class="side-tab" data-detail-tab="memo" role="tab" data-i18n="panel.memo">备注</button>
          <button class="side-tab" data-detail-tab="validation" role="tab" data-i18n="panel.validation">校验</button>
        </nav>
        <button class="btn icon-only ghost" id="detailClose" type="button" aria-label="close"><svg class="ico"><use href="#i-close"/></svg></button>
      </div>
      <div class="detail-body">
        <section class="detail-pane is-active" data-detail-pane="record">
          <div class="detail-empty" id="detailEmpty">—</div>
          <dl class="record-form" id="recordForm"></dl>
        </section>
        <section class="detail-pane" data-detail-pane="memo">
          <div class="memo-box" id="memoBox"></div>
        </section>
        <section class="detail-pane" data-detail-pane="validation">
          <ul class="issue-list" id="issueList"></ul>
        </section>
      </div>
    </aside>
  </main>

  <footer class="statusbar">
    <span class="status-item" id="stRows">0 行</span>
    <span class="status-item" id="stCols">0 列</span>
    <span class="status-item" id="stSel"></span>
    <span class="status-item" id="stIssues"></span>
    <div class="topbar-spacer"></div>
    <span class="status-item muted" id="stDirty"></span>
    <span class="status-item muted" id="stEncoding"></span>
    <span class="status-item muted" id="stTrace"></span>
  </footer>

  <div class="dropzone" id="dropzone" hidden>
    <div class="dropzone-inner"><svg class="ico big"><use href="#i-open"/></svg><span data-i18n="msg.dropHint">松开以打开 DBF 文件</span></div>
  </div>

  <div class="toasts" id="toasts" aria-live="polite"></div>
  <div class="modal-root" id="modalRoot" hidden></div>
  <div class="menu-root" id="menuRoot" hidden></div>
</div>`;
export const styles = `/*!
 * DBF Studio — styles.css
 * Uses DBX host theme tokens with sensible fallbacks, light + dark.
 */

.stage {
  /* hard values, not var(--font-sans) self-references: the host may inject its
     own --font-* tokens on the root, and a self-reference would turn into an
     invalid cycle that silently kills every font shorthand below */
  --font-sans: "Segoe UI", "Microsoft YaHei UI", "PingFang SC", system-ui, sans-serif;
  --font-mono: "Cascadia Mono", "JetBrains Mono", Consolas, "Courier New", monospace;

  --brand: #2563eb;
  --brand-ink: #ffffff;

  --radius-sm: 4px;
  --radius-md: 7px;
  --radius-lg: 12px;

  --app-font: 13px;
  --row-h: 28px;
  --hd-h: 30px;

  --shadow-1: 0 1px 2px rgba(15, 23, 42, 0.08);
  --shadow-2: 0 8px 24px rgba(15, 23, 42, 0.12), 0 2px 6px rgba(15, 23, 42, 0.08);
  --shadow-3: 0 24px 64px rgba(15, 23, 42, 0.24);
}

/* ---------- light ---------- */
[data-dbx-theme="light"], .stage:not([data-dbx-theme]) {
  --bg: #ffffff;
  --bg-sunken: #f5f6f8;
  --bg-raised: #ffffff;
  --bg-hover: rgba(15, 23, 42, 0.045);
  --bg-active: rgba(37, 99, 235, 0.09);
  --fg: #101828;
  --fg-muted: #667085;
  --fg-faint: #98a2b3;
  --border: #e4e7ec;
  --border-strong: #cfd4dc;
  --brand: #2563eb;
  --brand-ink: #ffffff;
  --danger: #d92d20;
  --danger-soft: rgba(217, 45, 32, 0.08);
  --warn: #b54708;
  --ok: #067647;
  --ok-soft: rgba(6, 118, 71, 0.1);
  --grid-line: #edeff2;
  --sel-row: rgba(37, 99, 235, 0.07);
  --sel-cell: rgba(37, 99, 235, 0.16);
  color-scheme: light;
}

/* ---------- dark ---------- */
[data-dbx-theme="dark"] {
  --bg: #101317;
  --bg-sunken: #161a1f;
  --bg-raised: #191d23;
  --bg-hover: rgba(255, 255, 255, 0.06);
  --bg-active: rgba(96, 165, 250, 0.14);
  --fg: #e6e8eb;
  --fg-muted: #98a2b3;
  --fg-faint: #6b7480;
  --border: #2a2f37;
  --border-strong: #3a414b;
  --brand: #60a5fa;
  --brand-ink: #0b1220;
  --danger: #f97066;
  --danger-soft: rgba(249, 112, 102, 0.12);
  --warn: #fdb022;
  --ok: #75e0a7;
  --ok-soft: rgba(117, 224, 167, 0.12);
  --grid-line: #23282f;
  --sel-row: rgba(96, 165, 250, 0.1);
  --sel-cell: rgba(96, 165, 250, 0.22);
  color-scheme: dark;
}

/* Palettes below are self-contained on purpose: the DBX host exposes
 * --color-* tokens, but they describe the host chrome, not the side a plugin
 * was asked to render. Mixing the two produced light chrome over dark grids
 * when the user overrode the appearance, so only the resolved side is used. */

.stage[data-dbx-theme] {
  --font-sans: var(--cc-tool-font);
  --font-mono: var(--cc-tool-mono);
  --bg: var(--cc-tool-bg);
  --bg-raised: var(--cc-tool-bg);
  --bg-sunken: var(--cc-tool-surface);
  --bg-hover: var(--cc-tool-raised);
  --bg-active: var(--cc-tool-header);
  --fg: var(--cc-tool-text);
  --fg-muted: var(--cc-tool-muted);
  --fg-faint: var(--cc-tool-muted);
  --border: var(--cc-tool-border);
  --border-strong: var(--cc-tool-border-strong);
  --brand: var(--cc-tool-accent);
  --brand-ink: var(--cc-tool-accent-ink);
  --danger: var(--cc-tool-danger);
  --warn: var(--cc-tool-number);
  --ok: var(--cc-tool-accent);
  --grid-line: var(--cc-tool-border);
  --sel-row: var(--cc-tool-raised);
  --sel-cell: var(--cc-tool-header);
  --radius-md: var(--cc-tool-radius);
  --shadow-2: var(--cc-tool-shadow);
}

* { box-sizing: border-box; }

:host { display: block; flex: 1; min-width: 0; min-height: 0; }
.stage {
  position: relative;
  container-type: inline-size;
  height: 100%;
  margin: 0;
  background: var(--bg);
  color: var(--fg);
  font: var(--app-font)/1.45 var(--font-sans);
  -webkit-font-smoothing: antialiased;
  overflow: hidden;
}

.sprite { position: absolute; width: 0; height: 0; overflow: hidden; }

svg.ico {
  width: 15px;
  height: 15px;
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}
svg.ico.big { width: 34px; height: 34px; stroke-width: 1.3; }

/* ---------------- layout ---------------- */

.app {
  height: 100%;
  display: grid;
  grid-template-rows: 48px 40px minmax(0, 1fr) 24px;
  background: var(--bg);
}

.topbar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 12px;
  border-bottom: 1px solid var(--border);
  background: var(--bg-sunken);
  min-width: 0;
}

.brand { display: flex; align-items: center; gap: 9px; min-width: 0; }

.brand-mark {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: var(--radius-md);
  background: linear-gradient(160deg, color-mix(in srgb, var(--brand) 88%, #000 12%), var(--brand));
  color: var(--brand-ink);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.25), var(--shadow-1);
}
.brand-mark svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; }

.brand-text { display: flex; flex-direction: column; line-height: 1.15; min-width: 0; }
.brand-name { font-weight: 650; font-size: 13px; letter-spacing: 0.1px; }
.brand-tag { font-size: 10.5px; color: var(--fg-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.file-chip {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: 6px;
  padding: 3px 4px 3px 10px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--bg-raised);
  min-width: 0;
  max-width: 46vw;
  box-shadow: var(--shadow-1);
}
.file-name {
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.badge {
  font-size: 10px;
  letter-spacing: 0.3px;
  text-transform: uppercase;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--bg-active);
  color: var(--brand);
  border: 1px solid color-mix(in srgb, var(--brand) 26%, transparent);
  white-space: nowrap;
}
.badge.warn {
  background: var(--danger-soft);
  color: var(--danger);
  border-color: color-mix(in srgb, var(--danger) 30%, transparent);
}
.badge.ok {
  background: var(--ok-soft);
  color: var(--ok);
  border-color: color-mix(in srgb, var(--ok) 30%, transparent);
}
/* 版本名按规范写法显示（dBase III+），不做大写转换，避免字距被拆开 */
#fileVersion {
  text-transform: none;
  letter-spacing: 0.1px;
}

.chip-btn {
  border: 0;
  background: transparent;
  color: var(--fg-muted);
  font: 600 11px/1 var(--font-mono);
  padding: 4px 7px;
  border-radius: 999px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.chip-btn:hover { background: var(--bg-hover); color: var(--fg); }
.chip-btn.ghost { padding: 4px; }

.topbar-spacer { flex: 1 1 auto; min-width: 8px; }

.topbar-actions { display: flex; align-items: center; gap: 6px; }

/* ---------------- buttons ---------------- */

.btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border);
  background: var(--bg-raised);
  color: var(--fg);
  font: 500 12px/1 var(--font-sans);
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.12s, border-color 0.12s, transform 0.06s;
}
.btn:hover:not(:disabled) { background: var(--bg-hover); border-color: var(--border-strong); }
.btn:active:not(:disabled) { transform: translateY(0.5px); }
.btn:disabled { opacity: 0.42; cursor: default; }
.btn:focus-visible, .chip-btn:focus-visible, .side-tab:focus-visible { outline: 2px solid color-mix(in srgb, var(--brand) 60%, transparent); outline-offset: 1px; }

.btn.primary {
  background: var(--brand);
  border-color: color-mix(in srgb, var(--brand) 80%, #000 20%);
  color: var(--brand-ink);
  box-shadow: var(--shadow-1), inset 0 1px 0 rgba(255, 255, 255, 0.18);
}
.btn.primary:hover:not(:disabled) { background: color-mix(in srgb, var(--brand) 88%, #000 12%); }
.btn.danger { color: var(--danger); }
.btn.danger:hover:not(:disabled) { background: var(--danger-soft); border-color: color-mix(in srgb, var(--danger) 35%, transparent); }
.btn.ghost { background: transparent; border-color: transparent; }
.btn.icon-only { width: 28px; padding: 0; justify-content: center; }
.btn.tiny { height: 24px; padding: 0 8px; font-size: 11.5px; border-radius: var(--radius-sm); }
.btn.dirty { position: relative; }
.btn.dirty::after {
  content: "";
  position: absolute;
  top: 3px;
  right: 3px;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--warn);
}

.split { display: inline-flex; }
.split .btn:first-child { border-top-right-radius: 0; border-bottom-right-radius: 0; }
.split .btn.caret {
  border-top-left-radius: 0;
  border-bottom-left-radius: 0;
  border-left: 0;
  width: 22px;
  padding: 0;
  justify-content: center;
}
.split .btn.caret .chev { transform: rotate(90deg); width: 13px; height: 13px; }

/* ---------------- toolbar ---------------- */

.toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 10px;
  border-bottom: 1px solid var(--border);
  background: var(--bg);
  min-width: 0;
  overflow: hidden;
}
.toolbar .sep { width: 1px; height: 18px; background: var(--border); flex: none; }

.nav-cluster, .edit-cluster { display: flex; align-items: center; gap: 2px; }

.record-input {
  display: flex;
  align-items: center;
  gap: 3px;
  height: 26px;
  padding: 0 6px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-raised);
  font-family: var(--font-mono);
  font-size: 12px;
}
.record-input input {
  width: 54px;
  border: 0;
  background: transparent;
  color: var(--fg);
  font: 600 12px/1 var(--font-mono);
  text-align: right;
  outline: none;
}
.record-total { color: var(--fg-faint); font-size: 11px; }

.search-cluster { display: flex; align-items: center; gap: 4px; min-width: 0; }

.search-box {
  display: flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 7px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-raised);
  color: var(--fg-faint);
  min-width: 190px;
  max-width: 300px;
}
.search-box .sb-opts {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--fg-faint);
  cursor: pointer;
}
.search-box .sb-opts:hover { background: var(--bg-hover); color: var(--fg); }
.search-box .sb-opts.is-on { color: var(--brand); background: var(--sel-row); }
.search-box .sb-opts .ico { width: 13px; height: 13px; }

.search-box:focus-within { border-color: var(--brand); box-shadow: 0 0 0 3px color-mix(in srgb, var(--brand) 14%, transparent); }
.search-box input {
  flex: 1 1 auto;
  min-width: 40px;
  border: 0;
  background: transparent;
  color: var(--fg);
  font: calc(var(--app-font) - 1px) var(--font-sans);
  outline: none;
}
.search-box input::-webkit-search-cancel-button { display: none; }
.filter-box { min-width: 220px; max-width: 340px; }

.mini-select {
  height: 22px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-raised);
  color: var(--fg);
  font: 11.5px var(--font-sans);
  padding: 0 4px;
  max-width: 120px;
  outline: none;
}
.mini-select:focus { border-color: var(--brand); }

.mini-x {
  border: 0;
  background: transparent;
  color: var(--fg-faint);
  cursor: pointer;
  padding: 0;
  display: grid;
  place-items: center;
  width: 16px;
  height: 16px;
  border-radius: 50%;
}
.mini-x:hover { background: var(--bg-hover); color: var(--fg); }

.search-hits { font-size: 11px; color: var(--fg-muted); white-space: nowrap; }

.toggle {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  color: var(--fg-muted);
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
}
.toggle input { accent-color: var(--brand); margin: 0; }

/* ---------------- workspace ---------------- */

.workspace {
  display: grid;
  position: relative;
  grid-template-columns: 252px minmax(0, 1fr) 328px;
  min-height: 0;
  overflow: hidden;
  background: var(--bg);
}
.app.no-detail .workspace { grid-template-columns: 252px minmax(0, 1fr) 0; }
.app.no-detail .detail { display: none; }
.app.no-sidebar .workspace { grid-template-columns: 0 minmax(0, 1fr) 328px; }
.app.no-sidebar .sidebar { display: none; }

/* ---------------- sidebar ---------------- */

.sidebar {
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-right: 1px solid var(--border);
  background: var(--bg-sunken);
}

.side-tabs {
  display: flex;
  gap: 2px;
  padding: 6px 6px 0;
  border-bottom: 1px solid var(--border);
}
.side-tabs.compact { border-bottom: 0; padding: 0; }

.side-tab {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 9px;
  border: 0;
  border-radius: var(--radius-sm) var(--radius-sm) 0 0;
  background: transparent;
  color: var(--fg-muted);
  font: 600 11.5px/1 var(--font-sans);
  cursor: pointer;
  white-space: nowrap;
}
.side-tab svg.ico { width: 13px; height: 13px; }
.side-tab:hover { color: var(--fg); background: var(--bg-hover); }
.side-tab.is-active {
  color: var(--brand);
  background: var(--bg);
  box-shadow: inset 0 -2px 0 var(--brand);
}
.side-tabs.compact .side-tab { border-radius: var(--radius-sm); height: 24px; }
.side-tabs.compact .side-tab.is-active { background: var(--bg-active); box-shadow: none; }

.side-body { flex: 1 1 auto; min-height: 0; overflow: auto; }
.side-pane { display: none; }
.side-pane.is-active { display: block; }

.pane-actions { display: flex; gap: 4px; padding: 8px 8px 4px; }

.field-list { list-style: none; margin: 0; padding: 0 6px 12px; }

.field-item {
  display: grid;
  grid-template-columns: 12px minmax(0, 1fr) auto;
  align-items: center;
  gap: 6px;
  padding: 5px 6px;
  border-radius: var(--radius-sm);
  cursor: pointer;
}
.field-item:hover { background: var(--bg-hover); }
.field-item.is-selected { background: var(--bg-active); }
.field-item.is-hidden .field-name { color: var(--fg-faint); text-decoration: line-through; }

.field-dot { width: 8px; height: 8px; border-radius: 2px; background: var(--brand); opacity: 0.75; }
.field-body { min-width: 0; }
.field-name {
  display: block;
  font: 600 12px/1.3 var(--font-mono);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.field-cn {
  display: block;
  font-size: 10.5px;
  color: var(--fg-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.field-cn.missing { color: var(--fg-faint); font-style: italic; }
.field-cn .inferred { color: var(--warn); font-style: normal; font-size: 9.5px; margin-left: 3px; }
.field-cn .custom { color: var(--brand); font-style: normal; font-size: 9.5px; margin-left: 3px; }
.field-cn .shared { color: var(--fg-faint); font-style: normal; font-size: 9.5px; margin-left: 3px; }
.field-meta {
  font: 10.5px/1.2 var(--font-mono);
  color: var(--fg-faint);
  text-align: right;
  white-space: nowrap;
}

.info-list { margin: 0; padding: 10px 12px 16px; display: grid; gap: 7px; }
.info-row { display: grid; grid-template-columns: 82px minmax(0, 1fr); gap: 8px; align-items: baseline; }
.info-row dt { font-size: 11px; color: var(--fg-muted); }
.info-row dd {
  margin: 0;
  font: 11.5px/1.4 var(--font-mono);
  word-break: break-all;
  color: var(--fg);
}
.info-note {
  margin: 0 12px 14px;
  padding: 8px 10px;
  border-radius: var(--radius-md);
  border: 1px solid color-mix(in srgb, var(--warn) 28%, transparent);
  background: color-mix(in srgb, var(--warn) 9%, transparent);
  color: var(--fg-muted);
  font-size: 11px;
  line-height: 1.5;
}

/* ---------------- grid ---------------- */

.grid-area {
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  min-width: 0;
  min-height: 0;
  background: var(--bg);
}

.grid-scroll {
  position: relative;
  overflow: auto;
  min-height: 0;
  scrollbar-color: var(--border-strong) transparent;
}
.grid-scroll::-webkit-scrollbar { width: 11px; height: 11px; }
.grid-scroll::-webkit-scrollbar-thumb {
  background: color-mix(in srgb, var(--fg-faint) 40%, transparent);
  border-radius: 99px;
  border: 3px solid transparent;
  background-clip: content-box;
}
.grid-scroll::-webkit-scrollbar-thumb:hover { background: color-mix(in srgb, var(--fg-faint) 65%, transparent); background-clip: content-box; }

.grid {
  border-collapse: separate;
  border-spacing: 0;
  table-layout: fixed;
  font-size: 12px;
  width: max-content;
  min-width: 100%;
}

.grid thead th {
  position: sticky;
  top: 0;
  z-index: 3;
  height: var(--hd-h);
  padding: 0 8px;
  background: var(--bg-sunken);
  border-bottom: 1px solid var(--border);
  border-right: 1px solid var(--grid-line);
  font: 600 11.5px/1 var(--font-sans);
  color: var(--fg-muted);
  text-align: left;
  white-space: nowrap;
  user-select: none;
}
.grid thead th .th-inner { display: flex; align-items: center; gap: 5px; min-width: 0; }
.grid thead th .th-name {
  font-family: var(--font-mono);
  font-size: calc(var(--app-font) - 1.5px);
  color: var(--fg);
  overflow: hidden;
  text-overflow: ellipsis;
}
.grid thead th .th-type {
  font: 9.5px/1 var(--font-mono);
  color: var(--fg-faint);
  padding: 1px 3px;
  border-radius: 3px;
  background: var(--bg-hover);
}
.grid thead th .th-cn { font-size: 10px; color: var(--fg-faint); font-weight: 500; overflow: hidden; text-overflow: ellipsis; }
.grid thead th.sortable { cursor: pointer; }
.grid thead th.sortable:hover { background: var(--bg-hover); }
.grid thead th .sort-mark { font-size: 9px; color: var(--brand); }
.grid thead th .col-menu {
  margin-left: auto;
  opacity: 0;
  border: 0;
  background: transparent;
  color: var(--fg-muted);
  cursor: pointer;
  padding: 0 2px;
  display: grid;
  place-items: center;
}
.grid thead th:hover .col-menu { opacity: 1; }

.grid thead th.rownum, .grid tbody td.rownum {
  position: sticky;
  left: 0;
  z-index: 2;
  width: 56px;
  min-width: 56px;
  color: var(--fg-faint);
  text-align: right;
  font-family: var(--font-mono);
  font-size: 10.5px;
  background: var(--bg-sunken);
  border-right: 1px solid var(--border);
}
.grid thead th.rownum { z-index: 4; }
.grid tbody td.rownum { background: var(--bg-sunken); }

.grid tbody td {
  height: var(--row-h);
  padding: 0 8px;
  border-bottom: 1px solid var(--grid-line);
  border-right: 1px solid var(--grid-line);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--fg);
  background: var(--bg);
}
.grid tbody td.num { text-align: right; font-family: var(--font-mono); font-size: calc(var(--app-font) - 1.5px); }
.grid tbody td.empty-val { color: var(--fg-faint); font-style: italic; }
.grid tbody tr:hover td { background: var(--bg-hover); }
.grid tbody tr:hover td.rownum { background: color-mix(in srgb, var(--bg-sunken) 70%, var(--bg-hover)); }
.grid tbody tr.is-selected td { background: var(--sel-row); }
.grid tbody tr.is-selected td.rownum { background: var(--bg-active); color: var(--brand); font-weight: 700; }
.grid tbody tr.is-deleted td { color: var(--fg-faint); text-decoration: line-through; text-decoration-color: color-mix(in srgb, var(--danger) 55%, transparent); }
.grid tbody tr.is-deleted td.rownum { color: var(--danger); }
.grid tbody td.is-active-cell { box-shadow: inset 0 0 0 2px var(--brand); border-radius: 2px; }

.grid tbody td.editing { padding: 0; }
.grid tbody td.editing input {
  width: 100%;
  height: calc(var(--row-h) - 2px);
  border: 0;
  outline: none;
  padding: 0 8px;
  background: var(--bg-raised);
  color: var(--fg);
  font: 12px var(--font-sans);
}

.col-resize {
  position: absolute;
  top: 0;
  right: -3px;
  width: 7px;
  height: 100%;
  cursor: col-resize;
  z-index: 5;
}
.col-resize:hover { background: color-mix(in srgb, var(--brand) 35%, transparent); }

.app[data-density="compact"] { --row-h: calc(var(--app-font) + 9px); --hd-h: calc(var(--app-font) + 13px); }
.app[data-density="compact"] .grid { font-size: calc(var(--app-font) - 1.5px); }

/* empty state */
.empty-state {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 24px;
  pointer-events: none;
}
.empty-state.is-hidden { display: none; }
.drop-card {
  pointer-events: auto;
  width: min(560px, 100%);
  padding: 28px 30px;
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-lg);
  background: linear-gradient(180deg, var(--bg-raised), var(--bg-sunken));
  text-align: center;
  box-shadow: var(--shadow-1);
}
.drop-card svg.big { color: var(--brand); opacity: 0.85; }
.drop-card h2 { margin: 12px 0 6px; font-size: 15px; font-weight: 650; }
.drop-card p { margin: 0 auto 16px; max-width: 420px; color: var(--fg-muted); font-size: 12px; line-height: 1.6; }
.empty-actions { display: flex; justify-content: center; gap: 8px; flex-wrap: wrap; }
.sample-row { margin-top: 18px; display: flex; justify-content: center; gap: 6px; flex-wrap: wrap; }
.sample-chip {
  border: 1px solid var(--border);
  background: var(--bg-raised);
  color: var(--fg-muted);
  border-radius: 999px;
  padding: 3px 10px;
  font: 11px var(--font-mono);
  cursor: pointer;
}
.sample-chip:hover { color: var(--brand); border-color: color-mix(in srgb, var(--brand) 40%, transparent); }

/* pager */
.pager {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border-top: 1px solid var(--border);
  background: var(--bg-sunken);
  min-height: 32px;
}
.pager-info { font-size: 11.5px; color: var(--fg-muted); font-family: var(--font-mono); }

/* ---------------- detail ---------------- */

.detail {
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-left: 1px solid var(--border);
  background: var(--bg-sunken);
}
.detail-head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  border-bottom: 1px solid var(--border);
  min-height: 38px;
}
.detail-body { flex: 1 1 auto; min-height: 0; overflow: auto; }
.detail-pane { display: none; }
.detail-pane.is-active { display: block; }
.detail-empty { padding: 20px 14px; color: var(--fg-faint); font-size: 12px; }

.record-form { margin: 0; padding: 4px 10px 20px; display: grid; gap: 1px; }
.rec-row {
  padding: 5px 6px 6px;
  border-radius: var(--radius-sm);
  border-bottom: 1px solid color-mix(in srgb, var(--border) 55%, transparent);
}
.rec-row:last-child { border-bottom: 0; }
.rec-row:hover { background: var(--bg-hover); }
.rec-row.is-sel { background: var(--sel-row); box-shadow: inset 2px 0 0 var(--brand); }
.rec-head { display: flex; align-items: center; gap: 6px; min-width: 0; }
.rec-name {
  flex: 0 1 auto;
  min-width: 0;
  font: 600 10.5px/1.4 var(--font-mono);
  color: var(--fg-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rec-cn {
  flex: 1 1 auto;
  min-width: 0;
  font: 400 10.5px/1.4 var(--font-sans);
  color: var(--fg-faint);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rec-row.is-sel .rec-cn { color: var(--fg-muted); }
.rec-tools { display: flex; gap: 4px; margin-left: auto; flex: 0 0 auto; opacity: .5; transition: opacity .12s; }
.rec-row:hover .rec-tools, .rec-row.is-sel .rec-tools, .rec-tools:focus-within { opacity: 1; }
.rec-val {
  margin-top: 2px;
  font: 11.5px/1.5 var(--font-mono);
  color: var(--fg);
  word-break: break-all;
  white-space: pre-wrap;
  max-height: 92px;
  overflow: auto;
}
.rec-val.empty-val { color: var(--fg-faint); font-style: italic; }
.rec-hint {
  margin-top: 1px;
  font: 11px/1.4 var(--font-sans);
  color: var(--fg-muted);
  display: flex;
  align-items: center;
  gap: 4px;
}
.rec-hint::before {
  content: "";
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--brand);
  opacity: .55;
  flex: 0 0 auto;
}
.rec-action {
  border: 1px solid var(--border);
  background: var(--bg-raised);
  color: var(--fg-muted);
  border-radius: var(--radius-sm);
  font-size: 10.5px;
  padding: 0 6px;
  line-height: 17px;
  cursor: pointer;
}
.rec-action:hover { color: var(--brand); border-color: color-mix(in srgb, var(--brand) 40%, transparent); }

.memo-box { padding: 10px; }
.memo-text {
  width: 100%;
  min-height: 240px;
  resize: vertical;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--bg-raised);
  color: var(--fg);
  font: 12px/1.6 var(--font-mono);
  padding: 8px 10px;
  outline: none;
}
.memo-text:focus { border-color: var(--brand); }
.memo-meta { font-size: 11px; color: var(--fg-muted); margin: 6px 2px; }
.memo-actions { display: flex; gap: 6px; margin-top: 8px; }
.memo-image { max-width: 100%; border-radius: var(--radius-md); border: 1px solid var(--border); background: repeating-conic-gradient(var(--bg-hover) 0 25%, transparent 0 50%) 0 0 / 16px 16px; }
.hex-view {
  font: 11px/1.5 var(--font-mono);
  white-space: pre-wrap;
  word-break: break-all;
  color: var(--fg-muted);
  background: var(--bg-raised);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 8px;
  max-height: 300px;
  overflow: auto;
}

.issue-list { list-style: none; margin: 0; padding: 8px 10px 20px; display: grid; gap: 4px; }
.issue-item {
  display: grid;
  grid-template-columns: 16px minmax(0, 1fr);
  gap: 6px;
  align-items: start;
  padding: 5px 7px;
  border-radius: var(--radius-sm);
  background: var(--danger-soft);
  color: var(--fg);
  font-size: 11.5px;
  cursor: pointer;
}
.issue-item svg.ico { width: 13px; height: 13px; color: var(--danger); margin-top: 1px; }
.issue-item b { font-family: var(--font-mono); font-weight: 600; }
.issue-item .issue-msg { color: var(--fg-muted); display: block; }
.issue-item .issue-val {
  display: block;
  margin-top: 2px;
  font: 400 10.5px/1.4 var(--font-mono);
  color: var(--fg-muted);
  background: var(--bg-sunken);
  border-radius: 3px;
  padding: 1px 4px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.issue-empty { padding: 14px 12px; color: var(--fg-muted); font-size: 12px; display: flex; align-items: center; gap: 6px; }
.issue-empty svg.ico { color: var(--ok); }

/* ---------------- statusbar ---------------- */

.statusbar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 10px;
  border-top: 1px solid var(--border);
  background: var(--bg-sunken);
  font-size: 11px;
  color: var(--fg-muted);
  overflow: hidden;
  white-space: nowrap;
}
.status-item { display: inline-flex; align-items: center; gap: 4px; }
.status-item.muted { color: var(--fg-faint); }
.status-item.badge-warn { color: var(--danger); }
.status-item.badge-ok { color: var(--ok); }

/* ---------------- dropzone / toasts ---------------- */

.dropzone {
  position: absolute;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  background: color-mix(in srgb, var(--bg) 78%, transparent);
  backdrop-filter: blur(2px);
}
.dropzone[hidden] { display: none; }
.dropzone-inner {
  display: grid;
  place-items: center;
  gap: 10px;
  padding: 40px 60px;
  border: 2px dashed var(--brand);
  border-radius: var(--radius-lg);
  color: var(--brand);
  font-weight: 600;
  background: color-mix(in srgb, var(--brand) 7%, transparent);
}

.toasts {
  position: absolute;
  right: 14px;
  bottom: 34px;
  z-index: 80;
  display: grid;
  gap: 6px;
  max-width: 360px;
}
.toast {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 12px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border);
  background: var(--bg-raised);
  box-shadow: var(--shadow-2);
  font-size: 12px;
  animation: toast-in 0.16s ease-out;
}
.toast svg.ico { width: 14px; height: 14px; margin-top: 1px; }
.toast.ok svg.ico { color: var(--ok); }
.toast.err svg.ico { color: var(--danger); }
.toast.warn svg.ico { color: var(--warn); }
.toast.leaving { opacity: 0; transform: translateY(4px); transition: 0.18s; }
@keyframes toast-in { from { opacity: 0; transform: translateY(6px); } }

/* ---------------- modal / menu ---------------- */

.modal-root {
  position: absolute;
  inset: 0;
  z-index: 90;
  display: grid;
  place-items: center;
  background: rgba(15, 23, 42, 0.35);
  padding: 24px;
}
.modal-root[hidden] { display: none; }
.modal {
  width: min(520px, 100%);
  max-height: 100%;
  display: flex;
  flex-direction: column;
  border-radius: var(--radius-lg);
  background: var(--bg-raised);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-3);
  overflow: hidden;
  animation: modal-in 0.14s ease-out;
}
.modal.wide { width: min(760px, 100%); }
@keyframes modal-in { from { opacity: 0; transform: translateY(6px) scale(0.99); } }
.modal-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--border);
}
.modal-title { font-weight: 650; font-size: 13px; flex: 1 1 auto; }
.modal-body { padding: 14px; overflow: auto; display: grid; gap: 12px; }
.modal-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 10px 14px;
  border-top: 1px solid var(--border);
  background: var(--bg-sunken);
}
.form-row { display: grid; gap: 5px; }
.form-row > label { font-size: 11.5px; color: var(--fg-muted); font-weight: 500; }
.form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.form-grid.three { grid-template-columns: 1fr 1fr 1fr; }
.input, .select, .textarea {
  width: 100%;
  height: 30px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg);
  color: var(--fg);
  font: 12px var(--font-sans);
  padding: 0 8px;
  outline: none;
}
.textarea { height: auto; min-height: 90px; padding: 7px 8px; font-family: var(--font-mono); line-height: 1.5; resize: vertical; }
.input:focus, .select:focus, .textarea:focus { border-color: var(--brand); box-shadow: 0 0 0 3px color-mix(in srgb, var(--brand) 14%, transparent); }
.input.invalid { border-color: var(--danger); }
.form-hint { font-size: 11px; color: var(--fg-muted); line-height: 1.5; }
.dict-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: 6px 0 10px;
  min-height: 26px;
  padding: 5px 9px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-sunken);
  font: 400 11px/1.45 var(--font-sans);
  color: var(--fg-muted);
}
.dict-line b { font: 600 12px/1.4 var(--font-sans); color: var(--fg); }
.dict-line .dict-miss { color: var(--fg-faint); font-style: italic; }
.dict-line .dict-hint { color: var(--fg-faint); }
.dict-line .dict-hint + .dict-hint::before { content: "·"; margin-right: 6px; color: var(--border-strong); }
.dict-line .badge { font-size: 10px; padding: 0 5px; line-height: 15px; }
.form-error { font-size: 11.5px; color: var(--danger); }
.check-row { display: flex; align-items: center; gap: 7px; font-size: 12px; color: var(--fg); }
.check-row input { accent-color: var(--brand); }
.choice-list { display: grid; gap: 2px; margin-top: 2px; }
.choice-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 9px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  font-size: 12.5px;
  cursor: pointer;
}
.choice-item:hover { background: var(--bg-hover); }
.choice-item input { accent-color: var(--brand); }
.choice-item:has(input:checked) { border-color: var(--brand); background: var(--sel-row); }
.choice-item .badge { margin-left: auto; }
.enc-preview-label { margin-top: 10px; font-size: 11px; color: var(--fg-muted); }
.enc-preview-wrap {
  margin-top: 4px;
  max-height: 118px;
  overflow: auto;
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-sunken);
}
.enc-preview {
  margin: 0;
  font: 400 11.5px/1.7 var(--font-mono);
  color: var(--fg);
  white-space: pre-wrap;
  word-break: break-all;
}
.enc-preview.is-empty { color: var(--fg-faint); font: italic 12px/1.6 var(--font-sans); }
#encodingBtn.is-manual { color: var(--brand); }
#encodingBtn.is-manual .icon { color: var(--brand); }
.field-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.field-table th, .field-table td { padding: 4px 6px; border-bottom: 1px solid var(--grid-line); text-align: left; }
.field-table th { font-size: 10.5px; color: var(--fg-muted); font-weight: 600; }
.field-table input, .field-table select { height: 26px; }

.menu-root {
  position: absolute;
  inset: 0;
  z-index: 85;
}
.menu-root[hidden] { display: none; }
.menu {
  position: absolute;
  min-width: 210px;
  padding: 4px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border);
  background: var(--bg-raised);
  box-shadow: var(--shadow-2);
  max-height: 85%;
  overflow: auto;
}
.menu-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--fg);
  font: 12px var(--font-sans);
  text-align: left;
  cursor: pointer;
}
.menu-item:hover { background: var(--bg-hover); }
.menu-item .hint { margin-left: auto; font-size: 10.5px; color: var(--fg-faint); font-family: var(--font-mono); }
.menu-item.check { position: relative; padding-left: 24px; }
.menu-item.check::before { content: ""; position: absolute; left: 8px; top: 50%; width: 8px; height: 8px; margin-top: -4px; border-radius: 2px; border: 1px solid var(--border-strong); }
.menu-item.check.on::before { background: var(--brand); border-color: var(--brand); }
.menu-sep { height: 1px; margin: 4px 2px; background: var(--border); }
.menu-label { padding: 6px 8px 3px; font-size: 10px; text-transform: uppercase; letter-spacing: 0.5px; color: var(--fg-faint); }
.menu-search { padding: 4px; }

/* ---------------- misc ---------------- */

kbd {
  font: 10px var(--font-mono);
  border: 1px solid var(--border);
  border-bottom-width: 2px;
  border-radius: 3px;
  padding: 0 4px;
  color: var(--fg-muted);
  background: var(--bg);
}

.app.is-empty .toolbar .btn,
.app.is-empty .toggle { opacity: 0.5; }

.loading-bar {
  position: absolute;
  top: 0;
  left: 0;
  height: 2px;
  width: 0;
  background: var(--brand);
  z-index: 70;
  transition: width 0.2s;
}

/* print */
@media print {
  .stage { overflow: visible; height: auto; background: #fff; color: #000; }
  .topbar, .toolbar, .sidebar, .detail, .statusbar, .pager, .empty-state, .toasts, .modal-root, .menu-root, .dropzone { display: none !important; }
  .app { display: block; height: auto; grid-template-rows: none; }
  .workspace { display: block; }
  .grid-area { display: block; }
  .grid-scroll { overflow: visible; }
  .grid thead th { position: static; background: #fff; color: #000; }
  .grid tbody td { color: #000; }
  .grid tbody tr.is-deleted { display: none; }
  table.grid { width: 100%; }
}

.fields-toggle { display: none; }
@container (max-width: 1180px) {
  .workspace { grid-template-columns: 224px minmax(0, 1fr) 0; }
  .detail { display: none; }
  .app.detail-open .detail {
    display: flex;
    position: absolute;
    inset: 0 0 0 auto;
    z-index: 16;
    width: min(328px, 100%);
    box-shadow: var(--shadow-2);
  }
  .brand-tag { display: none; }
}
@container (max-width: 900px) {
  .app .workspace { grid-template-columns: 0 minmax(0, 1fr) 0; }
  .sidebar { display: none; }
  .fields-toggle { display: inline-flex; }
  .app.fields-open .sidebar {
    display: flex;
    position: absolute;
    inset: 0 auto 0 0;
    z-index: 16;
    width: min(260px, 100%);
    box-shadow: var(--shadow-2);
  }
  .toolbar { overflow-x: auto; }
}

.ws-body { display: flex; flex-direction: column; gap: 8px; min-height: 260px; }
.ws-bar .ws-input { width: 100%; }
.ws-opts { display: flex; gap: 16px; align-items: center; }
.ws-summary { font-size: 11.5px; color: var(--fg-muted); min-height: 16px; }
.ws-list {
  flex: 1 1 auto;
  max-height: 300px;
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-sunken);
}
.ws-item {
  display: flex;
  flex-direction: column;
  gap: 1px;
  width: 100%;
  padding: 5px 9px;
  border: 0;
  border-bottom: 1px solid var(--grid-line);
  background: transparent;
  color: var(--fg);
  text-align: left;
  cursor: pointer;
}
.ws-item:hover { background: var(--bg-hover); }
.ws-where { font: 600 11px var(--font-mono); color: var(--brand); }
.ws-val { font-size: 11.5px; color: var(--fg-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }`;
