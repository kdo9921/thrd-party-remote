# THR'd Party Remote

English · [한국어](README.ko.md)

An unofficial macOS editor for Yamaha THR-II amps.

I wanted an easier way to pick presets in THR Remote. Along the way, I tweaked a few other things too.

The app follows your macOS language preferences. It opens in Korean when macOS selects Korean for the app and in English otherwise.

## Features

- Visual controls for amps, cabinets and effects
- Yamaha presets from your installed copy of THR Remote, plus artist and [community presets](https://docs.google.com/spreadsheets/d/1iCpzMCJel5KrscVNGrGS9esj6IM7rgZo2pEAmYHrj48/edit?gid=0#gid=0)
- Personal presets and favorites
- A/B tone comparison

## Output levels

**GUITAR** controls the overall guitar volume. **AUDIO** controls playback over USB, AUX and Bluetooth. With the amp connected, drag either knob in the upper right up or down, or select it and use the arrow keys. Both levels stay the same when you switch presets or apply an AI tone.

## AI Tone Designer

**Auto** uses the first model available to your account. You can pick another model at the top of AI Tone Designer. The app remembers your choice for each account until you sign out or quit the app.

Click ✨ next to A/B and select **Continue with ChatGPT**. Describe a section of a song or the sound you want. Mention your guitar and pickup to help tailor the tone. You can refine it with a follow-up like “Roll off a little treble.”

Click **Apply** to change the current tone. Use **Undo** (⌘Z) to go back.

This optional feature requires [access to your ChatGPT plan](https://developers.openai.com/siwc/token-sharing-open-source). Generating a tone sends your input and tone settings to OpenAI. The app stores your sign-in credentials in the macOS Keychain.

## Compatibility

- macOS
- Tested with the Yamaha THR30II Wireless
- Other THR-II models are expected to work. They’ll be added to the list once tested.

## Development

Built with the help of OpenAI Codex.

## Disclaimer

This is an independent, unofficial project with no affiliation with Yamaha Corporation. All trademarks and product names belong to their respective owners.
