// Pages and the worker copy these repository-relative paths, Pages also the ones of the demo; tests/phone-page.test.mjs follows the imports and finds a missing one.
// scripts/build-pages.mjs puts a hash of the contents here, so that phones fetch a new page whenever any file changed.
export const version = 'local';
export const files = [
  'phone/index.html', 'phone/app.css', 'phone/app.mjs', 'phone/art.mjs', 'phone/stage.mjs', 'phone/scenes.mjs',
  'phone/camera.mjs', 'phone/connection.mjs', 'phone/sensor.mjs', 'phone/scanner.mjs',
  'phone/card.mjs', 'phone/days.mjs', 'phone/device.mjs', 'phone/keeper.mjs', 'phone/library.mjs', 'phone/mac.mjs', 'phone/notebook.mjs', 'phone/pages.css', 'phone/pain.mjs', 'phone/plans.mjs', 'phone/routine.mjs', 'phone/run.mjs', 'phone/screen.mjs', 'phone/tabs.mjs', 'phone/today.mjs', 'phone/visit.mjs',
  'phone/storage.mjs', 'phone/sw.js', 'phone/files.mjs', 'phone/manifest.webmanifest', 'phone/manifest-android.webmanifest',
  'phone/icon.svg', 'phone/icon-180.png', 'phone/icon-192.png', 'phone/icon-512.png',
  'shared/book.mjs', 'shared/calendar.mjs', 'shared/card.mjs', 'shared/coach-rules.mjs', 'shared/days.mjs', 'shared/exercises.mjs', 'shared/features.mjs', 'shared/geometry.mjs', 'shared/insight.mjs', 'shared/ledger.mjs', 'shared/measure.mjs', 'shared/metric-defs.mjs', 'shared/plan.mjs', 'shared/protocols.mjs', 'shared/repeat.mjs', 'shared/source.mjs', 'shared/stats.mjs', 'shared/summary.mjs', 'shared/today.mjs',
  'shared/brand.mjs', 'shared/en.mjs', 'shared/en/app.mjs', 'shared/en/count.mjs', 'shared/en/demo.mjs', 'shared/en/exercises.mjs', 'shared/en/measure.mjs', 'shared/en/own.mjs', 'shared/en/phone.mjs', 'shared/en/plan.mjs', 'shared/en/server.mjs', 'shared/en/setup.mjs', 'shared/en/share.mjs', 'shared/i18n.mjs', 'shared/landmarks.mjs',
  'shared/timesync.mjs', 'shared/sensor.mjs', 'web/css/tokens.css', 'web/js/lib.js', 'web/js/icons.js', 'web/js/card.js',
  'web/css/player.css', 'web/css/mark.css', 'web/js/player.js', 'web/js/cover.js',
  'web/figure/index.mjs', 'web/figure/body.mjs', 'web/figure/body.bin', 'web/figure/math.mjs', 'web/figure/plumb.mjs', 'web/figure/friend.mjs', 'web/figure/answers.mjs', 'web/figure/hands.mjs',
  'web/figure/pose.mjs', 'web/figure/shapes.mjs', 'web/figure/things.mjs', 'web/figure/view.mjs',
  'web/figure/moves/index.mjs', 'web/figure/moves/place.mjs', 'web/figure/moves/base.mjs', 'web/figure/moves/stand.mjs', 'web/figure/moves/seated.mjs', 'web/figure/moves/floor.mjs',
  'vendor/fonts/PretendardVariable.woff2', 'vendor/fonts/LICENSE.txt',
  'vendor/jsqr/jsQR.js', 'vendor/jsqr/LICENSE',
  'vendor/mediapipe/LICENSE', 'vendor/mediapipe/NOTICE', 'vendor/mediapipe/vision_bundle.mjs',
  'vendor/mediapipe/wasm/vision_wasm_internal.js', 'vendor/mediapipe/wasm/vision_wasm_internal.wasm',
  'vendor/models/pose_landmarker_full.task', 'vendor/models/pose_landmarker_lite.task',
];
/** Published beside them for the page demo/, which is never opened without the internet: no phone keeps these. */
export const demo = ['demo/index.html', 'phone/demo.css', 'phone/demo.mjs', 'web/js/autoplay.js', 'web/media/sample.mp4'];
export default files;
