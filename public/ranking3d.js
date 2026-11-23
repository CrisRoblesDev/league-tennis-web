// Interactive 3D ranking — a realistic night tennis stadium built with three.js.
// The ranking is shown as a winners' podium on the court, with flags, labels and
// a live scoreboard. It is rebuilt whenever the gender/scope filter changes.
let sceneState = null;
let rankingContainer = null;

const THREE_CDN = "https://unpkg.com/three@0.160.0/build/three.module.js";
const NAVY = 0x0a1728;
const COURT = 0x1f5f92;
const APRON = 0x2f7d5b;
const LINE = 0xf4f8f2;
const GREEN = 0xb7d96b;
const GOLD = 0xf5c542;
const SILVER = 0xdbe4ec;
const BRONZE = 0xc98a5c;
const PODIUM_COLORS = [GOLD, SILVER, BRONZE];
const PODIUM_CSS = ["#f5c542", "#dbe4ec", "#c98a5c"];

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
  texture.anisotropy = 4;
  return texture;
}

function makePlayerCard(THREE, player, rank, accent) {
  const canvas = document.createElement("canvas");
  canvas.width = 700;
  canvas.height = 240;
  const context = canvas.getContext("2d");
  const flag = flagFor(player.country);

  roundedRect(context, 8, 8, 684, 224, 30);
  context.fillStyle = "rgba(8,20,36,0.94)";
  context.fill();
  context.lineWidth = 7;
  context.strokeStyle = accent;
  context.stroke();

  roundedRect(context, 28, 34, 104, 104, 22);
  context.fillStyle = accent;
  context.fill();
  context.fillStyle = "#0a1728";
  context.font = "900 62px Arial";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(String(rank), 80, 88);

  let nameX = 156;
  if (flag) {
    context.font = "54px Arial";
    context.textAlign = "left";
    context.fillText(flag, nameX, 82);
    nameX += 70;
  }
  context.fillStyle = "#ffffff";
  context.font = "900 42px Arial";
  context.textAlign = "left";
  context.fillText(String(player.name || "?").slice(0, 18), nameX, 84);

  context.fillStyle = accent;
  context.font = "800 32px Arial";
  context.fillText(`${player.points || 0} PTS`, 36, 184);
  context.fillStyle = "#c9d5df";
  context.font = "700 28px Arial";
  context.fillText(`${player.matches || 0} PARTIDOS`, 220, 184);
  context.fillText(String(player.level || "-"), 500, 184);

  const material = new THREE.SpriteMaterial({ map: textureFromCanvas(THREE, canvas), transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(3.5, 1.2, 1);
  sprite.renderOrder = 5;
  return sprite;
}

function makeRankPlate(THREE, rank, accent) {
  const canvas = document.createElement("canvas");
  canvas.width = 200;
  canvas.height = 200;
  const context = canvas.getContext("2d");
  context.beginPath();
  context.arc(100, 100, 90, 0, Math.PI * 2);
  context.fillStyle = "rgba(8,20,36,0.92)";
  context.fill();
  context.lineWidth = 12;
  context.strokeStyle = accent;
  context.stroke();
  context.fillStyle = accent;
  context.font = "900 104px Arial";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(String(rank), 100, 108);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: textureFromCanvas(THREE, canvas), transparent: true, depthTest: false
  }));
  sprite.scale.set(1.05, 1.05, 1);
  sprite.renderOrder = 6;
  return sprite;
}

function makeTrophy(THREE) {
  const gold = new THREE.MeshStandardMaterial({ color: GOLD, metalness: 0.9, roughness: 0.18 });
  const trophy = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.16, 0.7), gold);
  trophy.add(base);
  const column = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.4, 0.16), gold);
  column.position.y = 0.28;
  trophy.add(column);
  const cup = new THREE.Mesh(new THREE.SphereGeometry(0.34, 24, 16), gold);
  cup.scale.y = 0.82;
  cup.position.y = 0.72;
  trophy.add(cup);
  for (const side of [-1, 1]) {
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.045, 10, 20), gold);
    handle.position.set(side * 0.36, 0.74, 0);
    handle.rotation.y = Math.PI / 2;
    trophy.add(handle);
  }
  return trophy;
}

