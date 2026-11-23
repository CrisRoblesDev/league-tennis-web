// Interactive 3D ranking — a crafted night tennis stadium built with three.js.
// Winners stand on a sculpted podium inside the court, surrounded by a crowd,
// floodlights, scoreboards and match-day details. Rebuilt when the gender
// filter changes; supports drag, wheel/pinch zoom and on-screen zoom controls.
let sceneState = null;
let rankingContainer = null;

const THREE_CDN = "https://unpkg.com/three@0.160.0/build/three.module.js";
const NAVY = 0x081523;
const COURT = 0x1d5e93;
const APRON = 0x2b7b58;
const LINE = 0xf5f9f4;
const GREEN = 0xb7d96b;
const GOLD = 0xf5c542;
const SILVER = 0xdbe4ec;
const BRONZE = 0xc98a5c;
const PODIUM_COLORS = [GOLD, SILVER, BRONZE];
const PODIUM_CSS = ["#f5c542", "#dbe4ec", "#c98a5c"];

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[character]));
}

function flagFor(name) {
  const shared = window.LeagueCountryUtils?.flag;
  if (typeof shared === "function") return shared(name) || "";
  const key = String(name || "").trim().toLocaleLowerCase("es")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return (window.LeagueCountries || []).find(country =>
    String(country.name || "").trim().toLocaleLowerCase("es")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "") === key
  )?.flag || "";
}

function roundedRect(context, x, y, width, height, radius) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.arcTo(x + width, y, x + width, y + height, radius);
  context.arcTo(x + width, y + height, x, y + height, radius);
  context.arcTo(x, y + height, x, y, radius);
  context.arcTo(x, y, x + width, y, radius);
  context.closePath();
}

function textureFromCanvas(THREE, canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function makePlayerCard(THREE, player, rank, accent) {
  const canvas = document.createElement("canvas");
  canvas.width = 620;
  canvas.height = 148;
  const context = canvas.getContext("2d");
  const flag = flagFor(player.country);

  context.shadowColor = "rgba(0,0,0,.5)";
  context.shadowBlur = 22;
  context.shadowOffsetY = 8;
  roundedRect(context, 10, 10, 600, 128, 30);
  context.fillStyle = "rgba(7,18,32,.94)";
  context.fill();
  context.shadowColor = "transparent";
  context.strokeStyle = accent;
  context.lineWidth = 5;
  context.stroke();

  context.beginPath();
  context.arc(60, 74, 34, 0, Math.PI * 2);
  context.fillStyle = accent;
  context.fill();
  context.fillStyle = "#081523";
  context.font = "900 40px Arial";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(String(rank), 60, 77);

  let nameX = 112;
  if (flag) {
    context.font = "46px Arial";
    context.textAlign = "left";
    context.fillText(flag, nameX, 76);
    nameX += 56;
  }
  context.fillStyle = "#ffffff";
  context.font = "900 42px Arial";
  context.fillText(String(player.name || "?").slice(0, 16), nameX, 78);

  context.fillStyle = accent;
  context.font = "800 22px Arial";
  context.fillText("VER TARJETA →", nameX, 110);

  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: textureFromCanvas(THREE, canvas), transparent: true, depthTest: false
  }));
  sprite.scale.set(3.15, 0.75, 1);
  sprite.renderOrder = 8;
  sprite.userData.player = player;
  return sprite;
}

function makeFlag(THREE, country) {
  const flag = flagFor(country);
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 168;
  const context = canvas.getContext("2d");
  context.fillStyle = "rgba(8,21,35,.85)";
  context.fillRect(0, 0, 256, 168);
  context.font = "104px Arial";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(flag || "🎾", 128, 88);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.85, 0.56),
    new THREE.MeshBasicMaterial({ map: textureFromCanvas(THREE, canvas), transparent: true, side: THREE.DoubleSide })
  );
  const group = new THREE.Group();
  group.add(mesh);
  mesh.position.x = 0.43;
  const pole = new THREE.Mesh(
    new THREE.BoxGeometry(0.045, 1.55, 0.045),
    new THREE.MeshStandardMaterial({ color: 0xdfe9ef, metalness: 0.8, roughness: 0.25 })
  );
  pole.position.y = 0.35;
  group.add(pole);
  group.userData.flagMesh = mesh;
  return group;
}

