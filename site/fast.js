// Sparse simulation: only visit fan-out of changed nets. No use of signal names.
export function makeFast({op,f,v,clrn,ram=[]}) {
  const n=op.length/8, r=f.length/6, count=n+r+ram.length, sink=v.length-1;
  if(!r&&!ram.length)return null;
  const edges=Array.from(v,()=>new Set());
  for(let i=0;i<n;i++){
    for(let k=0;k<5;k++)edges[op[8*i+k]].add(i);
  }
  for(let j=0;j<r;j++){
    for(let k=0;k<6;k++)if(k!==2)edges[f[6*j+k]].add(n+j);
    edges[clrn[j]].add(n+j);
  }
  ram.forEach(({we,addrA,addrB,di},j)=>{
    for(const id of [we,di,...addrA,...addrB])edges[id].add(n+r+j)
  });
  const offset=new Uint32Array(v.length+1),list=[];
  edges.forEach((s,i)=>{offset[i]=list.length;for(const o of s)list.push(o)});
  offset[v.length]=list.length;
  const dest=Uint32Array.from(list);
  const marks=new Uint8Array(count),todo=new Uint32Array(n+1),sequential=new Uint32Array(r+ram.length+1);
  const changes=new Uint32Array(r+ram.length+1);
  let head=0,tail=0,size=0;
  function enqueue(i){
    if(marks[i])return;
    marks[i]=1;
    if(i<n){todo[tail]=i;if(++tail===todo.length)tail=0}
    else sequential[size++]=i;
  }
  function signal(id){
    for(let p=offset[id],end=offset[id+1];p<end;p++)enqueue(dest[p]);
  }
  function settle(){
    let limit=Math.max(count*64,4096);
    do{
      while(head!==tail){
        if(--limit<0)throw Error('组合逻辑未稳定，请检查反馈路径。');
        const i=todo[head];if(++head===todo.length)head=0;marks[i]=0;
        const k=i*8,ab=v[op[k]]|(v[op[k+1]]<<1),m=op[k+5];
        const sum=m>>(ab|(v[op[k+2]]<<2)|(v[op[k+3]]<<3))&1;
        let pin=op[k+6];
        if(pin!==sink&&sum!==v[pin]){v[pin]=sum;signal(pin)}
        pin=op[k+7];
        if(pin!==sink){
          const carry=m>>(ab|(v[op[k+4]]<<2))&1;
          if(v[pin]!==carry){v[pin]=carry;signal(pin)}
        }
      }
      // Only stable reset nets can clear registers. Never act on delta-cycle glitches.
      for(let j=0;j<size;j++){
        const idx=sequential[j]-n;
        if(idx<r&&!v[clrn[idx]]){
          const q=f[6*idx+2];
          if(v[q]){v[q]=0;signal(q)}
        }
      }
    }while(head!==tail)
  }
  function address(a){let t=0;for(let k=a.length-1;k>=0;k--)t=t*2+v[a[k]];return t}
  function advance(steps){
    while(steps-->0){
      settle();
      if(!size)break;
      let changed=0;
      for(let j=0;j<size;j++){
        const i=sequential[j],idx=i-n;marks[i]=0;
        if(idx<r){
          const k=idx*6;
          if(!v[f[k+1]]||!v[clrn[idx]])continue;
          const q=f[k+2],value=v[f[k+3]]?0:v[f[k+4]]?v[f[k+5]]:v[f[k]];
          if(value!==v[q])changes[changed++]=q;
        }else{
          const b=ram[idx-r];
          if(v[b.we])b.storage[address(b.addrA)]=v[b.di];
          if(b.storage[address(b.addrB)]!==v[b.q])changes[changed++]=b.q
        }
      }
      size=0;
      // Commit all Q outputs together, then propagate their fan-out.
      for(let j=0;j<changed;j++){
        const q=changes[j];v[q]^=1;signal(q);
      }
    }
  }
  function reset(){
    size=head=tail=0;marks.fill(0);
    for(let i=0;i<count;i++)enqueue(i);
    settle()
  }
  return {advance,settle,reset,set:signal}
}
