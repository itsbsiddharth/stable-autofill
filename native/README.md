# Optional Windows draft writer

Run `register.ps1` from PowerShell after installing the unpacked Chrome extension with ID `napmehfafbmbdpeegmificagapblceal`. A regular Python installation and the Codex CLI must be visible on PATH. Use an existing ChatGPT login in the Codex CLI. Registration generates the launcher and host manifest in this directory and creates one per-user Chrome registry entry. Run `uninstall.ps1` from the same directory to remove them.

Choose a model in **Application** or **Answers**. The picker reads visible models supporting low reasoning effort from the local Codex CLI model cache. **Codex default** lets the CLI choose its default and works even without a cache. The helper validates named models again on each request. If a model disappears, choose another model or the default. **Auto** includes the chosen assistant during autofill. Clear it to call the model manually or choose **AI off** for saved facts. These preferences persist across forms. Changing the selection leaves existing answers in place.

Only use automatic drafting for text you want sent to ChatGPT. The host sends the provided draft prompt to Codex over stdin for one ephemeral run in a temporary workspace, filters the environment and requires a ChatGPT login. CLI diagnostics remain local to its subprocess and the host discards them. The host never opens a listener or stores prompts. There is no API-key fallback.

Antigravity installation is reported when discoverable on PATH. Google headless mode inherits tool authorization settings, so this host leaves automatic Antigravity drafting disabled. To use your Google subscription, use the extension's manual prompt workflow with the normal Gemini website.

See [Chrome native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging), [Codex CLI](https://developers.openai.com/codex/cli/reference) and [Antigravity headless mode](https://antigravity.google/docs/cli/headless/).

## Reviewed career passages

The private build can use the local career operation with the matching profile, selected context and agent progress enabled. The helper reads only the fixed sibling job workspace and matches individual lines by a reviewed digest in the private seed. It accepts no filename or search query. Changed passages drop out until reviewed. The panel merges these examples in memory, preserving saved examples. As with other examples, a selected passage can enter a writing request. The public build has no index.

## Personal examples

A standard install leaves the local career file integration off. It requires a separate private installation with an approved index and a machine-local opt-in file. Neither ships with this repository.
