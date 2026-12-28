# The test page can bring back an older main page (S)

**Status:** ready-for-agent

**Category:** bug

**Blocked by:** None

**Value:** A deployment of the test page does not change the real page.

**Problem:** `.github/workflows/test-page.yml:43` looks for the last good CI run of the event `push` only. A run on
`main` by hand also deploys the page. When the push run failed and the run by hand passed, the test page brings an
older real page back.

**Build:**

- Look at both events, `push` and `workflow_dispatch`, on `main`.

**Accept when:**

- The step takes the newest good run of both events. A dry run of the command shows it.
