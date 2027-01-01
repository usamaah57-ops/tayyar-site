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
const googleCache=new Map(); const GOOGLE_TTL=12*60*60*1000;
async function googleFlights(q){
  const origin=(q.get('origin')||'').toUpperCase(),destination=(q.get('destination')||'').toUpperCase();
  const depart=q.get('depart_date')||'',ret=q.get('return_date')||'';
  const adults=Math.min(9,Math.max(1,parseInt(q.get('adults')||'1',10)||1));
  const children=Math.min(8,Math.max(0,parseInt(q.get('children')||'0',10)||0));
  const infants=Math.min(adults,Math.max(0,parseInt(q.get('infants')||'0',10)||0));
  const cabin={economy:1,premium:2,business:3,first:4}[q.get('cabin')||'economy']||1;
  const validDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&!isNaN(Date.parse(d))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d;
  if(!/^[A-Z]{3}$/.test(origin)||!/^[A-Z]{3}$/.test(destination)||origin===destination||!validDate(depart)||(ret&&(!validDate(ret)||ret<depart))){const e=new Error('origin, destination (different IATA codes), valid depart_date and return_date >= depart_date required');e.status=400;throw e;}
  if(!process.env.SERPAPI_KEY){const e=new Error('SERPAPI_KEY not set');e.status=503;e.configured=false;throw e;}
  const key=[origin,destination,depart,ret,adults,children,infants,cabin].join('|');
  const hit=googleCache.get(key);
  if(hit&&Date.now()-hit.at<GOOGLE_TTL)return {...hit.data,cached:true};
  const url=new URL('https://serpapi.com/search.json');
  Object.entries({engine:'google_flights',departure_id:origin,arrival_id:destination,outbound_date:depart,type:ret?'1':'2',currency:'USD',hl:'en',gl:'iq',adults:String(adults),children:String(children),infants_on_lap:String(infants),travel_class:String(cabin),api_key:process.env.SERPAPI_KEY}).forEach(([k,v])=>url.searchParams.set(k,v));
  if(ret)url.searchParams.set('return_date',ret);
  let r,data;
  try{r=await fetch(url,{signal:AbortSignal.timeout(20000)});data=await r.json().catch(()=>({}));}
  catch(e){const err=new Error('Google Flights price lookup failed');err.status=502;throw err;}
  if(!r.ok||data.error){const err=new Error('Google Flights price lookup failed');err.status=502;throw err;}
  const raw=[...(data.best_flights||[]),...(data.other_flights||[])];
  const seen=new Set();
  const offers=raw.filter(x=>x&&x.price).map(x=>{
    const legs=Array.isArray(x.flights)?x.flights:[];
    return {price:x.price,currency:'USD',airlines:[...new Set(legs.map(l=>l.airline).filter(Boolean))],
      departure:legs[0]&&legs[0].departure_airport?{id:legs[0].departure_airport.id||'',name:legs[0].departure_airport.name||'',time:legs[0].departure_airport.time||''}:null,
      arrival:legs.length&&legs[legs.length-1].arrival_airport?{id:legs[legs.length-1].arrival_airport.id||'',name:legs[legs.length-1].arrival_airport.name||'',time:legs[legs.length-1].arrival_airport.time||''}:null,
      duration_minutes:x.total_duration||null,stops:Math.max(0,legs.length-1),type:x.type||null};
  }).filter(x=>!seen.has(x.price+'|'+x.airlines.join(',')+'|'+(x.departure&&x.departure.time))&&seen.add(x.price+'|'+x.airlines.join(',')+'|'+(x.departure&&x.departure.time)))
    .sort((a,b)=>a.price-b.price).slice(0,10);
  const out={success:true,configured:true,source:'Google Flights via SerpApi',currency:'USD',origin,destination,depart_date:depart,return_date:ret||null,adults,children,infants,cheapest:offers[0]||null,offers,google_flights_url:(data.search_metadata&&data.search_metadata.google_flights_url)||null,cached:false};
  if(googleCache.size>=500)googleCache.delete(googleCache.keys().next().value);
  googleCache.set(key,{at:Date.now(),data:out});
  return out;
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
  if(u.pathname==='/googlef5b0488d4dc2cedf.html'){res.writeHead(200,{'Content-Type':'text/html'});return res.end('google-site-verification: googlef5b0488d4dc2cedf.html');}
  if(u.pathname==='/api/google-flights'){
    try{return json(res,200,await googleFlights(u.searchParams));}
    catch(e){return json(res,e.status||502,{success:false,configured:!!process.env.SERPAPI_KEY,error:String(e.message||e),offers:[],cheapest:null});}
  }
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
