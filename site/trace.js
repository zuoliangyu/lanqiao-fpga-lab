export function paint(canvas, frame, cursorX) {
  const {rows,channels}=frame;
  const w=canvas.clientWidth,h=canvas.clientHeight,dpr=window.devicePixelRatio||1;
  if(!w||!rows.length)return '';
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  }
  const ctx=canvas.getContext('2d');
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
  const start=rows[0][0],last=rows.at(-1)[0],span=Math.max(last-start,1);
  const left=118,right=w-18,track=(h-34)/channels.length;
  const x=t=>left+(t-start)*(right-left)/span;
  function line(x1,y1,x2,y2,color){
    ctx.strokeStyle=color;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke()
  }
  ctx.lineWidth=1;ctx.font='12px Consolas, monospace';
  const columns=w>660?6:w>490?3:2;
  const format=t=>span>=50000?+(t/50000).toFixed(4)+' ms':span>=50?+(t/50).toFixed(2)+' µs':t+' 拍';
  for(let i=0;i<=columns;i++){
    let px=left+(right-left)*i/columns;
    line(px,25,px,h,'#dbe6df');
    ctx.fillStyle='#536b69';ctx.textAlign=i===0?'left':i===columns?'right':'center';
    if(last>start||i===0)ctx.fillText(format(start+Math.round(span*i/columns)),px,17)
  }
  let index=rows.length-1;
  const hover=cursorX!==null&&cursorX>=left&&cursorX<=right;
  if(hover)while(index>0&&x(rows[index][0])>cursorX)index--;
  const [t,bits]=rows[index];
  channels.forEach((pin,i)=>{
    const mid=29+track*(i+.5),amp=Math.min(12,track*.29);
    const y=b=>mid+((b>>i)&1?-amp:amp);
    const color=i===0?'#a16318':'#11796b';
    ctx.lineWidth=1;line(left,mid+amp,right,mid+amp,'#e3eae6');
    ctx.fillStyle='#254b4b';ctx.textAlign='left';ctx.fillText(pin.length>13?pin.slice(0,5)+'…'+pin.slice(-7):pin,6,mid+4,90);
    ctx.fillStyle=color;ctx.fillText((bits>>i)&1,101,mid+4);
    ctx.strokeStyle=color;ctx.lineWidth=1.7;ctx.beginPath();ctx.moveTo(left,y(rows[0][1]));
    for(let k=1;k<rows.length;k++){
      if(((rows[k-1][1]^rows[k][1])>>i)&1){
        const xx=x(rows[k][0]);ctx.lineTo(xx,y(rows[k-1][1]));ctx.lineTo(xx,y(rows[k][1]));
      }
    }
    ctx.lineTo(right,y(rows.at(-1)[1]));ctx.stroke()
  });
  if(hover)line(x(t),25,x(t),h,'#637c80');
  return (hover?'光标 ':'末点 ')+t.toLocaleString('en-US')+' 拍　'+rows.length+' / 512'
}

export function toVCD({rows,channels,stride}){
  const ids=channels.map((_,i)=>'s'+i);
  let lines=['$timescale 1 ns $end','$comment Sampled CT137A ports, nominal step '+stride+' cycles $end','$scope module top $end'];
  channels.forEach((name,i)=>lines.push('$var wire 1 '+ids[i]+' '+'ch'+i+'_'+name.replace(/[^a-zA-Z0-9_]/g,'_')+' $end'));
  lines.push('$upscope $end','$enddefinitions $end');
  let prev;
  for(const [cycle,bits] of rows){
    lines.push('#'+(BigInt(cycle)*20n));
    if(prev===undefined)lines.push('$dumpvars');
    ids.forEach((id,i)=>{if(prev===undefined||((bits^prev)>>i)&1)lines.push(((bits>>i)&1)+id)});
    if(prev===undefined)lines.push('$end');
    prev=bits
  }
  return lines.join('\n')+'\n'
}
