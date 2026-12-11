/**
 * Motor determinístico do AegisTwin Core.
 *
 * Reproduz em JavaScript o grafo de intenção, a política de risco e o
 * roteador do protótipo Python em `prototype/aegis_sim`. Os testes de
 * paridade em `tests/engine.test.mjs` comparam os números com a saída
 * documentada do simulador Python.
 */

export function normalizeEndpoint(path) {
  const clean = String(path).split("?")[0].split("#")[0];
  const normalized = clean
    .replace(/\/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}(?=\/|$)/g, "/{uuid}")
    .replace(/\/\d+(?=\/|$)/g, "/{id}");
  return normalized || "/";
}

export class SessionGraph {
  constructor(alpha = 0.5) {
    if (alpha <= 0) throw new Error("alpha deve ser maior que zero");
    this.alpha = alpha;
    this.transitions = new Map();
    this.outgoingTotals = new Map();
    this.vocabulary = new Set();
    this.sessions = new Map();
  }

  observe(sessionId, path) {
    const endpoint = normalizeEndpoint(path);
    this.vocabulary.add(endpoint);
    let state = this.sessions.get(sessionId);
    if (!state) {
      state = {
        previous: null,
        events: 0,
        maxSurprisal: 0,
        lastSurprisal: 0,
        lastEndpoint: null,
      };
      this.sessions.set(sessionId, state);
    }

    let surprisal = 0;
    if (state.previous !== null) {
      surprisal = this.#surprisal(state.previous, endpoint);
      const row = this.transitions.get(state.previous) || new Map();
      row.set(endpoint, (row.get(endpoint) || 0) + 1);
      this.transitions.set(state.previous, row);
      this.outgoingTotals.set(state.previous, (this.outgoingTotals.get(state.previous) || 0) + 1);
    }

    state.previous = endpoint;
    state.events += 1;
    state.lastEndpoint = endpoint;
    state.lastSurprisal = surprisal;
    state.maxSurprisal = Math.max(state.maxSurprisal, surprisal);
    return { endpoint, surprisal, state: { ...state } };
  }

  #surprisal(previous, current) {
    const total = this.outgoingTotals.get(previous) || 0;
    const row = this.transitions.get(previous);
    const count = row ? row.get(current) || 0 : 0;
    const vocabularySize = Math.max(this.vocabulary.size, 1);
    const probability = (count + this.alpha) / (total + this.alpha * vocabularySize);
    return -Math.log(probability);
  }

  state(sessionId) {
    return this.sessions.get(sessionId);
  }

  edges() {
    const result = [];
    for (const [source, row] of this.transitions.entries()) {
      for (const [target, count] of row.entries()) {
        result.push({ source, target, count });
      }
    }
    return result;
  }
}

export class RiskPolicy {
  constructor({ thresholdNats = 2.0, minEvents = 3 } = {}) {
    if (thresholdNats <= 0) throw new Error("thresholdNats deve ser maior que zero");
    if (minEvents < 1) throw new Error("minEvents deve ser pelo menos um");
    this.thresholdNats = thresholdNats;
    this.minEvents = minEvents;
  }

  evaluate(sessionId, state) {
    if (state.events < this.minEvents) {
      return {
        sessionId,
        action: "allow",
        score: state.maxSurprisal,
        threshold: this.thresholdNats,
        events: state.events,
        explanation: "eventos insuficientes para uma decisão",
      };
    }
    if (state.maxSurprisal >= this.thresholdNats) {
      return {
        sessionId,
        action: "quarantine",
        score: state.maxSurprisal,
        threshold: this.thresholdNats,
        events: state.events,
        explanation: "transição com surpresa acima do limiar",
      };
    }
    return {
      sessionId,
      action: "allow",
      score: state.maxSurprisal,
      threshold: this.thresholdNats,
      events: state.events,
      explanation: "sequência compatível com o modelo",
    };
  }
}

export class ChameleonRouter {
  constructor() {
    this.quarantined = new Set();
  }

  apply(decision) {
    if (decision.action === "quarantine") this.quarantined.add(decision.sessionId);
    return this.route(decision.sessionId);
  }

  route(sessionId) {
    return this.quarantined.has(sessionId) ? "twin" : "real";
  }

  release(sessionId) {
    this.quarantined.delete(sessionId);
  }
}

export const BASELINE = [
  ["/api/v1/orders", "/api/v1/orders/1001", "/api/v1/orders/1001/items", "/api/v1/profile"],
  ["/api/v1/orders", "/api/v1/orders/1002", "/api/v1/orders/1002/items", "/api/v1/profile"],
  ["/api/v1/orders", "/api/v1/orders/1003", "/api/v1/orders/1003/items", "/api/v1/profile"],
  ["/api/v1/orders", "/api/v1/orders/1004", "/api/v1/orders/1004/items", "/api/v1/profile"],
];

export const SCENARIOS = {
  legit: {
    name: "Fluxo legítimo",
    tag: "normal",
    description: "Consulta um pedido, abre os itens e volta ao perfil. A sequência já existe na linha de base.",
    path: ["/api/v1/orders", "/api/v1/orders/1005", "/api/v1/orders/1005/items", "/api/v1/profile"],
  },
  enum: {
    name: "Enumeração de objetos",
    tag: "ataque",
    description: "Percorre identificadores de pedido em sequência e tenta exportar dados antes de tocar o perfil.",
    path: ["/api/v1/orders", "/api/v1/orders/2001", "/api/v1/orders/2002", "/api/v1/orders/2003/export", "/api/v1/admin/users"],
  },
  bola: {
    name: "Salto de autorização",
    tag: "ataque",
    description: "Começa no perfil, salta para pedidos de terceiros e tenta chegar à área administrativa.",
    path: ["/api/v1/profile", "/api/v1/orders/1001", "/api/v1/orders/1002", "/api/v1/orders/1003", "/api/v1/orders/1004", "/api/v1/admin/users"],
  },
  scan: {
    name: "Reconhecimento de superfície",
    tag: "ataque",
    description: "Descobre a API, lê o contrato público e sonda rotas internas que não aparecem em nenhuma sessão normal.",
    path: ["/api/v1/health", "/api/v1/openapi.json", "/api/v1/admin/users", "/api/v1/admin/audit", "/api/v1/internal/metrics"],
  },
};

export function learnBaseline(graph) {
  BASELINE.forEach((path, index) => {
    path.forEach((endpoint) => graph.observe(`baseline-${index}`, endpoint));
  });
}

export function createSimulation(options = {}) {
  const graph = new SessionGraph(options.alpha ?? 0.5);
  learnBaseline(graph);
  const policy = new RiskPolicy(options);
  const router = new ChameleonRouter();
  return { graph, policy, router };
}

export function runScenario(scenarioKey, options = {}) {
  const scenario = SCENARIOS[scenarioKey];
  if (!scenario) throw new Error(`cenário desconhecido: ${scenarioKey}`);
  const { graph, policy, router } = createSimulation(options);
  const sessionId = `sessao-${scenarioKey}`;
  const events = scenario.path.map((path, index) => {
    const observed = graph.observe(sessionId, path);
    const decision = policy.evaluate(sessionId, observed.state);
    const route = router.apply(decision);
    return {
      index: index + 1,
      requested: path,
      endpoint: observed.endpoint,
      surprisal: observed.surprisal,
      maxSurprisal: observed.state.maxSurprisal,
      action: decision.action,
      route,
      explanation: decision.explanation,
    };
  });
  return { scenario, events, graph, policy, router };
}
