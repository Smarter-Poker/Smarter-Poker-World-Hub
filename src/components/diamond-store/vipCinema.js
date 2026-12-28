import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const tau = Math.PI * 2;
const clamp = (t) => Math.min(1, Math.max(0, t));
const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x));
function engraving(font) {
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 1024;
  const c = canvas.getContext('2d');
  const steel = c.createLinearGradient(0, 0, 320, 1024);
  ['#774423', '#ffcb70', '#fffbe9', '#aa662a', '#fff5c8', '#d29443', '#ffedbf'].forEach((s, i) =>
    steel.addColorStop(i / 6, s)
  );
  const enamel = c.createRadialGradient(400, 220, 20, 640, 460, 900);
  enamel.addColorStop(0, '#234474');
  enamel.addColorStop(0.5, '#07162e');
  enamel.addColorStop(1, '#010307');
  c.fillStyle = enamel;
  c.fillRect(0, 0, 1600, 1024);
  const label = (s, x, y, size, family = font) => {
    c.textAlign = 'center';
    c.font = '900 ' + size + 'px ' + family;
    for (let d = 12; d; d--) {
      c.fillStyle = d > 9 ? '#010611' : '#69401f';
      c.fillText(s, x, y + d);
    }
    c.fillStyle = steel;
    c.fillText(s, x, y);
  };

  c.save();
  c.translate(1200, 515);
  for (let j = 0; j < 200; j++) {
    c.rotate(0.0314);
    c.beginPath();
    c.ellipse(70, 0, 840, 200, 0, 0, tau);
    c.strokeStyle = '#cfb48144';
    c.lineWidth = 1;
    c.stroke();
  }
  c.restore();
  c.strokeStyle = steel;
  for (let i of [22, 44, 57]) {
    c.beginPath();
    c.roundRect(i, i, 1600 - i * 2, 1024 - i * 2, 72);
    c.lineWidth = i === 22 ? 12 : 3;
    c.stroke();
  }
  label('S M A R T E R . P O K E R', 800, 202, 64);
  label('VIP', 510, 668, 310);
  label('♠', 1200, 720, 620, 'Arial');
  label('D I A M O N D    C L U B', 800, 907, 55);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}
