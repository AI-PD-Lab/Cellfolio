# Run on a clean Windows build machine. Exercise the full installation in a
# disposable per-user account, including paths with spaces and non-ASCII text.
param([switch]$VerifyOnly)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {
    throw 'The installation test requires a disposable hosted runner.'
}
$version = (Get-Content -Raw -LiteralPath package.json | ConvertFrom-Json).version
if (!$VerifyOnly) {
    $installer = Join-Path ${env:ProgramFiles(x86)} 'Inno Setup 6\ISCC.exe'
    if (!(Test-Path -LiteralPath $installer)) {
        $installer = (Get-Command ISCC.exe -ErrorAction Stop).Source
    }
    & $installer "/DReleaseVersion=$version" '/Qp' 'desktop\setup.iss'
    if ($LASTEXITCODE -ne 0) { throw 'Windows installer compilation failed.' }
}
$setup = (Resolve-Path 'release\downloads\Cellfolio-Windows-x64.exe').Path
$folder = Join-Path $env:RUNNER_TEMP 'Sample δ project\Cellfolio'
$application = Join-Path $folder 'Cellfolio.exe'
$flags = @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/SP-',"/DIR=""$folder""")
$test = Start-Process -FilePath $setup -Wait -PassThru -ArgumentList $flags
if ($test.ExitCode -ne 0 -or !(Test-Path -LiteralPath $application)) { throw 'Installation failed.' }
$shortcut = Join-Path ([Environment]::GetFolderPath('Programs')) 'Cellfolio.lnk'
if (!(Test-Path -LiteralPath $shortcut)) { throw 'Start menu shortcut is missing.' }
foreach ($key in 'Cellfolio.Package','Cellfolio.Project','cellfolio') {
    $command = (Get-Item -LiteralPath "HKCU:\Software\Classes\$key\shell\open\command").GetValue('')
    if ($command -ne """$application"" -- ""%1""") { throw "Invalid file handler for $key" }
}
& node desktop/verify-package.mjs "$application"
if ($LASTEXITCODE -ne 0) { throw 'Installed Windows application failed verification.' }
$uninstall = Start-Process -FilePath (Join-Path $folder 'unins000.exe') -Wait -PassThru -ArgumentList '/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART'
if ($uninstall.ExitCode -ne 0 -or (Test-Path -LiteralPath $application) -or (Test-Path -LiteralPath $shortcut)) {
    throw 'Uninstall check failed.'
}
Write-Host "Verified Windows installer and uninstaller for Cellfolio $version"
