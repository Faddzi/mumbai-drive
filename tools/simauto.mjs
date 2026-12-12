import { Car } from '../src/car.js';
const c=new Car({x:0,z:0,heading:0}); c.setTransmission('auto'); c.ignition(); const dt=1/60; const ctl={throttle:0,brake:1,clutch:0,steer:0,handbrake:false};
for(let t=0;t<1;t+=dt)c.update(dt,ctl); c.requestAutoMode('D');
for(let t=0;t<2;t+=dt)c.update(dt,ctl); console.log('held on brake', c.rpm|0, c.speedKmh.toFixed(1), c.running);
ctl.brake=0; for(let t=0;t<4;t+=dt)c.update(dt,ctl); console.log('creep', c.rpm|0, c.speedKmh.toFixed(1), c.gear);
ctl.throttle=1; for(let t=0;t<15;t+=dt){c.update(dt,ctl);} console.log('full', c.rpm|0, c.speedKmh.toFixed(1), c.gear);
ctl.throttle=0; ctl.brake=1; for(let t=0;t<6;t+=dt)c.update(dt,ctl); console.log('stop', c.rpm|0, c.speedKmh.toFixed(1), c.gear, c.running);
