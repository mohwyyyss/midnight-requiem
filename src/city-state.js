export function cityState() {
  return {
    weather: 'Clear', weatherLock: null, daylight: 0, clock: 21, mission: 0, delivered: false, distanceDriven: 0,
    civilians: Array.from({ length: 6 }, (_, i) => ({ x: (i % 2 ? -1 : 1) * 10, z: 32 - i * 11, direction: i % 2 ? 1 : -1, hp: 60 })),
    traffic: Array.from({ length: 6 }, (_, i) => ({ x: (i % 2 ? -1 : 1) * 54, z: -45 + i * 16, yaw: i % 2 ? 0 : Math.PI, speed: 7 + i * .3 })),
    props: [{ x: 8, z: -4, hp: 40, kind: 'barrel' }, { x: -12, z: -18, hp: 40, kind: 'barrel' }, { x: 9, z: 26, hp: 50, kind: 'crate' }]
  };
}
export function updateCity(s, dt) {
  const c = s.city;
  c.clock = (21 + s.time / 15) % 24;
  c.daylight = Math.max(0, Math.sin((c.clock - 6) / 24 * Math.PI * 2));
  // Round 45: T cycles the weather manually (rain / fog / clear); while a
  // manual pick is locked the 60-second auto-cycle stands down.
  c.weather = c.weatherLock || ['Clear', 'Rainy', 'Foggy'][Math.floor(s.time / 60) % 3];
  for (const n of c.civilians) {
    if (n.hp <= 0) continue;
    const panic = s.wanted > 0 && Math.hypot(n.x - s.player.x, n.z - s.player.z) < 25;
    n.z += n.direction * dt * (panic ? 4 : 1.1);
    if (Math.abs(n.z) > 34) { n.z = Math.sign(n.z) * 34; n.direction *= -1; }
  }
  for (const t of c.traffic) {
    t.z += Math.cos(t.yaw) * t.speed * dt;
    if (Math.abs(t.z) > 70) t.z *= -.98;
  }
  if (s.player.car >= 0) {
    const car = s.cars[s.player.car]; c.distanceDriven += Math.abs(car.speed) * dt;
    for (const n of c.civilians) if (n.hp > 0 && Math.hypot(n.x-car.x,n.z-car.z)<1.8 && Math.abs(car.speed)>4) { n.hp=0; s.wanted=Math.min(5,s.wanted+1);s.wantedTime=35;s.notice='Hit a civilian · wanted level raised';s.noticeTime=4; }
    for (const t of c.traffic) if (Math.hypot(t.x-car.x,t.z-car.z)<2.2 && Math.abs(car.speed)>3) { car.speed *= -.35;s.player.hp=Math.max(1,s.player.hp-8);s.wanted=Math.min(5,s.wanted+1);s.wantedTime=35;s.notice='Traffic collision · wanted level raised';s.noticeTime=4; }
  }
  if (!c.mission && s.player.car >= 0) { c.mission = 1; s.notice = 'Mission: deliver the car to the gold marker in the south'; s.noticeTime = 5; }
  if (c.mission === 1 && s.player.car >= 0 && Math.hypot(s.player.x, s.player.z - 52) < 7) {
    c.mission = 2; c.delivered = true; s.score += 500; s.player.armor = 100; s.notice = 'Car delivered · +500 pts · now hunt 6 demons'; s.noticeTime = 5;
  }
  if (c.mission === 2 && s.kills >= 6) { c.mission = 3; s.score += 750; s.notice = 'District cleared · mission complete · +750 pts'; s.noticeTime = 5; }
}
export function cycleWeather(s) {
  const order = ['Clear', 'Rainy', 'Foggy', 'Auto'];
  const current = s.city.weatherLock ? order.indexOf(s.city.weatherLock) : 3;
  const next = order[(current + 1) % order.length];
  s.city.weatherLock = next === 'Auto' ? null : next;
  s.notice = next === 'Auto' ? 'Weather: auto cycle' : `Weather set: ${next}`; s.noticeTime = 3;
  return next;
}
