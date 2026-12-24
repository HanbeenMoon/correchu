import { BRAND } from '../shared/brand.mjs';
import { t } from '../shared/i18n.mjs';

export function installMenu(Menu, openSettings, openSamples) {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      label: BRAND.nameEn,
      submenu: [
        { role: 'about', label: t`앱 정보` },
        { label: t`설정…`, accelerator: 'CmdOrCtrl+,', click: openSettings },
        ...(openSamples ? [{ type: 'separator' }, { label: t`샘플로 둘러보기`, click: openSamples }] : []),
        { type: 'separator' },
        { role: 'quit', label: t`종료` },
      ],
    },
    {
      label: t`편집`,
      submenu: [
        { role: 'undo', label: t`실행 취소` }, { role: 'redo', label: t`다시 실행` },
        { type: 'separator' },
        { role: 'cut', label: t`잘라내기` }, { role: 'copy', label: t`복사` },
        { role: 'paste', label: t`붙여넣기` }, { role: 'selectAll', label: t`모두 선택` },
      ],
    },
    {
      label: t`윈도우`, role: 'windowMenu',
      submenu: [{ role: 'minimize', label: t`최소화` }, { role: 'zoom', label: t`확대/축소` }, { role: 'close', label: t`윈도우 닫기` }],
    },
  ]));
}
