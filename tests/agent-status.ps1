$ErrorActionPreference='Stop'
$batch="$PSScriptRoot/../tools/agent-status.ps1"
$id=[guid]::NewGuid().ToString()
$url="https://jobs.lever.co/test/$id"
$hash=[Security.Cryptography.SHA256]::Create()
try{
  $name='Local\StableAutofill.v1.'+[BitConverter]::ToString($hash.ComputeHash([Text.Encoding]::UTF8.GetBytes($url))).Replace('-','').ToLowerInvariant()
}finally{$hash.Dispose()}
$map=[IO.MemoryMappedFiles.MemoryMappedFile]::CreateNew($name,128)
try{
  $view=$map.CreateViewAccessor()
  function Write-BatchFixture($ms,$state='needs_review',$invalid=0){
    $bytes=[Text.Encoding]::ASCII.GetBytes("$ms|$state|8|6|2|$invalid|1|$ms".PadRight(128,[char]0))
    $view.WriteArray(0,$bytes,0,128)
  }
  function Start-Process {throw 'No browser permitted'}
  function Add-Type {throw 'No UI automation permitted'}
  Write-BatchFixture ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())
  $urls=@($url, "${url}?private=secret", "https://jobs.lever.co/TEST/$id", $url, "$url/apply","https://fixture.wd1.myworkdayjobs.com/$id/job/Title_R123")
  $json=& $batch -Url $urls
  if($json -match "$id|https|private|secret|fixture|test|lever|opened|requisition"){throw 'Unexpected detail'}
  $rows=$json|ConvertFrom-Json
  if(($rows.index -join ',') -ne '0,1,2,3,4,5' -or ($rows.state -join ',') -ne 'needs_review,unavailable,no_report,needs_review,needs_review,no_report'){throw "Incorrect batch $json"}
  if($rows[0].age_ms -ne $rows[3].age_ms -or $rows[0].invalid -ne 0 -or $rows[0].pending -ne 1 -or $rows[0].answered -ne 6 -or $rows[0].missing -ne 2){throw 'Bad counts or cache'}
  $summary=& $batch -Url $urls -Summary
  if($summary -ne '{"states":{"needs_review":[0,3,4],"unavailable":[1],"no_report":[2,5]},"flags":{"missing":[0,3,4],"invalid":[],"pending":[0,3,4]}}'){throw 'Wrong grouped indexes'}
  foreach($state in 'verification','challenge'){
    Write-BatchFixture ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()) $state 1
    $gate=& $batch -Url $url | ConvertFrom-Json
    if($gate.next_action -ne 'user_complete_verification_on_site'){throw 'Missing verification action'}
    $one=& $batch -Url $url -Summary
    if($one -ne ('{"states":{"'+$state+'":[0]},"flags":{"missing":[0],"invalid":[0],"pending":[0]}}')){throw 'Wrong single index shape'}
  }
  $hundred=@($url)*100
  $plain=& $batch -Url $hundred
  $compact=& $batch -Url $hundred -Summary
  if($compact.Length -ge $plain.Length -or ($compact|ConvertFrom-Json).states.challenge.Count -ne 100){throw 'Bad full batch'}
  Write-BatchFixture ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()-121000)
  if((& $batch -Url $url) -ne '[{"index":0,"state":"no_report"}]'){throw 'Expired report or single result shape'}
}finally{$view.Dispose();$map.Dispose()}
'Agent batch status checks passed'

