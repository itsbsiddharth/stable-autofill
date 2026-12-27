[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$hostName = 'com.stableautofill.writer'
$registration = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$hostName"
$manifestPath = Join-Path $PSScriptRoot "$hostName.json"
if (Test-Path -LiteralPath $registration) {
    if ((Get-Item -LiteralPath $registration).GetValue('') -ne $manifestPath) {
        throw 'The current registration belongs to a different installation.'
    }
    Remove-Item -LiteralPath $registration
}
foreach ($path in @($manifestPath, (Join-Path $PSScriptRoot 'writer.generated.cmd'))) {
    if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path }
}
Write-Output "Removed the current Chrome user's $hostName registration."
