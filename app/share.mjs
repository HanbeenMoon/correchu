// A card leaves the app as a picture: into a file, or into the share menu of macOS. The page draws it, and nothing but a PNG gets through here.
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const NAME = 'correchu-card.png', MOST = 20_000_000, PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function picture(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length > MOST || !PNG.equals(bytes.subarray(0, PNG.length))) throw new Error('not a picture');
  return bytes;
}

export function createCards({ window, dialog, ShareMenu, folder = tmpdir() }) {
  let kept = null, menu = null; // the menu is held, or it could be collected while it is open
  // Whoever receives the picture may still read it when the menu has closed, so it stays until the next one or the end of the app.
  async function keep(fresh) {
    const old = kept;
    kept = fresh;
    if (old) await rm(old, { recursive: true, force: true });
  }
  return {
    close: () => keep(null),
    async save(bytes) {
      picture(bytes);
      const { canceled, filePath } = await dialog.showSaveDialog(window, { defaultPath: NAME, filters: [{ name: 'PNG', extensions: ['png'] }] });
      if (canceled || !filePath) return false;
      await writeFile(filePath, bytes);
      return true;
    },
    async share(bytes) {
      picture(bytes);
      const fresh = await mkdtemp(join(folder, 'correchu-card-')), file = join(fresh, NAME);
      await writeFile(file, bytes, { mode: 0o600 });
      await keep(fresh);
      menu = new ShareMenu({ filePaths: [file] });
      menu.popup({ browserWindow: window });
      return true;
    },
  };
}
