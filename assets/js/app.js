import { SCENARIOS, createSimulation } from "./engine.js";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const NODES = {
  "/api/v1/orders": { x: 120, y: 110, w: 170, label: "orders", kind: "collection" },
  "/api/v1/orders/{id}": { x: 370, y: 110, w: 180, label: "orders/{id}", kind: "objeto" },
  "/api/v1/orders/{id}/items": { x: 640, y: 62, w: 190, label: "orders/{id}/items", kind: "sub-recurso" },
  "/api/v1/orders/{id}/export": { x: 640, y: 172, w: 190, label: "orders/{id}/export", kind: "exportação" },
  "/api/v1/profile": { x: 120, y: 262, w: 170, label: "profile", kind: "identidade" },
  "/api/v1/admin/users": { x: 640, y: 310, w: 180, label: "admin/users", kind: "administração" },
  "/api/v1/admin/audit": { x: 840, y: 310, w: 160, label: "admin/audit", kind: "administração" },
  "/api/v1/internal/metrics": { x: 840, y: 172, w: 170, label: "internal/metrics", kind: "interno" },
  "/api/v1/openapi.json": { x: 120, y: 410, w: 170, label: "openapi.json", kind: "contrato" },
  "/api/v1/health": { x: 380, y: 410, w: 170, label: "health", kind: "probe" },
};

const state = {
  scenarioKey: "legit",
  events: [],
  cursor: 0,
  running: false,
  timer: null,
  observe: false,
  threshold: 2,
  minEvents: 3,
  sim: null,
};

const els = {
  scenarioList: $("#scenario-list"),
  run: $("#btn-run"),
  step: $("#btn-step"),
  reset: $("#btn-reset"),
  export: $("#btn-export"),
  threshold: $("#threshold"),
  thresholdValue: $("#threshold-value"),
  minEvents: $("#min-events"),
  minEventsValue: $("#min-events-value"),
  observe: $("#observe-mode"),
  badge: $("#decision-badge"),
  score: $("#score-value"),
  scoreBlock: $(".score-block"),
  meter: $("#meter"),
  meterFill: $("#meter-fill"),
  meterMark: $("#meter-mark"),
  meterThreshold: $("#meter-threshold"),
  explanation: $("#decision-explanation"),
  routeReal: $("#route-real"),
  routeTwin: $("#route-twin"),
  sessionId: $("#session-id"),
  lastTransition: $("#last-transition"),
  decisionCount: $("#decision-count"),
  observationNote: $("#observation-note"),
  timeline: $("#timeline-body"),
  path: $("#current-path"),
  graphEdges: $("#graph-edges"),
  graphNodes: $("#graph-nodes"),
  graphCaption: $("#graph-caption"),
  graphEmpty: $("#graph-empty"),
  statThreshold: $("#stat-threshold"),
  statEvents: $("#stat-events"),
  statTwin: $("#stat-twin"),
  menuBtn: $("#menu-btn"),
  navMobile: $("#nav-mobile"),
};

const fmt = (value) => value.toFixed(2).replace(".", ",");
const shortPath = (path) => path.replace("/api/v1", "");
const scenario = () => SCENARIOS[state.scenarioKey];

function sessionId() {
  return `sessao-${state.scenarioKey}`;
}

function resetSimulation() {
  clearInterval(state.timer);
  state.running = false;
  state.events = [];
  state.cursor = 0;
  state.sim = createSimulation({
    thresholdNats: state.threshold,
    minEvents: state.minEvents,
  });
  updateRunButton();
}

function selectScenario(key, { run = true } = {}) {
  if (!SCENARIOS[key]) return;
  state.scenarioKey = key;
  resetSimulation();
  $$(".scenario-btn", els.scenarioList).forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.key === key));
  });
  renderAll();
  if (run) startRun();
}

function startRun() {
  if (state.running) {
    pauseRun();
    return;
  }
  if (state.cursor >= scenario().path.length) {
    resetSimulation();
    renderAll();
  }
  state.running = true;
  updateRunButton();
  step();
  state.timer = setInterval(() => {
    if (state.running) step();
  }, 1000);
}

function pauseRun() {
  clearInterval(state.timer);
  state.running = false;
  updateRunButton();
}

