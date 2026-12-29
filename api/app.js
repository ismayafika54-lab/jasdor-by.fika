// Jasdor by.fika — versi Vercel. Data disimpan di Upstash Redis (REST).
const MENU_KEY=process.env.MENU_API_KEY||'ak_Qdt4U8bbQr-36XZlZwpwKkb0G4gG5ad_',ADMIN=process.env.ADMIN_PASS||'ADMIN_123_NCA',BASE='https://kopsu.app/api/v1';
const RU=process.env.KV_REST_API_URL||process.env.UPSTASH_REDIS_REST_URL;
const RT=process.env.KV_REST_API_TOKEN||process.env.UPSTASH_REDIS_REST_TOKEN;
const MERCH={chagee:'Chagee',fore:'Fore Coffee',kopken:'Kopi Kenangan',janjiw:'Janji Jiwa'},cache=new Map();
const str=(v,n=200)=>String(v==null?'':v).slice(0,n);
const json=(res,o,c=200)=>{res.statusCode=c;res.setHeader('content-type','application/json');res.setHeader('cache-control','no-store');res.end(JSON.stringify(o))};
async function redis(...cmd){
  const r=await fetch(RU,{method:'POST',headers:{authorization:'Bearer '+RT},body:JSON.stringify(cmd)}),j=await r.json();
  if(!r.ok||j.error)throw new Error(j.error||'redis '+r.status);return j.result}
// hash Redis dikembalikan sebagai [field,value,field,value,...]
const all=async k=>{const a=await redis('HGETALL','jd:'+k)||[],o={};for(let i=0;i<a.length;i+=2)o[a[i]]=JSON.parse(a[i+1]);return o};
const one=async(k,f)=>{const v=await redis('HGET','jd:'+k,f);return v?JSON.parse(v):null};
const put=(k,f,v)=>redis('HSET','jd:'+k,f,JSON.stringify(v));
const del=(k,f)=>redis('HDEL','jd:'+k,f);
const bump=()=>redis('INCR','jd:ver');
const items=async()=>Object.values(await all('items')).sort((a,b)=>a.id.localeCompare(b.id));
async function read(req){
  if(req.body!==undefined){const b=req.body;try{return typeof b==='string'?JSON.parse(b||'{}'):Buffer.isBuffer(b)?JSON.parse(b.toString()||'{}'):b||{}}catch{return{}}}
  return new Promise(r=>{let b='';req.on('data',c=>{b+=c;if(b.length>1e6)req.destroy()});req.on('end',()=>{try{r(JSON.parse(b||'{}'))}catch{r({})}})})}

// ===== cek harga di server: meniru rumus di public/index.html, ubah dua-duanya kalau promo berubah =====
const MENU=require('../public/data/menu.json');
const TOPS=['Espresso Shot Kenangan Blend','Espresso Shot Juwara Beans','Golden Boba','Grass Jelly','Oreo','Whipped Cream Chocolate','Whipped Cream Vanilla','Caramel Crumble','Gula Aren'];
const promo=(m,p,it)=>{if(/merch/i.test(it.c||'')||/greeting card/i.test(it.n))return p;const v=Math.round((m==='chagee'?p*.7:m==='fore'?p*.8:p*.5+5000)/100)*100;return Math.min(v,p)};
async function kopsu(q){const hit=cache.get(q);if(hit&&Date.now()-hit.t<3e5)return JSON.parse(hit.b);
  const r=await fetch(BASE+q,{headers:{'X-API-Key':MENU_KEY}}),b=await r.text();if(!r.ok)throw new Error('kopsu '+r.status);cache.set(q,{t:Date.now(),b});return JSON.parse(b)}