function makeTrophy(THREE) {
  const gold = new THREE.MeshPhysicalMaterial({
    color: GOLD, metalness: 1, roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.1
  });
  const group = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.14, 0.78), gold);
  group.add(base);
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.26, 0.5), gold);
  plinth.position.y = 0.2;
  group.add(plinth);
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.36, 0.14), gold);
  stem.position.y = 0.51;
  group.add(stem);
  const cup = new THREE.Mesh(new THREE.SphereGeometry(0.34, 28, 20), gold);
  cup.scale.y = 0.8;
  cup.position.y = 0.94;
  group.add(cup);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.045, 12, 32), gold);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 1.12;
  group.add(rim);
  for (const side of [-1, 1]) {
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.045, 12, 24), gold);
    handle.position.set(side * 0.38, 0.96, 0);
    handle.rotation.y = Math.PI / 2;
    group.add(handle);
  }
  return group;
}

function makeGlowSprite(THREE, color, size, opacity = 0.5) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d");
  const gradient = context.createRadialGradient(64, 64, 2, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255,255,255,.95)");
  gradient.addColorStop(0.22, color);
  gradient.addColorStop(1, "rgba(0,0,0,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: textureFromCanvas(THREE, canvas), transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, opacity
  }));
  sprite.scale.set(size, size, 1);
  return sprite;
}

function pedestalGeometry(THREE, width, depth, height) {
  const w = width / 2;
  const d = depth / 2;
  const r = Math.min(0.22, w * 0.3);
  const shape = new THREE.Shape();
  shape.moveTo(-w + r, -d);
  shape.lineTo(w - r, -d);
  shape.quadraticCurveTo(w, -d, w, -d + r);
  shape.lineTo(w, d - r);
  shape.quadraticCurveTo(w, d, w - r, d);
  shape.lineTo(-w + r, d);
  shape.quadraticCurveTo(-w, d, -w, d - r);
  shape.lineTo(-w, -d + r);
  shape.quadraticCurveTo(-w, -d, -w + r, -d);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: height - 0.12, bevelEnabled: true, bevelThickness: 0.06,
    bevelSize: 0.06, bevelSegments: 3, curveSegments: 8
  });
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

function makeNet(THREE) {
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 120;
  const context = canvas.getContext("2d");
  context.strokeStyle = "rgba(238,244,239,.8)";
  context.lineWidth = 2;
  for (let x = 0; x <= 320; x += 12) {
    context.beginPath(); context.moveTo(x, 0); context.lineTo(x, 120); context.stroke();
  }
  for (let y = 0; y <= 120; y += 12) {
    context.beginPath(); context.moveTo(0, y); context.lineTo(320, y); context.stroke();
  }
  const group = new THREE.Group();
  const net = new THREE.Mesh(
    new THREE.PlaneGeometry(11.4, 1.05),
    new THREE.MeshBasicMaterial({ map: textureFromCanvas(THREE, canvas), transparent: true, side: THREE.DoubleSide, depthWrite: false })
  );
  net.position.y = 0.62;
  group.add(net);
  const tape = new THREE.Mesh(
    new THREE.BoxGeometry(11.6, 0.1, 0.1),
    new THREE.MeshStandardMaterial({ color: LINE, roughness: 0.6 })
  );
  tape.position.y = 1.17;
  group.add(tape);
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(
      new THREE.BoxGeometry(0.17, 1.28, 0.17),
      new THREE.MeshStandardMaterial({ color: 0x23364a, metalness: 0.55, roughness: 0.35 })
    );
    post.position.set(side * 5.85, 0.64, 0);
    group.add(post);
  }
  return group;
}

