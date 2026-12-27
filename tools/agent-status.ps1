# & ./tools/agent-status.ps1 -Url $postingUrls
# One JSON array in input order. Index starts at zero. No URLs or applicant data.
# -Summary groups zero-based indexes by state and flags fields needing attention.
[CmdletBinding()]
param([Parameter(Mandatory)][ValidateCount(1,100)][string[]]$Url,[switch]$Summary)
$ErrorActionPreference='Stop'
$reader=Join-Path $PSScriptRoot 'workday-agent.ps1'
if(!(Test-Path -LiteralPath $reader -PathType Leaf)){throw 'Status reader unavailable.'}
$cache=[Collections.Generic.Dictionary[string,object]]::new([StringComparer]::Ordinal)
$rows=@(for($index=0;$index -lt $Url.Count;$index++){
  $posting=$Url[$index]
  if(!$cache.ContainsKey($posting)){
    try{
      $cache[$posting]=& $reader -Url $posting -StatusOnly | ConvertFrom-Json
    }catch{
      # Never include exception text or the rejected input in the response.
      $cache[$posting]=@{state='unavailable'}
    }
  }
  $status=$cache[$posting]
  $row=[ordered]@{index=$index;state=$status.state}
  if($status.state -in 'challenge','verification'){$row.next_action='user_complete_verification_on_site'}
  foreach($key in 'detected','answered','missing','invalid','pending','age_ms'){
    if($null -ne $status.$key){$row[$key]=$status.$key}
  }
  $row
})
if($Summary){
  $states=[ordered]@{}
  $flags=[ordered]@{missing=@();invalid=@();pending=@()}
  foreach($row in $rows){
    if(!$states.Contains($row.state)){$states[$row.state]=@()}
    $states[$row.state]+=$row.index
    foreach($key in 'missing','invalid','pending'){
      if($row[$key] -gt 0){$flags[$key]+=$row.index}
    }
  }
  ConvertTo-Json -InputObject ([ordered]@{states=$states;flags=$flags}) -Depth 4 -Compress
}else{
  ConvertTo-Json -InputObject $rows -Compress
}
