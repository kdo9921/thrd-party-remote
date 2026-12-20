# THR'd Party Remote

English · [한국어](README.ko.md)

An unofficial editor for Yamaha THR-II amps on macOS and [Windows (preview)](windows/README.md).

I wanted an easier way to pick presets in THR Remote. Along the way, I tweaked a few other things too.

![Modern Lead amp controls with the High Gain 800 preset](docs/screenshots/amp-en.jpg)

The app follows your system language and opens in Korean or English.

## Features

- Visual controls for amps, cabinets and effects
- Yamaha presets from your installed copy of THR Remote, plus artist and [community presets](https://docs.google.com/spreadsheets/d/1iCpzMCJel5KrscVNGrGS9esj6IM7rgZo2pEAmYHrj48/edit?gid=0#gid=0)
- Personal presets and favorites
- A/B tone comparison

| Cabinet | Tape Echo |
| :---: | :---: |
| ![Classic Lead head with a British 4×12 cabinet](docs/screenshots/cabinet-en.jpg) | ![Tape Echo pedal with five knobs and a footswitch](docs/screenshots/echo-en.jpg) |

<details>
<summary>Browse presets and amp models</summary>

| Preset library | Amp models |
| :---: | :---: |
| ![Lead presets grouped by Classic, Boutique and Modern](docs/screenshots/presets-en.png) | ![Amp picker with Modern Lead selected](docs/screenshots/models-en.png) |

</details>

## Output levels

**GUITAR** controls the overall guitar volume. **AUDIO** controls playback over USB, AUX and Bluetooth. With the amp connected, drag either knob in the upper right up or down, or select it and use the arrow keys. Both levels stay the same when you switch presets or apply an AI tone.

## AI Tone Designer

**Auto** uses the first model available to your account. You can pick another model at the top of AI Tone Designer. The app remembers your choice for each account until you sign out or quit the app.

Click ✨ next to A/B and select **Continue with ChatGPT**. Describe a section of a song or the sound you want. Mention your guitar and pickup to help tailor the tone. You can refine it with a follow-up like “Roll off a little treble.”

Click **Apply** to change the current tone. Use **Undo** (⌘Z on Mac, Ctrl+Z on Windows) to go back.

![Requesting a warm clean tone with tape echo for a neck single-coil pickup](docs/screenshots/designer-en.png)

This optional feature requires [access to your ChatGPT plan](https://developers.openai.com/siwc/token-sharing-open-source). Generating a tone sends your input and tone settings to OpenAI. The app stores your sign-in credentials in the macOS Keychain or encrypted with Windows DPAPI.

## Compatibility

- macOS, tested with the Yamaha THR30II Wireless
- Windows x64 preview, hardware testing pending
- Other THR-II models are expected to work. They’ll be added to the list once tested.

## Development

Built with the help of OpenAI Codex.

## Disclaimer

This is an independent, unofficial project with no affiliation with Yamaha Corporation. All trademarks and product names belong to their respective owners.
