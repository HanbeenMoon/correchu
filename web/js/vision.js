// MediaPipe Tasks, loaded from this machine only. Two pose trackers let the app average the normal and the mirrored
// picture, which removes the model's own left-right bias.
import { unflip, unflipWorld, averageLandmarks } from '../../shared/landmarks.mjs';

let assets = null;
async function load() {
  assets ??= import('/vendor/mediapipe/vision_bundle.mjs').then(async (m) => ({ m, files: await m.FilesetResolver.forVisionTasks('/vendor/mediapipe/wasm') }));
  try { return await assets; } catch (e) { assets = null; throw e; }
}
const flipCanvas = () => { const c = document.createElement('canvas'); return { c, x: c.getContext('2d', { alpha: false }) }; };

/**
 * The person as a filled shape on clear ground, from the model's own mask. It is drawn by the graphics card inside the model's canvas and
 * copied from there: reading the mask back would take longer than finding the joints.
 */
function createStencil(board) {
  const gl = board.getContext('webgl2'), out = document.createElement('canvas'), x = out.getContext('2d');
  const part = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); return s; };
  const program = gl.createProgram();
  gl.attachShader(program, part(gl.VERTEX_SHADER, '#version 300 es\nin vec2 p;out vec2 at;void main(){at=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}'));
  gl.attachShader(program, part(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;in vec2 at;uniform sampler2D mask;out vec4 o;void main(){float s=0.,n=0.;for(int i=-3;i<=3;i++)for(int j=-3;j<=3;j++){vec2 d=vec2(i,j);float k=exp(-.16*dot(d,d));s+=k*texture(mask,at+d*.0021).r;n+=k;}o=vec4(smoothstep(.44,.56,s/n));}')); // the model draws it on 256 x 256 squares: smoothed over about one of them, the steps are gone
  gl.linkProgram(program);
  const vao = gl.createVertexArray(), before = gl.getParameter(gl.VERTEX_ARRAY_BINDING), corners = gl.createBuffer(), at = gl.getAttribLocation(program, 'p');
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, corners); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(before);
  return {
    canvas: out,
    /** Must run while the model hands the mask over. Everything it changes in the model's context is put back. */
    take(mask, ratio) {
      const w = 960, h = Math.round(w / ratio), g = (k) => gl.getParameter(k), kept = [g(gl.FRAMEBUFFER_BINDING), g(gl.VIEWPORT), g(gl.CURRENT_PROGRAM), g(gl.ACTIVE_TEXTURE), g(gl.VERTEX_ARRAY_BINDING), g(gl.BLEND)];
      if (board.width !== w || board.height !== h) { board.width = w; board.height = h; }
      if (out.width !== w || out.height !== h) { out.width = w; out.height = h; }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.BLEND);
      gl.useProgram(program); gl.activeTexture(gl.TEXTURE0); const texture = g(gl.TEXTURE_BINDING_2D); gl.bindTexture(gl.TEXTURE_2D, mask.getAsWebGLTexture());
      gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindTexture(gl.TEXTURE_2D, texture); gl.bindVertexArray(kept[4]); gl.useProgram(kept[2]); gl.activeTexture(kept[3]); if (kept[5]) gl.enable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, kept[0]); gl.viewport(...kept[1]);
      x.clearRect(0, 0, w, h); x.drawImage(board, 0, 0);
    },
  };
}

/** shape: also give the person's outline (`shape`, a canvas the size of the picture's proportions), where the graphics card can. */
export async function createVision({ model = 'full', face = true, shape = false } = {}) {
  const { m, files } = await load();
  let delegate = 'GPU';
  const make = async (Cls, path, extra) => {
    const opts = (d) => ({ baseOptions: { modelAssetPath: path, delegate: d }, runningMode: 'VIDEO', ...extra });
    try { return await Cls.createFromOptions(files, opts(delegate)); } catch { delegate = 'CPU'; return Cls.createFromOptions(files, opts('CPU')); }
  };
  const poseOpts = { numPoses: 1, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5 };
  const posePath = `/vendor/models/pose_landmarker_${model}.task`;
  const board = shape ? new OffscreenCanvas(960, 540) : null;
  const pose = await make(m.PoseLandmarker, posePath, board ? { ...poseOpts, canvas: board, outputSegmentationMasks: true } : poseOpts);
  const stencil = board && delegate === 'GPU' ? createStencil(board) : null; let seen = false;
  let poseF = null, faceA = null, faceB = null, last = 0;
  const fl = flipCanvas(), flFace = flipCanvas(), faceOpts = { numFaces: 1, outputFacialTransformationMatrixes: true };
  const stamp = (t) => (last = Math.max(last + 1, Math.round(t))); // the model wants strictly rising times

  const flipped = (src, w, h, { c, x } = fl) => {
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    x.setTransform(-1, 0, 0, 1, w, 0); x.drawImage(src, 0, 0, w, h);
    return c;
  };
  const first = (r) => { const lm = r?.landmarks?.[0]; return lm?.length === 33 ? { lm, world: r.worldLandmarks?.[0] ?? null } : null; };
  const one = (r) => { const lm = r?.faceLandmarks?.[0]; return lm?.length >= 478 ? { lm, matrix: r.facialTransformationMatrixes?.[0]?.data ?? null } : null; };

  function find(src, t, w, h) {
    if (!stencil) return first(pose.detectForVideo(src, stamp(t)));
    let found = null; seen = false;
    pose.detectForVideo(src, stamp(t), (r) => { found = first(r); const mask = r.segmentationMasks?.[0]; if (found && mask) { stencil.take(mask, w / h); seen = true; } });
    return found;
  }

  return {
    get delegate() { return delegate; }, model,
    /** The outline that belongs to the last pose, or null. */
    get shape() { return seen ? stencil.canvas : null; },
    async prepareAverage() { poseF ??= await make(m.PoseLandmarker, posePath, poseOpts); },
    async prepareFace() { if (face) { faceA ??= await make(m.FaceLandmarker, '/vendor/models/face_landmarker.task', faceOpts); } },
    async prepareFaceAverage() { await this.prepareFace(); faceB ??= await make(m.FaceLandmarker, '/vendor/models/face_landmarker.task', faceOpts); },
    pose(src, t, w, h) { return find(src, t, w, h); },
    /** Normal and mirrored picture, averaged. Falls back to the normal one when the mirrored one finds nobody. */
    poseAveraged(src, w, h, t) {
      const a = find(src, t, w, h);
      if (!a || !poseF) return a;
      const b = first(poseF.detectForVideo(flipped(src, w, h), stamp(t)));
      if (!b) return a;
      const lb = unflip(b.lm);
      // Two different people, or a jump: do not average.
      if (Math.hypot(a.lm[24].x - lb[24].x, a.lm[24].y - lb[24].y) > 0.08) return a;
      return { lm: averageLandmarks(a.lm, lb), world: a.world && b.world ? averageLandmarks(a.world, unflipWorld(b.world)) : a.world, averaged: true };
    },
    face(src, t) { return faceA ? one(faceA.detectForVideo(src, stamp(t))) : null; },
    faceFlipped(src, w, h, t) { return faceB ? one(faceB.detectForVideo(flipped(src, w, h, flFace), stamp(t))) : null; },
    close() { for (const x of [pose, poseF, faceA, faceB]) x?.close(); },
  };
}