async function hargaWajar(m,i,oid,custom,ov){
  const o=ov[m+'|'+i.n]||{},large=/^\s*large\b/i.test(i.size),sur=m==='chagee'?0:m==='fore'?7000:5000;
  let it=custom.find(x=>x.m===m&&x.n===i.n),live=null;
  if(!it&&oid&&i.id){for(const g of (await kopsu('/menu/'+m+'/outlets/'+oid)).groups)for(const p of g.products)if(String(p.id)===i.id&&p.name===i.n)live={n:p.name,c:g.name,p:p.price}}
  it=it||live||(MENU[m]?MENU[m].items:[]).find(x=>x.n===i.n);if(!it)return null;
  let base=o.p!=null?o.p:it.p,x=0,asliL=null; // asliL = harga Large sebenarnya menurut API (untuk modal)
  if(i.sel){const d=await kopsu('/menu/'+m+'/outlets/'+oid+'/products/'+i.id),isSize=g=>g.key==='size'||/size|ukuran/i.test(g.name),sel={...i.sel};
    const sg=(d.options||[]).find(isSize),reg=sg&&sg.choices.find(c=>!/^\s*large\b/i.test(c.label)),big=m!=="chagee"&&large&&!!reg;if(big)sel[sg.key]=[reg.value];
    const has=(k,v)=>[].concat(sel[k]||[]).includes(v),vars=d.variants||[],vk=new Set(vars.flatMap(v=>Object.keys(v.options))),v=vars.find(v=>Object.entries(v.options).every(([k,val])=>has(k,val)));
    if(v)base=v.price;for(const g of d.options||[])if(!(big&&g===sg)&&!vk.has(g.key))for(const c of g.choices)if(has(g.key,c.value))x+=c.extra_price||0;if(big){const lc=sg.choices.find(c=>/^\s*large\b/i.test(c.label)),sl={...sel,[sg.key]:[lc.value]},vl=vars.find(v=>Object.entries(v.options).every(([k,val])=>[].concat(sl[k]||[]).includes(val)));
      if(vl&&vk.has(sg.key))asliL=vl.price;else if(lc.extra_price>0)asliL=base+lc.extra_price;x+=sur}}
  else{if(large)x+=sur;if(m==='kopken')x+=6000*TOPS.filter(t=>i.opts.includes(t)).length}
  const l=large?sur:0,penuh=/merch/i.test(it.c||'')||/greeting card/i.test(it.n);
  // Large tanpa data API: modal tidak ditebak (null), diisi manual
  const asli=large?asliL:base,modal=m==='chagee'||asli==null?null:penuh?asli+(x-l):Math.round(asli*(m==='fore'?0.75:0.5))+(x-l);
  return{h:promo(m,base,it)+x,modal}}
async function cekHarga(m,list,raw,oid){const custom=await items(),ov=await all('ov'),out=[];let modal=0,lengkap=true;
  for(let n=0;n<list.length;n++){const i=list[n],r=raw[n]||{};
    try{const h=await hargaWajar(m,{...i,id:str(r.id,60),sel:r.sel&&typeof r.sel==='object'?r.sel:null},oid,custom,ov);
      if(h==null){lengkap=false;out.push(i.n+': menu tidak dikenali')}else{if(h.modal==null)lengkap=false;else modal+=h.modal*i.q;if(i.price<h.h-1)out.push(i.n+': dibayar Rp'+i.price.toLocaleString('id-ID')+', seharusnya Rp'+h.h.toLocaleString('id-ID'))}}
    catch(e){lengkap=false;console.error(e);out.push(i.n+': harga belum bisa dicek')}}
  return{warn:out.join('; '),cost:lengkap?modal:0}}