function makeNet(THREE) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 96;
  const context = canvas.getContext("2d");
  context.clearRect(0, 0, 256, 96);
  context.strokeStyle = "rgba(236,242,238,0.75)";
  context.lineWidth = 2;
  for (let x = 0; x <= 256; x += 12) {
    context.beginPath(); context.moveTo(x, 0); context.lineTo(x, 96); context.stroke();
  }
  for (let y = 0; y <= 96; y += 12) {
    context.beginPath(); context.moveTo(0, y); context.lineTo(256, y); context.stroke();
  }
  const net = new THREE.Mesh(
    new THREE.PlaneGeometry(11.4, 1.05),
    new THREE.MeshBasicMaterial({ map: textureFromCanvas(THREE, canvas), transparent: true, side: THREE.DoubleSide, depthWrite: false })
  );
  net.position.set(0, 0.62, 0);
  const tape = new THREE.Mesh(
    new THREE.BoxGeometry(11.6, 0.09, 0.09),
    new THREE.MeshStandardMaterial({ color: LINE, roughness: 0.7 })
  );
  tape.position.set(0, 1.16, 0);
  const group = new THREE.Group();
  group.add(net, tape);
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 1.25, 0.16),
      new THREE.MeshStandardMaterial({ color: 0x243447, metalness: 0.5, roughness: 0.4 })
    );
    post.position.set(side * 5.85, 0.62, 0);
    group.add(post);
  }
  return group;
}

function addCourtLine(scene, THREE, x, z, width, depth) {
  const line = new THREE.Mesh(
    new THREE.BoxGeometry(width, 0.025, depth),
    new THREE.MeshBasicMaterial({ color: LINE })
  );
  line.position.set(x, 0.035, z);
  scene.add(line);
}

