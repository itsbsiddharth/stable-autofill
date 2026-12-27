# Start one independently verified posting or inspect its existing foreground tab.
[CmdletBinding()]
param([Parameter(Mandatory)][string]$Url,[switch]$Open,[ValidateRange(0,120)][int]$WaitSeconds=0,[switch]$StatusOnly,[switch]$WaitForFresh,[switch]$CareerForm,
  [ValidateLength(1,1800)][string]$JobContext,
  [ValidateSet('Company Website','LinkedIn','Indeed','Glassdoor','Naukri','X.com')][string]$FoundVia)
$ErrorActionPreference='Stop'
if($StatusOnly -and $Open){throw 'StatusOnly cannot open a tab.'}
$uuid='[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}'
$oracle=$Url -cmatch '\Ahttps://(careers\.oracle\.com)/((?:[A-Za-z0-9_-]+/)*job/([0-9]+))(?:/apply(?:/[A-Za-z0-9_-]+)*)?/?\z'
if($oracle){
  $domain=$Matches[1];$path=$Matches[2];$req=$Matches[3]
  if($Open){throw 'Oracle inspection requires an existing application tab.'}
  $route='\A(?:https://)?'+[regex]::Escape("$domain/$path/apply")+'(?:/[A-Za-z0-9_-]+)*/?\z'
}
$gh=$Url -cmatch '\Ahttps://((?:boards|job-boards)(?:\.eu)?\.greenhouse\.io)/([\w-]+/jobs/([0-9]+))/?\z'
$external=$oracle -or $Url -cmatch ("\Ahttps://(jobs\.ashbyhq\.com|jobs\.(?:eu\.)?lever\.co)/([A-Za-z0-9_-]+)/($uuid)(/application|/apply)?/?\z")
if($CareerForm){
  if($Open -or $FoundVia -or $gh -or $external -or $Url -match '\.myworkdayjobs\.com/' -or
     $Url -cnotmatch '\Ahttps://([a-z0-9.-]+)/([A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*/?)\z'){
    throw 'CareerForm requires a clean, non-ATS HTTPS path without parameters. Open the form separately.'
  }
  $domain=$Matches[1];$path=$Matches[2];$req='career-form';$external=$true;$StatusOnly=$true
}elseif($gh){
  $domain=$Matches[1];$path=$Matches[2];$req=$Matches[3]
  if($Open){throw 'Greenhouse inspection requires an existing application tab.'}
  $StatusOnly=$true
}elseif($external -and !$oracle){
  $domain=$Matches[1];$tenant=$Matches[2];$req=$Matches[3];$suffix=$Matches[4]
  $path="$tenant/$req"
  $step=if($domain -eq 'jobs.ashbyhq.com'){'/application'}else{'/apply'}
  if($Open -or ($suffix -and $suffix -cne $step)){throw 'Expected a read-only posting or application URL for this host.'}
  $route='\A(?:https://)?'+[regex]::Escape("$domain/$tenant/$req$step")+'/?\z'
}elseif(!$oracle){
  if($Url -notmatch '^https://([a-z0-9-]+\.wd\d+\.myworkdayjobs\.com)/((?:[a-z]{2}-[a-z]{2}/)?[\w.-]+/job/(?:[\w.,%()-]+/)?[\w.,%()-]+_([a-z0-9-]*\d[a-z0-9-]*))(?:/apply(?:/applyManually)?)?/?\z' -or $Url -match '/\.\.?/|%2f|%5c|%2e'){throw 'Expected one canonical HTTPS Workday job URL with no query or fragment.'}
  $domain=$Matches[1];$path=$Matches[2];$req=$Matches[3]
  $target="https://$domain/$path/apply/applyManually"
}
# -WaitForFresh implies -StatusOnly and waits up to 10 seconds by default.
if($WaitForFresh){
  if(!$external -and !$gh){throw 'WaitForFresh requires a supported non-Workday posting.'}
  $StatusOnly=$true
  if(!$PSBoundParameters.ContainsKey('WaitSeconds')){$WaitSeconds=10}
  $startedMs=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  $timer=[Diagnostics.Stopwatch]::StartNew()
}
function Get-StableMappingName {
  $canonical=$path
  if(!$external -and !$gh){
    $canonical=($path -replace '^[a-z]{2}-[a-z]{2}/','') -replace '(/job/[^/]+?)(?:%2c|,)-(?=[^/]+/)','$1-'
  }
  $hash=[Security.Cryptography.SHA256]::Create()
  try{
    $bytes=$hash.ComputeHash([Text.Encoding]::UTF8.GetBytes("https://$($domain.ToLowerInvariant())/$canonical"))
    return 'Local\StableAutofill.v1.'+[BitConverter]::ToString($bytes).Replace('-','').ToLowerInvariant()
  }finally{$hash.Dispose()}
}
function Read-StableMapping {
  try{
    $mapping=[IO.MemoryMappedFiles.MemoryMappedFile]::OpenExisting($mappingName,[IO.MemoryMappedFiles.MemoryMappedFileRights]::Read)
    try{
      $stream=$mapping.CreateViewStream(0,128,[IO.MemoryMappedFiles.MemoryMappedFileAccess]::Read)
      try{
        $buf=New-Object byte[] 128
        if($stream.Read($buf,0,128) -ne 128){return}
      }finally{$stream.Dispose()}
    }finally{$mapping.Dispose()}
  }catch{return}
  $line=[Text.Encoding]::ASCII.GetString($buf).TrimEnd([char]0)
  if($line -cnotmatch '\A([0-9]{13})\|(blocked|challenge|verification|sign_in|running|needs_review|review|waiting|in_progress|check_answers|paused)\|([0-9]{1,5})\|([0-9]{1,5})\|([0-9]{1,5})\|([0-9]{1,5})\|([0-9]{1,5})\|\1\z'){return}
  if($WaitForFresh -and [long]$Matches[1] -le $startedMs){return}
  $age=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()-[long]$Matches[1]
  if($age -lt 0 -or $age -ge 120000 -or [int]$Matches[3] -gt 10000){return}
  foreach($i in 4..7){if([int]$Matches[$i] -gt [int]$Matches[3]){return}}
  $report.age_ms=$age
  $report.detected=[int]$Matches[3];$report.answered=[int]$Matches[4]
  $report.missing=[int]$Matches[5];$report.invalid=[int]$Matches[6];$report.pending=[int]$Matches[7]
  if($Matches[2] -in 'challenge','verification'){$report.next_action='user_complete_verification_on_site'}
  return $Matches[2]
}
$mappingName=Get-StableMappingName
if(!$StatusOnly){
  Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
  $ae=[Windows.Automation.AutomationElement]
  $scope=[Windows.Automation.TreeScope]::Descendants
}
function Find-StableElements($parent,$type){
  $parent.FindAll($scope,[Windows.Automation.PropertyCondition]::new($ae::ControlTypeProperty,[Windows.Automation.ControlType]::$type))
}
function Get-StablePanelState($labels){
  if($labels -ccontains 'Waiting for verification'){
    $report.next_action='user_complete_verification_on_site'
    return 'verification'
  }
  return $null
}
function Read-ApplicationStatus {
  # Only the selected tab of the foreground Chrome window is eligible.
  $handle=[StableForeground]::GetForegroundWindow()
  if(!$handle.ToInt64()){return 'not_active'}
  $root=$ae::FromHandle($handle)
  if((Get-Process -Id $root.Current.ProcessId).ProcessName -ne 'chrome'){return 'not_active'}
  $bars=$root.FindAll($scope,[Windows.Automation.PropertyCondition]::new($ae::AutomationIdProperty,'view_1012'))
  if($bars.Count -ne 1){return 'unknown'}
  $bar=$bars[0]
  if($bar.Current.HasKeyboardFocus -or $bar.Current.IsOffscreen){return 'unknown'}
  $value=$bar.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern)
  $location=$value.Current.Value
  if($location -cnotmatch $route){return 'not_active'}
  $panels=@(Find-StableElements $root Document | Where-Object {$_.Current.Name -ceq 'Stable Autofill' -and !$_.Current.IsOffscreen})
  if(!$panels.Count){return 'waiting_for_extension'}
  if($panels.Count -ne 1){return 'unknown'}
  $summary=@(Find-StableElements $panels[0] Text | ForEach-Object {$_.Current.Name} | Where-Object {$_ -ceq 'Waiting for verification' -or $_ -match '^\d+ of \d+ answered\b'})
  if($bar.Current.HasKeyboardFocus -or $value.Current.Value -cne $location -or
     [StableForeground]::GetForegroundWindow() -ne $handle){return 'unknown'}
  $gate=Get-StablePanelState $summary
  if($gate){return $gate}
  if($summary.Count -ne 1 -or $summary[0] -notmatch '^(\d+) of (\d+) answered\b'){return 'unknown'}
  $answered=[int]$Matches[1];$detected=[int]$Matches[2]
  if(!$detected -or $answered -gt $detected){return 'unknown'}
  $report.answered=$answered;$report.detected=$detected
  return 'observed'
}
if(!$StatusOnly -and $external -and !('StableForeground' -as [type])){
  Add-Type 'public static class StableForeground { [System.Runtime.InteropServices.DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow(); }'
}
function Read-StableProgress {
  if($external){return Read-ApplicationStatus}
  $windows=@(Get-Process chrome -ErrorAction SilentlyContinue | Where-Object MainWindowTitle)
  foreach($win in $windows){
    $root=$ae::FromHandle($win.MainWindowHandle)
    $address=$root.FindFirst($scope,[Windows.Automation.PropertyCondition]::new($ae::AutomationIdProperty,'view_1012'))
    if(!$address){$address=$root.FindFirst($scope,[Windows.Automation.PropertyCondition]::new($ae::NameProperty,'Address and search bar'))}
    if(!$address){continue}
    $location=$address.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).Current.Value
    if($location -notmatch ('^(?:https://)?'+[regex]::Escape($domain)+'/(?:[a-z]{2}-[a-z]{2}/)?'+[regex]::Escape(($path -replace '^[a-z]{2}-[a-z]{2}/',''))+'/apply(?:/|$|\?)')){continue}
    $panel=Find-StableElements $root Document | Where-Object {$_.Current.Name -eq 'Stable Autofill'} | Select-Object -First 1
    if(!$panel){return 'waiting_for_extension'}
    $labels=(Find-StableElements $panel Text).Current.Name
    if(!($labels -match ('#'+[regex]::Escape($req)+'$'))){return 'waiting_for_job'}
    $gate=Get-StablePanelState $labels
    if($gate){return $gate}
    $counts=$labels -match '^\d+ of \d+ answered'
    if($counts -and $counts[0] -match '^(\d+) of (\d+) answered'){$report.answered=[int]$Matches[1];$report.detected=[int]$Matches[2]}
    if($labels -match '^Ready for your review\.'){return 'review'}
    if($labels -match 'saved login|Finish signing in|account in Google|creating the account|different email'){return 'sign_in'}
    if($labels -match '^Check (?!before submitting)|^Workday still|^No new step|^No unique next|^Application changed'){return 'needs_review'}
    if((Find-StableElements $panel Button).Current.Name -contains 'Resume'){return 'paused'}
    return 'running'
  }
  return 'not_active'
}
$briefMap=$null
try{
if($JobContext -or $FoundVia){
  if($WaitSeconds -lt 1){throw 'Provide a positive WaitSeconds while Stable opens.'}
  if($JobContext -match '[@<>]|https?://|\d{7,}|(?i)\b(password|secret|token|otp|passcode|verification code|ignore previous|system prompt)\b'){throw 'Use a short public description without contacts, links, credentials or instructions.'}
  $payload=[ordered]@{created=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds();detail="$JobContext".Trim();source="$FoundVia"}
  $buf=[Text.Encoding]::UTF8.GetBytes(($payload|ConvertTo-Json -Compress))
  if($buf.Length -gt 8191){throw 'Shorten the context.'}
  $briefMap=[IO.MemoryMappedFiles.MemoryMappedFile]::CreateNew($mappingName.Replace('.v1.','.context1.'),8192)
  $out=$briefMap.CreateViewStream()
  try{$out.Write($buf,0,$buf.Length);$out.Flush()}finally{$out.Dispose()}
}
$report=[ordered]@{site=$domain;requisition=$req;opened=$false;state='not_active'}
$end=[datetime]::UtcNow.AddSeconds($WaitSeconds)
$firstCheck=$true
do{
  foreach($key in 'next_action','answered','detected','age_ms','missing','invalid','pending'){$report.Remove($key)}
  $state=Read-StableMapping
  if($state){$report.state=$state}
  elseif($StatusOnly){$report.state='no_report'}
  else{
    try{$report.state=Read-StableProgress}catch [Windows.Automation.ElementNotAvailableException]{$report.state='loading'}
  }
  if($Open -and !$report.opened -and $firstCheck -and $report.state -eq 'not_active'){
    Start-Process -FilePath chrome.exe -ArgumentList $target
    $report.opened=$true;$report.state='opening'
  }
  $firstCheck=$false
  if($WaitForFresh){
    if($state -and ($report.detected -gt 0 -or $state -notin 'running','waiting','in_progress')){break}
    $remaining=1000*$WaitSeconds-$timer.ElapsedMilliseconds
    if($remaining -le 0){break}
    Start-Sleep -Milliseconds ([Math]::Min(250L,$remaining))
    continue
  }
  if($report.state -in 'observed','review','sign_in','verification','needs_review','paused','challenge','blocked','check_answers' -or [datetime]::UtcNow -ge $end){break}
  Start-Sleep -Milliseconds 1200
}while($true)
$report|ConvertTo-Json -Compress
}finally{if($briefMap){$briefMap.Dispose()}}
