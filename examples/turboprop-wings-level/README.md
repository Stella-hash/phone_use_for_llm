# Level the wings in Turboprop Flight Simulator

An operator flying the C-400 can hand off one maneuver. The example reads the bank angle from the green flight display, nudges the on-screen stick sideways, releases it and looks again. It hands control back after two consecutive screenshots within 3° of level. The operator owns the rest of the flight.

## Try it

Set up the [iPhone USB preview](../../ios/README.md), start its managed host and install the repository's Node dependencies with `pnpm install --frozen-lockfile`. Open Turboprop Flight Simulator on the connected phone. In the Landing tutorial, continue past the briefing, set the requested throttle and wait for the alignment instruction. Use landscape, the expanded green HUD at top left, tilt off and the joystick at bottom right. The calibrated screenshot is 1000 × 461 pixels.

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

A correction moves the neutral stick 25 pixels opposite the bank. Its duration is 50 ms per degree, bounded to 170–1250 ms. The touch program starts at the center, moves sideways at 75 ms and releases 20 ms after the selected duration. Each further decision uses an ordinary screenshot taken after release. Reading two in-band frames takes about a second between captures on the trial phone.

The runner admits up to three corrections and checks a ten-second budget before starting work. An in-flight USB call can finish later. It hands back on unreadable instruments, a missing neutral stick, a recognized training prompt, an out-of-range bank (over 35°) or an uncertain input. Its JSON distinguishes local input receipts from observed angles. The CLI exits with 2 on an incomplete maneuver or unavailable reading. The caller should inspect the current screen before choosing another maneuver. A capture token binds coordinates to a screenshot and the configured device. Animations, other apps or a human can change what is on screen before dispatch.

## Paired flights

Codex-E tested this candidate on 2026-11-23 with Turboprop Flight Simulator 1.34.3, the C-400, rear camera 7/7 and one USB iPhone. The client targets the iOS MCP interface in `phone_use_for_llm` at `aec10c1`. Live input used the configured companion checkout's managed USB host. A separate calibration flight went from +15.5° to −0.5° after a 775 ms pulse, which set the fixed comparator.

For each pair we restarted the Landing mission, dismissed the briefing, set the requested throttle and waited for the alignment instruction. From a level start, we applied the same 25-pixel side input for 475, 900 or 1400 ms, released, took two screenshots and invoked the selected method. Each condition was flown once per method. An earlier probe during the slow-motion briefing was excluded from calibration and comparison.

Angles below come from the HUD. Negative means left wing low. The clock starts when the first decision screenshot returns. The last angle is the last sample within seven seconds, taken 6.0–7.0 s into the window. Confirmation requires two consecutive samples within ±3° and subsequent samples staying in that band through the window. A dash denotes no such confirmation.

| Starting input | Start, level / fixed | Last angle, level | Last angle, fixed | Confirmed, level | Confirmed, fixed |
| --- | ---: | ---: | ---: | ---: | ---: |
| Left 475 ms | −9.5° / −9.5° | −2° | +3.5° | 3.3 s | — |
| Right 475 ms | +8° / +8° | −0.5° | −8.5° | 3.2 s | — |
| Left 900 ms | −19° / −19° | −0.5° | −6° | 6.0 s | — |
| Right 900 ms | +15° / +15.5° | −0.5° | 0° | 3.7 s | 3.7 s |
| Left 1400 ms | −30° / −30° | −1.5° | −17° | 6.7 s | — |
| Right 1400 ms | +24.5° / +24.5° | −1.5° | +8° | 4.2 s | — |

The error-scaled pulses reached the band in all six starts. The fixed pulse reached it in the right 900 ms case. It crossed level by more than 3° at both shallow starts and left residual bank at both large starts. From −30°, the first scaled pulse took the aircraft to −9.5°. The next pulse used that new reading and reached −1.5°. In a separate live run through the CLI, the successive readings were +30°, +4°, +0.5° and 0°. Each reading is a sampled estimate. The aircraft can roll between captures, and different control settings, speeds or HUD layouts need their own trials.

## Check the example locally

```sh
node --test examples/turboprop-wings-level/*.test.mjs
```

These tests use generated HUD marks and simulated MCP replies. The example uses the existing MCP client and PNG decoder. All image processing runs locally.
