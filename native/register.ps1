[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$hostName = 'com.stableautofill.writer'
$origin = 'chrome-extension://napmehfafbmbdpeegmificagapblceal/'
$registration = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$hostName"
$manifestPath = Join-Path $PSScriptRoot "$hostName.json"
$launcherPath = Join-Path $PSScriptRoot 'writer.generated.cmd'
$hostPath = Join-Path $PSScriptRoot 'host.py'
$pythonExe = (Get-Command python.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
$codexExe = (Get-Command codex.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source
if ($pythonExe -match '\\Microsoft\\WindowsApps\\') {
    throw 'Registration requires a real python.exe installation on PATH.'
}
foreach ($path in @($pythonExe, $codexExe, $hostPath, $launcherPath)) {
    if ($path -and $path -match '[%!"\r\n]|[^\x20-\x7E]') {
        throw 'Use ASCII install paths without quotes, percent signs or exclamation marks for the Windows launcher.'
    }
}
if (Test-Path -LiteralPath $registration) {
    $existing = (Get-Item -LiteralPath $registration).GetValue('')
    if ($existing -and $existing -ne $manifestPath) {
        throw "This host is already registered to $existing. Unregister that installation before proceeding."
    }
}
$launcher = @(
    '@echo off',
    'setlocal DisableDelayedExpansion',
    ('"{0}" -I -B "{1}" "%~1" "{2}"' -f $pythonExe, $hostPath, $codexExe)
)
[IO.File]::WriteAllLines($launcherPath, $launcher, [Text.Encoding]::ASCII)
$manifest = @{
    name = $hostName
    description = 'Stable Autofill optional draft writer'
    path = $launcherPath
    type = 'stdio'
    allowed_origins = @($origin)
} | ConvertTo-Json
[IO.File]::WriteAllText($manifestPath, $manifest, [Text.UTF8Encoding]::new($false))
New-Item -Path $registration -Force | Out-Null
Set-Item -LiteralPath $registration -Value $manifestPath
Write-Output "Registered $hostName for the current Chrome user."