module.exports=async(req,res)=>{
  const u=new URL(req.url,'http://x'),p=u.searchParams.get('__p')||u.pathname,M=req.method;u.searchParams.delete('__p');
  try{
  // ===== proxy kopsu (cache 5 menit) =====
  if(p.startsWith('/api/')){
    const qs=u.searchParams.toString(),q=p.slice(4)+(qs?'?'+qs:''),site=req.headers['sec-fetch-site'];let same=false;
    if(site)same=site==='same-origin';else try{same=new URL(req.headers.referer||'').host===req.headers.host}catch{}
    if(!same||!q.startsWith('/menu')||q.includes('..'))return json(res,{error:{code:'forbidden',message:'Ditolak'}},403);
    const hit=cache.get(q);res.setHeader('content-type','application/json');
    if(hit&&Date.now()-hit.t<3e5)return res.end(hit.b);
    try{const r=await fetch(BASE+q,{headers:{'X-API-Key':MENU_KEY,'X-Visitor':req.headers['x-real-ip']||''}}),b=await r.text();if(r.ok)cache.set(q,{t:Date.now(),b});
      if(r.headers.get('retry-after'))res.setHeader('retry-after',r.headers.get('retry-after'));res.statusCode=r.status;return res.end(b)}
    catch{return json(res,{error:{code:'bad_gateway',message:'Gagal menghubungi API'}},502)}
  }
  if(!RU||!RT)return json(res,{error:'Database belum disambungkan'},500);
  // ===== publik =====
  if(p==='/extra')return json(res,{items:(await items()).filter(i=>!i.hide),ov:await all('ov')});
  if(p==='/order'&&M==='POST'){
    const b=await read(req);if(!MERCH[b.merchant]||!Array.isArray(b.items)||!b.items.length)return json(res,{error:'Data pesanan tidak valid'},400);
    const its=b.items.slice(0,40).map(i=>({n:str(i.n),size:str(i.size,20),opts:str(i.opts),note:str(i.note),q:Math.max(1,Math.min(99,+i.q|0)),price:Math.max(0,+i.price|0)}));
    const o={no:'',t:Date.now(),name:str(b.name,60),merchant:b.merchant,outlet:str(b.outlet,120),addr:str(b.addr,300),pickup:str(b.pickup,10),tz:['WIB','WITA','WIT'].includes(b.tz)?b.tz:'WIB',note:str(b.note,300),items:its,total:its.reduce((a,i)=>a+i.price*i.q,0),cost:0,status:'baru'};
    const d=new Date(o.t+7*36e5).toISOString().slice(2,10).replace(/-/g,'');
    const{warn,cost}=await cekHarga(b.merchant,its,b.items,/^[\w-]{1,60}$/.test(b.oid||'')?b.oid:'').catch(()=>({warn:'Harga belum bisa dicek',cost:0}));if(warn)o.warn=warn;o.cost=cost;
    do o.no='JDF-'+d+'-'+(100+Math.floor(Math.random()*900));while(!await redis('HSETNX','jd:orders',o.no,JSON.stringify(o)));
    await bump();return json(res,{...o,warn:undefined,cost:undefined});
  }
  const om=p.match(/^\/order\/([\w-]+)$/);if(om){const o=await one('orders',om[1]);return o?json(res,{no:o.no,status:o.status}):json(res,{error:'ga ketemu'},404)}
  // ===== admin =====
  if(p.startsWith('/admin/api/')){
    if(!ADMIN)return json(res,{error:'ADMIN_PASS belum diisi di Vercel'},500);
    if(req.headers['x-admin-pass']!==ADMIN)return json(res,{error:'Password salah'},401);
    const r=p.slice(11).split('/');
    if(r[0]==='ver')return json(res,{v:+await redis('GET','jd:ver')||0});
    if(r[0]==='state')return json(res,{orders:Object.values(await all('orders')).sort((a,b)=>b.t-a.t),items:await items(),ov:await all('ov')});
    if(r[0]==='orders'&&r[1]){const o=await one('orders',r[1]);if(!o)return json(res,{error:'ga ketemu'},404);
      if(M==='DELETE')await del('orders',o.no);else if(M==='PATCH'){const b=await read(req);if(b.status)o.status=str(b.status,12);if(b.cost!=null)o.cost=Math.max(0,+b.cost|0);await put('orders',o.no,o)}
      await bump();return json(res,{ok:1})}
    if(r[0]==='items'){
      if(M==='POST'){const b=await read(req);const it={id:'c'+Date.now().toString(36),m:b.m,n:str(b.n,80),c:str(b.c,40)||'Lainnya',p:Math.max(0,+b.p|0),i:str(b.i,300),so:!!b.so,hide:false,d:str(b.d,300)};if(!MERCH[it.m]||!it.n)return json(res,{error:'Isi merchant & nama'},400);await put('items',it.id,it);await bump();return json(res,it)}
      const it=r[1]&&await one('items',r[1]);if(!it)return json(res,{error:'ga ketemu'},404);
      if(M==='DELETE')await del('items',it.id);else if(M==='PUT'){const b=await read(req);Object.assign(it,{n:str(b.n,80)||it.n,c:str(b.c,40)||it.c,p:Math.max(0,+b.p|0),i:str(b.i,300),so:!!b.so,hide:!!b.hide,d:str(b.d,300)});await put('items',it.id,it)}
      await bump();return json(res,{ok:1})}
    if(r[0]==='ov'&&M==='PUT'){const b=await read(req),k=str(b.key,120);if(!k)return json(res,{error:'key kosong'},400);
      const v={};if(b.p!=null&&b.p!=='')v.p=Math.max(0,+b.p|0);if(b.so)v.so=1;if(b.hide)v.hide=1;
      if(Object.keys(v).length)await put('ov',k,v);else await del('ov',k);await bump();return json(res,{ok:1})}
  }
  return json(res,{error:'ga ketemu'},404);
  }catch(e){console.error(e);json(res,{error:'Server error'},500)}
};
