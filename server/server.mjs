import { mkdtemp, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createApp } from './app.mjs';
import { defaultDataDir } from './config.mjs';
import { listen } from './http.mjs';
import { createSample } from './sample.mjs';

/** sample: 'ko' or 'en' starts on the records of an invented person, in a folder that goes when the server closes. */
export async function startServer(opts = {}) {
  const port = Number(opts.port ?? process.env.CORRECHU_PORT ?? 8420);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('포트 번호를 확인하세요.');
  const folder = opts.sample ? await mkdtemp(join(tmpdir(), 'sample-')) : null, away = () => folder && rm(folder, { recursive: true, force: true, maxRetries: 3 });
  const app = await (folder ? createSample({ dataDir: folder, lang: opts.sample }) : createApp({
    ...opts,
    dataDir: opts.dataDir ?? process.env.CORRECHU_DATA_DIR ?? defaultDataDir(homedir(), 'linux'), // on a Mac, never the folder with the app's own records
    createServices: opts.createServices ?? (async options => {
      const { createServices } = await import('./services.mjs');
      // The development server never opens a real phone link; --no-phone takes away its stand-in routes too.
      const { phoneRoutes, ...services } = await createServices({ ...options, desktop: false });
      return opts.noPhone ? services : { ...services, phoneRoutes };
    }),
    log: opts.log ?? (process.env.CORRECHU_LOG === '1' ? console.log : undefined),
  })).catch(async error => { await away(); throw error; });
  try {
    for (let candidate = port; ; candidate++) {
      try {
        const server = await listen(app, { port: candidate });
        return {
          ...server, dataDir: app.dataDir,
          async close() { await Promise.all([server.close(), app.close()]); await away(); },
        };
      } catch (error) {
        if (error.code !== 'EADDRINUSE' || !port || candidate >= Math.min(port + 10, 65535)) throw error;
      }
    }
  } catch (error) {
    await app.close();
    await away();
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values } = parseArgs({ options: {
      port: { type: 'string' }, data: { type: 'string' }, 'data-dir': { type: 'string' }, 'no-phone': { type: 'boolean' }, sample: { type: 'string' },
    } });
    let server, stopping = false;
    for (const signal of ['SIGHUP', 'SIGINT', 'SIGTERM']) {
      process.once(signal, () => { stopping = true; void server?.close(); });
    }
    server = await startServer({ port: values.port, dataDir: values.data ?? values['data-dir'], noPhone: values['no-phone'], sample: values.sample });
    if (stopping) await server.close();
    else process.stdout.write(`켜졌어요: ${server.urls.main}
끌 때는 이 창을 닫으세요. 기록은 이 컴퓨터에만 있어요.
`);
  } catch (error) {
    process.stderr.write((error.code && error.code !== 'already_running' ? '서버를 켤 수 없어요.' : error.message) + '\n');
    process.exitCode = 1;
  }
}
