const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'site'),port=Number(process.env.PORT||8138);
const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.vo':'text/plain'};
http.createServer((request,response)=>{
  let name;
  try{name=decodeURIComponent(new URL(request.url,'http://localhost').pathname)}catch{return response.writeHead(400).end()}
  if(name==='/')name='/index.html';
  if(!/^\/(?:samples\/)?[A-Za-z0-9_-]+\.(html|js|css|vo)$/.test(name))return response.writeHead(404).end();
  fs.readFile(path.join(root,name),(err,body)=>{
    if(err)return response.writeHead(404).end();
    response.writeHead(200,{'Content-Type':types[path.extname(name)]+'; charset=utf-8','X-Content-Type-Options':'nosniff','Cache-Control':'no-store'});response.end(body)
  })
}).listen(port,'127.0.0.1',()=>console.log('CT137A FPGA 实验台　http://127.0.0.1:'+port));
