param([string]$Version="",[switch]$DryRun)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$manifest=Get-Content manifest.json -Raw|ConvertFrom-Json
if(!$Version){$Version=$manifest.version}
if($Version -notmatch '^\d+\.\d+\.\d+$' -or $Version -ne $manifest.version){throw '请先同步 manifest.json 和 native/Cargo.toml 的正式版本'}
$project='fangmingzhao69-glitch/dbx-cc-toolbox'
$base="https://fangmingzhao69-glitch.github.io/dbx-cc-toolbox"
$tag="repo-v$Version"
$release="https://github.com/$project/releases/download/$tag"
if($DryRun){Write-Host "检查、签名并发布 $Version，发布包 $release";return}
function Assert-Exit([string]$step){if($LASTEXITCODE){throw "$step 失败"}}
if((git branch --show-current) -ne 'main' -or (git status --porcelain --untracked-files=no)){throw '先在 main 提交本次发布的源代码'}
if((git rev-parse "v$Version^{commit}") -ne (git rev-parse HEAD)){throw '源码标签与当前提交不一致'}
& ./scripts/verify-cr.ps1 -WithRuntime -WithPlatform
node repo/build-repo.mjs --base-url $base --release-url-base $release --release-notes-file "docs/release-$Version.md"
Assert-Exit '签名'
$meta=Get-Content repo/dist/repo-info.json -Raw|ConvertFrom-Json
$file="repo/dist/plugins/$($manifest.id)/$Version/$($meta.pluginFile)"
if((Get-FileHash $file).Hash -ne $meta.sha256){throw '摘要不匹配'}
git push origin main "v$Version"
Assert-Exit '推送源码'
gh release create $tag $file --target "v$Version" --title "CC 工具箱 v$Version" --notes-file "docs/release-$Version.md"
Assert-Exit '创建新 Release'
$download="dist/download-$Version"
gh release download $tag -p $meta.pluginFile -D $download
Assert-Exit '回读安装包'
if((Get-FileHash "$download/$($meta.pluginFile)").Hash -ne $meta.sha256){throw '下载内容不匹配'}
$site="dist/pages-publish-$Version"
git clone --single-branch --branch gh-pages "https://github.com/$project.git" $site
Assert-Exit '获取 Pages 分支'
$live=Get-Content "$site/catalog/index.json" -Raw|ConvertFrom-Json
if([version]$live.plugins[0].latestVersion -ge [version]$Version){throw '不可发布相同或较低版本'}
Copy-Item repo/dist/catalog/index.json "$site/catalog/index.json"
Copy-Item repo/dist/repo-info.json "$site/repo-info.json"
$icon="plugins/$($manifest.id)/$Version"
New-Item -ItemType Directory "$site/$icon" -Force | Out-Null
Copy-Item "repo/dist/$icon/plugin.svg" "$site/$icon/plugin.svg"
git -C $site add catalog/index.json repo-info.json "$icon/plugin.svg"
Assert-Exit '暂存目录'
git -C $site commit -m "Publish signed plugin $Version"
Assert-Exit '提交目录'
git -C $site push origin gh-pages
Assert-Exit '发布目录'
for($n=0;$n -lt 40;$n++){
  Start-Sleep -Seconds 6
  try{
    $published=Invoke-RestMethod "$base/catalog/index.json?check=$n" -TimeoutSec 12
    $item=$published.plugins[0]
    $artifact=$item.versions[0].artifacts[0]
    if($item.latestVersion -eq $Version -and $artifact.sha256 -eq $meta.sha256 -and $artifact.signingKeyId -eq $meta.keyId){
      Invoke-WebRequest $artifact.url -OutFile "$download/public.dbxp" -TimeoutSec 120
      if((Get-FileHash "$download/public.dbxp").Hash -eq $meta.sha256){Write-Host "目录与线上包验证通过 $Version";return}
    }
  }catch{Write-Warning "重试线上校验 $n"}
}
throw '未确认 Pages 发布，不可报告线上成功'
