# Did you make the ferry?

Open [the offline demo](index.html). Choose a sample trip, tap
`I’m on my way` and advance to 5:25. Try missing the boat. Repeat
without location or with feedback off. The controls below the alert
simulate conditions outside the app.

![The three actions on a leave reminder](example.png)

This is a research proposal for WhenBoat phones. [Version 1](../../../privacy/telemetry.md)
sends nothing. The demo uses fixed examples, page memory and simulated
notifications. It adds no permission, endpoint, tracker or persistent store.

## Start from a leave reminder

| Action | Result | Eligible for a question? |
| --- | --- | --- |
| I’m on my way | Open the app and start the existing trip if still valid | Only after a successful start |
| Remind me for the next one | Recheck the next reachable sailing on this route and show the proposed alert time | No |
| Clear alert | Dismiss this alert only | No |
| Ignore or open the notification body | Keep normal behavior | No |

Use an iOS notification category with a foreground trip action and
Android notification actions opening the trip directly. The same
actions must be reachable after opening the alert. Use native dismissal
when space is tight. Never request location from an action. Recheck
the dated sailing and terminal after unlock. Ignore duplicate taps.
If no next alert is possible, show the timetable. Confirm only after
the OS accepts the request.

## One sampled local notification

1. Default off. Offer a separate Trip feedback switch in Settings →
   Privacy with sample questions, frequency, withdrawal and data use.
   Neither a reminder nor a trip start grants research consent.
2. For a consenting rider with notifications enabled, draw once per
   eligible trip on-device. Try one in ten with a rolling 28-day pause
   after scheduling, including ignored prompts. Never sample again on
   resume. Store only the local cooldown and pending trip reference.
3. Schedule one local question five minutes after scheduled departure.
   Use an injected clock and the dated instant. This is a timer.
   Never infer departure or boarding. Cancel on known delay, cancellation,
   retargeting, early trip end, denied notifications, opt-out or reset.
   Distinguish ordinary trip completion from abandonment. No repeat,
   catch-up question or background location request. Drop responses
   opened more than 20 minutes after departure. Check again on open.
4. Offer Made it, Missed it and Skip. A miss opens the next reachable
   boat and its arrival first, with a reminder action. If there is no
   next boat, show the engine's actual answer. Leaving for the timetable
   or reminder discards the response. Never let a survey block recovery.
5. Show a preview and require a separate tap to contribute. Silence,
   dismissal, Changed plans via Skip and abandoning the preview contribute
   nothing. Turning off cancels pending questions and clears unsent data.
   Explain that a contribution already summed cannot be singled out.

## Ask at most one extra question

Use a fresh, unambiguous match to the boarding terminal only if the
foreground app already has it. Evaluate locally and discard the match.
Never ask for a fix to run a survey. A rider on board may be far from
the dock by 5:25. Keep the outcome question independent of proximity.

Offer a terminal detail only on request. Ask about the lot for Drive,
rack space for Bike and the boarding line for Walk. Let riders skip
without losing the outcome. Taking a bike aboard says nothing about
rack space. A report about parking is an impression, never a live count.
A nearby-only sample overrepresents riders still waiting. Do not use it
to estimate availability for all riders.

The demo explores these prompts. A pilot should start with outcome only.
A terminal study needs separate aggregation and enough responses to
support a useful grouping. Never append a terminal ID to an outcome.
The network-wide counts below cannot answer how full a particular lot is.

## What to count

Use a two-cell histogram for Made it and Missed it. Count submitted
reports only. Misses may be underrepresented because the next ferry
takes priority. Do not change travel estimates from this ratio.

In a separate timing round, replace the terminal question with an
optional duration from leaving to joining the line. Never time from the
notification tap. Freeze the starting estimate including parking and
walking, excluding the early margin and the queue. Exclude changed modes,
stale estimates and trips without a known duration from timing analysis.
A miss alone cannot tell us how many minutes to add.

Compute actual minus estimated minutes locally. Accept whole minutes
from 1 through 180. Destroy the raw response after binning. Round
boundaries are common to all participants. Use one fixed histogram
with 24 cells per round, shared across the whole network.

| Axis | Choices |
| --- | --- |
| Mode | Walk, Bike, Drive |
| Outcome | Made it, Missed it |
| Difference in minutes | ≤ −5, −4 through 0, 1 through 5, ≥ 6 |

For a 15-minute estimate, 10, 11, 15, 16, 20 and 21 minutes fall in
bins 1, 2, 2, 3, 3 and 4. A 19-minute walk and a missed ferry increment
one cell. The extra four minutes say nothing about the cause.

Exclude routes, terminals, departure times, dates of travel, locations,
addresses, labels, language, free text, device identifiers and exact
durations. Never join the counts to a mailing list or route totals.

## Candidate aggregation design

An ordinary POST of a bucket still exposes the sender's network address
and a rare response. Do not call that anonymous. Test the following
with synthetic inputs before considering a pilot.

- Encode one vote as a one-hot vector. Use a reviewed secure aggregation
  protocol with two independently operated collectors. Each gets a
  random share through a relay. Validate a single vote without revealing
  its cell. Never implement custom cryptography.
- Pad messages to the same length. Batch and shuffle independently of
  sailing times. Use a common round and schema version. No cookies,
  shared analytics, request tracing or per-request logs. A relay can see
  source IPs. Collusion, observation of timing or small batches could
  still expose contributors. Test those assumptions explicitly.
- Keep shares in memory for a single batch. Discard incomplete batches,
  invalid contributions and duplicates. No offline retry. Use single-use
  batch nonces for replay checks, deleted with the batch. A repeated
  vote with fresh randomness remains possible. Counts represent reports,
  never unique people.
- Release a single fixed noisy histogram per disjoint round. Require
  at least 100 valid contributions across the batch as a starting
  threshold. Add noise before analysts see totals. Suppress small mode
  groups and complementary slices together. Never publish overlapping
  queries or raw totals. Delete shares at round close and discard
  released tables after 90 days. Include failed rounds in deletion tests.
- Set the noise mechanism, budget across rounds, minimum useful sample
  and suppression rule with an independent privacy review. Account for
  the threshold decision itself. A minimum count alone gives no anonymity
  guarantee. If separation or utility fails, keep the study local.

## How counts could change a model

For each adequately sampled mode, estimate the share over five minutes
slow and the missed fraction in each band. Report uncertainty from
sampling and noise. Simulate sparse populations, repeat votes, false
reports and selective replies. These are volunteer reports. They cannot
estimate terminal queues or the miss rate for all riders.

Compare a candidate extra allowance against the existing rule on a
held-out round. Measure the reduction in severe underestimates against
extra minutes asked of on-time riders. Bins support coarse thresholds
only. They cannot recover an exact travel time or prove a missed boat
would have been caught. Never train on individual records or update a
countdown from a response. Any change starts with hand-written fixtures
for all three engines and a reversible release.

## Pilot decisions and checks

- Test comprehension of joining the line, the margin and withdrawal.
  Compare the two-question flow with keeping results solely on-device.
- Require zero outbound requests before consent, after revocation and
  from excluded trips. Test restart, reset, partial upload, replay,
  unavailable collectors, undersized rounds and deletion. Inspect the
  relay, host, crash and access logs with synthetic traffic.
- Decide if a four-week round can reach a useful sample. If it cannot,
  stop. Do not widen collection to identify terminals or individuals.
- Before a pilot, specify the protocol and failure cases, update the
  inventory, disclosures and store worksheets, and test localized
  consent with VoiceOver and TalkBack. Leave Woodstock, watch, widgets,
  web and unattended surfaces out of the pilot.