function addCourtLine(scene, THREE, x, z, width, depth) {
  const line = new THREE.Mesh(
    new THREE.BoxGeometry(width, 0.02, depth),
    new THREE.MeshBasicMaterial({ color: LINE })
  );
  line.position.set(x, 0.04, z);
  scene.add(line);
}

function makeAdvertisingBoard(THREE, text, width) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  roundedRect(context, 4, 4, 1016, 120, 12);
  context.fillStyle = "#0d2236";
  context.fill();
  context.strokeStyle = "#b7d96b";
  context.lineWidth = 5;
  context.stroke();
  context.fillStyle = "#b7d96b";
  context.font = "900 62px Arial";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, 512, 66);
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(width, width / 8),
    new THREE.MeshBasicMaterial({ map: textureFromCanvas(THREE, canvas), transparent: true })
  );
  return board;
}

function makePerson(THREE, shirt, skin) {
  const group = new THREE.Group();
  const shirtMaterial = new THREE.MeshStandardMaterial({ color: shirt, roughness: 0.85 });
  const skinMaterial = new THREE.MeshStandardMaterial({ color: skin, roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b2b3d, roughness: 0.9 });
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.46, 0.22), shirtMaterial);
  torso.position.y = 0.82;
  group.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), skinMaterial);
  head.position.y = 1.2;
  group.add(head);
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.6, 0.14), dark);
    leg.position.set(side * 0.1, 0.3, 0);
    group.add(leg);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.44, 0.12), skinMaterial);
    arm.position.set(side * 0.24, 0.86, 0);
    arm.rotation.z = side * 0.18;
    group.add(arm);
  }
  return group;
}

