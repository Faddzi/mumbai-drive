// The seven cars. Names and badges are altered versions of real models.
// Specs are close to the real cars so each one drives differently; prices are in rupees.
// curve: engine torque (rpm, Nm). gearboxes: which transmissions the car can be driven with.

export const CARS = {
  padmani: {
    id: 'padmani', name: 'Premia Padmani', tier: 'Classic', price: 200000, style: 'classic', L: 3.95, W: 1.57,
    blurb: 'The old Bombay kaali-peeli favourite. 4-speed column shift, drum brakes, no power steering. Slow and honest.',
    mass: 920, wheelRadius: 0.29, wheelbase: 2.34, maxSteer: 0.45,
    ratios: [3.757, 2.169, 1.404, 1.0], reverse: 3.75, finalDrive: 4.1,
    idleRpm: 800, stallRpm: 400, redline: 5200, engineInertia: 0.2, clutchCapacity: 200, idleAssist: 1,
    curve: [[0, 0], [600, 40], [1000, 52], [2000, 64], [3000, 71], [4000, 68], [5000, 58], [5600, 40], [6000, 0]],
    grip: 0.74, brakeDecel: 7.0, aero: 0.48, drive: 'rwd', gearboxes: ['manual'],
    sound: { cyl: 4, tone: 520, vol: 1.1 }, parts: 0.7, colors: [0x161616, 0xf2c200, 0xe9e2cf, 0x2a5a8a], defaultColor: 0x161616,
    real: { top: 120, acc: 25 },
  },
  alta: {
    id: 'alta', name: 'Maruchi Alta 800', tier: 'Budget hatchback', price: 350000, style: 'hatch', L: 3.5, W: 1.48,
    blurb: 'Light, cheap to run and easy to park. A forgiving clutch: the classic first car.',
    mass: 835, wheelRadius: 0.27, wheelbase: 2.36, maxSteer: 0.47,
    ratios: [3.545, 1.904, 1.233, 0.911, 0.725], reverse: 3.272, finalDrive: 4.35,
    idleRpm: 850, stallRpm: 380, redline: 6200, engineInertia: 0.15, clutchCapacity: 220,
    curve: [[0, 0], [600, 38], [1000, 48], [2000, 60], [3500, 69], [5000, 63], [6000, 56], [6600, 44], [7000, 0]],
    grip: 0.85, brakeDecel: 9.0, aero: 0.36, drive: 'fwd', gearboxes: ['manual', 'auto'],
    sound: { cyl: 3, tone: 600, vol: 1 }, parts: 1, colors: [0xd23b2f, 0xf2f2f2, 0x9a9da3, 0x1e3f7a], defaultColor: 0xd23b2f,
    real: { top: 140, acc: 17 },
  },
  citi: {
    id: 'citi', name: 'Hondo Citi', tier: 'Family sedan', price: 1200000, style: 'sedan', L: 4.45, W: 1.7,
    blurb: 'Smooth 1.5 litre petrol that loves to rev. Comfortable, light clutch, a step up in speed.',
    mass: 1150, wheelRadius: 0.3, wheelbase: 2.6, maxSteer: 0.5,
    ratios: [3.142, 1.869, 1.235, 0.948, 0.727], reverse: 3.0, finalDrive: 4.3,
    idleRpm: 750, stallRpm: 380, redline: 6800, engineInertia: 0.28, clutchCapacity: 260,
    curve: [[0, 0], [600, 70], [1000, 100], [2000, 122], [3000, 133], [4300, 145], [5500, 140], [6600, 126], [7100, 100], [7400, 0]],
    grip: 0.9, brakeDecel: 9.5, aero: 0.42, idleAssist: 1, drive: 'fwd', gearboxes: ['manual', 'auto'],
    sound: { cyl: 4, tone: 700, vol: 0.85 }, parts: 2.2, colors: [0xe8e8e8, 0x6b1d1d, 0x2b2b2b, 0x8c8f94], defaultColor: 0xe8e8e8,
    real: { top: 180, acc: 11 },
  },
  scorpian: {
    id: 'scorpian', name: 'Mahendra Scorpian', tier: 'Diesel SUV', price: 1800000, style: 'suv', L: 4.45, W: 1.82,
    blurb: 'Big torquey diesel. Pulls from low revs, but it is heavy: brake early and take corners slowly.',
    mass: 1850, wheelRadius: 0.37, wheelbase: 2.68, maxSteer: 0.52,
    ratios: [4.03, 2.3, 1.42, 1.0, 0.79, 0.64], reverse: 3.8, finalDrive: 3.73,
    idleRpm: 750, stallRpm: 420, redline: 4300, engineInertia: 0.35, clutchCapacity: 450,
    curve: [[0, 0], [500, 150], [1000, 240], [1500, 310], [2800, 320], [3600, 285], [4100, 240], [4500, 0]],
    grip: 0.8, brakeDecel: 8.3, aero: 0.62, idleAssist: 1, drive: 'rwd', gearboxes: ['manual', 'auto'],
    sound: { cyl: 4, tone: 380, vol: 1.15, diesel: true }, parts: 2.8, colors: [0x2b2b2b, 0xf2f2f2, 0x6d6045, 0x8a1c1c], defaultColor: 0x2b2b2b,
    real: { top: 165, acc: 12 },
  },
  eklasse: {
    id: 'eklasse', name: 'Merzedes E-Klasse', tier: 'Luxury sedan', price: 8000000, style: 'sedan', L: 4.95, W: 1.86, Hs: 1.0,
    blurb: 'Quiet, fast and very comfortable. 9-speed automatic only, with paddles if you want them.',
    mass: 1780, wheelRadius: 0.33, wheelbase: 2.94, maxSteer: 0.5,
    ratios: [5.35, 3.24, 2.25, 1.64, 1.21, 1.0, 0.86, 0.72, 0.6], reverse: 4.8, finalDrive: 2.65,
    idleRpm: 700, stallRpm: 380, redline: 6300, engineInertia: 0.2, clutchCapacity: 700,
    curve: [[0, 0], [600, 150], [1000, 260], [1300, 370], [4000, 370], [5500, 330], [6200, 280], [6700, 0]],
    grip: 0.98, brakeDecel: 10, aero: 0.4, drive: 'rwd', gearboxes: ['auto'], paddles: true, vmax: 250,
    sound: { cyl: 4, tone: 650, vol: 0.55 }, parts: 9, colors: [0x101318, 0xc9ccd1, 0xf4f4f4, 0x23324a], defaultColor: 0x101318,
    real: { top: 250, acc: 6.2 },
  },
  nineeleven: {
    id: 'nineeleven', name: 'Porscha 9-Eleven', tier: 'Sports car', price: 20000000, style: 'coupe', L: 4.52, W: 1.85,
    blurb: 'Rear-engined flat-six. Huge grip and brakes, 8-speed paddle-shift gearbox. Lift off gently mid-corner.',
    mass: 1540, wheelRadius: 0.35, wheelbase: 2.45, maxSteer: 0.5,
    ratios: [4.89, 3.17, 2.15, 1.56, 1.18, 0.94, 0.76, 0.61], reverse: 4.0, finalDrive: 3.44,
    idleRpm: 800, stallRpm: 400, redline: 7500, engineInertia: 0.17, clutchCapacity: 900,
    curve: [[0, 0], [600, 200], [1000, 320], [1900, 530], [5000, 530], [6500, 470], [7500, 410], [8000, 0]],
    grip: 1.12, brakeDecel: 11.5, aero: 0.42, traction: 0.8, drive: 'rwd', gearboxes: ['auto'], paddles: true,
    sound: { cyl: 6, tone: 1100, vol: 1.2 }, parts: 18, colors: [0xe0c84a, 0xb8bcc2, 0x0d0d0d, 0x3b6ea8], defaultColor: 0xe0c84a,
    real: { top: 300, acc: 3.5 },
  },
  huracano: {
    id: 'huracano', name: 'Lambordini Huracano', tier: 'Supercar', price: 40000000, style: 'super', L: 4.52, W: 1.93,
    blurb: 'Screaming V10, all-wheel drive, 7-speed paddle shift. Very wide and low: mind the speed breakers.',
    mass: 1520, wheelRadius: 0.35, wheelbase: 2.62, maxSteer: 0.48,
    ratios: [3.133, 2.588, 1.958, 1.549, 1.268, 1.04, 0.856], reverse: 2.8, finalDrive: 3.9,
    idleRpm: 1000, stallRpm: 450, redline: 8500, engineInertia: 0.16, clutchCapacity: 1000,
    curve: [[0, 0], [700, 180], [1500, 330], [3000, 450], [4500, 520], [6500, 600], [8000, 560], [8500, 500], [9000, 0]],
    grip: 1.18, brakeDecel: 12, aero: 0.36, drive: 'awd', gearboxes: ['auto'], paddles: true,
    sound: { cyl: 10, tone: 1500, vol: 1.3 }, parts: 30, colors: [0x7bc142, 0xf07a10, 0xf4f4f4, 0x111111], defaultColor: 0x7bc142,
    real: { top: 325, acc: 3.0 },
  },
};

export const CAR_ORDER = ['padmani', 'alta', 'citi', 'scorpian', 'eklasse', 'nineeleven', 'huracano'];

export const rupees = n => (n < 0 ? '-' : '') + '₹' + Math.round(Math.abs(n)).toLocaleString('en-IN');
export function lakh(n) {
  if (n >= 1e7) return '₹' + (n / 1e7).toFixed(n % 1e7 ? 1 : 0) + ' crore';
  if (n >= 1e5) return '₹' + (n / 1e5).toFixed(n % 1e5 ? 1 : 0) + ' lakh';
  return rupees(n);
}
