# iOS host trust boundary

The iOS preview requires exactly one physical iPhone attached by USB during setup
and operation, controlled from a trusted Mac and trusted local MCP client.
Multi-device selection is not supported. It is a separate implementation from the
Android service. Android bearer tokens, app/domain scopes, owner signing keys
and per-input approvals are not implemented by the native iOS host.

The managed launcher binds screenshots, AX and input to one exact physical USB
UDID, enables USB touch and keyboard, and disables Bluetooth lifecycle. There is
no independent AV capture selector or inferred capture-to-input mapping. It exposes
seven MCP tools; removed legacy input names are rejected before device access in
all native modes. It does not pair a new device, choose another phone on failure, silently fall back to
another input transport, or replay uncertain input.

MCP device selection uses `configured-usb-phone` or an omitted selector. The raw
UDID remains internal host/configuration data and belongs only in private local
files and discovery output. The alias limits selection metadata; it does not
redact screenshot pixels or OCR content, including identifiers visible on screen.

The native HTTP listener is an internal loopback service on 127.0.0.1:7390 for
MCP and the local read-only viewer. HTTP request admission checks loopback Host,
browser origin/fetch metadata and input content type before device wake or
routing. Those checks restrict web-origin requests; they are not authentication
against another process or user on the Mac. Do not proxy, tunnel or expose the
listener to other machines. A process with access to the local host/client can
exercise the configured phone authority.

One-use screenshot references bind a coordinate input attempt to the physical
USB attachment and screenshot dimensions, which the host rechecks before input.
They do not lock UI content, certify hittability or authorize a new USB attachment.
Action observations do not issue another touch token; take a new ordinary
screenshot before another coordinate decision. Application completion and
phone-side delivery remain separate from host send receipts. There is no app allowlist, task ownership lease or
background multi-client handoff; keep one operator in control and observe after
any uncertain input.

Raw AX snapshots can include hidden UI text. The private host archive retains up
to 256 captures and 64 MiB; the journal retains bounded receipts and an explicit
checkpoint. Keep `.runtime/` and `.local/` private. Do not publish raw captures,
phone identifiers, configuration, logs, clipboard content or credentials in issues.
The MCP client receives returned text/images and may send them to its model
provider. No extra model API is invoked by these core tools.

The repository distributes source, patches, synthetic fixtures and a
[numeric flight simulator trace](../examples/turboprop-wings-level/paired-traces.json)
containing relative timings, angles, stick movements and host receipt status.
Building and running requires trusting the pinned native dependency and separately
installed Python dependencies. See [the license boundary](THIRD_PARTY_NOTICES.md).

Use the repository's [private security reporting route](../SECURITY.md). Include
the exact commit and a minimal synthetic reproduction, without real device data.
