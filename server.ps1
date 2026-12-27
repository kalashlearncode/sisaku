# Server lokal Sisaku. Hanya bisa diakses dari komputer ini (localhost).
# Tugasnya dua: menyajikan folder app, dan mengambil data pasar dari luar
# (browser tidak boleh mengambilnya langsung karena aturan CORS).
# Tulis file ini dalam ASCII saja: PowerShell 5.1 salah membaca UTF-8 tanpa BOM.
param([int]$Port = 8787, [switch]$Open, [string]$Export)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$appDir = Join-Path $PSScriptRoot 'app'
$cacheFile = Join-Path $PSScriptRoot 'cache-pasar.json'
$url = "http://localhost:$Port/"
$cacheMinutes = 10
$script:market = $null
$script:marketAt = [DateTime]::MinValue

function Get-Json([string]$Uri) {
    (Invoke-WebRequest -Uri $Uri -UseBasicParsing -UserAgent 'Mozilla/5.0' -TimeoutSec 8).Content | ConvertFrom-Json
}

function Get-YahooSeries([string]$Symbol) {
    $s = [Uri]::EscapeDataString($Symbol)
    $r = (Get-Json "https://query1.finance.yahoo.com/v8/finance/chart/${s}?range=1y&interval=1d").chart.result[0]
    $close = $r.indicators.quote[0].close
    $offset = [int]$r.meta.gmtoffset
    $points = @()
    for ($i = 0; $i -lt $r.timestamp.Count; $i++) {
        if ($null -eq $close[$i]) { continue }
        $d = [DateTimeOffset]::FromUnixTimeSeconds($r.timestamp[$i] + $offset).ToString('yyyy-MM-dd')
        $points += @{ d = $d; v = [double]$close[$i] }
    }
    # Setahun penuh hanya untuk analisis, ditulis ringkas. Grafik cukup sebulan terakhir.
    $inv = [Globalization.CultureInfo]::InvariantCulture
    $long = ($points | ForEach-Object { $_.d + ':' + $_.v.ToString('0.##', $inv) }) -join ','
    $from = (Get-Date).AddDays(-34).ToString('yyyy-MM-dd')
    $points = @($points | Where-Object { $_.d -ge $from })
    $price = [double]$r.meta.regularMarketPrice
    if ($price -le 0 -or $points.Count -lt 2) { throw "Data $Symbol tidak lengkap" }
    $change = $r.meta.regularMarketChangePercent
    if ($null -eq $change) { $change = ($price / $points[-2].v - 1) * 100 }
    @{
        price = $price; changePct = [double]$change; points = $points; long = $long
        date = [DateTimeOffset]::FromUnixTimeSeconds($r.meta.regularMarketTime + $offset).ToString('yyyy-MM-dd')
        source = 'Yahoo Finance'
    }
}

# Sumber cadangan hanya punya harga terakhir, tanpa riwayat dan perubahan harian.
function Get-BackupPrice([string]$Name) {
    if ($Name -eq 'gold') {
        $r = Get-Json 'https://api.gold-api.com/price/XAU'
        return @{ price = [double]$r.price; changePct = $null; points = @(); date = ([string]$r.updatedAt).Substring(0, 10); source = 'gold-api.com' }
    }
    if ($Name -eq 'usdidr') {
        $r = Get-Json 'https://open.er-api.com/v6/latest/USD'
        $d = [DateTimeOffset]::FromUnixTimeSeconds($r.time_last_update_unix).ToString('yyyy-MM-dd')
        return @{ price = [double]$r.rates.IDR; changePct = $null; points = @(); date = $d; source = 'exchangerate-api.com' }
    }
    throw "Tidak ada sumber cadangan untuk $Name"
}

