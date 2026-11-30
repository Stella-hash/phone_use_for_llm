# Level the wings in Turboprop Flight Simulator

An operator flying the C-400 can hand off one maneuver. The example reads the bank angle from the green flight display, nudges the on-screen stick sideways, releases it and looks again. It hands control back after two consecutive screenshots within 3° of level. The second capture starts at least 500 ms after the first result returns. The operator owns the rest of the flight.

## Try it

Set up the [iPhone USB preview](../../ios/README.md), start its managed host and install the repository's Node dependencies with `pnpm install --frozen-lockfile`. Open Turboprop Flight Simulator on a dedicated, resettable iPhone under your sole control. In the English-language Landing tutorial, continue past the briefing, set the requested throttle and wait for **ALIGN WITH THE RUNWAY**. Use landscape, the expanded green HUD at top left, tilt off and the joystick at bottom right. The calibrated screenshot is 1000 × 461 pixels.

From the repository root, read the current angle without moving the stick.

```sh
node examples/turboprop-wings-level/run.mjs read
```

Bank the aircraft, release the stick and invoke one correction.

```sh
node examples/turboprop-wings-level/run.mjs level
```

Use `fixed` in a separate flight for a single 775 ms counter-pulse. An operator with an existing MCP client can call `runLevel('level', gamePorts(client))` after reading `session_context`. The CLI accepts `--launcher /path/to/ios/phone.mjs` when the configured host belongs to another checkout.

## What the example measures

The HUD's inner triangle and outer zero-bank marker share a center. Their **relative angle** measures bank even when a camera changes which marker rotates. Positive means the right wing is low. The reader checks both vertical instrument tapes and requires a distinct match for each marker. Three archived rear-view frames read −7.5°, +26° and −34.5°. The visible wingtip slopes in those frames were approximately −9°, +26° and −35°. These comparisons use rendered pixels. The instrument readings are rounded to half-degree steps.

A correction moves the neutral stick 25 pixels opposite the bank. Its duration is 50 ms per degree, rounded to the nearest millisecond and bounded to 170–1250 ms. The touch starts at (880, 370), moves sideways at 75 ms, holds the same point until the selected duration and releases 20 ms later. Each further decision uses an ordinary screenshot taken after release.

Both active modes check the current image before each correction and confirmation. The screenshot OCR must locate the alignment title and its checkpoint instruction in the rendered tutorial panel. The image must also have the panel's beveled edges and lettering, readable flight instruments and the neutral stick. English and Chinese host captions use the same OCR records. A missing reading, different stage or recognized training prompt ends the maneuver. The read-only command can still return a bank angle outside the alignment stage.

The runner allows up to three corrections and checks a ten-second budget before starting work. A USB call already in flight can finish later. A capture taking more than 2.5 seconds, bank beyond ±35°, or an uncertain input ends the maneuver. The JSON reports sampled angles and host receipts separately. The CLI exits with 2 on an incomplete maneuver or unavailable reading.

Only the operator can verify which app is in the foreground. The iOS host has no app allowlist. A one-use frame token binds coordinates to one USB attachment and image size. Matching pixels and OCR cannot authenticate the app, and the screen can change before touch dispatch. Keep the game in front, avoid concurrent input and inspect the screen after handback. See the [iOS host trust boundary](../../ios/SECURITY.md).

## Paired flights

On 2026-11-23 Codex-E flew Turboprop Flight Simulator 1.34.3 with the C-400, rear camera 7/7 and one USB iPhone. Commit `758d65ad8fbdc1881e09eb4230e9744f1a67b710` records that version of the example. Those flights predate the positive scene check and the 500 ms confirmation gap. A separate calibration flight went from +15.5° to −0.5° after a 775 ms pulse, which set the fixed comparator.

The companion MCP client and managed USB host reported the same arm64 Mach-O build UUID, `C916333C-82D8-35B4-AAA7-35F226A72522`, during trial setup. The retained executable has that UUID. Its build record names native upstream `YueChen-C/iPhone-use@577d5f2d0ec5831ed6e3e5d9c3ae482ee1dc4f5c` and [launcher recipe](../../ios/phone.mjs) SHA-256 `03483459752cc5922ccc9ebf208e6d251b1a49693974b5013c75f8e6337fbc3f`. Applying the 45 patches from public base `aec10c1f0f7f96ba75416117632d8e3cb5e3b08a` reproduces the retained native Git source tree `a8b477069b4a616ea6289afa204f62128900e409`. Build identity was recorded at setup. The individual flight receipts carry no binary attestation.

For each pair we restarted the Landing mission, dismissed the briefing, set the requested throttle and waited for the alignment instruction. From a level start, we applied the same 25-pixel side input for 475, 900 or 1400 ms, released, took two screenshots and invoked the selected method. Each condition was flown once per method. An earlier probe during the slow-motion briefing was excluded from calibration and comparison.

Angles below come from the HUD. Negative means left wing low. Time zero is the recorder's completion timestamp for the first decision screenshot, after the USB reply and local image write. The last angle is the last sample within seven seconds. Across the 12 flights, this sample returned at 5979–6950 ms (6.0–7.0 s rounded to tenths). The next sample was at most 1.1 s later, beyond the cutoff. Historical confirmation requires two consecutive samples within ±3° and all later samples through the window staying in that band. A dash denotes no such confirmation. The traces record sampled angles and cannot establish continuous bank between observations.

| Starting input | Start, level / fixed | Last angle, level | Last angle, fixed | Confirmed, level | Confirmed, fixed |
| --- | ---: | ---: | ---: | ---: | ---: |
| Left 475 ms | −9.5° / −9.5° | −2° | +3.5° | 3.3 s | — |
| Right 475 ms | +8° / +8° | −0.5° | −8.5° | 3.2 s | — |
| Left 900 ms | −19° / −19° | −0.5° | −6° | 6.0 s | — |
| Right 900 ms | +15° / +15.5° | −0.5° | 0° | 3.7 s | 3.7 s |
| Left 1400 ms | −30° / −30° | −1.5° | −17° | 6.7 s | — |
| Right 1400 ms | +24.5° / +24.5° | −1.5° | +8° | 4.2 s | — |

The error-scaled pulses reached the band in all six starts. The fixed pulse reached it in the right 900 ms case. It crossed level by more than 3° at both shallow starts and left residual bank at both large starts. From −30°, the first scaled pulse took the aircraft to −9.5°. The next pulse used that new reading and reached −1.5°. In a separate live run through the CLI, the successive readings were +30°, +4°, +0.5° and 0°. Each reading is a sampled estimate. The aircraft can roll between captures, and different control settings, speeds or HUD layouts need their own trials.

On 2026-11-30 Codex-E replayed the archived images using the native OCR reader, both host caption languages, simulated input receipts and a clock that enforced the new gap. Of 127 decision and follow-up images, 101 met the new scene checks. In 26 the reader could not confirm the stage. Four of the six adaptive sequences completed in replay. Both 1400 ms starts handed back on unreadable stage text. This replay exercised the revised client offline. The table reports the original live flights.

## Check the example locally

```sh
node --test examples/turboprop-wings-level/*.test.mjs
node examples/turboprop-wings-level/check-traces.mjs
```

The tests use generated HUD marks and simulated MCP replies. The checker validates all 12 flights in the [numeric trace](paired-traces.json) and recomputes the table above. Each sample records capture start, recorder completion and bank. Each correction records displacement, duration, request time and host receipt. All times are relative to that flight's first decision frame. Original images, OCR, frame tokens, device identifiers and wall-clock times stay private.
