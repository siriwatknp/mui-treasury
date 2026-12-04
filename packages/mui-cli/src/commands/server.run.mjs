import { renderServerStatus, stopRenderServer } from '../lib/capture.mjs';
import { jsonOut } from '../lib/json.mjs';

export async function run(program, action = 'status') {
  if (action === 'stop') {
    const stopped = await stopRenderServer();
    if (program.opts().json) {
      jsonOut('server', { stopped });
      return;
    }
    console.log(stopped ? 'render server stopped' : 'no render server running for this project');
    return;
  }
  if (action !== 'status') {
    throw new Error(`unknown action '${action}' — use status or stop`);
  }
  const status = await renderServerStatus();
  if (program.opts().json) {
    jsonOut('server', status ?? { running: false });
    return;
  }
  if (!status) {
    console.log('no render server running for this project — the next render starts one');
    return;
  }
  for (const server of status.servers) {
    const build = server.build ? `${server.build.kind} @mui/material ${server.build.version}, ` : '';
    console.log(`render server running (pid ${server.pid}, ${build}${server.sessions} open sessions) — stops after ${Math.round(status.idleMs / 60000)} idle minutes`);
  }
}
