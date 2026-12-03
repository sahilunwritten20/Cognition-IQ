<#
  Runs every automated check and writes ONE evidence file you can archive for the go-live review.
  From the repository root:   powershell -ExecutionPolicy Bypass -File scripts\verify-all.ps1
  Add -SkipBrowser to leave out the browser tests (about 5 minutes), -SkipInstall to reuse node_modules.
  It never changes code or data. Stop any running dev servers first (the browser tests start their own).
#>
param([switch]$SkipBrowser, [switch]$SkipInstall)

$ErrorActionPreference = 'Continue'
$stamp = Get-Date -Format 'yyyy-MM-dd_HH-mm'
$outDir = Join-Path $PSScriptRoot '..\docs\operations\evidence'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$logFile = Join-Path $outDir "verify-$stamp.txt"

$commit = (git rev-parse --short HEAD 2>$null); if (-not $commit) { $commit = '(not a git checkout)' }
$dirty = (git status --porcelain 2>$null); if ($dirty) { $commit = "$commit + uncommitted changes" }

$steps = @()
if (-not $SkipInstall) { $steps += @{ Name = 'Clean install (npm ci)'; Cmd = 'npm ci' } }
$steps += @(
  @{ Name = 'Type check (server and client)'; Cmd = 'npm run typecheck' },
  @{ Name = 'Lint (server and client)';       Cmd = 'npm run lint' },
  @{ Name = 'Tests: server and client';       Cmd = 'npm test' },
  @{ Name = 'Build (client and server)';      Cmd = 'npm run build' },
  @{ Name = 'Dependency audit (high and critical, production)'; Cmd = 'npm audit --omit=dev --audit-level=high' }
)
if (-not $SkipBrowser) { $steps += @{ Name = 'Browser end-to-end and accessibility tests'; Cmd = 'npm run test:e2e' } }

"Cognition IQ evidence run $stamp  commit $commit  node $(node --version)" | Tee-Object -FilePath $logFile
$results = @()
foreach ($s in $steps) {
  "`n===== $($s.Name)  [$($s.Cmd)] =====" | Tee-Object -FilePath $logFile -Append
  $t0 = Get-Date
  cmd /c "$($s.Cmd) 2>&1" | Tee-Object -FilePath $logFile -Append
  $code = $LASTEXITCODE
  $secs = [int]((Get-Date) - $t0).TotalSeconds
  $results += [pscustomobject]@{ Step = $s.Name; Result = $(if ($code -eq 0) { 'PASS' } else { "FAIL (exit $code)" }); Seconds = $secs }
}

"`n===== SUMMARY =====" | Tee-Object -FilePath $logFile -Append
($results | Format-Table -AutoSize | Out-String) | Tee-Object -FilePath $logFile -Append
$failed = @($results | Where-Object { $_.Result -ne 'PASS' }).Count
if ($failed -eq 0) { "ALL CHECKS PASSED" | Tee-Object -FilePath $logFile -Append } else { "$failed STEP(S) FAILED: read the log above" | Tee-Object -FilePath $logFile -Append }
"Evidence file: $logFile"
exit $failed
