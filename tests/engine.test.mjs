import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeEndpoint,
  createSimulation,
  runScenario,
  RiskPolicy,
  SessionGraph,
  ChameleonRouter,
} from "../assets/js/engine.js";

const closeTo = (actual, expected, tolerance = 0.000001) => {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `esperado ${expected}, recebido ${actual}`,
  );
};

test("normaliza identificadores voláteis de rota", () => {
  assert.equal(normalizeEndpoint("/api/v1/orders/2001/items?x=1"), "/api/v1/orders/{id}/items");
  assert.equal(
    normalizeEndpoint("/api/v1/orders/9f0c0b5e-1f8b-4f3a-9e2d-0b2d3c4a5b6c"),
    "/api/v1/orders/{uuid}",
  );
  assert.equal(normalizeEndpoint(""), "/");
});

test("fluxo legítimo permanece na API real", () => {
  const { events } = runScenario("legit");
  const scores = events.map((event) => event.surprisal);
  closeTo(scores[0], 0);
  scores.slice(1).forEach((score) => closeTo(score, 0.287682));
  assert.equal(events.at(-1).action, "allow");
  assert.equal(events.at(-1).route, "real");
});

test("enumeração de objetos entra em quarentena no terceiro evento", () => {
  const { events } = runScenario("enum");
  closeTo(events[2].surprisal, 2.484907);
  closeTo(events[3].surprisal, 2.70805);
  assert.equal(events[2].action, "quarantine");
  assert.equal(events[2].route, "twin");
  assert.equal(events.at(-1).route, "twin");
});

test("salto de autorização desvia a sessão no terceiro evento", () => {
  const { events } = runScenario("bola");
  closeTo(events[1].surprisal, 1.386294);
  closeTo(events[2].surprisal, 2.484907);
  closeTo(events.at(-1).surprisal, 2.944439);
  assert.equal(events[2].action, "quarantine");
});

test("reconhecimento de superfície só cruza o limiar no quarto evento", () => {
  const { events } = runScenario("scan");
  assert.equal(events[2].action, "allow");
  assert.equal(events[3].action, "quarantine");
  closeTo(events[3].maxSurprisal, 2.079442);
});

test("limiar maior mantém a enumeração na API real", () => {
  const { events } = runScenario("enum", { thresholdNats: 3.2 });
  assert.equal(events.every((event) => event.route === "real"), true);
  assert.equal(events.at(-1).action, "allow");
});

test("quarentena é sticky mesmo quando a decisão seguinte permite", () => {
  const router = new ChameleonRouter();
  router.apply({ action: "quarantine", sessionId: "a" });
  router.apply({ action: "allow", sessionId: "a" });
  assert.equal(router.route("a"), "twin");
  router.release("a");
  assert.equal(router.route("a"), "real");
});

test("vocabulário e transições existem depois da linha de base", () => {
  const { graph } = createSimulation();
  assert.equal(graph.edges().length, 3);
  assert.equal(graph.vocabulary.size, 4);
});

test("política exige a janela mínima de eventos", () => {
  const policy = new RiskPolicy({ thresholdNats: 2, minEvents: 3 });
  const state = { events: 2, maxSurprisal: 9 };
  const decision = policy.evaluate("s", state);
  assert.equal(decision.action, "allow");
  assert.match(decision.explanation, /insuficientes/);
});

test("surpresa é finita e não negativa", () => {
  const graph = new SessionGraph();
  graph.observe("s", "/api/v1/orders");
  const result = graph.observe("s", "/api/v1/orders/1");
  assert.ok(Number.isFinite(result.surprisal));
  assert.ok(result.surprisal >= 0);
});