function makeCrowd(THREE, scene) {
  const seats = [];
  for (const side of [-1, 1]) {
    for (let tier = 0; tier < 6; tier += 1) {
      const y = 0.55 + tier * 0.78;
      const out = 9.5 + tier * 1.18;
      for (let column = -15; column <= 15; column += 1) seats.push({ x: column * 0.78, y, z: side * out, axis: "z" });
      for (let column = -10; column <= 10; column += 1) seats.push({ x: side * out, y, z: column * 0.92, axis: "x" });
    }
  }
  const bodyGeometry = new THREE.BoxGeometry(0.38, 0.46, 0.3);
  const headGeometry = new THREE.SphereGeometry(0.15, 8, 6);
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  const bodies = new THREE.InstancedMesh(bodyGeometry, material, seats.length);
  const heads = new THREE.InstancedMesh(headGeometry, material, seats.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const shirts = [0x10243a, 0x1d3d5c, 0xb7d96b, 0xf4f8f2, 0x37536b, 0xc98a5c];
  const skins = [0xf1c9a5, 0xd8a276, 0x8d5a3b, 0x5c3a28];
  seats.forEach((seat, index) => {
    dummy.position.set(seat.x, seat.y, seat.z);
    dummy.rotation.y = seat.axis === "x" ? Math.PI / 2 : 0;
    dummy.updateMatrix();
    bodies.setMatrixAt(index, dummy.matrix);
    bodies.setColorAt(index, color.setHex(shirts[Math.floor(Math.random() * shirts.length)]));
    dummy.position.y = seat.y + 0.4;
    dummy.updateMatrix();
    heads.setMatrixAt(index, dummy.matrix);
    heads.setColorAt(index, color.setHex(skins[Math.floor(Math.random() * skins.length)]));
  });
  bodies.instanceMatrix.needsUpdate = true;
  heads.instanceMatrix.needsUpdate = true;
  if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
  if (heads.instanceColor) heads.instanceColor.needsUpdate = true;
  scene.add(bodies, heads);
}

function makeStadium(THREE, scene, top, genderLabel) {
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 29),
    new THREE.MeshStandardMaterial({ color: APRON, roughness: 0.96 })
  );
  apron.rotation.x = -Math.PI / 2;
  scene.add(apron);
  const court = new THREE.Mesh(
    new THREE.PlaneGeometry(11.4, 21.8),
    new THREE.MeshStandardMaterial({ color: COURT, roughness: 0.9, metalness: 0.03 })
  );
  court.rotation.x = -Math.PI / 2;
  court.position.y = 0.02;
  scene.add(court);

  addCourtLine(scene, THREE, 0, -10.9, 11, 0.13);
  addCourtLine(scene, THREE, 0, 10.9, 11, 0.13);
  addCourtLine(scene, THREE, -5.5, 0, 0.13, 21.8);
  addCourtLine(scene, THREE, 5.5, 0, 0.13, 21.8);
  addCourtLine(scene, THREE, 0, -6.4, 8.2, 0.11);
  addCourtLine(scene, THREE, 0, 6.4, 8.2, 0.11);
  addCourtLine(scene, THREE, 0, 0, 0.11, 12.8);
  scene.add(makeNet(THREE));

  // Stepped concrete terraces behind the seats.
  const terraceMaterial = new THREE.MeshStandardMaterial({ color: 0x142a3d, roughness: 0.95 });
  for (const side of [-1, 1]) {
    for (let tier = 0; tier < 6; tier += 1) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(24, 0.5, 1.2), terraceMaterial);
      step.position.set(0, 0.3 + tier * 0.78, side * (9.9 + tier * 1.18));
      scene.add(step);
      const sideStep = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 20), terraceMaterial);
      sideStep.position.set(side * (9.9 + tier * 1.18), 0.3 + tier * 0.78, 0);
      scene.add(sideStep);
    }
  }
  makeCrowd(THREE, scene);

  // Umpire chair and a couple of courtside figures.
  const chair = new THREE.Group();
  const chairMaterial = new THREE.MeshStandardMaterial({ color: 0x24384d, roughness: 0.8, metalness: 0.2 });
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.1, 0.7), chairMaterial);
  seat.position.y = 2.3;
  chair.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.1), chairMaterial);
  back.position.set(0, 2.7, -0.3);
  chair.add(back);
  for (const x of [-0.3, 0.3]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.3, 0.09), chairMaterial);
    leg.position.set(x, 1.15, 0);
    chair.add(leg);
  }
  chair.position.set(6.7, 0, 0);
  scene.add(chair);
  const judge = makePerson(THREE, 0xf4f8f2, 0xd8a276);
  judge.position.set(6.7, 2.35, 0);
  scene.add(judge);
  for (const [x, z] of [[-7.2, 8.5], [7.2, -8.5]]) {
    const ballKid = makePerson(THREE, 0xb7d96b, 0x8d5a3b);
    ballKid.position.set(x, 0, z);
    ballKid.rotation.y = x > 0 ? -0.7 : 0.7;
    scene.add(ballKid);
  }

  // Advertising boards around the court.
  const boardText = "LEAGUE TENNIS AVENTURA";
  for (const z of [-12.6, 12.6]) {
    const board = makeAdvertisingBoard(THREE, boardText, 13);
    board.position.set(0, 0.7, z);
    board.rotation.y = z > 0 ? Math.PI : 0;
    scene.add(board);
  }
  for (const x of [-8.2, 8.2]) {
    const board = makeAdvertisingBoard(THREE, boardText, 13);
    board.position.set(x, 0.7, 0);
    board.rotation.y = x > 0 ? -Math.PI / 2 : Math.PI / 2;
    scene.add(board);
  }

  // Floodlights with glow and translucent beams.
  const glowMaterialColor = "rgba(183,217,107,.75)";
  for (const x of [-11, 11]) {
    for (const z of [-16, 16]) {
      const mast = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 10, 0.28),
        new THREE.MeshStandardMaterial({ color: 0x1b2b3d, metalness: 0.75, roughness: 0.3 })
      );
      mast.position.set(x, 5, z);
      scene.add(mast);
      const head = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 1, 0.5),
        new THREE.MeshStandardMaterial({ color: 0xe8f1f5, emissive: 0xa9c6d8, emissiveIntensity: 0.6, roughness: 0.4 })
      );
      head.position.set(x, 10.2, z);
      head.lookAt(0, 0, 0);
      scene.add(head);
      const glow = makeGlowSprite(THREE, glowMaterialColor, 5.5, 0.5);
      glow.position.copy(head.position);
      scene.add(glow);
      const beam = new THREE.Mesh(
        new THREE.ConeGeometry(3.4, 13, 24, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xdff2ff, transparent: true, opacity: 0.045, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
      );
      beam.position.set(x * 0.55, 5.5, z * 0.55);
      beam.lookAt(head.position);
      beam.rotateX(Math.PI / 2);
      scene.add(beam);
    }
  }

  // Centre scoreboard with live top three.
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 480;
  const context = canvas.getContext("2d");
  roundedRect(context, 10, 10, 1180, 460, 30);
  context.fillStyle = "rgba(7,18,32,.97)";
  context.fill();
  context.lineWidth = 10;
  context.strokeStyle = "#b7d96b";
  context.stroke();
  context.textAlign = "center";
  context.fillStyle = "#b7d96b";
  context.font = "900 40px Arial";
  context.fillText("LEAGUE TENNIS AVENTURA", 600, 68);
  context.fillStyle = "#ffffff";
  context.font = "900 104px Arial";
  context.fillText("RANKING", 600, 172);
  context.fillStyle = "#b7d96b";
  context.font = "800 44px Arial";
  context.fillText(genderLabel.toUpperCase(), 600, 224);
  context.font = "800 40px Arial";
  top.slice(0, 3).forEach((player, index) => {
    const flag = flagFor(player.country);
    const line = `${index + 1}. ${flag ? `${flag} ` : ""}${String(player.name || "?").slice(0, 15)}   ${player.points || 0} pts`;
    context.fillStyle = index === 0 ? "#f5c542" : index === 1 ? "#dbe4ec" : "#c98a5c";
    context.fillText(line, 600, 296 + index * 56);
  });
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(10.5, 4.2),
    new THREE.MeshBasicMaterial({ map: textureFromCanvas(THREE, canvas), transparent: true })
  );
  board.position.set(0, 8.5, -17.6);
  scene.add(board);

  return { judge, ballKids: [] };
}

