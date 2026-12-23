import { t } from '../../shared/i18n.mjs';

export function recommend(manifest, hardware, { platform = 'darwin', remaining = {} } = {}) {
  const packs = manifest.packs.map(pack => {
    const runtime = manifest.runtimes.find(item => item.id === pack.runtime);
    const bytes = runtime.file.bytes + pack.files.reduce((sum, file) => sum + file.bytes, 0);
    const disk = remaining[pack.id] ?? pack.needs.diskGB;
    let why = null;
    if (platform !== runtime.platform || pack.needs.arch !== hardware.arch) why = t`Apple 칩이 있는 맥에서 쓸 수 있어요.`;
    else if (hardware.memoryGB < pack.needs.memoryGB) why = t`메모리가 ${pack.needs.memoryGB}GB 이상 필요해요.`;
    else if (disk > 0 && hardware.freeDiskGB < disk) why = t`빈 저장 공간이 ${Math.ceil(disk)}GB 이상 필요해요.`;
    return { id: pack.id, bytes, fits: why === null, why: why ?? t`이 컴퓨터에서 쓸 수 있어요.` };
  });
  return { recommended: packs.findLast(pack => pack.fits)?.id ?? null, packs };
}
