param([string] $ArchivePath)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$runId = [guid]::NewGuid().ToString('N')
$envFile = Join-Path $root ".artifacts/measure-env-$runId"
$runDir = Join-Path $root ".artifacts/ci-mysql-$runId"
$previousGithubEnv = $env:GITHUB_ENV
$previousPhp = $env:SENKOM_PHP_BINARY
$exitCode = 0
if (-not $ArchivePath -and (Test-Path -LiteralPath (Join-Path $root '.artifacts/mysql-8.4.11-winx64.zip'))) {
    $ArchivePath = Join-Path $root '.artifacts/mysql-8.4.11-winx64.zip'
}
if (-not $env:FFMPEG_PATH -or -not (Test-Path -LiteralPath $env:FFMPEG_PATH)) { throw 'Set FFMPEG_PATH to trusted lab FFmpeg.' }
$env:GITHUB_ENV = $envFile
try {
    & (Join-Path $PSScriptRoot 'ci-mysql.ps1') -Action start -ArchivePath $ArchivePath -RunId $runId
    if ($LASTEXITCODE -ne 0) { throw 'Disposable MySQL startup failed.' }
    foreach ($line in Get-Content -LiteralPath $envFile) {
        $pair = $line.Split('=', 2)
        [Environment]::SetEnvironmentVariable($pair[0], $pair[1], 'Process')
    }
    $env:SENKOM_TEST_DB_DATABASE = 'senkom_ci_http_test'
    if (-not $env:SENKOM_PHP_BINARY) { $env:SENKOM_PHP_BINARY = 'C:\laragon\bin\php\php-8.4.26-Win32-vs17-x64\php.exe' }
    & node (Join-Path $PSScriptRoot 'phase3-measure.mjs')
    if ($LASTEXITCODE -ne 0) { throw "Measurement harness exited $LASTEXITCODE" }
} catch {
    [Console]::Error.WriteLine($_)
    $exitCode = 1
} finally {
    try {
        & (Join-Path $PSScriptRoot 'ci-mysql.ps1') -Action stop -RunId $runId
        if (Test-Path -LiteralPath $runDir) { throw 'Owned MySQL directory remains.' }
    } catch {
        [Console]::Error.WriteLine($_)
        $exitCode = 1
    }
    Remove-Item -LiteralPath $envFile -ErrorAction SilentlyContinue
    $env:GITHUB_ENV = $previousGithubEnv
    $env:SENKOM_PHP_BINARY = $previousPhp
    Remove-Item Env:SENKOM_TEST_DB_DATABASE, Env:SENKOM_TEST_DB_PORT, Env:SENKOM_TEST_DB_USERNAME, Env:SENKOM_TEST_DB_PASSWORD, Env:APP_KEY -ErrorAction SilentlyContinue
}
exit $exitCode
