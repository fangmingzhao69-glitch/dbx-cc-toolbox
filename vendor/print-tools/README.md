# Print Tools integration

This directory vendors the production source of [ztoooooo/print-tools 1.5.1](https://github.com/ztoooooo/print-tools/tree/3415bd8c5e7cc75bd8c53c577859b2059dd9dbb4). The repository's MIT license is included in `LICENSE`.

The toolbox mounts the Vue app inside its own panel and keeps its styles and settings scoped to that panel. PDF save uses the toolbox host adapter. PDF.js uses a packaged in-process renderer with evaluation disabled. Perspective correction uses Canvas and an inverse homography, so it does not require adding WASM execution to the host policy.

Rebuild the checked-in plugin assets from the toolbox directory:

```powershell
npm --prefix vendor/print-tools ci --ignore-scripts --no-audit --no-fund
npm run build:print-tools
npm run test:route-b
```

The build writes the JS, scoped CSS, PDF renderer, and third-party licenses to `ui/tools/printtools/bundle`. The toolbox package includes that directory.
