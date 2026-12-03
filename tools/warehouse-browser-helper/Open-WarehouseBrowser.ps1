param([string]$LaunchUri)

$ErrorActionPreference = 'Stop'

try {
    if ($args.Count -ne 0 -or $LaunchUri -cnotmatch '\Amavryk-warehouse://open/([A-Za-z0-9_-]{43})\z') {
        throw 'Invalid launch link.'
    }

    $browserRoots = @($env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:LOCALAPPDATA) | Where-Object { $_ }
    $browser = @('Google\Chrome\Application\chrome.exe', 'Microsoft\Edge\Application\msedge.exe') |
        ForEach-Object {
            $browserPath = $_
            $browserRoots | ForEach-Object { Join-Path $_ $browserPath }
        } |
        Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } |
        Select-Object -First 1
    if (-not $browser) {
        throw 'Install Google Chrome or Microsoft Edge and try again.'
    }

    $body = @{ ticket = $Matches[1] } | ConvertTo-Json -Compress
    try {
        $launch = Invoke-RestMethod -Method Post -MaximumRedirection 0 -TimeoutSec 15 `
            -Uri 'https://admin.mavrykpremium.com/api/warehouse/local-browser/redeem' `
            -ContentType 'application/json' -Body $body
    } catch {
        throw 'Could not redeem the launch ticket. Return to Warehouse and try again.'
    }

    $url = $null
    if ([string]$launch.accountId -cnotmatch '\A[1-9][0-9]*\z' -or
        -not [Uri]::TryCreate([string]$launch.url, [UriKind]::Absolute, [ref]$url) -or
        $url.Scheme -notin @('http', 'https') -or -not $url.Host -or $url.UserInfo) {
        throw 'The server returned an invalid account or login URL.'
    }

    $engine = [IO.Path]::GetFileNameWithoutExtension($browser)
    $profile = Join-Path $env:LOCALAPPDATA "Mavryk\WarehouseBrowser\$engine\account_$($launch.accountId)"
    $loginUrl = $url.AbsoluteUri.Replace('"', '%22')
    $browserArguments = @('--new-window', ('--user-data-dir="{0}"' -f $profile), ('"{0}"' -f $loginUrl))
    Start-Process -FilePath $browser -ArgumentList $browserArguments
} catch {
    Add-Type -AssemblyName System.Windows.Forms
    $message = switch ($_.Exception.Message) {
        'Install Google Chrome or Microsoft Edge and try again.' { $_ }
        'Could not redeem the launch ticket. Return to Warehouse and try again.' { $_ }
        'The server returned an invalid account or login URL.' { $_ }
        default { 'Could not open the local browser profile. Return to Warehouse and try again.' }
    }
    [void][System.Windows.Forms.MessageBox]::Show($message, 'Mavryk Warehouse Browser Helper')
    exit 1
}
