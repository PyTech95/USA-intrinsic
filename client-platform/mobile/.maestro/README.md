# End-to-end flows for the phone app (Maestro)

These flows drive a real build of the app on a simulator or a phone, against the demo server
(sample data only). They cover the five journeys asked for in the build brief: sign-in, a new
request with a photo, chat, an approval, and a suspicious-email report.

Run them after installing a `preview` or `development` build of the demo app:

```
maestro test -e DEMO_CODE=<the demo code of your server> .maestro/
```

- `DEMO_CODE` is the value of `DEMO_FIXED_CODE` on the demo server. It is never written into this repository.
- Accounts used: `r.gomez@sampleclient.example` (employee) and `sarah.patel@sampleclient.example` (manager).
- Each flow starts from a clean install state (`clearState`), so the flows can run in any order.
- `02-new-request-with-photo.yaml` picks the first picture in the phone's photo picker. The picker is
  drawn by the phone, not by the app, so the tap position may need a small change on your device.

These flows were written against the screen ids in the code. They have not been run in the
environment where the code was written, because no phone simulator was available there. Run them
once on the first build and correct anything the device shows differently.