function makeConfetti(THREE) {
  const count = 180;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const palette = [new THREE.Color(GOLD), new THREE.Color(GREEN), new THREE.Color(0xffffff)];
  for (let index = 0; index < count; index += 1) {
    positions[index * 3] = (Math.random() - 0.5) * 12;
    positions[index * 3 + 1] = Math.random() * 10 + 3;
    positions[index * 3 + 2] = 3 + (Math.random() - 0.5) * 6;
    const color = palette[index % palette.length];
    colors[index * 3] = color.r;
    colors[index * 3 + 1] = color.g;
    colors[index * 3 + 2] = color.b;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const points = new THREE.Points(geometry, new THREE.PointsMaterial({
    size: 0.14, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false
  }));
  points.userData.positions = positions;
  return points;
}

function makeBalls(THREE) {
  const material = new THREE.MeshStandardMaterial({ color: GREEN, roughness: 0.6 });
  const balls = [];
  for (let index = 0; index < 7; index += 1) {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), material);
    ball.userData = {
      radius: 8 + index * 0.85,
      angle: (index / 7) * Math.PI * 2,
      speed: 0.07 + (index % 3) * 0.025,
      height: 3.5 + (index % 4) * 1.4,
      bob: Math.random() * Math.PI * 2
    };
    balls.push(ball);
  }
  return balls;
}

function disposeObject(root) {
  if (!root) return;
  root.traverse(object => {
    if (object.geometry) object.geometry.dispose();
    const materials = Array.isArray(object.material) ? object.material : (object.material ? [object.material] : []);
    materials.forEach(material => {
      if (material.map) material.map.dispose();
      material.dispose();
    });
  });
}