function step() {
  if (!state.sim) resetSimulation();
  const path = scenario().path;
  if (state.cursor >= path.length) {
    pauseRun();
    updateRunButton();
    return;
  }

  const index = state.cursor;
  const requested = path[index];
  const observed = state.sim.graph.observe(sessionId(), requested);
  const decision = state.sim.policy.evaluate(sessionId(), observed.state);
  const route = state.observe ? "real" : state.sim.router.apply(decision);
  const previous = state.events.length
    ? state.events[state.events.length - 1].endpoint
    : null;

  state.events.push({
    index: index + 1,
    requested,
    endpoint: observed.endpoint,
    from: previous,
    surprisal: observed.surprisal,
    maxSurprisal: observed.state.maxSurprisal,
    action: decision.action,
    route,
    explanation: decision.explanation,
  });
  state.cursor += 1;

  renderAll();
  if (state.cursor >= path.length) {
    pauseRun();
    updateRunButton();
  }
}

function replayToCursor() {
  const total = state.cursor;
  resetSimulation();
  for (let index = 0; index < total; index += 1) {
    const requested = scenario().path[index];
    const observed = state.sim.graph.observe(sessionId(), requested);
    const decision = state.sim.policy.evaluate(sessionId(), observed.state);
    const route = state.observe ? "real" : state.sim.router.apply(decision);
    const previous = state.events.length
      ? state.events[state.events.length - 1].endpoint
      : null;
    state.events.push({
      index: index + 1,
      requested,
      endpoint: observed.endpoint,
      from: previous,
      surprisal: observed.surprisal,
      maxSurprisal: observed.state.maxSurprisal,
      action: decision.action,
      route,
      explanation: decision.explanation,
    });
    state.cursor = index + 1;
  }
  renderAll();
}

function updateRunButton() {
  if (!els.run) return;
  if (state.running) {
    els.run.textContent = "Pausar";
    return;
  }
  if (state.cursor === 0) {
    els.run.textContent = "Executar cenário";
  } else if (state.cursor >= scenario().path.length) {
    els.run.textContent = "Executar novamente";
  } else {
    els.run.textContent = "Continuar";
  }
}

function renderScenarios() {
  els.scenarioList.innerHTML = "";
  Object.entries(SCENARIOS).forEach(([key, item]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "scenario-btn";
    button.dataset.key = key;
    button.setAttribute("aria-pressed", String(key === state.scenarioKey));
    button.innerHTML = `
      <span class="scenario-top">
        <strong>${item.name}</strong>
        <span class="scenario-tag ${item.tag === "ataque" ? "attack" : "normal"}">${item.tag === "ataque" ? "ataque" : "normal"}</span>
      </span>
      <small>${item.description}</small>
    `;
    button.addEventListener("click", () => selectScenario(key));
    els.scenarioList.appendChild(button);
  });
}

function renderGraph() {
  const edges = state.sim ? state.sim.graph.edges() : [];
  const visited = new Set(state.events.map((event) => event.endpoint));
  const last = state.events[state.events.length - 1] || null;
  const lastFrom = last ? last.from : null;
  const lastTo = last ? last.endpoint : null;
  const lastIsAlert = Boolean(last && last.surprisal >= state.threshold);

  els.graphEdges.innerHTML = "";
  edges.forEach((edge) => {
    const source = NODES[edge.source];
    const target = NODES[edge.target];
    if (!source || !target) return;

    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    const isActive = edge.source === lastFrom && edge.target === lastTo;
    path.setAttribute("d", edgePath(source, target));
    path.setAttribute("class", `edge${edge.count >= 2 ? " strong" : ""}${isActive ? (lastIsAlert ? " alert" : " active") : ""}`);
    path.dataset.source = edge.source;
    path.dataset.target = edge.target;
    els.graphEdges.appendChild(path);

    if (edge.count >= 2 || isActive) {
      const point = edgeLabelPoint(source, target);
      const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
      label.setAttribute("x", point.x);
      label.setAttribute("y", point.y - 5);
      label.setAttribute("text-anchor", "middle");
      label.setAttribute("class", `edge-label${isActive ? " hot" : ""}`);
      label.textContent = isActive && last
        ? `${fmt(last.surprisal)} nats`
        : `×${edge.count}`;
      els.graphEdges.appendChild(label);
    }
  });

  els.graphNodes.innerHTML = "";
  Object.entries(NODES).forEach(([endpoint, node]) => {
    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    const classes = ["graph-node"];
    if (visited.has(endpoint)) classes.push("visited");
    if (endpoint === lastTo) classes.push(lastIsAlert ? "alert" : "current");
    group.setAttribute("class", classes.join(" "));

    const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    rect.setAttribute("x", node.x - node.w / 2);
    rect.setAttribute("y", node.y - 24);
    rect.setAttribute("width", node.w);
    rect.setAttribute("height", 48);
    rect.setAttribute("rx", 9);
    group.appendChild(rect);

    const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    dot.setAttribute("cx", node.x - node.w / 2 + 15);
    dot.setAttribute("cy", node.y);
    dot.setAttribute("r", 3);
    dot.setAttribute("class", "node-dot");
    group.appendChild(dot);

    const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
    title.textContent = endpoint;
    group.appendChild(title);

    const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
    label.setAttribute("x", node.x - node.w / 2 + 27);
    label.setAttribute("y", node.y - 1);
    label.textContent = node.label;
    group.appendChild(label);

    const kind = document.createElementNS("http://www.w3.org/2000/svg", "text");
    kind.setAttribute("x", node.x - node.w / 2 + 27);
    kind.setAttribute("y", node.y + 13);
    kind.setAttribute("class", "node-kind");
    kind.textContent = node.kind;
    group.appendChild(kind);

    els.graphNodes.appendChild(group);
  });

  els.graphEmpty.classList.toggle("hidden", state.events.length > 0);
  els.graphCaption.textContent = state.events.length
    ? `${scenario().name} · ${state.events.length} de ${scenario().path.length} eventos`
    : "arestas aprendidas da linha de base";
}

