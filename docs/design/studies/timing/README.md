# How well did the estimate fit?

Open [the offline demo](index.html). Turn on the example, try a missed
boat and enter 19 minutes. Compare with Changed plans, Skip and switching
off. All inputs stay in page memory. Use invented times.

![An example response before contributing](example.png)

## Research question

How often does the trip to the boarding line take longer than estimated?
Does a longer trip coincide with missing the boat? Keep these measures
separate. A rider can leave late or miss boarding even after a quick walk.

This is a research proposal for WhenBoat phones. [Version 1](../../../privacy/telemetry.md)
sends nothing. The existing route counter cannot carry trip outcomes.
This study adds no endpoint, permission, telemetry flag or storage.
A pilot would require a separate product decision and privacy design.

## Ask once, after the trip

1. Default off. Explain the measurement, recipients, retention, limits
   and withdrawal before opt-in. Never reuse route-count consent.
2. For an opted-in rider, sample at most one eligible `On my way` trip
   per fixed four-week round on the device. Freeze the starting mode
   and estimated minutes to the line. Include parking and walking for
   Drive. Exclude the early margin and time waiting in line.
3. On the first foreground visit after the planned crossing, ask
   `Did you make the ferry?` below the answer. No push. Expire after
   24 hours. Skip trips with a mode change, cancellation, uncertain
   schedule, stale estimate or missing arrival. Never infer boarding
   from a position or silence.
4. Ask Made it or Missed it, then whole minutes from leaving to joining
   the line. Skip if the rider never reached it or cannot recall.
   Changed plans, Skip and dismissal discard the sample. A missed trip
   without a duration stays out of both denominators. Measure this
   source of bias in a separate voluntary usability study.
5. Show the group before submission. Require a tap for each contribution.
   Turning off clears pending inputs and queued shares. Reset does the
   same. Retain only a local round marker to limit repeats until round
   end while enrolled. Reinstall or reset can defeat this limit.
   Explain that a contribution already summed cannot be singled out.

## What to count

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
