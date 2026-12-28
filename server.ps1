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

# Harga emas batangan Pegadaian 1 gram, satu halaman per hari. Hari yang sudah tersimpan tidak diambil lagi.
function Get-IndonesianGold($Old) {
    # 'Febuari' memang ejaan di alamat situsnya.
    $months = 'Januari', 'Febuari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
    $known = @{}
    foreach ($p in @($Old.points)) { if ($p -and $p.v -gt 0) { $known[[string]$p.d] = [double]$p.v } }
    $now = [DateTimeOffset]::UtcNow.ToOffset([TimeSpan]::FromHours(7)).Date
    $points = @(); $failed = 0
    foreach ($i in 0..34) {
        $day = $now.AddDays(-$i); $d = $day.ToString('yyyy-MM-dd'); $month = $months[$day.Month - 1]
        # Hari ini dan kemarin dicek ulang, karena harganya bisa diperbarui.
        if (($i -gt 1 -or $failed -ge 3) -and $known[$d]) { $points += @{ d = $d; v = $known[$d] }; continue }
        if ($failed -ge 3) { continue }
        try {
            $html = (Invoke-WebRequest -Uri "https://harga-emas.org/history-harga/$($day.Year)/$month/$($day.Day)" -UseBasicParsing -UserAgent 'Mozilla/5.0' -TimeoutSec 8).Content
            $text = ($html -replace '(?s)<script.*?</script>', ' ' -replace '<[^>]+>', ' ') -replace '\s+', ' '
            # Situs menampilkan halaman lain kalau tanggalnya belum ada, jadi tanggal dan kolomnya dipastikan dulu.
            if ($text -match "\b$($day.Day) $month $($day.Year)\b" -and $text -match 'Logam Mulia Pegadaian Harga Emas Pluang' -and $text -match ' 1 Rp([\d.]+) Rp[\d.]+ 0\.5 ') {
                $points += @{ d = $d; v = [double]($Matches[1] -replace '\.', '') }
            } elseif ($known[$d]) { $points += @{ d = $d; v = $known[$d] } }
            $failed = 0
        } catch { $failed++; if ($known[$d]) { $points += @{ d = $d; v = $known[$d] } } }
    }
    if (-not $points.Count) { throw 'Harga emas Pegadaian tidak ditemukan' }
    [array]::Reverse($points)
    @{ price = $points[-1].v; date = $points[-1].d; changePct = $null; points = $points; source = 'Pegadaian lewat harga-emas.org' }
}

# Saham besar dari berbagai bidang, sebagai contoh belajar. Nama dan bidangnya ada di app/logic.js.
$stockCodes = 'AMRT', 'ANTM', 'ASII', 'BBCA', 'BBNI', 'BBRI', 'BMRI', 'GOTO', 'ICBP', 'INDF', 'KLBF', 'PTBA', 'TLKM', 'UNTR', 'UNVR'

# Angka laporan keuangan untuk rumus penilaian. ni, eqs, fcf = per tahun, dari yang terlama.
function Get-Financials([string]$Code) {
    $types = 'annualNetIncomeCommonStockholders,annualStockholdersEquity,annualFreeCashFlow,annualCashDividendsPaid,annualTotalDebt,annualOrdinarySharesNumber,quarterlyStockholdersEquity,quarterlyTotalDebt,quarterlyOrdinarySharesNumber,trailingNetIncomeCommonStockholders'
    $to = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    $res = (Get-Json "https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/$Code.JK?type=$types&period1=1546300800&period2=$to").timeseries.result
    $t = @{}
    foreach ($r in $res) {
        $name = [string]@($r.meta.type)[0]
        $t[$name] = @($r.$name | Where-Object { $_ -and $null -ne $_.reportedValue.raw } | Sort-Object asOfDate)
    }
    $values = { param($name) [double[]]@($t[$name] | Where-Object { $_ } | ForEach-Object { [double]$_.reportedValue.raw }) }
    $latest = { param($name) @(@($t["quarterly$name"]) + @($t["annual$name"]) | Where-Object { $_ } | Sort-Object asOfDate)[-1] }
    $income = @($t['trailingNetIncomeCommonStockholders'] | Where-Object { $_ })[-1]
    if (-not $income) { $income = @($t['annualNetIncomeCommonStockholders'] | Where-Object { $_ })[-1] }
    $equity = & $latest 'StockholdersEquity'; $shares = & $latest 'OrdinarySharesNumber'; $debt = & $latest 'TotalDebt'
    if (-not $income -or -not $equity -or -not $shares) { throw "Laporan $Code tidak lengkap" }
    $div = @($t['annualCashDividendsPaid'] | Where-Object { $_ })[-1]
    @{
        at = (Get-Date).ToString('yyyy-MM-dd'); date = [string]$income.asOfDate; ccy = [string]$income.currencyCode
        ttm = [double]$income.reportedValue.raw; eq = [double]$equity.reportedValue.raw; sh = [double]$shares.reportedValue.raw
        debt = $(if ($debt) { [double]$debt.reportedValue.raw } else { $null })
        div = $(if ($div) { [Math]::Abs([double]$div.reportedValue.raw) } else { 0 })
        ni = (& $values 'annualNetIncomeCommonStockholders'); eqs = (& $values 'annualStockholdersEquity'); fcf = (& $values 'annualFreeCashFlow')
    }
}

function Get-Stocks($Old) {
    $list = @(); $failed = 0
    foreach ($code in $stockCodes) {
        $prev = @($Old | Where-Object { $_ -and $_.code -eq $code })[0]
        # Berhenti mencoba kalau sumbernya sedang bermasalah.
        if ($failed -lt 3) {
            try {
                $q = Get-YahooSeries "$code.JK"
                $close = @($q.long -split ',' | ForEach-Object { [double]::Parse(($_ -split ':')[1], [Globalization.CultureInfo]::InvariantCulture) })
                $range = $close | Measure-Object -Minimum -Maximum
                # Laporan keuangan berubah per kuartal, jadi cukup diambil sekali sehari.
                $today = (Get-Date).ToString('yyyy-MM-dd')
                $fin = if ($prev -and $prev.fin -and $prev.fin.at -eq $today) { $prev.fin } else { try { Get-Financials $code } catch { Write-Host "Laporan ${code}: $($_.Exception.Message)"; if ($prev) { $prev.fin } else { $null } } }
                $list += @{
                    code = $code; price = $q.price; changePct = $q.changePct; date = $q.date; hi = $range.Maximum; lo = $range.Minimum; fin = $fin
                    ma200 = $(if ($close.Count -ge 200) { ($close | Select-Object -Last 200 | Measure-Object -Average).Average } else { $null })
                }
                $failed = 0; continue
            } catch { $failed++; Write-Host "Saham ${code}: $($_.Exception.Message)" }
        }
        if ($prev) { $list += $prev }
    }
    , $list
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
    try { $items['goldid'] = Get-IndonesianGold $old.items.goldid }
    catch { Write-Host "Emas Indonesia: $($_.Exception.Message)"; $items['goldid'] = $old.items.goldid }
    $json = @{ fetchedAt = [DateTimeOffset]::UtcNow.ToString('o'); items = $items; stocks = (Get-Stocks $old.stocks) } | ConvertTo-Json -Depth 6 -Compress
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
        $res.Headers.Add('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://api.gold-api.com https://open.er-api.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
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