function boundaryPoint(node, dx, dy) {
  const halfW = node.w / 2;
  const halfH = 24;
  const scaleX = Math.abs(dx) < 0.0001 ? Infinity : halfW / Math.abs(dx);
  const scaleY = Math.abs(dy) < 0.0001 ? Infinity : halfH / Math.abs(dy);
  const scale = Math.min(scaleX, scaleY);
  return { x: node.x + dx * scale, y: node.y + dy * scale };
}

function edgePath(source, target) {
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const start = boundaryPoint(source, dx, dy);
  const end = boundaryPoint(target, -dx, -dy);
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  start.x += ux * 7;
  start.y += uy * 7;
  end.x -= ux * 9;
  end.y -= uy * 9;

  const midX = (start.x + end.x) / 2;
  const midY = (start.y + end.y) / 2;
  const offset = target.x < source.x ? 74 : 22;
  const nx = -uy;
  const ny = ux;
  const control = { x: midX + nx * offset, y: midY + ny * offset };
  return `M${start.x.toFixed(1)},${start.y.toFixed(1)} Q${control.x.toFixed(1)},${control.y.toFixed(1)} ${end.x.toFixed(1)},${end.y.toFixed(1)}`;
}

function edgeLabelPoint(source, target) {
  return {
    x: (source.x + target.x) / 2,
    y: (source.y + target.y) / 2,
  };
}

function renderDecision() {
  const last = state.events[state.events.length - 1] || null;
  const score = last ? last.maxSurprisal : 0;
  const action = last ? last.action : null;
  const route = last ? last.route : null;

  els.score.textContent = fmt(score);
  els.scoreBlock.classList.toggle("alert", Boolean(last && score >= state.threshold));
  els.meter.classList.toggle("alert", Boolean(last && score >= state.threshold));
  els.meterFill.style.width = `${Math.min((score / 4) * 100, 100)}%`;
  els.meterMark.style.left = `${Math.min((state.threshold / 4) * 100, 100)}%`;
  els.meterThreshold.textContent = fmt(state.threshold);
  els.meter.setAttribute(
    "aria-label",
    `Pico de surpresa ${fmt(score)} nats, limiar ${fmt(state.threshold)} nats`,
  );

  const observeActive = state.observe && last && last.action === "quarantine";
  els.badge.className = "badge";
  if (!last) {
    els.badge.textContent = "aguardando";
  } else if (observeActive) {
    els.badge.classList.add("observe");
    els.badge.textContent = "observação";
  } else {
    els.badge.classList.add(action);
    els.badge.textContent = action === "quarantine" ? "quarentena" : "permitir";
  }

  els.explanation.textContent = last
    ? last.explanation
    : "Execute um cenário para ver a política em ação.";
  els.sessionId.textContent = last ? sessionId() : "nenhuma";
  els.lastTransition.textContent = last
    ? `${shortPath(last.from || last.endpoint)} → ${shortPath(last.endpoint)}`
    : "nenhuma";
  els.decisionCount.textContent = String(state.events.length);
  els.observationNote.hidden = !state.observe;

  els.routeReal.classList.toggle("active", route !== "twin");
  els.routeTwin.classList.toggle("active", route === "twin");

  els.statThreshold.textContent = fmt(state.threshold);
  els.statEvents.textContent = String(state.events.length);
  els.statTwin.textContent = state.events.some((event) => event.route === "twin") ? "1" : "0";
}

