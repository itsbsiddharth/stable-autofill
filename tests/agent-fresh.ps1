$ErrorActionPreference='Stop'
$agent="$PSScriptRoot/../tools/workday-agent.ps1"
$id=[guid]::NewGuid().ToString()
function Write-TestReport($state,$count){
  $ms=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  $bytes=[Text.Encoding]::ASCII.GetBytes("$ms|$state|$count|0|0|0|0|$ms".PadRight(128,[char]0))
  $view.WriteArray(0,$bytes,0,128)
}
function Start-Sleep($Milliseconds){
  $counter.polls+=1
  if($Milliseconds -gt 250 -or $counter.polls -gt 2){throw 'Unexpected poll'}
  [Threading.Thread]::Sleep(5)
  if($counter.polls -eq 1){Write-TestReport waiting 0}
  else{Write-TestReport $expected $countExpected}
}
foreach($url in "https://jobs.lever.co/test/$id","https://jobs.ashbyhq.com/test/$id",'https://careers.oracle.com/en/sites/test/job/12345','https://boards.greenhouse.io/test/jobs/12345'){
  $hash=[Security.Cryptography.SHA256]::Create()
  $name='Local\StableAutofill.v1.'+[BitConverter]::ToString($hash.ComputeHash([Text.Encoding]::UTF8.GetBytes($url))).Replace('-','').ToLowerInvariant()
  $hash.Dispose()
  $map=[IO.MemoryMappedFiles.MemoryMappedFile]::CreateNew($name,128)
  try{
    $view=$map.CreateViewAccessor()
    Write-TestReport review 3
    if((& $agent $url -StatusOnly | ConvertFrom-Json).state -ne 'review'){throw 'Snapshot regression'}
    $result=& $agent $url -WaitForFresh -WaitSeconds 0 | ConvertFrom-Json
    if($result.state -ne 'no_report' -or $null -ne $result.detected){throw 'Old report leaked'}
    foreach($expected in 'in_progress','verification'){
      $counter=@{polls=0}
      $countExpected=if($expected -eq 'verification'){0}else{4}
      $result=& $agent $url -WaitForFresh | ConvertFrom-Json
      if($counter.polls -ne 2 -or $result.state -ne $expected -or $result.detected -ne $countExpected -or $result.opened){throw "Unexpected result for $url $result polls=$counter.polls"}
    }
  }finally{$view.Dispose();$map.Dispose()}
}
'Fresh status checks passed'


