# AegisTwin Core · Demo

Console interativo que reproduz, no navegador, o núcleo de decisão do AegisTwin Core. O grafo de intenção é uma simulação determinística com os mesmos parâmetros do protótipo em Python. Nenhum dado real é usado.

**Demo online:** <https://jneves07.github.io/AegisTwin-Demo/>

## O que a demo mostra

- Grafo de Markov suavizado com `alpha = 0.5`.
- Entropia da sessão em nats e limiar padrão de 2.0 nats.
- Janela mínima de 3 eventos antes de qualquer decisão.
- Quarentena sticky: quando a sessão é desviada para o gêmeo digital isolado, ela não volta sozinha.
- Execução passo a passo, pausa, quatro cenários e exportação do resultado em JSON.
- Modo observação com os nós, arestas e probabilidades do grafo.

Cada decisão é uma simulação. O console não é um produto de segurança em produção e não substitui testes com tráfego real.

## Executar localmente

```bash
python -m http.server 8000
# abra http://127.0.0.1:8000
```

Também funciona aberto direto como arquivo estático.

## Testes do motor

```bash
node --test tests/engine.test.mjs
```

São 10 testes cobrindo normalização do grafo, entropia, janela mínima, limiar, quarentena sticky e cenários.

## Estrutura

```text
index.html
assets/css/style.css
assets/js/engine.js     # motor de Markov e política de risco
assets/js/app.js        # interface, cenários e renderização
tests/engine.test.mjs
```

O código principal do AegisTwin Core permanece em repositório privado. Este repositório publica apenas a demo estática.