function Get-Market {
    if ($script:market -and ((Get-Date) - $script:marketAt).TotalMinutes -lt $cacheMinutes) { return $script:market }

    $old = $null
    if (Test-Path $cacheFile) {
        try { $old = Get-Content $cacheFile -Raw -Encoding UTF8 | ConvertFrom-Json } catch { $old = $null }
    }
    $items = [ordered]@{}
    $complete = $true
    $symbols = [ordered]@{ ihsg = '^JKSE'; gold = 'GC=F'; usdidr = 'IDR=X' }
    foreach ($name in $symbols.Keys) {
        try { $items[$name] = Get-YahooSeries $symbols[$name] }
        catch {
            Write-Host "Yahoo gagal untuk ${name}: $($_.Exception.Message)"
            $complete = $false
            try { $items[$name] = Get-BackupPrice $name }
            catch {
                if ($old -and $old.items.$name) {
                    $prev = $old.items.$name
                    $prev | Add-Member -NotePropertyName stale -NotePropertyValue $true -Force
                    $items[$name] = $prev
                } else { $items[$name] = $null }
            }
        }
    }
    $json = @{ fetchedAt = [DateTimeOffset]::UtcNow.ToString('o'); items = $items } | ConvertTo-Json -Depth 6 -Compress
    if ($complete) {
        # Hanya hasil lengkap yang disimpan, supaya kegagalan sesaat dicoba lagi.
        $script:market = $json
        $script:marketAt = Get-Date
        try { [IO.File]::WriteAllText($cacheFile, $json) } catch { Write-Host "Cache tidak tersimpan: $($_.Exception.Message)" }
    }
    $json
}

# Dipakai GitHub Actions: tulis data pasar ke file, lalu selesai tanpa menjalankan server.
if ($Export) {
    $json = Get-Market
    $data = $json | ConvertFrom-Json
    if (-not ($data.items.ihsg -or $data.items.gold)) { Write-Host 'Semua sumber data pasar gagal.'; exit 1 }
    [IO.File]::WriteAllText($ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Export), $json)
    exit 0
}

$types = @{
    '.html' = 'text/html; charset=utf-8'; '.css' = 'text/css; charset=utf-8'
    '.js' = 'text/javascript; charset=utf-8'; '.png' = 'image/png'; '.webmanifest' = 'application/manifest+json; charset=utf-8'
}

$listener = New-Object Net.HttpListener
$listener.Prefixes.Add($url)
try { $listener.Start() }
catch {
    # Port harus tetap: catatan pengguna tersimpan di browser per alamat + port.
    $running = $false
    try { $running = (Invoke-WebRequest "${url}api/ping" -UseBasicParsing -TimeoutSec 3).Content -eq 'sisaku' } catch { }
    if ($running) {
        Write-Host 'Sisaku sudah berjalan. Membuka browser...'
        if ($Open) { Start-Process $url }
        exit 0
    }
    Write-Host "Port $Port sedang dipakai program lain. Tutup program itu, lalu coba lagi."
    exit 1
}

Write-Host "Sisaku berjalan di $url"
Write-Host 'Biarkan jendela ini terbuka. Tutup jendela ini untuk berhenti.'
if ($Open) { Start-Process $url }

while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $res = $ctx.Response
    try {
        $path = $ctx.Request.Url.AbsolutePath
        $res.Headers.Add('Cache-Control', 'no-cache')
        $res.Headers.Add('X-Content-Type-Options', 'nosniff')
        $res.Headers.Add('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://api.gold-api.com https://open.er-api.com; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
        if ($path -eq '/api/ping') {
            $res.ContentType = 'text/plain; charset=utf-8'
            $bytes = [Text.Encoding]::UTF8.GetBytes('sisaku')
        } elseif ($path -eq '/api/market') {
            $res.ContentType = 'application/json; charset=utf-8'
            $bytes = [Text.Encoding]::UTF8.GetBytes((Get-Market))
        } else {
            $name = if ($path -eq '/') { 'index.html' } else { $path.Substring(1) }
            # Hanya nama file sederhana langsung di folder app yang dilayani.
            $file = if ($name -match '^[a-z0-9-]+\.(html|css|js|png|webmanifest)$') { Join-Path $appDir $name } else { $null }
            if ($file -and (Test-Path $file -PathType Leaf)) {
                $res.ContentType = $types[[IO.Path]::GetExtension($file)]
                $bytes = [IO.File]::ReadAllBytes($file)
            } else {
                $res.StatusCode = 404
                $bytes = [Text.Encoding]::UTF8.GetBytes('Tidak ditemukan')
            }
        }
        $res.ContentLength64 = $bytes.Length
        $res.OutputStream.Write($bytes, 0, $bytes.Length)
    } catch {
        Write-Host "Permintaan gagal: $($_.Exception.Message)"
        try { $res.StatusCode = 500 } catch { }
    } finally {
        try { $res.Close() } catch { }
    }
}
