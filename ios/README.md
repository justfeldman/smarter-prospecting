# NextCall

A voice-operated calling queue for iPhone. It announces the next prospect, waits for "Call", asks
how it went, saves your answer and announces the next one. The list and history stay on the iPhone.

It is a separate product from Smarter Prospecting: it shares no code or data with it, and works with
any list you import.

## Install it

You need a Mac with Xcode 16 or later, and an iPhone on iOS 17 or later.

1. Open `NextCall.xcodeproj` in Xcode.
2. Select the NextCall target, then **Signing & Capabilities**, and choose your Team. If Xcode
   says the bundle identifier is taken, change it to something of your own.
3. Connect the iPhone, choose it at the top of the window and press **Run**. The phone will ask you
   to turn on Developer Mode the first time.

With a free Apple ID the app stops opening after 7 days until you press Run again.

## Use it

1. **List**: import an `.xlsx` or `.csv` file with a Company and a Phone column. Contact, Title,
   Email, Type, Location and Notes are used when present.
2. **List**: add the prospects to iPhone contacts, in the group "AI Product BD".
3. **Call**: press Start calling. Try it first with the practice companies, which are never dialled.

| When | Say |
|---|---|
| A prospect is announced | Call, Skip, Go back, Repeat, Tell me about them, How many left, Add a note…, Do not call, Pause, Stop |
| The call is over | What happened, in one sentence: "Interested. Send an email tomorrow. Follow up next Friday." |
| It saved the wrong thing | Undo that |

"Next Friday" means the Friday of next week; "Friday" means the coming one. The app reads the date
back. "Next call" repeats who is up: only "Call" dials.

People who do not answer return the next day, up to four times. "Do not call" and "wrong number"
block that phone number for good.

## Limits set by iOS

- iOS asks you to tap **Call** each time an app places a call.
- The app cannot listen during a call, or while another app is open.
- iOS normally returns to the app after a call. If it does not, open the app again; it asks about
  the unfinished call.

A shortcut may avoid the tap. In the Shortcuts app, add **Get Next Phone Number**, then **Call**
with that number. Afterwards say "Hey Siri, log my NextCall".

## Work on it

`CallQueueCore` holds the rules and runs its tests on Mac or Linux:

```bash
swift test --package-path ios/CallQueueCore
```