function renderTimeline() {
  if (!state.events.length) {
    els.timeline.innerHTML = `
      <tr class="empty-row"><td colspan="6">Nenhum evento. Escolha um cenário e execute.</td></tr>
    `;
    els.export.disabled = true;
    return;
  }

  els.timeline.innerHTML = "";
  state.events.forEach((event) => {
    const row = document.createElement("tr");
    const decisionLabel = event.action === "quarantine" ? "quarentena" : "permitir";
    const routeLabel = event.route === "twin" ? "gêmeo" : "real";
    row.innerHTML = `
      <td>${event.index}</td>
      <td class="route-cell">${escapeHtml(event.requested)}</td>
      <td>${fmt(event.surprisal)}</td>
      <td>${fmt(event.maxSurprisal)}</td>
      <td><span class="pill ${event.action}">${decisionLabel}</span></td>
      <td><span class="pill ${event.route}">${routeLabel}</span>${state.observe && event.action === "quarantine" ? ' <span class="pill observed">observado</span>' : ""}</td>
    `;
    els.timeline.appendChild(row);
  });
  els.export.disabled = false;

  const wrap = els.timeline.closest(".table-wrap");
  if (wrap) wrap.scrollTop = wrap.scrollHeight;
}

function renderPath() {
  const container = els.path;
  container.innerHTML = '<span class="path-label">Trilha</span>';
  if (!state.events.length) {
    const value = document.createElement("span");
    value.className = "path-value";
    value.textContent = "nenhum evento observado";
    container.appendChild(value);
    return;
  }

  const visible = state.events.slice(-6);
  const value = document.createElement("span");
  value.className = "path-value";
  visible.forEach((event, index) => {
    if (index > 0) value.appendChild(document.createTextNode(" → "));
    const item = document.createElement("b");
    if (event.surprisal >= state.threshold) item.className = "alert";
    item.textContent = shortPath(event.endpoint);
    item.title = event.endpoint;
    value.appendChild(item);
  });
  container.appendChild(value);
}

function renderAll() {
  renderGraph();
  renderDecision();
  renderTimeline();
  renderPath();
  updateRunButton();
  els.observe.checked = state.observe;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function exportSession() {
  if (!state.events.length) return;
  const payload = {
    projeto: "AegisTwin Core",
    tipo: "simulacao-deterministica",
    geradoEm: new Date().toISOString(),
    cenario: scenario().name,
    parametros: {
      alpha: 0.5,
      limiarNats: state.threshold,
      janelaMinima: state.minEvents,
      modoObservacao: state.observe,
    },
    sessao: sessionId(),
    eventos: state.events,
    resumo: {
      totalEventos: state.events.length,
      picoSurpresa: Math.max(...state.events.map((event) => event.maxSurprisal)),
      rotaFinal: state.events.at(-1).route,
    },
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `aegistwin-${state.scenarioKey}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function syncControls() {
  state.threshold = Number(els.threshold.value);
  state.minEvents = Number(els.minEvents.value);
  state.observe = els.observe.checked;
  els.thresholdValue.textContent = `${fmt(state.threshold)} nats`;
  els.minEventsValue.textContent = state.minEvents === 1 ? "1 evento" : `${state.minEvents} eventos`;
}

function resetAndRender() {
  pauseRun();
  resetSimulation();
  renderAll();
}

function init() {
  renderScenarios();
  syncControls();
  resetSimulation();
  renderAll();

  els.run.addEventListener("click", startRun);
  els.step.addEventListener("click", () => {
    if (state.running) pauseRun();
    step();
  });
  els.reset.addEventListener("click", resetAndRender);
  els.export.addEventListener("click", exportSession);

  els.threshold.addEventListener("input", () => {
    syncControls();
    if (state.cursor > 0) replayToCursor();
    else renderAll();
  });
  els.minEvents.addEventListener("input", () => {
    syncControls();
    if (state.cursor > 0) replayToCursor();
    else renderAll();
  });
  els.observe.addEventListener("change", () => {
    syncControls();
    if (state.cursor > 0) replayToCursor();
    else renderAll();
  });

  els.menuBtn.addEventListener("click", () => {
    const open = els.menuBtn.getAttribute("aria-expanded") === "true";
    els.menuBtn.setAttribute("aria-expanded", String(!open));
    els.menuBtn.setAttribute("aria-label", open ? "Abrir menu" : "Fechar menu");
    els.navMobile.hidden = open;
  });
  $$("#nav-mobile a").forEach((link) => {
    link.addEventListener("click", () => {
      els.menuBtn.setAttribute("aria-expanded", "false");
      els.navMobile.hidden = true;
    });
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state.running) pauseRun();
  });
}

init();
