param(
    [switch]$HookMode,
    [int]$Port = 3000
)

$ErrorActionPreference = 'SilentlyContinue'

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path

function Test-PortListening {
    param([int]$TargetPort)
    $client = $null
    try {
        $client = New-Object System.Net.Sockets.TcpClient
        $async = $client.BeginConnect('127.0.0.1', $TargetPort, $null, $null)
        if ($async.AsyncWaitHandle.WaitOne(250, $false)) {
            $client.EndConnect($async)
            return $true
        }
        return $false
    } catch {
        return $false
    } finally {
        if ($client) {
            try { $client.Close() } catch {}
        }
    }
}

$alreadyRunning = Test-PortListening -TargetPort $Port

if (-not $alreadyRunning) {
    $nextBin = Join-Path $projectRoot 'node_modules\.bin\next.cmd'
    $outLog = Join-Path $env:TEMP 'pcarder-preview-dev.log'
    $errLog = Join-Path $env:TEMP 'pcarder-preview-dev.err.log'

    $env:NODE_OPTIONS = '--max-old-space-size=2048'

    if (Test-Path $nextBin) {
        Start-Process -FilePath 'cmd.exe' `
            -ArgumentList "/c `"set NODE_OPTIONS=--max-old-space-size=2048 && `"$nextBin`" dev -H 0.0.0.0 -p $Port`"" `
            -WorkingDirectory $projectRoot `
            -WindowStyle Hidden `
            -RedirectStandardOutput $outLog `
            -RedirectStandardError $errLog | Out-Null
    } else {
        Start-Process -FilePath 'cmd.exe' `
            -ArgumentList "/c `"set NODE_OPTIONS=--max-old-space-size=2048 && npx next dev -H 0.0.0.0 -p $Port`"" `
            -WorkingDirectory $projectRoot `
            -WindowStyle Hidden `
            -RedirectStandardOutput $outLog `
            -RedirectStandardError $errLog | Out-Null
    }
}

if ($HookMode) {
    $statusText = if ($alreadyRunning) {
        "網頁預覽伺服器已在 http://localhost:$Port 運行中。"
    } else {
        "已於背景自動啟動網頁預覽伺服器：http://localhost:$Port"
    }
    $payload = @{
        injectSteps = @(
            @{
                systemMessage = @{
                    systemMessage = $statusText
                }
            }
        )
    } | ConvertTo-Json -Depth 5 -Compress
    [Console]::Out.WriteLine($payload)
} else {
    if ($alreadyRunning) {
        Write-Host "Web preview server is already running at http://localhost:$Port"
    } else {
        Write-Host "Started web preview server in background at http://localhost:$Port"
    }
}
