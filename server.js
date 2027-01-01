const http=require('http'),fs=require('fs'),path=require('path');
const port=process.env.PORT||3000;
const file=path.join(__dirname,'index.html');
function json(res,code,obj){res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-cache'});res.end(JSON.stringify(obj));}
async function tp(url){
  const r=await fetch(url,{signal:AbortSignal.timeout(8000),headers:{'X-Access-Token':process.env.TRAVELPAYOUTS_TOKEN||'','Accept-Encoding':'gzip, deflate'}});
  const data=await r.json().catch(()=>({}));
  if(!r.ok||data.success===false) throw new Error(data.error||('Travelpayouts '+r.status));
  return data;
}
async function flights(q){
  const origin=(q.get('origin')||'').toUpperCase(),destination=(q.get('destination')||'').toUpperCase();
  const depart=q.get('depart_date')||'',ret=q.get('return_date')||'',currency=(q.get('currency')||'usd').toLowerCase();
  const validDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&!isNaN(Date.parse(d))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d;
  if(!/^[A-Z]{3}$/.test(origin)||!/^[A-Z]{3}$/.test(destination)||origin===destination||!validDate(depart)||(ret&&(!validDate(ret)||ret<depart))||!/^[a-z]{3}$/.test(currency)){const e=new Error('origin, destination (different IATA codes), valid depart_date and return_date >= depart_date required');e.status=400;throw e;}
  if(!process.env.TRAVELPAYOUTS_TOKEN) throw new Error('TRAVELPAYOUTS_TOKEN not set');
  // Aviasales Data API v2 latest prices
  let url=new URL('https://api.travelpayouts.com/v2/prices/latest');
  Object.entries({currency,origin,destination,beginning_of_period:depart.slice(0,7)+'-01',period_type:'month',one_way:ret?'false':'true',limit:'30',show_to_affiliates:'true',sorting:'price'}).forEach(([k,v])=>url.searchParams.set(k,v));
  let data=await tp(url),rows=Array.isArray(data.data)?data.data:[];
  rows=rows.filter(x=>(!x.depart_date||x.depart_date.startsWith(depart))&&(!ret||!x.return_date||x.return_date.startsWith(ret)));
  if(!rows.length){ // v1 cheap exact dates fallback
    url=new URL('https://api.travelpayouts.com/v1/prices/cheap');
    Object.entries({currency,origin,destination,depart_date:depart,...(ret?{return_date:ret}:{})}).forEach(([k,v])=>url.searchParams.set(k,v));
    data=await tp(url);
    const dest=data.data&&data.data[destination];
    rows=dest?Object.values(dest):[];
  }
  rows=rows.filter(x=>!ret||!(x.return_date||x.return_at)||String(x.return_date||x.return_at).startsWith(ret));
  const seen=new Set();
  const offers=rows.map(x=>({price:x.price||x.value,airline:x.airline||'',flight_number:x.flight_number||'',departure_at:x.departure_at||x.depart_date||depart,return_at:x.return_at||x.return_date||ret||null,transfers:x.transfers??x.number_of_changes??0,link:x.link?('https://www.aviasales.com'+x.link):null})).filter(x=>x.price&&!seen.has(x.price+'|'+x.departure_at+'|'+x.return_at+'|'+x.transfers)&&seen.add(x.price+'|'+x.departure_at+'|'+x.return_at+'|'+x.transfers)).sort((a,b)=>a.price-b.price).slice(0,20);
  return {success:true,currency,origin,destination,depart_date:depart,return_date:ret||null,offers};
}
http.createServer(async(req,res)=>{
  const u=new URL(req.url,'http://x');
  if(u.pathname==='/health'){res.writeHead(200,{'Content-Type':'text/plain'});return res.end('ok');}
  if(u.pathname==='/api/config')return json(res,200,{marker:process.env.TRAVELPAYOUTS_MARKER||''});
  if(u.pathname==='/api/flights'){
    try{return json(res,200,await flights(u.searchParams));}
    catch(e){return json(res,e.status||502,{success:false,error:String(e.message||e),offers:[]});}
  }
  if(u.pathname.startsWith('/api/'))return json(res,404,{success:false,error:'not found'});
  if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);return res.end('method not allowed');}
  if(u.pathname==='/robots.txt'){res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8'});return res.end('User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: https://tayyar-site-production.up.railway.app/sitemap.xml\n');}
  if(u.pathname==='/sitemap.xml'){res.writeHead(200,{'Content-Type':'application/xml; charset=utf-8'});return res.end('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://tayyar-site-production.up.railway.app/</loc><changefreq>daily</changefreq><priority>1.0</priority></url></urlset>\n');}
  if(u.pathname==='/favicon.ico'){res.writeHead(204);return res.end();}
  fs.readFile(file,(e,d)=>{if(e){res.writeHead(500);return res.end('error');}
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'});res.end(req.method==='HEAD'?undefined:d);});
}).listen(port,'0.0.0.0',()=>console.log('Tayyar on '+port));
// Google Search Console verification
const _emit=http.Server.prototype.emit;http.Server.prototype.emit=function(ev,req,res){if(ev==='request'&&req&&req.url&&req.url.startsWith('/googlef5b0488d4dc2cedf.html')){res.writeHead(200,{'Content-Type':'text/html'});res.end('google-site-verification: googlef5b0488d4dc2cedf.html');return true;}return _emit.apply(this,arguments);};
