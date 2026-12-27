$ErrorActionPreference='Stop'
$source=Get-Content "$PSScriptRoot/../tools/workday-agent.ps1" -Raw
$null=[scriptblock]::Create($source)
# Only load URL validation and the pure panel classifier, never UI Automation.
$parse=[scriptblock]::Create(($source -split 'function Get-StableMappingName')[0] + 'return @($domain,$req,$route)')
$base='https://careers.oracle.com/en/sites/jobsearch/job/12345'
$domain,$req,$route=& $parse $base
if($domain -ne 'careers.oracle.com' -or $req -ne '12345' -or "$base/apply/email" -cnotmatch $route -or "$($base)6/apply" -cmatch $route){throw 'Oracle route'}
try { & $parse "$base/apply/email" -Open; throw 'Open accepted' } catch {if($_.Exception.Message -notlike 'Oracle inspection*'){throw}}
$id='12345678-1234-1234-1234-123456789abc'
foreach($site in 'jobs.ashbyhq.com','jobs.lever.co'){
  $domain,$req,$route=& $parse "https://$site/test/$id"
  if($domain -ne $site -or $req -ne $id){throw 'External route'}
}
$domain,$req,$route=& $parse 'https://test.wd1.myworkdayjobs.com/Jobs/job/Engineer_R123'
if($req -ne 'R123'){throw 'Workday route'}
. ([scriptblock]::Create(($source -split 'function Read-ApplicationStatus')[0].Substring($source.IndexOf('function Get-StablePanelState'))))
$report=[ordered]@{}
if((Get-StablePanelState @('Employment verification','2 of 3 answered')) -or $report.Count){throw 'False positive'}
$report.state=Get-StablePanelState @('Finish signing in','Waiting for verification','Ready for your review.')
if($report.state -ne 'verification' -or $report.next_action -ne 'user_complete_verification_on_site' -or $report.Count -ne 2){throw 'Verification handoff'}
'Agent verification checks passed'
