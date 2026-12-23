import { execFile } from 'node:child_process';
import { statfs } from 'node:fs/promises';
import os from 'node:os';
import { promisify } from 'node:util';
import { t } from '../../shared/i18n.mjs';

const exec = promisify(execFile);
export const GB = 1e9;
export const freeBytes = async (folder, stat = statfs) => {
  const { bavail, bsize } = await stat(folder);
  return bavail * bsize;
};

export async function getHardware(folder, {
  platform = os.platform(), arch = os.arch(), totalMemory = os.totalmem,
  cpus = os.cpus, stat = statfs, run = exec,
} = {}) {
  let chip = cpus()[0]?.model || t`알 수 없음`;
  let gpuCores = null;
  if (platform === 'darwin') {
    const [cpu, gpu] = await Promise.allSettled([
      run('/usr/sbin/sysctl', ['-n', 'machdep.cpu.brand_string'], { timeout: 3000 }),
      run('/usr/sbin/system_profiler', ['-json', 'SPDisplaysDataType'], { timeout: 5000 }),
    ]);
    if (cpu.status === 'fulfilled') chip = cpu.value.stdout.trim() || chip;
    if (gpu.status === 'fulfilled') {
      try {
        const display = JSON.parse(gpu.value.stdout).SPDisplaysDataType;
        const cores = Number(display?.[0]?.sppci_cores ?? display?.[0]?._spdisplays_cores);
        if (cores > 0) gpuCores = cores;
      } catch {}
    }
  }
  return { chip, memoryGB: totalMemory() / 1024 ** 3, freeDiskGB: await freeBytes(folder, stat) / GB, arch, gpuCores };
}
