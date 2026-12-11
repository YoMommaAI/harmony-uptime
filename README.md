# harmony-uptime

Off-Mac alarm for Harmony. GitHub Actions runs a finite batch of health checks on its own runners. Each checks `https://harmony.storybuds.ai/healthz` and pushes to
Vaughn's phone through ntfy.sh. The ntfy topic is a repository secret (`NTFY_TOPIC`);
a copy lives on the Mac at `~/.harmony/secrets/ntfy-topic` (mode 0600).

Rules (`check.js`, tests in `check.test.js`):

- 3 quick attempts per run; a run fails only if all 3 fail.
- Alert after 2 consecutive failed runs at least 9 minutes apart (~20 min), so restarts
  under 10 minutes never alert.
- One urgent "Harmony is DOWN" per outage, one "Harmony is back up" when it recovers.
- One silent weekly "watcher is running" heartbeat. If that stops arriving, the watcher is dead.
- If ntfy itself rejects a message the run fails, so GitHub's failure email is the backup channel.

Alert state is committed to `state` only when it changes. Manual tests with an
alternate URL run once and update a separate `test-state` branch.

## How timing works

One immediate check starts a batch. Twelve blocks of twelve checks follow.
The GitHub environment `harmony-probe-interval` must have a nine-minute wait
timer. Each check waits for its predecessor to finish before its timer begins.
No runner is occupied while waiting. A batch provides at least 21 hours and
36 minutes of coverage. Nothing dispatches itself.

The hourly schedule queues a successor. Workflow concurrency allows one live
batch and one pending successor. New scheduled starts can replace that pending
run. Only the active batch writes production state. If no successor arrives
during a whole batch, or GitHub itself stalls, coverage can still lapse.
A manual run with the URL left blank starts or queues one production batch.

Run `node cadence.js` with GitHub CLI to analyze the last seven days of
successful probe step starts. The replay measures time to the deciding check,
excluding retries, scheduling changes during an outage, and phone delivery.
Two full three-attempt timeouts can add up to 170 seconds to the two waits.
Inspect probe steps, not just workflow start times, when checking coverage.

Why a separate public repo: scheduled Actions in a private repo bill against the
2,000 free minutes a month, and a 10-minute cron needs ~4,400. Public repos run free.
Nothing private is here; the topic is a secret and logs never print it.

Test without touching Harmony: Actions, "Harmony uptime watch", Run workflow, put a bad
URL in `test_url`, run it twice (DOWN arrives on the 2nd), then once with
`https://harmony.storybuds.ai/healthz` (back up). Test runs use `test-state.json` and say [TEST].