function brilliant() {
  const v = [],
    colors = [];
  function point(i, r, y) {
    return [Math.sin((i * tau) / 16) * r, y, Math.cos((i * tau) / 16) * r];
  }
  function tri(a, b, c, i) {
    v.push(...a, ...b, ...c);
    const col = new T.Color(
      [0x0695ff, 0x8dfcff, 0x0241bd, 0xebffff, 0x106aff, 0x0b319e, 0x59dbff][i % 7]
    );
    for (let j = 0; j < 3; j++) colors.push(...col.toArray());
  }
  for (let i = 0; i < 16; i++) {
    const a = point(i, 1, 0.19),
      b = point(i + 1, 1, 0.19),
      u = point(i + 0.5, 0.56, 0.52),
      w = point(i - 0.5, 0.56, 0.52),
      d = point(i + 0.5, 0.7, -0.17);
    tri(a, b, u, i);
    tri(a, u, w, i + 2);
    tri(u, w, [0, 0.52, 0], i + 3);
    const e = point(i - 0.5, 0.7, -0.17),
      f = point(i, 0.38, -0.54);
    tri(a, b, d, i + 4);
    tri(a, d, e, i + 1);
    tri(d, e, f, i + 6);
    tri(f, d, point(i + 1, 0.38, -0.54), i + 2);
    tri(f, point(i + 1, 0.38, -0.54), [0, -0.9, 0], i + 1);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

export function launch(canvas, change, finish, image, font) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(40, 1, 0.05, 60);
  camera.position.z = 8;
  const studio = new T.Scene();
  studio.background = new T.Color(0x081027);
  for (let i = 0; i < 16; i++) {
    const box = new T.Mesh(
      new T.PlaneGeometry(i % 3 ? 1 : 4, 10),
      new T.MeshBasicMaterial({ color: i % 3 === 0 ? 0xffdca6 : i % 3 === 1 ? 0xffffff : 0x3b91ff })
    );
    box.position.set(6 * Math.cos(i * 0.393), Math.sin(i * 7) * 4, 6 * Math.sin(i * 0.393));
    box.lookAt(0, 0, 0);
    studio.add(box);
  }
  const pm = new T.PMREMGenerator(renderer),
    environment = pm.fromScene(studio, 0.025);
  scene.environment = environment.texture;
  const key = new T.PointLight(0xffefdb, 72);
  scene.add(key);
  const side = new T.PointLight(0x448bff, 98);
  side.position.set(-3, 2, 2);
  scene.add(side);
  const gold = new T.MeshStandardMaterial({ color: 0xffbf60, metalness: 0.92, roughness: 0.22 });
  const face = (map) => new T.MeshStandardMaterial({ map, metalness: 0.55, roughness: 0.31 });
  // Use the actual classic spade inlay from the Club Arena tournament lobby.
  const art = document.createElement('canvas');
  art.width = art.height = 896;
  art.getContext('2d').drawImage(image, 189, 189, 874, 874, 0, 0, 896, 896);
  const map = new T.CanvasTexture(art);
  map.colorSpace = T.SRGBColorSpace;
  const chipFace = new T.MeshStandardMaterial({ map, metalness: 0.25, roughness: 0.47 });
  const silver = new T.MeshStandardMaterial({ color: 0x8299b8, metalness: 0.92, roughness: 0.23 });
  const cardFace = face(engraving(font));
  const chip = new T.Group();
  const core = new T.Mesh(new T.CylinderGeometry(1, 1, 0.19, 72), [silver, chipFace, chipFace]);
  core.rotation.x = Math.PI / 2;
  core.rotation.y = Math.PI / 2;
  chip.add(core);
  const rim = new T.Mesh(new T.TorusGeometry(0.98, 0.028, 8, 72), silver);
  rim.position.z = 0.086;
  chip.add(rim);
  // Internal facet reflections are folded through the crown and pavilion.
  const gem = new T.Mesh(
    brilliant(),
    new T.ShaderMaterial({
      side: T.DoubleSide,
      vertexColors: true,
      vertexShader: `varying vec3 P,N,C,eyeDir;
 void main(){P=position;N=normal;C=color;eyeDir=(vec4(cameraPosition-modelMatrix[3].xyz,0.)*modelMatrix).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 P,N,C,eyeDir;
 void main(){
 vec3 eye=normalize(eyeDir);
 vec3 n=normalize(N);if(dot(n,eye)<0.)n=-n;
 vec3 v=refract(-eye,n,.414);
 vec3 col=vec3(.015,.11,.44);
 vec3 pt=P;
 for(int j=0;j<5;j++){
 pt+=v*.84;
 float a=floor(atan(pt.z,pt.x)*2.54648+.5)*.392699;
 vec3 wall=normalize(vec3(cos(a),sign(pt.y-.07)*.88,sin(a)));
 v=reflect(v,wall);pt*=.65;
 float light=pow(abs(dot(v,normalize(vec3(.23,.94,.3)))),12.);
 float cut=smoothstep(.83,1.,abs(sin(a*3.+v.y*5.+v.x*4.)));
 col+=vec3(.09,.39,.69)*cut*.53+vec3(.73,.97,1.)*light*.87;}
 float glint=pow(abs(dot(reflect(-eye,n),normalize(vec3(-.7,.3,.7)))),18.);
 gl_FragColor=vec4(col*(.52+.52*C)+glint+vec3(.12,.24,.45)*pow(1.-abs(dot(eye,n)),3.),1.);
 }`,
    })
  );
  gem.add(
    new T.LineSegments(
      new T.EdgesGeometry(gem.geometry, 1),
      new T.LineBasicMaterial({ color: 0xb4e9ff, transparent: true, opacity: 0.48 })
    )
  );
  const card = new T.Mesh(new RoundedBoxGeometry(3.16, 1.994, (3.16 * 0.76) / 85.6, 5, 0.012), [
    gold,
    gold,
    gold,
    gold,
    cardFace,
    cardFace,
  ]);
  const heroes = [chip, gem, card];
  scene.add(...heroes);
  const swarm = heroes.slice(0, 2).map((obj) =>
    Array.from({ length: 25 }, () => {
      const m = obj.clone();
      scene.add(m);
      return m;
    })
  );
  // A continuous spiral of embers, then outward acceleration at each impact.
  const dots = new T.BufferGeometry(),
    positions = new Float32Array(3600 * 3);
  for (let i = 0; i < positions.length; i++) positions[i] = Math.random();
  dots.setAttribute('position', new T.BufferAttribute(positions, 3));
  // Concentric light trails follow a tilted orbit. Their heads travel
  // ahead of the shock front and the tails thin away into the dust.
  const ribbons = new T.Group();
  scene.add(ribbons);
  for (let j = 0; j < 26; j++) {
    const pts = [],
      colors = [];
    for (let l = 0; l <= 88; l++) {
      const a = l / 88,
        h = a * 2.7 + j * 2.4,
        r = 1.5 + (j % 8) * 0.35 + a * 0.6;
      pts.push(new T.Vector3(Math.cos(h) * r, Math.sin(h) * r, 0.15 * Math.cos(a * 3)));
      colors.push(a ** 3, a ** 3 * 0.64, a ** 3 * 0.28);
    }
    const geo = new T.BufferGeometry().setFromPoints(pts);
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    const line = new T.Line(
      geo,
      new T.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      })
    );
    line.rotation.x = 0.48 + j * 0.021;
    line.rotation.z = j;
    line.rotation.y = 0.28;
    ribbons.add(line);
  }
  const time = { value: 0 },
    burst = { value: 0 },
    ice = { value: 0 };
  const stars = new T.Points(
    dots,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { time, burst, ice },
      vertexShader: `uniform float time,burst; varying float intensity;
 void main(){
 float s=position.x;float a=position.y*6.283+time*(.22+s*.5)+s*6.;
 float r=.35+5.*s*s+burst*(.45+position.z)*3.;
 vec3 p=vec3(cos(a)*r,sin(a)*r,-4.+position.z*5.+burst*2.);
 vec4 q=modelViewMatrix*vec4(p,1.);
 intensity=(.4+.6*pow(abs(sin(time*2.+position.z*200.)),10.))*(.15+.85*position.z);
 gl_PointSize=(1.+pow(position.y,9.)*10.)*(1.+burst*2.)*8./-q.z;
 gl_Position=projectionMatrix*q;}`,
      fragmentShader: `uniform float ice; varying float intensity;void main(){float d=length(gl_PointCoord-.5);float f=pow(max(0.,1.-2.*d),2.);gl_FragColor=vec4(mix(vec3(1.,.63,.29),vec3(.25,.72,1.),ice),f*intensity);}`,
    })
  );
  stars.frustumCulled = false;
  scene.add(stars);
  let viewH, viewW;
  function size() {
    camera.aspect = innerWidth / innerHeight;
    viewH = Math.max(5.8, 4.55 / camera.aspect);
    viewW = viewH * camera.aspect;
    camera.fov = (360 / Math.PI) * Math.atan(viewH / 16);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.setSize(innerWidth, innerHeight, false);
  }
  size();
  window.addEventListener('resize', size);
  function target(selector) {
    const b = document.querySelector(selector)?.getBoundingClientRect();
    return b?.width
      ? [
          ((b.left + b.width / 2 - innerWidth / 2) * viewW) / innerWidth,
          ((innerHeight / 2 - b.top - b.height / 2) * viewH) / innerHeight,
        ]
      : [0, viewH / 2];
  }
  let frame,
    previous = -1,
    begin;
  function draw(now) {
    if (begin === undefined) begin = now;
    const t = (now - begin) / 1000;
    const i = Math.min(2, Math.floor(t / 3.25)),
      u = t - i * 3.25;
    if (t >= 11.4) {
      finish();
      return;
    }
    if (t >= 9.67) {
      if (previous !== 3) {
        previous = 3;
        change(3);
      }
    } else if (i !== previous) {
      previous = i;
      change(i);
    }
    const hit = Math.max(0, u - 0.56);
    const flash = Math.exp(-hit * 3.6) * smooth((u - 0.3) * 4);
    time.value = t;
    burst.value = hit * 4 * Math.exp(-hit * 1.7);
    ice.value = i === 1 ? 1 : 0;
    ribbons.rotation.z = t * 1.1;
    ribbons.rotation.x = 0.5 * Math.sin(t * 1.3);
    ribbons.scale.setScalar(0.25 + smooth(u / 0.65) * 0.65 + burst.value * 0.7);
    for (const line of ribbons.children) {
      line.material.opacity = (0.55 + flash * 0.45) * (1 - smooth((u - 1.25) / 1.2));
      line.material.color.set(i === 1 ? 0x349aff : 0xffedce);
    }
    canvas.parentElement.style.setProperty('--flare', String(flash));
    key.position.set(Math.sin(t * 2.3) * 4, 2.5, 4);
    key.intensity = 65 + flash * 100;
    key.color.set(i === 1 ? 0xc4faff : 0xffefdb);
    heroes.forEach((obj, j) => (obj.visible = i === j));
    const main = heroes[i],
      p = smooth((u - 2.4) / 0.8),
      a = smooth(u / 0.87);
    const [tx, ty] = target(i === 2 ? '.sp-header-icon--vip' : '.sp-header-icon--wallet');
    const fly = i === 0 ? 0 : p;
    main.position.set(tx * fly, ty * fly, 0);
    main.rotation.set(
      i === 1 ? 0.37 + 0.18 * Math.cos(t * 2) : 0.19 * Math.sin(t * 2),
      (1 - a) * -4.8 + (i === 1 ? hit * 1.3 : 0.32 * Math.sin(u * 2)),
      0.12 * Math.cos(t * 1.6)
    );
    main.scale.setScalar((0.001 + a * (i === 2 ? 1 : 1.2) + flash * 0.42) * (1 - 0.98 * p));
    swarm.forEach((group, k) =>
      group.forEach((obj, j) => {
        obj.visible = i === k && hit > 0;
        if (!obj.visible) return;
        const theta = j * 2.4 + 0.24 * hit,
          sp = 1.35 + (j % 6) * 0.48;
        const dist = sp * (1 - Math.exp(-hit * 3.3));
        const depart = smooth((hit - 1.35 - j * 0.018) / 0.84);
        const progress = i === 1 ? depart : 0;
        obj.position.set(
          Math.cos(theta) * dist * (1 - progress) + tx * progress,
          (Math.sin(theta) * dist + (i ? 0 : 0.9 * hit - 1.1 * hit * hit)) * (1 - progress) +
            ty * progress,
          ((j % 8) - 4) * 0.75 * (1 - progress)
        );
        obj.rotation.set(hit * (2 + (j % 5)), theta + hit * 3, j + hit);
        obj.scale.setScalar((0.12 + (j % 5) * 0.045) * (1 - depart * 0.94));
      })
    );
    renderer.render(scene, camera);
    frame = requestAnimationFrame(draw);
  }
  frame = requestAnimationFrame(draw);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', size);
    for (const root of [scene, studio])
      root.traverse((o) => {
        o.geometry?.dispose();
        if (o.material)
          for (const m of [o.material].flat()) {
            m.map?.dispose();
            m.dispose();
          }
      });
    environment.dispose();
    pm.dispose();
    renderer.dispose();
  };
}