function makeStadium(THREE, scene, genderLabel) {
  // Court and surrounding apron
  const court = new THREE.Mesh(
    new THREE.PlaneGeometry(11.4, 21.8),
    new THREE.MeshStandardMaterial({ color: COURT, roughness: 0.92, metalness: 0.02 })
  );
  court.rotation.x = -Math.PI / 2;
  court.position.y = 0.02;
  scene.add(court);
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(17.5, 28),
    new THREE.MeshStandardMaterial({ color: APRON, roughness: 0.95 })
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = 0;
  scene.add(apron);

  addCourtLine(scene, THREE, 0, -10.9, 11.0, 0.12);
  addCourtLine(scene, THREE, 0, 10.9, 11.0, 0.12);
  addCourtLine(scene, THREE, -5.5, 0, 0.12, 21.8);
  addCourtLine(scene, THREE, 5.5, 0, 0.12, 21.8);
  addCourtLine(scene, THREE, 0, -6.4, 8.2, 0.1);
  addCourtLine(scene, THREE, 0, 6.4, 8.2, 0.1);
  addCourtLine(scene, THREE, 0, 0, 0.1, 12.8);
  scene.add(makeNet(THREE));

  // Floodlight masts
  for (const x of [-10.5, 10.5]) {
    for (const z of [-15, 15]) {
      const mast = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 9, 0.24),
        new THREE.MeshStandardMaterial({ color: 0x1b2b3d, metalness: 0.7, roughness: 0.35 })
      );
      mast.position.set(x, 4.5, z);
      scene.add(mast);
      const head = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 0.8, 0.4),
        new THREE.MeshStandardMaterial({ color: 0xdfe9ef, emissive: 0x9fb6c6, emissiveIntensity: 0.35, roughness: 0.5 })
      );
      head.position.set(x, 9.1, z);
      head.lookAt(0, 0, 0);
      scene.add(head);
    }
  }

  // Tiered stands + crowd, built as instanced seats.
  const seatGeometry = new THREE.BoxGeometry(0.34, 0.2, 0.34);
  const seatMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
  const seats = [];
  for (const side of [-1, 1]) {
    for (let tier = 0; tier < 5; tier += 1) {
      const y = 0.45 + tier * 0.62;
      const offset = 9.1 + tier * 1.05;
      for (let column = -16; column <= 16; column += 1) {
        seats.push({ x: column * 0.72, y, z: side * offset, side: "z" });
      }
      for (let column = -10; column <= 10; column += 1) {
        seats.push({ x: side * offset, y, z: column * 0.82, side: "x" });
      }
    }
  }
  const crowd = new THREE.InstancedMesh(seatGeometry, seatMaterial, seats.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const palette = [0x10243a, 0x1d3d5c, 0xb7d96b, 0xf4f8f2, 0x37536b];
  seats.forEach((seat, index) => {
    dummy.position.set(seat.x, seat.y, seat.z);
    dummy.rotation.y = seat.side === "x" ? Math.PI / 2 : 0;
    dummy.updateMatrix();
    crowd.setMatrixAt(index, dummy.matrix);
    color.setHex(palette[Math.floor(Math.random() * palette.length)]);
    crowd.setColorAt(index, color);
  });
  crowd.instanceMatrix.needsUpdate = true;
  if (crowd.instanceColor) crowd.instanceColor.needsUpdate = true;
  scene.add(crowd);

  // Big scoreboard above the far stand
  const boardCanvas = document.createElement("canvas");
  boardCanvas.width = 1024;
  boardCanvas.height = 384;
  const boardContext = boardCanvas.getContext("2d");
  roundedRect(boardContext, 10, 10, 1004, 364, 28);
  boardContext.fillStyle = "rgba(8,20,36,0.97)";
  boardContext.fill();
  boardContext.lineWidth = 10;
  boardContext.strokeStyle = "#b7d96b";
  boardContext.stroke();
  boardContext.fillStyle = "#b7d96b";
  boardContext.font = "900 46px Arial";
  boardContext.textAlign = "center";
  boardContext.fillText("LEAGUE TENNIS AVENTURA", 512, 82);
  boardContext.fillStyle = "#ffffff";
  boardContext.font = "900 128px Arial";
  boardContext.fillText("RANKING 3D", 512, 220);
  boardContext.fillStyle = "#b7d96b";
  boardContext.font = "800 56px Arial";
  boardContext.fillText(genderLabel.toUpperCase(), 512, 312);
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 3.4),
    new THREE.MeshBasicMaterial({ map: textureFromCanvas(THREE, boardCanvas), transparent: true })
  );
  board.position.set(0, 7.4, -16.4);
  scene.add(board);
}

