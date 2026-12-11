'use strict';
// Replay an outage immediately after each completed production probe. Use
// actual starts, and report the end of the record separately from tested gaps.
const { decide } = require('./check');
const minute = 60000;
function replay(raw) {
  const starts = [...new Set(raw)].sort((a,b) => a-b);
  const gaps = starts.slice(1).map((t,i) => t-starts[i]);
  const delays = [];
  let quiet = true;
  for (let i=0; i<starts.length; i++) {
    let state;
    for (let j=i+1; j<starts.length; j++) {
      const t=starts[j];
      const result=decide(state, { ok:false, reason:'offline' }, t);
      state=result.state;
      if (result.message?.kind==='down') {
        delays.push(t-starts[i]);
        break;
      }
    }
    state=undefined;
    for (let j=i+1; j<starts.length; j++) {
      const t=starts[j], up=t-starts[i] >= 9*minute;
      const result=decide(state,{ ok:up, reason:'restart' },t);
      state=result.state;
      if (result.message?.kind==='down') quiet=false;
      if (up) break;
    }
  }
  const seconds = values => values.length ? Math.round(Math.max(...values)/1000) : null;
  return { starts: starts.length, first: starts.at(0), last: starts.at(-1),
    longestGapSeconds: seconds(gaps), worstDecisionSeconds: seconds(delays),
    measured:delays.length, insufficientHistory:starts.length-delays.length, shortRestartQuiet:quiet };
}
module.exports = { replay };

if (require.main===module) {
  const { execFileSync } = require('node:child_process');
  const api = path => JSON.parse(execFileSync('gh',['api','repos/YoMommaAI/harmony-uptime/actions/'+path],{encoding:'utf8', maxBuffer:16000000}));
  const since = Date.now()-7*86400000;
  const starts = [];
  for (let page=1; ; page++) {
    const runs = api('workflows/watch.yml/runs?per_page=100&page='+page).workflow_runs;
    for (const run of runs) {
      if (Date.parse(run.updated_at)<since || run.status==='pending' || run.status==='queued' || run.status==='waiting' && !run.run_started_at) continue;
      if (run.conclusion==='cancelled' && run.created_at===run.run_started_at) continue;
      for (let p=1; ; p++) {
        const jobs = api('runs/'+run.id+'/jobs?per_page=100&page='+p).jobs;
        for (const job of jobs) {
          const step = job.steps?.find(s=>s.name==='Check Harmony');
          const t=Date.parse(step?.started_at);
          if (t>=since && step?.conclusion==='success' && job.name !== 'test') starts.push(t);
        }
        if (jobs.length<100) break;
      }
    }
    if (runs.length<100 || Date.parse(runs.at(-1).created_at)<since) break;
  }
  console.log(JSON.stringify(replay(starts), null, 2));
}
