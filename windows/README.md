# Windows preview

The C# host runs the same `web/` editor as the Mac app. WPF hosts WebView2 and Windows MIDI handles THR30II SysEx. The Windows build still needs testing on a Windows PC with an amp.

## Running the preview

Use Windows 10 build 19041 or later on x64, with the Microsoft Edge WebView2 Runtime installed. Extract the entire archive and launch `ThrRemote.exe`. Keep the DLLs and the `web` directory next to the executable.

The editor also works offline. Connect one THR30II over USB and close other MIDI editors before testing. Start by checking that the current tone and output levels match the amp. Try the physical controls and a small edit before using USER MEMORY. The editor saves a backup of the selected slot before overwriting it.

The library, favorites and memory backups live under `%LOCALAPPDATA%\THR'd Party Remote`. Shortcuts include Ctrl+O, Ctrl+S, Ctrl+Z and Ctrl+Shift+Z.

## Build from the repository root

Install the .NET 10 SDK. The self-contained build includes the .NET desktop runtime.

```sh
dotnet run --project windows/Tests
dotnet publish windows/App -c Release -r win-x64 --self-contained -p:DebugType=None -o build/win-x64
```

The console tests use a simulated MIDI port and temporary files. For the WebView2 adapter tests, install the Playwright dependencies with `npm ci` and `npx playwright install chromium`, create `build/` if needed, then set `THR_TEST_WINDOWS=1` and run `node test/ui.cjs` and `node test/designer.cjs`. Set `THR_TEST_LOCALE` to `ko-KR` or `en-US`. The browser tests simulate the native message channel.
