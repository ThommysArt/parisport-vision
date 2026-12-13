# Native app testing

Use the connected physical Google Pixel 6 as the default Android test device for this project. Select it by model and target its device ID explicitly, especially when multiple devices are connected. Prefer an in-place ARM64 update that preserves app data. Use an emulator if the Pixel 6 is unavailable and report which target was tested.

Build Android with JDK 17. For a standalone install, use the release variant with `-PreactNativeArchitectures=arm64-v8a` so the app runs without Metro.
