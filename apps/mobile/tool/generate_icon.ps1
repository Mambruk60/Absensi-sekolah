# ============================================================
# Generate app icon "School Blue" tanpa tool eksternal.
# Jalankan dari folder apps/mobile:
#   powershell -File tool/generate_icon.ps1
# Hasil:
#   assets/icon/app_icon.png (1024)
#   android/app/src/main/res/mipmap-*/ic_launcher.png
#   ../../apps/web/src/app/icon.png (favicon web)
# ============================================================
Add-Type -AssemblyName System.Drawing

function New-RoundedRectPath([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $r * 2
    $path.AddArc($x, $y, $d, $d, 180, 90)
    $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
    $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
    $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
    $path.CloseFigure()
    return $path
}

function New-Icon([int]$size) {
    $bmp = New-Object System.Drawing.Bitmap($size, $size)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'AntiAlias'
    $g.InterpolationMode = 'HighQualityBicubic'
    $g.PixelOffsetMode = 'HighQuality'

    $scale = $size / 1024.0
    $g.ScaleTransform($scale, $scale)

    # Latar: kotak membulat dengan gradasi School Blue
    $bg = New-RoundedRectPath 0 0 1024 1024 224
    $bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
        (New-Object System.Drawing.PointF(0, 0)),
        (New-Object System.Drawing.PointF(1024, 1024)),
        [System.Drawing.ColorTranslator]::FromHtml('#2563EB'),
        [System.Drawing.ColorTranslator]::FromHtml('#1D4ED8'))
    $g.FillPath($bgBrush, $bg)

    # Kartu absen putih
    $card = New-RoundedRectPath 252 270 520 470 56
    $white = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
    $g.FillPath($white, $card)

    # Baris-baris teks di kartu
    $lineBrush = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#BFDBFE'))
    $g.FillPath($lineBrush, (New-RoundedRectPath 320 360 260 34 17))
    $g.FillPath($lineBrush, (New-RoundedRectPath 320 440 190 34 17))

    # Centang besar
    $pen = New-Object System.Drawing.Pen([System.Drawing.ColorTranslator]::FromHtml('#2563EB'), 64)
    $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $pen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
    $points = [System.Drawing.PointF[]]@(
        (New-Object System.Drawing.PointF(340, 580)),
        (New-Object System.Drawing.PointF(440, 672)),
        (New-Object System.Drawing.PointF(660, 460))
    )
    $g.DrawLines($pen, $points)

    # Aksen kuning di sudut kartu
    $amber = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#F59E0B'))
    $g.FillEllipse($amber, 722, 210, 140, 140)

    $g.Dispose()
    return $bmp
}

function Save-Png($bmp, [string]$path) {
    $dir = Split-Path -Parent $path
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
    Write-Host "  -> $path"
}

# Master 1024
$master = New-Icon 1024
Save-Png $master 'assets/icon/app_icon.png'

# Mipmap Android
$mipmaps = [ordered]@{ 'mdpi' = 48; 'hdpi' = 72; 'xhdpi' = 96; 'xxhdpi' = 144; 'xxxhdpi' = 192 }
foreach ($k in $mipmaps.Keys) {
    $bmp = New-Icon $mipmaps[$k]
    Save-Png $bmp "android/app/src/main/res/mipmap-$k/ic_launcher.png"
}

# Favicon webapp Next.js
$favicon = New-Icon 64
Save-Png $favicon '../../apps/web/src/app/icon.png'

Write-Host 'Selesai.'
