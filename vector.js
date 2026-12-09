(function(root){
'use strict';
// Approximate editable monochrome geometry using contiguous ink runs.
// No embedded raster; bounded grid keeps generated SVG reasonably small.
function vectorize(rgba,w,h,paper,ink,threshold=.42){
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>1024*1024||rgba.length!==w*h*4)throw Error('Invalid image dimensions');
 const rgb=s=>{if(!/^#[0-9a-f]{6}$/i.test(s))throw Error('Invalid color');return [1,3,5].map(i=>parseInt(s.slice(i,i+2),16))};
 const p=rgb(paper),k=rgb(ink),d=k.map((n,i)=>n-p[i]),den=d.reduce((s,n)=>s+n*n,0);
 if(!den)throw Error('Paper and ink colors must differ');
 const isInk=(x,y)=>{const i=(y*w+x)*4;return rgba[i+3]>127&&d.reduce((s,n,j)=>s+(rgba[i+j]-p[j])*n,0)/den>=threshold};
 let path='';
 for(let y=0;y<h;y++)for(let x=0;x<w;){if(!isInk(x,y)){x++;continue;}const start=x;while(x<w&&isInk(x,y))x++;path+='M'+start+' '+y+'h'+(x-start)+'v1h-'+(x-start)+'Z';}
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'"><rect width="'+w+'" height="'+h+'" fill="'+paper+'"/><path fill="'+ink+'" d="'+path+'"/></svg>';
}
if(typeof module==='object'&&module.exports)module.exports={vectorize};else root.SketchVector={vectorize};
})(globalThis);