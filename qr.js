/* Self-contained QR Code Model 2 encoder, byte mode, error-correction level L (versions 1–10). */
(() => {
  'use strict';
  const BLOCKS = [null,
    { groups: [[1, 19]], ecc: 7 }, { groups: [[1, 34]], ecc: 10 },
    { groups: [[1, 55]], ecc: 15 }, { groups: [[1, 80]], ecc: 20 },
    { groups: [[1, 108]], ecc: 26 }, { groups: [[2, 68]], ecc: 18 },
    { groups: [[2, 78]], ecc: 20 }, { groups: [[2, 97]], ecc: 24 },
    { groups: [[2, 116]], ecc: 30 }, { groups: [[2, 68], [2, 69]], ecc: 18 }
  ];
  const ALIGN = [null, [], [6,18], [6,22], [6,26], [6,30], [6,34], [6,22,38], [6,24,42], [6,26,46], [6,28,50]];
  const exp = new Uint8Array(512), log = new Uint8Array(256);
  for (let i=0, n=1; i<255; i++) { exp[i]=n; log[n]=i; n<<=1; if (n&256) n^=0x11d; }
  for (let i=255;i<512;i++) exp[i]=exp[i-255];
  const multiply=(x,y)=>x&&y?exp[log[x]+log[y]]:0;
  function generator(degree) { let poly=[1]; for(let i=0;i<degree;i++){const next=Array(poly.length+1).fill(0);poly.forEach((v,j)=>{next[j]^=v;next[j+1]^=multiply(v,exp[i]);});poly=next;}return poly; }
  function ecc(data, degree) { const divisor=generator(degree), result=Array(degree).fill(0); for(const byte of data){const factor=byte^result.shift();result.push(0);for(let i=0;i<degree;i++)result[i]^=multiply(divisor[i+1],factor);}return result; }
  function appendBits(bits, value, count) { for(let i=count-1;i>=0;i--)bits.push((value>>>i)&1); }
  function codewords(text) {
    const bytes=Array.from(new TextEncoder().encode(text)); let version=1, capacity=0;
    for(;version<=10;version++){capacity=BLOCKS[version].groups.reduce((sum,[count,len])=>sum+count*len,0);if(4+(version<10?8:16)+bytes.length*8<=capacity*8)break;}
    if(version>10)throw new Error('Text is too long for this QR code.');
    const bits=[];appendBits(bits,4,4);appendBits(bits,bytes.length,version<10?8:16);bytes.forEach(byte=>appendBits(bits,byte,8));
    const limit=capacity*8;for(let i=0;i<Math.min(4,limit-bits.length);i++)bits.push(0);while(bits.length%8)bits.push(0);
    const data=[];for(let i=0;i<bits.length;i+=8){let value=0;for(let j=0;j<8;j++)value=(value<<1)|bits[i+j];data.push(value);}
    for(let pad=0;data.length<capacity;pad++)data.push(pad%2?0x11:0xec);
    const blocks=[];let offset=0;for(const [count,length] of BLOCKS[version].groups)for(let n=0;n<count;n++){const part=data.slice(offset,offset+length);offset+=length;blocks.push({data:part,ecc:ecc(part,BLOCKS[version].ecc)});}
    const result=[];const maxData=Math.max(...blocks.map(block=>block.data.length));for(let i=0;i<maxData;i++)for(const block of blocks)if(i<block.data.length)result.push(block.data[i]);for(let i=0;i<BLOCKS[version].ecc;i++)for(const block of blocks)result.push(block.ecc[i]);
    return {version,bytes:result};
  }
  const maskBit=(mask,x,y)=>[
    (x+y)%2===0, y%2===0, x%3===0, (x+y)%3===0,
    (Math.floor(y/2)+Math.floor(x/3))%2===0,
    (x*y)%2+(x*y)%3===0, ((x*y)%2+(x*y)%3)%2===0,
    ((x+y)%2+(x*y)%3)%2===0
  ][mask];
  function formatBits(mask) { const data=(1<<3)|mask;let rem=data;for(let i=0;i<10;i++)rem=(rem<<1)^(((rem>>>9)&1)*0x537);return ((data<<10)|rem)^0x5412; }
  function matrixFor(version, bytes, mask) {
    const size=version*4+17, modules=Array.from({length:size},()=>Array(size).fill(false)), fixed=Array.from({length:size},()=>Array(size).fill(false));
    const set=(x,y,dark)=>{if(x>=0&&x<size&&y>=0&&y<size){modules[y][x]=!!dark;fixed[y][x]=true;}};
    const finder=(cx,cy)=>{for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const x=cx+dx,y=cy+dy;if(x>=0&&x<size&&y>=0&&y<size){const d=Math.max(Math.abs(dx),Math.abs(dy));set(x,y,d!==2&&d!==4);}}};
    finder(3,3);finder(size-4,3);finder(3,size-4);
    for(let i=8;i<size-8;i++){if(!fixed[6][i])set(i,6,i%2===0);if(!fixed[i][6])set(6,i,i%2===0);}
    for(const cy of ALIGN[version])for(const cx of ALIGN[version])if(!fixed[cy][cx])for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){const d=Math.max(Math.abs(dx),Math.abs(dy));set(cx+dx,cy+dy,d!==1);}
    const fmt=formatBits(mask);for(let i=0;i<15;i++){const bit=((fmt>>>i)&1)!==0;let x,y;if(i<6){x=8;y=i;}else if(i<8){x=8;y=i+1;}else{x=8;y=size-15+i;}set(x,y,bit);if(i<8){x=size-i-1;y=8;}else if(i<9){x=15-i;y=8;}else{x=14-i;y=8;}set(x,y,bit);}set(8,size-8,true);
    if(version>=7){let vbits=version;for(let i=0;i<12;i++)vbits=(vbits<<1)^(((vbits>>>11)&1)*0x1f25);for(let i=0;i<18;i++){const bit=((vbits>>>i)&1)!==0;const a=size-11+i%3,b=Math.floor(i/3);set(a,b,bit);set(b,a,bit);}}
    let bitIndex=0, upward=true;for(let right=size-1;right>=1;right-=2){if(right===6)right=5;for(let vert=0;vert<size;vert++){const y=upward?size-1-vert:vert;for(let j=0;j<2;j++){const x=right-j;if(fixed[y][x])continue;const bitIndexNow=bitIndex++;const value=bitIndexNow<bytes.length*8?((bytes[bitIndexNow>>>3]>>>(7-(bitIndexNow&7)))&1)!==0:false;modules[y][x]=value!==maskBit(mask,x,y);}}upward=!upward;}
    return modules;
  }
  function penalty(m) {
    const n=m.length;let score=0;
    for(let y=0;y<n;y++){let run=1;for(let x=1;x<n;x++){if(m[y][x]===m[y][x-1]){run++;if(run===5)score+=3;else if(run>5)score++;}else run=1;}for(let x=0;x<n-10;x++){const s=m[y].slice(x,x+11).map(Boolean).map(v=>v?'1':'0').join('');if(s==='10111010000'||s==='00001011101')score+=40;}}
    for(let x=0;x<n;x++){let run=1;for(let y=1;y<n;y++){if(m[y][x]===m[y-1][x]){run++;if(run===5)score+=3;else if(run>5)score++;}else run=1;}for(let y=0;y<n-10;y++){let s='';for(let k=0;k<11;k++)s+=m[y+k][x]?'1':'0';if(s==='10111010000'||s==='00001011101')score+=40;}}
    for(let y=0;y<n-1;y++)for(let x=0;x<n-1;x++)if(m[y][x]===m[y][x+1]&&m[y][x]===m[y+1][x]&&m[y][x]===m[y+1][x+1])score+=3;
    const dark=m.flat().filter(Boolean).length;score+=Math.floor(Math.abs(dark*100/(n*n)-50)/5)*10;return score;
  }
  function toSvg(text,{size=256,margin=4}={}) { const {version,bytes}=codewords(String(text)), choices=Array.from({length:8},(_,mask)=>matrixFor(version,bytes,mask)), matrix=choices.reduce((best,current)=>penalty(current)<penalty(best)?current:best), n=matrix.length, total=n+margin*2;let path='';for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(matrix[y][x])path+=`M${x+margin},${y+margin}h1v1h-1z`;return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${size}" height="${size}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="${total}" height="${total}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`; }
  window.DhobiQR={toSvg};
})();
