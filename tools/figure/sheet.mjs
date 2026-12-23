// Contact sheet of movements: node tools/figure/sheet.mjs <out.png> <id[:mirror][:wrong][:glass]> … [--t=4] [--az=..] [--el=..] [--zoom=4 --aim=0,1.5,0] [--size=360x360] [--dark]
// Each row is one movement at even moments. Uses the graphics card when the machine has one.
import{createServer}from'node:http';
import{readFile}from'node:fs/promises';
import{join,extname,normalize}from'node:path';
import{fileURLToPath}from'node:url';
import{launch}from'../../tests/browser/cdp.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url)),args=process.argv.slice(2),opt=Object.fromEntries(args.filter((a)=>a.startsWith('--')).map((a)=>a.slice(2).split('='))),[out,...ids]=args.filter((a)=>!a.startsWith('--'));
const T={'.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.html':'text/html','.bin':'application/octet-stream'};
const server=createServer(async(q,r)=>{
  const p=normalize(new URL(q.url,'http://x').pathname);
  if(p==='/') return r.writeHead(200,{'content-type':'text/html'}).end('<!doctype html><meta charset=utf-8><link rel=stylesheet href=/web/css/tokens.css><style>body{margin:0;background:var(--ground);color:var(--ink);font:12px sans-serif}.r{display:flex}.c{position:relative}canvas{display:block}.c b{position:absolute;left:8px;top:6px;font-weight:500;opacity:.55}</style>');
  const f=await readFile(join(root,p)).catch(()=>null);if(f) r.writeHead(200,{'content-type':T[extname(p)]??'application/octet-stream'}).end(f);else r.writeHead(404).end();
});
await new Promise((d)=>server.listen(0,'127.0.0.1',d));
const[w,h]=(opt.size??'360x360').split('x').map(Number),n=Number(opt.t??4),gpu=process.platform==='linux'&&!('soft'in opt);
if(gpu) Object.assign(process.env,{LD_LIBRARY_PATH:'/usr/lib/wsl/lib',GALLIUM_DRIVER:'d3d12',MESA_D3D12_DEFAULT_ADAPTER_NAME:'NVIDIA'});
const chrome=await launch({width:w*n,height:h*ids.length,args:gpu?['--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist','--enable-gpu']:[]});
try{
  const page=await chrome.newPage(`http://127.0.0.1:${server.address().port}/`,{w:w*n,h:h*ids.length});
  await page.waitFor('document.readyState==="complete"');
  const info=await page.eval(`(async()=>{
    document.documentElement.dataset.theme=${JSON.stringify('dark'in opt?'dark':'light')};
    const{showFigure,openStudio}=await import('/web/figure/index.mjs'),note=[];
    for(const spec of ${JSON.stringify(ids)}){
      const[id,...f]=spec.split(':'),row=document.body.appendChild(Object.assign(document.createElement('div'),{className:'r'}));
      for(let i=0;i<${n};i++){
        const c=row.appendChild(Object.assign(document.createElement('div'),{className:'c'})),v=c.appendChild(document.createElement('canvas'));v.style.cssText='width:${w}px;height:${h}px';
        const o={move:id,mirror:f.includes('mirror'),wrong:f.includes('wrong'),glass:f.includes('glass')?1:0,beads:f.includes('glass')};
        ${opt.az?`o.az=${Number(opt.az)};`:''}${opt.el?`o.el=${Number(opt.el)};`:''}${opt.zoom?`o.zoom=${Number(opt.zoom)};`:''}${opt.aim?`o.aim=[${opt.aim}];`:''}
        const fig=await showFigure(v,o),t=fig.duration*(${n}===1?${Number(opt.at??.5)}:i/(${n}-1));const a=performance.now();fig.seek(t);
        c.appendChild(Object.assign(document.createElement('b'),{textContent:id+' '+t.toFixed(1)+' s'}));
        if(!i) note.push(id+' '+(performance.now()-a).toFixed(1)+' ms');
      }
    }
    const gl=(await openStudio()).painter.gl,x=gl.getExtension('WEBGL_debug_renderer_info');note.push(gl.getParameter(x.UNMASKED_RENDERER_WEBGL));return note;
  })()`,{timeout:90000});
  await page.screenshot(out);console.log(info.join('\n'));if(page.errors.length) console.log(page.errors.join('\n'));
}finally{await chrome.close();server.close();}
