# Agent status checks

Run from the project root with an independently verified posting. These examples use fictional identifiers.

~~~powershell
& ./tools/workday-agent.ps1 -Url https://example.wd1.myworkdayjobs.com/Careers/job/Engineer_R123 -Open -WaitSeconds 30
& ./tools/workday-agent.ps1 -Url https://jobs.ashbyhq.com/example/11111111-1111-1111-1111-111111111111 -WaitSeconds 15
& ./tools/workday-agent.ps1 -Url https://jobs.eu.lever.co/example/11111111-1111-1111-1111-111111111111/apply
~~~

Workday retains its existing Chrome window check. Only Workday accepts -Open, which can launch the manual application if no matching application is active. Omit it to inspect only.

For Ashby and Lever, bring Chrome to the foreground with the application selected and Stable Autofill visible. Use a wait interval to allow time to switch windows. The helper never opens, clicks, fills or submits on these hosts. Supply the HTTPS posting or application URL with a lowercase UUID. The selected tab must be on /application for jobs.ashbyhq.com or /apply for jobs.lever.co and jobs.eu.lever.co. Queries, fragments and extra segments are unsupported. Chrome may hide the scheme in its address bar.

Read the JSON state. observed reports answered and detected from one visible panel summary. The requisition is the requested URL identifier. Panel counts cannot independently establish job identity, readiness or submission. Verify the page before acting. not_active means no matching foreground application, waiting_for_extension means no visible panel, and unknown or loading means the check was inconclusive. Invalid input throws before browser access.
