param([int]$AppId,[string]$Folder)
$ErrorActionPreference='Stop'
$dir=(Resolve-Path -LiteralPath $Folder).Path
if(!$dir.StartsWith((Resolve-Path 'dist/cr-desktop').Path+'\') -or (Get-Process -Id $AppId).Path -ne "$dir\DBX.exe"){throw 'Isolated DBX required'}
$all=Get-CimInstance Win32_Process -Filter "name='msedgewebview2.exe' or name='cc-toolbox.exe'"
$ids=@($AppId)
do{
  $old=$ids.Count
  $ids+=@($all|Where-Object {$_.ParentProcessId -in $ids -and $_.ProcessId -notin $ids}|Select-Object -ExpandProperty ProcessId)
} while($ids.Count -gt $old)
$procs=Get-Process -Id $ids -ErrorAction SilentlyContinue
$procs|ForEach-Object { [pscustomobject]@{id=$_.Id; name=$_.ProcessName; bytes=$_.PrivateMemorySize64; handles=$_.Handles} }|ConvertTo-Json -Compress