function disposeState(state) {
  if (!state) return;
  state.observer?.disconnect();
  state.controls?.remove?.();
  disposeObject(state.scene);
  state.renderer?.dispose();
  if (state.renderer?.domElement?.parentNode) {
    state.renderer.domElement.parentNode.removeChild(state.renderer.domElement);
  }
  if (state === sceneState) sceneState = null;
}

function buildScene(container, players, gender = "hombres") {
  disposeState(sceneState);
  container.innerHTML = "";
  const top = (Array.isArray(players) ? players : []).slice(0, 8);
  if (!top.length) {
    container.innerHTML = '<p class="muted" style="padding:20px">Aún no hay jugadores para mostrar en 3D.</p>';
    return;
  }

  const THREE = window.__threeModule;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(NAVY);
  scene.fog = new THREE.Fog(NAVY, 34, 85);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 240);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  container.appendChild(renderer.domElement);

  scene.add(new THREE.AmbientLight(0xffffff, 0.7));
  const key = new THREE.DirectionalLight(0xfff6e2, 1.5);
  key.position.set(12, 22, 14);
  scene.add(key);
  const fill = new THREE.PointLight(GREEN, 1.25, 70);
  fill.position.set(-13, 10, -10);
  scene.add(fill);
  const warm = new THREE.PointLight(0xffe9b0, 0.75, 55);
  warm.position.set(13, 9, 9);
  scene.add(warm);
  const courtLight = new THREE.SpotLight(0xffffff, 2.1, 60, Math.PI / 3.2, 0.5);
  courtLight.position.set(0, 18, 6);
  courtLight.target.position.set(0, 0, 2);
  scene.add(courtLight, courtLight.target);

  const stadium = makeStadium(THREE, scene, top, gender === "mujeres" ? "Mujeres" : "Hombres");

  const podiumGroup = new THREE.Group();
  podiumGroup.position.z = 4.4;
  scene.add(podiumGroup);

  const maxPoints = Math.max(...top.map(player => player.points || 0), 1);
  const podiums = [];
  const clickables = [];
  const flags = [];
  const layout = [
    { x: 0, z: 0.4, height: 3.1, width: 2.6, depth: 2.3 },
    { x: -3.05, z: -0.1, height: 2.35, width: 2.4, depth: 2.1 },
    { x: 3.05, z: -0.1, height: 1.85, width: 2.4, depth: 2.1 }
  ];

  top.forEach((player, index) => {
    const place = layout[index] || {
      x: (index - 4.5) * 2.15,
      z: -4.1 - (index % 2) * 0.5,
      height: 0.85 + ((player.points || 0) / maxPoints) * 0.85,
      width: 1.75,
      depth: 1.6
    };
    const isPodium = index < 3;
    const accentColor = isPodium ? PODIUM_COLORS[index] : 0x3f6f56;
    const bodyMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x10263c, roughness: 0.32, metalness: 0.6,
      clearcoat: 0.85, clearcoatRoughness: 0.2
    });
    const pedestal = new THREE.Mesh(pedestalGeometry(THREE, place.width, place.depth, place.height), bodyMaterial);
    pedestal.position.set(place.x, 0.02, place.z);
    pedestal.userData.player = player;
    podiumGroup.add(pedestal);
    podiums.push(pedestal);
    clickables.push(pedestal);

    const cap = new THREE.Mesh(
      pedestalGeometry(THREE, place.width + 0.1, place.depth + 0.1, 0.18),
      new THREE.MeshPhysicalMaterial({ color: accentColor, roughness: 0.12, metalness: 0.95, clearcoat: 1 })
    );
    cap.position.set(place.x, place.height + 0.02, place.z);
    podiumGroup.add(cap);

    const accent = isPodium ? PODIUM_CSS[index] : "#b7d96b";
    const card = makePlayerCard(THREE, player, index + 1, accent);
    card.position.set(place.x, place.height + 1.15, place.z);
    podiumGroup.add(card);
    clickables.push(card);
    const flag = makeFlag(THREE, player.country);
    flag.position.set(place.x + place.width / 2 - 0.35, place.height + 0.05, place.z - 0.2);
    podiumGroup.add(flag);
    flags.push(flag);

    if (index === 0) {
      const trophy = makeTrophy(THREE);
      trophy.position.set(place.x, place.height + 0.18, place.z);
      trophy.scale.setScalar(1.05);
      podiumGroup.add(trophy);
      const halo = makeGlowSprite(THREE, "rgba(245,197,66,.8)", 3.2, 0.55);
      halo.position.set(place.x, place.height + 1.15, place.z);
      podiumGroup.add(halo);
    }
  });

  const stage = new THREE.Mesh(
    new THREE.BoxGeometry(18, 0.22, 8.4),
    new THREE.MeshStandardMaterial({ color: 0x0d2236, roughness: 0.75, metalness: 0.3 })
  );
  stage.position.set(0, -0.14, -1.4);
  podiumGroup.add(stage);

  const confetti = makeConfetti(THREE);
  podiumGroup.add(confetti);
  const balls = makeBalls(THREE);
  balls.forEach(ball => scene.add(ball));

  const info = document.createElement("div");
  info.className = "ranking3d-info";
  info.textContent = "Toca un nombre o un podio para ver la tarjeta del jugador";
  container.appendChild(info);

  const playerCard = document.createElement("div");
  playerCard.className = "ranking3d-player-card";
  playerCard.hidden = true;
  container.appendChild(playerCard);

  function showPlayerCard(player, rank) {
    const flag = flagFor(player.country);
    const style = [
      `--profile-card-color:${escapeHtml(player.cardColor || "#eef4ef")}`,
      `--profile-avatar-border:${escapeHtml(player.avatarBorder || "#ffffff")}`,
      `--profile-name-color:${escapeHtml(player.nameColor || "#10243a")}`
    ].join(";");
    const courts = Array.isArray(player.courts) ? player.courts.join(" · ") : "";
    const category = player.category === "dobles" ? "Dobles"
      : player.category === "dobles_mixtos" ? "Dobles mixtos" : "Individual";
    playerCard.style.cssText = style;
    playerCard.innerHTML = `
      <button class="ranking3d-card-close" type="button" aria-label="Cerrar">×</button>
      <div class="ranking3d-card-head">
        <span class="match-avatar">${escapeHtml(String(player.name || "?").charAt(0).toUpperCase())}</span>
        <div><strong>${escapeHtml(player.name)}</strong><small>#${rank} · ${escapeHtml(category)} · ${gender === "mujeres" ? "Mujeres" : "Hombres"}</small></div>
      </div>
      <p class="ranking3d-card-country">${flag} ${escapeHtml(player.country || "Sin país")}</p>
      ${player.tagline ? `<p class="match-player-tagline">“${escapeHtml(player.tagline)}”</p>` : ""}
      <div class="ranking3d-card-stats">
        <span><b>${player.points || 0}</b>Puntos</span>
        <span><b>${player.matches || 0}</b>Partidos</span>
        <span><b>${escapeHtml(player.level || "-")}</b>Nivel</span>
      </div>
      <p class="ranking3d-card-meta">${escapeHtml(player.zone || "-")}</p>
      ${player.bio ? `<p class="match-player-bio">${escapeHtml(player.bio)}</p>` : ""}
      ${courts ? `<p class="match-player-courts">${escapeHtml(courts)}</p>` : ""}`;
    playerCard.hidden = false;
    playerCard.querySelector(".ranking3d-card-close")?.addEventListener("click", () => {
      playerCard.hidden = true;
    });
  }

  const controls = document.createElement("div");
  controls.className = "ranking3d-controls";
  controls.innerHTML = `
    <button type="button" data-zoom="in" aria-label="Acercar">+</button>
    <button type="button" data-zoom="out" aria-label="Alejar">−</button>
    <button type="button" data-zoom="reset" aria-label="Restablecer">⟲</button>`;
  container.appendChild(controls);

  let rotationY = 0.28;
  let zoom = 22;
  let dragging = false;
  let lastX = 0;
  let intro = 0;
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  function render() {
    const width = container.clientWidth || 640;
    const height = container.clientHeight || 520;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    podiumGroup.rotation.y = rotationY;
    const eased = 1 - Math.pow(1 - Math.min(intro, 1), 3);
    camera.position.set(0, 8.5 + (1 - eased) * 6, zoom + (1 - eased) * 16);
    camera.lookAt(0, 2.8, 2.4);
    renderer.render(scene, camera);
  }

  function pick(event) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(clickables, false)[0];
    podiums.forEach(podium => { podium.material.emissive = new THREE.Color(0x000000); });
    if (hit?.object?.userData?.player) {
      if (hit.object.material?.emissive) hit.object.material.emissive = new THREE.Color(0x2f4d0d);
      showPlayerCard(hit.object.userData.player, top.indexOf(hit.object.userData.player) + 1);
    }
  }

  const onPointerDown = event => { dragging = true; lastX = event.clientX; };
  const onPointerUp = () => { dragging = false; };
  const onPointerMove = event => {
    if (!dragging) return;
    rotationY += (event.clientX - lastX) * 0.006;
    lastX = event.clientX;
  };
  const onWheel = event => {
    event.preventDefault();
    zoom = Math.min(42, Math.max(11, zoom + event.deltaY * 0.016));
  };
  const onControl = event => {
    const button = event.target.closest("[data-zoom]");
    if (!button) return;
    if (button.dataset.zoom === "in") zoom = Math.max(11, zoom - 3);
    else if (button.dataset.zoom === "out") zoom = Math.min(42, zoom + 3);
    else { zoom = 22; rotationY = 0.28; }
  };
  renderer.domElement.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointerup", onPointerUp);
  renderer.domElement.addEventListener("pointermove", onPointerMove);
  renderer.domElement.addEventListener("click", pick);
  renderer.domElement.addEventListener("wheel", onWheel, { passive: false });
  controls.addEventListener("click", onControl);

  const observer = new ResizeObserver(render);
  observer.observe(container);
  const state = { renderer, observer, scene, controls };
  sceneState = state;
  render();

  const positions = confetti.userData.positions;
  const loop = () => {
    if (sceneState !== state) return;
    intro = Math.min(1, intro + 0.012);
    if (container.offsetParent === null) {
      requestAnimationFrame(loop);
      return;
    }
    if (!dragging) rotationY += 0.0011;
    balls.forEach(ball => {
      const config = ball.userData;
      config.angle += config.speed * 0.004;
      config.bob += 0.01;
      ball.position.set(
        Math.cos(config.angle) * config.radius,
        config.height + Math.sin(config.bob) * 0.35,
        Math.sin(config.angle) * config.radius
      );
    });
    flags.forEach((flag, index) => {
      flag.userData.flagMesh.rotation.y = Math.sin(Date.now() * 0.002 + index) * 0.18;
    });
    stadium.judge.rotation.y = Math.sin(Date.now() * 0.001) * 0.12;
    for (let index = 0; index < positions.length; index += 3) {
      positions[index + 1] -= 0.022;
      positions[index] += Math.sin(Date.now() * 0.001 + index) * 0.002;
      if (positions[index + 1] < 0.2) positions[index + 1] = 10 + Math.random() * 3;
    }
    confetti.geometry.attributes.position.needsUpdate = true;
    render();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

export async function initRanking3d(container, players, gender = "hombres") {
  if (!container) return;
  rankingContainer = container;
  if (!window.__threeModule) {
    try {
      window.__threeModule = await import(THREE_CDN);
    } catch {
      container.innerHTML = '<p class="muted" style="padding:20px">No se pudo cargar la vista 3D. Revisa tu conexión.</p>';
      return;
    }
  }
  buildScene(container, players, gender);
}

export function updateRanking3d(players, gender = "hombres") {
  if (rankingContainer && window.__threeModule) buildScene(rankingContainer, players, gender);
}
