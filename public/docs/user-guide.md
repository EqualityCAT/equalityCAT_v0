# SignBridge Cambodia — Quick User Guide

## What this prototype does
SignBridge is an offline-first interface prototype for phrase-level communication support. It demonstrates a camera preview, a simulated recognition result, a draft phrase response library, and local help resources.

## ASL proof of concept (on the Sign to Khmer page)
This recognises one **American Sign Language** sign at a time. It is not Cambodian Sign Language.
1. Choose **Upload video** and pick a short clip of one sign, or choose **Use camera**, start it and press **Record sign**.
2. For a video, press **Recognise sign**. For the camera, sign after the countdown and press **Done signing** (it stops by itself after 4 seconds).
3. Read the five best guesses. Press **Speak** to hear one with your device's voice.

The model always guesses, and it is often wrong. The percentages are not a reliable confidence. Your video stays on this device.

## Sign to Khmer
1. Open **Sign to Khmer**.
2. Allow camera access when your browser asks.
3. Position your hands and upper body inside the camera frame.
4. Use **Capture frame** to save a local preview.
5. Use **Preview a sample result** to see the demo interface output.

**Important:** The sample result is simulated. A trained and community-validated Cambodian Sign Language model has not been connected. The sample shows no percentage because it does not come from a model.

## Khmer to Sign
1. Open **Khmer to Sign**.
2. Search for or select a supported phrase. Press `/` to focus the search field.
3. Review the Khmer text, English meaning, and draft-review label.
4. The demonstration currently shows a placeholder for the approved signer video. When a consented, community-reviewed KSL video is added to the phrase data, the local video player appears instead.
5. Use **Copy Khmer text** if you need to paste the phrase into another app.

## Phrasebook
Search, filter by category, and mark favorites. Favorites are stored in this browser only. The phrase content is draft material and still needs review by fluent Cambodian Deaf signers.

## Settings
- **Larger text** and **Higher contrast** are saved on this device and applied on the next visit.
- **Phrase media package** shows how many phrases have a bundled sign video or Khmer audio file. The current prototype has no approved media files bundled.
- **Local cache** reports app-shell cache groups. It does not prove that the model or every media asset is available offline.

## Offline use
The app shell and local help docs can be cached by the service worker after the first successful online load. Full offline use is not yet available because approved audio and sign videos are not bundled, and the ASL proof of concept must be opened and used online before it can work offline. For first-launch offline use, package all required resources with an Android application or pre-cache them before disconnecting.

## Privacy
The prototype does not upload camera frames. Captured previews remain in the browser session and are not sent to a server. Do not record or distribute signers' videos without informed consent and explicit permission for the intended use.
