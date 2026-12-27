$ErrorActionPreference='Stop'
$agent="$PSScriptRoot/../tools/workday-agent.ps1"
$job='https://jobs.lever.co/fixture/'+[guid]::NewGuid().ToString()
$bridge=@"
import hashlib, sys, time
from native.host import handle
def get(url):
    return handle({"op":"context","job":hashlib.sha256(url.encode()).hexdigest()},None)
url=sys.argv[1]
initial=get(url)
for _ in range(24):
    if initial.get("ok"):break
    time.sleep(.08)
    initial=get(url)
assert initial["detail"]=="Build a Python API." and initial["source"]=="Company Website",initial
assert not get(url+"x").get("ok")
print("PASS")
"@
$task=Start-Job -ScriptBlock {
  param($folder,$script,$url)
  Set-Location $folder
  $script | python -B - $url
} -ArgumentList (Resolve-Path "$PSScriptRoot/..").Path,$bridge,$job
try{
  $snapshot=& $agent -Url $job -WaitForFresh -WaitSeconds 5 -JobContext 'Build a Python API.' -FoundVia 'Company Website'
  if($snapshot -match 'Python|fixture|Company Website'){throw 'Context leaked to status'}
  if((Receive-Job $task -Wait) -ne 'PASS'){throw 'Missing context'}
}finally{Remove-Job $task -Force}
try{& $agent -Url $job -WaitForFresh -WaitSeconds 1 -JobContext 'person@example.org';throw 'Accepted private context'}catch{if($_.Exception.Message -notlike 'Use a short public*'){throw}}
$status=& $agent -Url 'https://practice.invalid/events/registration' -CareerForm -StatusOnly | ConvertFrom-Json
if($status.state -ne 'no_report'){throw 'Unexpected report for unused test page'}
try{& $agent -Url 'https://practice.invalid/events/registration?secret=1' -CareerForm;throw 'Query accepted'}catch{if($_.Exception.Message -notlike 'CareerForm requires*'){throw}}
'Public context binding, status privacy and rejection checks PASS'
