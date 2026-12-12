import {build} from './main.js';
const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d',{alpha:false}),image=ctx.createImageData(400,400),render=build();
let playing=!matchMedia('(prefers-reduced-motion: reduce)').matches,elapsed=0,last=-1,previous=performance.now();
function draw(now){
 if(playing&&!document.hidden)elapsed=(elapsed+Math.min(.1,(now-previous)/1000))%32;
 previous=now;const frame=Math.floor(elapsed*12);
 if(frame!==last){render(frame/12,image.data);ctx.putImageData(image,0,0);last=frame;}
 requestAnimationFrame(draw);
}
function toggle(){playing=!playing;previous=performance.now();}
canvas.addEventListener('click',toggle);window.addEventListener('keydown',e=>{if(e.code==='Space'){e.preventDefault();if(!e.repeat)toggle();}});
requestAnimationFrame(draw);