function makeAmbientBalls(THREE) {
  const material = new THREE.MeshStandardMaterial({ color: GREEN, roughness: 0.6 });
  const balls = [];
  for (let index = 0; index < 8; index += 1) {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), material);
    ball.userData = {
      radius: 8 + index * 0.9,
      angle: (index / 8) * Math.PI * 2,
      speed: 0.08 + (index % 3) * 0.03,
      height: 3 + (index % 4) * 1.5,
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
  scene.fog = new THREE.Fog(NAVY, 30, 78);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 220);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  scene.add(new THREE.AmbientLight(0xffffff, 0.62));
  const key = new THREE.DirectionalLight(0xffffff, 1.35);
  key.position.set(10, 20, 12);
  scene.add(key);
  const rim = new THREE.PointLight(GREEN, 1.1, 60);
  rim.position.set(-12, 9, -10);
  scene.add(rim);
  const warm = new THREE.PointLight(0xffe9b0, 0.5, 50);
  warm.position.set(12, 8, 8);
  scene.add(warm);

  makeStadium(THREE, scene, gender === "mujeres" ? "Mujeres" : "Hombres");

  const podiumGroup = new THREE.Group();
  podiumGroup.position.z = 5.2;
  scene.add(podiumGroup);

  const maxPoints = Math.max(...top.map(player => player.points || 0), 1);
  const spacing = 3.15;
  const podiums = [];
  top.forEach((player, index) => {
    const isPodium = index < 3;
    const height = isPodium ? [3.1, 2.5, 2.0][index] : 0.95 + ((player.points || 0) / maxPoints) * 0.9;
    const color = isPodium ? PODIUM_COLORS[index] : 0x1d3d5c;
    const material = new THREE.MeshStandardMaterial({
      color,
      roughness: isPodium ? 0.26 : 0.62,
      metalness: isPodium ? 0.65 : 0.18
    });
    const pedestal = new THREE.Mesh(new THREE.BoxGeometry(2.05, height, 1.7), material);
    pedestal.position.set((index - (top.length - 1) / 2) * spacing, height / 2, 0);
    pedestal.userData.player = player;
    podiumGroup.add(pedestal);
    podiums.push(pedestal);

    const accent = isPodium ? PODIUM_CSS[index] : "#b7d96b";
    const card = makePlayerCard(THREE, player, index + 1, accent);
    card.position.set(pedestal.position.x, height + 1.05, 0);
    podiumGroup.add(card);
    const plate = makeRankPlate(THREE, index + 1, accent);
    plate.position.set(pedestal.position.x, Math.min(height - 0.25, 1.1), 0.92);
    podiumGroup.add(plate);
    if (index === 0) {
      const trophy = makeTrophy(THREE);
      trophy.position.set(pedestal.position.x, height + 0.16, 0);
      trophy.scale.setScalar(0.85);
      podiumGroup.add(trophy);
    }
  });

  const stage = new THREE.Mesh(
    new THREE.BoxGeometry(top.length * spacing + 1.4, 0.28, 3.1),
    new THREE.MeshStandardMaterial({ color: 0x0d2236, roughness: 0.8, metalness: 0.25 })
  );
  stage.position.y = -0.15;
  podiumGroup.add(stage);

  const balls = makeAmbientBalls(THREE);
  balls.forEach(ball => scene.add(ball));

  const info = document.createElement("div");
  info.className = "ranking3d-info";
  container.appendChild(info);

  let rotationY = 0.35;
  let zoom = 21;
  let dragging = false;
  let lastX = 0;
  let intro = 0;
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  function render() {
    const width = container.clientWidth || 640;
    const height = container.clientHeight || 420;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    podiumGroup.rotation.y = rotationY;
    const eased = 1 - Math.pow(1 - Math.min(intro, 1), 3);
    camera.position.set(0, 7.5 + (1 - eased) * 5, zoom + (1 - eased) * 12);
    camera.lookAt(0, 2.6, 3.2);
    renderer.render(scene, camera);
  }

  function pick(event) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(podiums)[0];
    podiums.forEach(podium => { podium.material.emissive = new THREE.Color(0x000000); });
    if (hit) {
      hit.object.material.emissive = new THREE.Color(0x2f4d0d);
      const player = hit.object.userData.player;
      const flag = flagFor(player.country);
      info.textContent = `${flag ? `${flag} ` : ""}${player.name} · ${player.level || "-"} · ${player.points || 0} pts · ${player.matches || 0} partidos`;
    } else {
      info.textContent = "";
    }
  }

  renderer.domElement.addEventListener("pointerdown", event => {
    dragging = true;
    lastX = event.clientX;
  });
  window.addEventListener("pointerup", () => { dragging = false; });
  renderer.domElement.addEventListener("pointermove", event => {
    if (!dragging) return;
    rotationY += (event.clientX - lastX) * 0.006;
    lastX = event.clientX;
  });
  renderer.domElement.addEventListener("click", pick);
  renderer.domElement.addEventListener("wheel", event => {
    event.preventDefault();
    zoom = Math.min(40, Math.max(11, zoom + event.deltaY * 0.015));
  }, { passive: false });

  const observer = new ResizeObserver(render);
  observer.observe(container);
  const state = { renderer, observer, scene };
  sceneState = state;
  render();
  const loop = () => {
    if (sceneState !== state) return;
    intro = Math.min(1, intro + 0.014);
    if (container.offsetParent === null) {
      requestAnimationFrame(loop);
      return;
    }
    if (!dragging) rotationY += 0.0016;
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
