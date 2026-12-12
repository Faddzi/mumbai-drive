import { Car } from '../src/car.js';
const dt=1/60;
function run(name, fn, secs){ const c=new Car({x:0,z:0,heading:0}); c.ignition(); let t=0; const ctl={throttle:0,brake:0,clutch:1,steer:0,handbrake:false};
 for(;t<1;t+=dt) c.update(dt,ctl); c.requestGear(1,1);
 const log=[]; for(let i=0;t<secs;t+=dt,i++){ fn(c,ctl,t-1); c.update(dt,ctl); if(i%30==0) log.push(`${(t-1).toFixed(1)}s rpm=${c.rpm|0} kmh=${c.speedKmh.toFixed(1)} g=${c.gear} run=${c.running}`); }
 console.log('==',name, 'stalls',c.stalls, c.lastStallCause); console.log(log.join('\n'));}
run('slow release no gas', (c,ctl,t)=>{ctl.clutch=Math.max(0,1-t/3);}, 7);
run('fast release no gas', (c,ctl,t)=>{ctl.clutch=t<0.1?1:0;}, 3);
run('pull away and shift', (c,ctl,t)=>{ if(t<1.5){ctl.clutch=Math.max(0,1-t/1.5); ctl.throttle=0.3;} else if(t<5){ctl.throttle=1;ctl.clutch=0;} else if(t<5.4){ctl.throttle=0;ctl.clutch=1; if(t>5.2&&c.gear==1)c.requestGear(2,1);} else {ctl.clutch=Math.max(0,1-(t-5.4)/0.6); ctl.throttle=1;} }, 14);
run('brake to stop in gear', (c,ctl,t)=>{ if(t<4){ctl.clutch=Math.max(0,1-t/1.5); ctl.throttle=0.5;} else {ctl.throttle=0;ctl.brake=0.6;} }, 9);
