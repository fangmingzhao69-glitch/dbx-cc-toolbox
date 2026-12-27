# PreviewPrintController draws in memory. The script never queues a physical job.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$root=Split-Path $PSScriptRoot -Parent
$out=Join-Path $root 'dist'
New-Item -ItemType Directory -Path $out -Force | Out-Null
$document=[System.Drawing.Printing.PrintDocument]::new()
$preview=[System.Drawing.Printing.PreviewPrintController]::new()
$document.PrintController=$preview
$document.DocumentName='CC Toolbox C0 paper calibration'
$document.DefaultPageSettings.PaperSize=[System.Drawing.Printing.PaperSize]::new('A4',827,1169)
$document.add_PrintPage({
    param($sender,$eventArgs)
    $g=$eventArgs.Graphics
    $g.PageUnit=[System.Drawing.GraphicsUnit]::Millimeter
    $black=[System.Drawing.Brushes]::Black
    $pen=[System.Drawing.Pen]::new([System.Drawing.Color]::Black,[single]0.3)
    $title=[System.Drawing.Font]::new('Microsoft YaHei',16)
    $body=[System.Drawing.Font]::new('Microsoft YaHei',10)
    try{
        $g.DrawRectangle($pen,[single]15,[single]15,[single]180,[single]267)
        $g.DrawString('CC 工具箱　打印校准页',$title,$black,[single]26,[single]27)
        $g.DrawString('A4  /  210 × 297 mm     请按实际尺寸打印，关闭适应纸张。',$body,$black,[single]26,[single]42)
        $g.DrawRectangle($pen,[single]30,[single]70,[single]100,[single]50)
        $g.DrawString('100 × 50 mm',$body,$black,[single]65,[single]92)
        for($i=0;$i -le 10;$i++){
            $x=[single](30+$i*10)
            $g.DrawLine($pen,$x,[single]66,$x,[single]70)
        }
        $g.DrawString('核对外框四边是否完整，测量上方矩形的宽和高。',$body,$black,[single]26,[single]137)
        for($i=0;$i -lt 8;$i++){
            $v=32*$i
            $brush=[System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb($v,$v,$v))
            try{$g.FillRectangle($brush,[single](30+18*$i),[single]161,[single]18,[single]18)}
            finally{$brush.Dispose()}
        }
        $g.DrawString('灰阶  /  由深到浅共 8 格',$body,$black,[single]30,[single]184)
        $eventArgs.HasMorePages=$false
    }finally{$title.Dispose();$body.Dispose();$pen.Dispose()}
})
try{
    if(!$document.PrintController.IsPreview){throw 'Expected preview controller'}
    $document.Print()
    $pages=$preview.GetPreviewPageInfo()
    if($pages.Length -ne 1){throw 'Expected one page'}
    $size=$pages[0].PhysicalSize
    if([Math]::Abs($size.Width-827) -gt 2 -or [Math]::Abs($size.Height-1169) -gt 2){throw 'A4 dimensions incorrect'}
    $bitmap=[System.Drawing.Bitmap]::new(1240,1754)
    $g=[System.Drawing.Graphics]::FromImage($bitmap)
    try{
        $g.Clear([System.Drawing.Color]::White)
        $g.DrawImage($pages[0].Image,[System.Drawing.Rectangle]::new(0,0,1240,1754))
        $bitmap.Save((Join-Path $out 'cr-paper-preview.png'),[System.Drawing.Imaging.ImageFormat]::Png)
    }finally{$g.Dispose();$bitmap.Dispose();$pages[0].Image.Dispose()}
    $document.add_BeginPrint({param($sender,$eventArgs) $eventArgs.Cancel=$true})
    $document.Print()
    Write-Output "A4 $size preview and pre-spool cancellation completed"
}finally{$document.Dispose()}
