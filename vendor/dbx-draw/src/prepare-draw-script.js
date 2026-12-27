export function prepareDrawScript(source) {
  // Same-document embed: drawio's protocol peer is `window.opener ||
  // window.parent` (the host page) and its message handler drops every
  // event whose source is not that peer. Rewire the whole protocol onto
  // this same window: send targets become `window` (self-delivery), and
  // the receive guard `K.source == (this.embedMessageSource || window)`
  // then matches because a self-posted MessageEvent has source ===
  // window. Two expressions need dedicated surgery first:
  //   a) the embed-mode enable check (`peer != window`) must not
  //      collapse to `window != window` — neutralize it;
  //   b) with every self-posted message now reaching drawio's own
  //      handler, its outgoing replies ({event:...}/{error:...}) would
  //      be answered with {error:"unknownMessage"} in an infinite
  //      postMessage echo loop that pins the main thread. Restrict the
  //      guard to JSON actions from this window: DrawioEmbed always
  //      serializes `action` first.
  //   c) stash the App instance so the shell can drive runtime state
  //      (theme via setDarkMode; full toolbar via setCompactMode(false)
  //      — embed mode auto-collapses the toolbar at screen.height<=740).

  const enableCheck =
    /\(this\.embedMessageSource\s*\|\|\s*window\.opener\s*\|\|\s*window\.parent\)\s*!=\s*window\s*&&/g;
  const guardRx =
    /function\((\w+)\)\{if\(\1\.source==\(this\.embedMessageSource\|\|window\.opener\|\|window\.parent\)\)\{/;
  const appCtor = "k():new App(";
  if (!enableCheck.test(source) || !guardRx.test(source) || !source.includes(appCtor)) {
    // eslint-disable-next-line no-console
    console.warn("[dbx-vfs] app.min.js embed patterns not found — bundle changed?");
  }
  source = source
    // Blob scripts have no usable directory. MathJax must resolve all
    // components through our local VFS, including its font bundle.
    .replace('paths:{fonts:DRAW_MATH_URL+"/fonts"}', 'paths:{mathjax:DRAW_MATH_URL,fonts:DRAW_MATH_URL+"/fonts"}')
    // Keep the canvas visible even if a math component fails to load.
    // Upstream hides it until onMathJaxDone, which may never arrive.
    .replace('this.graph.container.style.visibility=\n"hidden"),Editor.MathJaxRender', 'this.graph.container.style.visibility=\n""),Editor.MathJaxRender')
    .replace(enableCheck, "(!0)&&/* dbx: same-window embed */")
    .replace(
      guardRx,
      'function($1){if($1.source==window&&"string"==typeof $1.data&&0===$1.data.indexOf(\'{"action":\')){',
    )
    .replace(appCtor, "k():window.__dbxUi=new App(")
    .replace(/window\.opener\s*\|\|\s*window\.parent/g, "window");
  return source;
}
