const http=require('http'),fs=require('fs'),path=require('path');
const port=process.env.PORT||3000;
const file=path.join(__dirname,'index.html');
function json(res,code,obj){res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-cache'});res.end(JSON.stringify(obj));}
async function tp(url){
  const r=await fetch(url,{headers:{'X-Access-Token':process.env.TRAVELPAYOUTS_TOKEN||'','Accept-Encoding':'gzip, deflate'}});
  const data=await r.json().catch(()=>({}));
  if(!r.ok||data.success===false) throw new Error(data.error||('Travelpayouts '+r.status));
  return data;
}
async function flights(q){
  if(!process.env.TRAVELPAYOUTS_TOKEN) throw new Error('TRAVELPAYOUTS_TOKEN not set');
  const origin=(q.get('origin')||'').toUpperCase(),destination=(q.get('destination')||'').toUpperCase();
  const depart=q.get('depart_date')||'',ret=q.get('return_date')||'',currency=(q.get('currency')||'usd').toLowerCase();
  if(!/^[A-Z]{3}$/.test(origin)||!/^[A-Z]{3}$/.test(destination)||!/^\d{4}-\d{2}-\d{2}$/.test(depart)) throw new Error('origin, destination (IATA) and depart_date (YYYY-MM-DD) required');
  // Aviasales Data API v2 latest prices
  let url=new URL('https://api.travelpayouts.com/v2/prices/latest');
  Object.entries({currency,origin,destination,beginning_of_period:depart.slice(0,7)+'-01',period_type:'month',one_way:ret?'false':'true',limit:'30',show_to_affiliates:'true',sorting:'price'}).forEach(([k,v])=>url.searchParams.set(k,v));
  let data=await tp(url),rows=Array.isArray(data.data)?data.data:[];
  rows=rows.filter(x=>!x.depart_date||x.depart_date.startsWith(depart));
  if(!rows.length){ // v1 cheap exact dates fallback
    url=new URL('https://api.travelpayouts.com/v1/prices/cheap');
    Object.entries({currency,origin,destination,depart_date:depart,...(ret?{return_date:ret}:{})}).forEach(([k,v])=>url.searchParams.set(k,v));
    data=await tp(url);
    const dest=data.data&&data.data[destination];
    rows=dest?Object.values(dest):[];
  }
  const offers=rows.map(x=>({price:x.price||x.value,airline:x.airline||'',flight_number:x.flight_number||'',departure_at:x.departure_at||x.depart_date||depart,return_at:x.return_at||x.return_date||ret||null,transfers:x.transfers??x.number_of_changes??0,link:x.link?('https://www.aviasales.com'+x.link):null})).filter(x=>x.price).sort((a,b)=>a.price-b.price);
  return {success:true,currency,origin,destination,depart_date:depart,return_date:ret||null,offers};
}
http.createServer(async(req,res)=>{
  const u=new URL(req.url,'http://x');
  if(u.pathname==='/health'){res.writeHead(200,{'Content-Type':'text/plain'});return res.end('ok');}
  if(u.pathname==='/api/config')return json(res,200,{marker:process.env.TRAVELPAYOUTS_MARKER||''});
  if(u.pathname==='/api/flights'){
    try{return json(res,200,await flights(u.searchParams));}
    catch(e){return json(res,502,{success:false,error:String(e.message||e),offers:[]});}
  }
  fs.readFile(file,(e,d)=>{if(e){res.writeHead(500);return res.end('error');}
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache'});res.end(d);});
}).listen(port,'0.0.0.0',()=>console.log('Tayyar on '+port));
