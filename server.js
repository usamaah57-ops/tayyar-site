const http=require('http'),fs=require('fs'),path=require('path');
const port=process.env.PORT||3000;
const file=path.join(__dirname,'index.html');
http.createServer((req,res)=>{
  if(req.url==='/health'){res.writeHead(200,{'Content-Type':'text/plain'});return res.end('ok');}
  fs.readFile(file,(e,d)=>{if(e){res.writeHead(500);return res.end('error');}
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache'});res.end(d);});
}).listen(port,'0.0.0.0',()=>console.log('Tayyar on '+port));
