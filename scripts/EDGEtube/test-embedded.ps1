# Development only. Run an isolated copy of the installed REDnode host.
param([ValidateSet('smoke','runtime','output','repeat','recovery','longplay')][string]$Case='output')
$ErrorActionPreference='Stop'
if(!$env:REDNODE_HOME){throw 'Set REDNODE_HOME to the installed red4ext\plugins\REDnode folder.'}
$bin=Join-Path $env:REDNODE_HOME 'host'
$trial=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\build\embedded-test'))
$entry=Join-Path $trial 'resources\app'
New-Item -ItemType Directory -Path $entry -Force | Out-Null
Get-ChildItem -LiteralPath $bin -File | ForEach-Object {Copy-Item -LiteralPath $_.FullName -Destination $trial -Force}
Copy-Item -LiteralPath (Join-Path $bin 'locales') -Destination $trial -Recurse -Force
[IO.File]::WriteAllText("$entry\package.json",'{"name":"edgetube-test","version":"1.0.0","main":"index.cjs"}')
[IO.File]::WriteAllText("$entry\index.cjs",'require(process.env.EDGETUBE_SCRIPTS+"/embedded.cjs")')
$prior=@{}
foreach($name in 'ELECTRON_RUN_AS_NODE','EDGETUBE_CASE','EDGETUBE_SCRIPTS'){
  $prior[$name]=[Environment]::GetEnvironmentVariable($name)
}
try {
  Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
  $env:EDGETUBE_CASE=$Case
  $env:EDGETUBE_SCRIPTS=$PSScriptRoot
  $flags=@('--disable-gpu','--disable-background-networking',('--user-data-dir="'+$trial+'\profile"'))
  $proc=Start-Process -FilePath "$trial\REDnode-overlay.exe" -WindowStyle Hidden -ArgumentList $flags -PassThru -Wait -RedirectStandardOutput "$trial\output.log" -RedirectStandardError "$trial\error.log"
  Get-Content -LiteralPath "$trial\output.log"
  if($proc.ExitCode -ne 0){
    Get-Content -LiteralPath "$trial\error.log" -Tail 12
    throw "Embedded test failed ($Case)"
  }
} finally {
  foreach($name in $prior.Keys){[Environment]::SetEnvironmentVariable($name,$prior[$name])}
}
