'use strict';

/* ==========================================================================
   1. Alternância de Tema (Claro / Escuro)
   ========================================================================== */
(() => {
  const toggleBtn = document.getElementById('theme-toggle');
  const root = document.documentElement;
  const saved = localStorage.getItem('n8n_lab_theme');
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const initialTheme = saved || (prefersDark ? 'dark' : 'light');

  const applyTheme = (theme) => {
    root.setAttribute('data-theme', theme);
    toggleBtn.setAttribute('aria-pressed', String(theme === 'dark'));
    toggleBtn.textContent = theme === 'dark' ? 'Tema claro' : 'Tema escuro';
  };

  applyTheme(initialTheme);

  toggleBtn.addEventListener('click', () => {
    const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    localStorage.setItem('n8n_lab_theme', next);
    applyTheme(next);
  });
})();

/* ==========================================================================
   2. Sincronização ARIA para Validação de Formulário (:user-invalid + fallback)
   ========================================================================== */
const FormValidationSync = (() => {
  const supportsUserInvalid = CSS.supports('selector(:user-invalid)');
  const dirtyState = new WeakMap();
  const flagged = new WeakSet();
  const announced = new WeakSet();

  const announcer = document.createElement('div');
  announcer.setAttribute('aria-live', 'polite');
  announcer.className = 'visually-hidden';
  document.body.append(announcer);

  let announceTimer;
  let announcedField;

  const linkError = (el, shown) => {
    const errorId = el.dataset.error;
    if (!errorId) return;
    const ids = (el.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
    else el.removeAttribute('aria-describedby');
  };

  const spokenText = (node) => {
    const copy = node.cloneNode(true);
    copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
    copy.querySelectorAll('[role="img"][aria-label]').forEach((n) => {
      n.replaceWith(`${n.getAttribute('aria-label')}: `);
    });
    return copy.textContent.replace(/\s+/g, ' ').trim();
  };

  const announceError = (el) => {
    const error = document.getElementById(el.dataset.error);
    if (!error) return;
    const label = el.labels?.[0] ? `${spokenText(el.labels[0])}: ` : '';
    clearTimeout(announceTimer);
    announcer.textContent = '';
    announcedField = el;
    announceTimer = setTimeout(() => {
      announcer.textContent = label + spokenText(error);
    }, 500);
  };

  const isFieldUserInvalid = (el) => {
    if (supportsUserInvalid) return el.matches(':user-invalid');
    const state = dirtyState.get(el);
    return Boolean(state?.hasBlurred && !el.validity.valid);
  };

  const syncAria = (el, announce = false) => {
    if (!el.matches?.('input, select, textarea')) return;
    const invalid = isFieldUserInvalid(el);

    if (!supportsUserInvalid && dirtyState.get(el)?.hasBlurred) {
      el.classList.toggle('user-invalid-fallback', !el.validity.valid);
      el.classList.toggle('user-valid-fallback', el.validity.valid);
    }

    if (invalid) {
      if (announce && !announced.has(el)) {
        announceError(el);
        announced.add(el);
      }
      el.setAttribute('aria-invalid', 'true');
      linkError(el, true);
      flagged.add(el);
    } else if (flagged.has(el) || el.getAttribute('aria-invalid') !== 'true') {
      el.setAttribute('aria-invalid', 'false');
      linkError(el, false);
      flagged.delete(el);
      announced.delete(el);
      if (announcedField === el) {
        clearTimeout(announceTimer);
        announcer.textContent = '';
      }
    }
  };

  const init = (form) => {
    form.querySelectorAll('input, select, textarea').forEach((el) => syncAria(el));

    form.addEventListener(
      'blur',
      (e) => {
        if (!supportsUserInvalid && e.target.checkValidity) {
          const state = dirtyState.get(e.target) || { hasInteracted: false, hasBlurred: false };
          state.hasBlurred = true;
          dirtyState.set(e.target, state);
        }
        syncAria(e.target, true);
      },
      true
    );

    form.addEventListener('input', (e) => {
      if (!supportsUserInvalid && e.target.checkValidity) {
        const state = dirtyState.get(e.target) || { hasInteracted: false, hasBlurred: false };
        state.hasInteracted = true;
        dirtyState.set(e.target, state);
      }
      if (e.target.hasAttribute('aria-invalid')) syncAria(e.target);
    });

    form.addEventListener(
      'change',
      (e) => {
        if (!supportsUserInvalid && e.target.checkValidity) {
          const state = dirtyState.get(e.target) || { hasInteracted: false, hasBlurred: true };
          state.hasInteracted = true;
          state.hasBlurred = true;
          dirtyState.set(e.target, state);
        }
        syncAria(e.target, true);
      },
      true
    );

    form.addEventListener(
      'invalid',
      (e) => {
        if (!supportsUserInvalid) {
          dirtyState.set(e.target, { hasInteracted: true, hasBlurred: true });
        }
        announced.add(e.target);
        syncAria(e.target);
      },
      true
    );
  };

  return { init, syncAria };
})();

/* ==========================================================================
   3. Aplicação Prática: Formulário + Simulador / Webhook Real do n8n
   ========================================================================== */
(() => {
  const form = document.getElementById('triagem-form');
  const modeSim = document.getElementById('mode-sim');
  const modeLive = document.getElementById('mode-live');
  const webhookBox = document.getElementById('webhook-url-container');
  const webhookUrlInput = document.getElementById('webhook-url');
  const submitBtn = document.getElementById('submit-btn');
  const fillDemoBtn = document.getElementById('fill-demo-btn');
  const statusBanner = document.getElementById('execution-status');
  const jsonOutput = document.getElementById('json-output').querySelector('code');
  const pipelineNodes = Array.from(document.querySelectorAll('.live-node'));

  FormValidationSync.init(form);

  const toggleMode = () => {
    const isLive = modeLive.checked;
    webhookBox.hidden = !isLive;
    webhookUrlInput.required = isLive;
    FormValidationSync.syncAria(webhookUrlInput);
  };

  modeSim.addEventListener('change', toggleMode);
  modeLive.addEventListener('change', toggleMode);
  toggleMode();

  const setNodeState = (stepName, state, label) => {
    const el = pipelineNodes.find((n) => n.dataset.step === stepName);
    if (!el) return;
    el.classList.remove('is-running', 'is-done', 'is-error');
    if (state) el.classList.add(`is-${state}`);
    el.querySelector('.node-state').textContent = label;
  };

  const resetPipeline = () => {
    pipelineNodes.forEach((n) => {
      n.classList.remove('is-running', 'is-done', 'is-error');
      n.querySelector('.node-state').textContent = 'Aguardando';
    });
  };

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const simulateN8nFlow = async (payload) => {
    const steps = [
      ['webhook', 'POST recebido'],
      ['code', 'Protocolo gerado'],
      ['switch', `Rota: ${payload.categoria}`],
      ['set', 'SLA definido'],
      ['respond', 'HTTP 200 JSON']
    ];

    for (const [step, doneLabel] of steps) {
      setNodeState(step, 'running', 'Executando...');
      await wait(240);
      setNodeState(step, 'done', doneLabel);
    }

    const protocolo = 'N8N-' + Date.now().toString(36).toUpperCase();
    const score = payload.urgencia === 'alta' ? 90 : payload.urgencia === 'media' ? 50 : 20;

    const rotas = {
      suporte: {
        equipe_destino: 'Engenharia & Suporte N2',
        sla_horas: payload.urgencia === 'alta' ? 2 : 8,
        mensagem_retorno: `Olá ${payload.nome}, seu chamado técnico (${protocolo}) foi encaminhado para Engenharia & Suporte N2.`
      },
      comercial: {
        equipe_destino: 'Time Comercial & SDR',
        sla_horas: 4,
        mensagem_retorno: `Olá ${payload.nome}, recebemos seu contato comercial (${protocolo}). Um consultor responderá em até 4h.`
      },
      financeiro: {
        equipe_destino: 'Controladoria & Financeiro',
        sla_horas: 12,
        mensagem_retorno: `Olá ${payload.nome}, sua solicitação financeira (${protocolo}) está na fila da Controladoria.`
      }
    };

    const rota = rotas[payload.categoria] || rotas.suporte;

    return {
      status: 'processado_pelo_simulador_n8n',
      protocolo,
      equipe_destino: rota.equipe_destino,
      sla_horas: rota.sla_horas,
      score_prioridade: score,
      mensagem_retorno: rota.mensagem_retorno,
      recebido_em: new Date().toISOString()
    };
  };

  const runLiveWebhook = async (url, payload) => {
    setNodeState('webhook', 'running', 'Enviando POST...');
    const startedAt = performance.now();

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const elapsed = Math.round(performance.now() - startedAt);
    const rawText = await response.text();
    let parsedBody;
    try {
      parsedBody = JSON.parse(rawText);
    } catch {
      parsedBody = { raw_response: rawText };
    }

    if (!response.ok) {
      setNodeState('webhook', 'error', `HTTP ${response.status}`);
      throw new Error(`O n8n respondeu com status HTTP ${response.status}. Verifique se clicou em "Listen for test event" ou ativou o workflow.`);
    }

    ['webhook', 'code', 'switch', 'set'].forEach((s) => setNodeState(s, 'done', 'OK'));
    setNodeState('respond', 'done', `HTTP ${response.status} (${elapsed} ms)`);
    return parsedBody;
  };

  fillDemoBtn.addEventListener('click', () => {
    document.getElementById('nome').value = 'Mariana Costa';
    document.getElementById('email').value = 'mariana.costa@escola.edu.br';
    document.getElementById('categoria').value = 'suporte';
    document.getElementById('urg-alta').checked = true;
    document.getElementById('mensagem').value = 'Precisamos integrar o formulário de matrículas com o n8n e enviar notificação para a equipe técnica.';
    form.querySelectorAll('input, select, textarea').forEach((el) => FormValidationSync.syncAria(el));
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    if (!form.checkValidity()) {
      const firstInvalid = form.querySelector(':invalid');
      form.querySelectorAll('input, select, textarea').forEach((el) => FormValidationSync.syncAria(el));
      if (firstInvalid) firstInvalid.focus();
      statusBanner.className = 'status-banner is-error';
      statusBanner.textContent = 'Corrija os campos destacados antes de enviar para o n8n.';
      return;
    }

    const data = new FormData(form);
    const payload = {
      nome: String(data.get('nome') || '').trim(),
      email: String(data.get('email') || '').trim(),
      categoria: String(data.get('categoria') || 'suporte'),
      urgencia: String(data.get('urgencia') || 'media'),
      mensagem: String(data.get('mensagem') || '').trim(),
      origem: 'n8n-lab-aula-pratica'
    };

    resetPipeline();
    submitBtn.disabled = true;
    submitBtn.textContent = 'Processando no n8n...';
    statusBanner.className = 'status-banner';
    statusBanner.textContent = 'Executando fluxo...';

    try {
      const isLive = modeLive.checked;
      const result = isLive
        ? await runLiveWebhook(String(data.get('webhook_url')).trim(), payload)
        : await simulateN8nFlow(payload);

      statusBanner.className = 'status-banner is-success';
      statusBanner.textContent = result.mensagem_retorno || 'Fluxo executado com sucesso pelo n8n!';

      jsonOutput.textContent = JSON.stringify(
        {
          enviado_para_o_webhook: payload,
          resposta_do_n8n: result
        },
        null,
        2
      );
    } catch (err) {
      statusBanner.className = 'status-banner is-error';
      statusBanner.textContent =
        err.message || 'Não foi possível conectar ao Webhook. Confira se o n8n está rodando e em modo Listen/Active.';
      jsonOutput.textContent = JSON.stringify(
        {
          enviado_para_o_webhook: payload,
          erro: err.message,
          dica_de_aula: 'No n8n local, importe workflow-triagem-n8n.json, abra o nó Webhook e clique em "Listen for test event".'
        },
        null,
        2
      );
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Disparar para o n8n';
    }
  });
})();

/* ==========================================================================
   4. Nível Avançado: Inspetor Interativo de Nós & Copiar JSON
   ========================================================================== */
(() => {
  const NODE_DETAILS = {
    webhook: {
      title: 'Nó 1: Webhook (Trigger HTTP POST)',
      desc: 'Porta de entrada da automação. Escuta requisições POST enviadas por formulários web, sistemas externos ou aplicativos e transforma o corpo HTTP em um item JSON no n8n.',
      config: `HTTP Method: POST
Path: triagem-aula
Response Mode: Using 'Respond to Webhook' Node
Options -> Allowed Origins (CORS): *`,
      output: `{
  "headers": { "content-type": "application/json" },
  "body": {
    "nome": "Mariana Costa",
    "email": "mariana.costa@escola.edu.br",
    "categoria": "suporte",
    "urgencia": "alta"
  }
}`
    },
    code: {
      title: 'Nó 2: Code (JavaScript no Servidor)',
      desc: 'Quando regras de negócio ficam complexas demais para nós visuais simples, o nó Code executa JavaScript real (ou Python) para limpar strings, gerar protocolos e calcular scores.',
      config: `const body = $input.first().json.body ?? $input.first().json;
const protocolo = 'N8N-' + Date.now().toString(36).toUpperCase();
const pesoUrgencia = body.urgencia === 'alta' ? 90 : 50;

return [{ json: { ...body, protocolo, score_prioridade: pesoUrgencia } }];`,
      output: `{
  "protocolo": "N8N-M4K9Z2",
  "nome": "Mariana Costa",
  "categoria": "suporte",
  "urgencia": "alta",
  "score_prioridade": 90
}`
    },
    switch: {
      title: 'Nó 3: Switch (Roteamento Condicional Multi-rotas)',
      desc: 'Avalia a expressão {{ $json.categoria }} e envia o item exclusivamente para o ramo correspondente (Suporte, Comercial ou Financeiro), mantendo um fallback de segurança.',
      config: `Rota 0 (Suporte):    {{ $json.categoria }} === "suporte"
Rota 1 (Comercial):  {{ $json.categoria }} === "comercial"
Rota 2 (Financeiro): {{ $json.categoria }} === "financeiro"
Fallback Output: Extra (envia para Suporte por padrão)`,
      output: `Item roteado para a saída [0] -> "Suporte"
(Os outros ramos não são executados nesta requisição)`
    },
    set: {
      title: 'Nó 4: Edit Fields / Set (Enriquecimento de Dados)',
      desc: 'Define campos padronizados específicos de cada departamento — como nome da equipe responsável, SLA em horas calculado dinamicamente e mensagem personalizada.',
      config: `equipe_destino = "Engenharia & Suporte N2"
sla_horas      = {{ $json.urgencia === 'alta' ? 2 : 8 }}
resumo_resposta = =Olá {{ $json.nome }}, seu chamado ({{ $json.protocolo }}) foi encaminhado.`,
      output: `{
  "protocolo": "N8N-M4K9Z2",
  "equipe_destino": "Engenharia & Suporte N2",
  "sla_horas": 2,
  "resumo_resposta": "Olá Mariana Costa, seu chamado (N8N-M4K9Z2) foi encaminhado."
}`
    },
    respond: {
      title: 'Nó 5: Respond to Webhook (Resposta Síncrona)',
      desc: 'Fecha o ciclo HTTP devolvendo exatamente o JSON estruturado para o navegador. Sem este nó, o site não saberia qual protocolo e SLA foram gerados.',
      config: `Respond With: JSON
Response Code: 200
Response Body:
={{ {
  "status": "processado_pelo_n8n",
  "protocolo": $json.protocolo,
  "equipe_destino": $json.equipe_destino,
  "sla_horas": $json.sla_horas
} }}`,
      output: `HTTP/1.1 200 OK
Content-Type: application/json

{
  "status": "processado_pelo_n8n",
  "protocolo": "N8N-M4K9Z2",
  "equipe_destino": "Engenharia & Suporte N2",
  "sla_horas": 2
}`
    }
  };

  const buttons = Array.from(document.querySelectorAll('.canvas-node-btn'));
  const titleEl = document.getElementById('inspector-title');
  const descEl = document.getElementById('inspector-desc');
  const configEl = document.getElementById('inspector-config').querySelector('code');
  const outputEl = document.getElementById('inspector-output').querySelector('code');

  const selectNode = (key) => {
    const info = NODE_DETAILS[key];
    if (!info) return;
    buttons.forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.node === key)));
    titleEl.textContent = info.title;
    descEl.textContent = info.desc;
    configEl.textContent = info.config;
    outputEl.textContent = info.output;
  };

  buttons.forEach((btn) => {
    btn.addEventListener('click', () => selectNode(btn.dataset.node));
  });
  selectNode('webhook');

  // Copiar workflow-triagem-n8n.json (com fallback caso aberto via file://)
  const copyBtn = document.getElementById('copy-workflow-btn');
  const copyFeedback = document.getElementById('copy-feedback');

  copyBtn.addEventListener('click', async () => {
    try {
      let jsonText = '';
      try {
        const res = await fetch('workflow-triagem-n8n.json');
        if (res.ok) jsonText = await res.text();
      } catch {
        // Ignora erro de fetch em protocolo file:// e usa o fallback abaixo
      }

      if (!jsonText) {
        copyFeedback.textContent = 'Dica: se abriu via file://, use o botão "Baixar workflow-triagem-n8n.json" ao lado para importar no n8n.';
        return;
      }

      await navigator.clipboard.writeText(jsonText);
      copyFeedback.textContent = 'JSON copiado! No n8n, crie um workflow vazio e pressione Ctrl+V diretamente no canvas.';
    } catch {
      copyFeedback.textContent = 'Não foi possível copiar automaticamente. Use o botão "Baixar workflow-triagem-n8n.json".';
    }
  });
})();

/* ==========================================================================
   5. Nível Intermediário: Tabs Acessíveis (hidden="until-found") + Playground
   ========================================================================== */
(() => {
  const tablist = document.querySelector('[role="tablist"]');
  const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));
  const panels = Array.from(document.querySelectorAll('[role="tabpanel"]'));

  const activateTab = (targetTab, shouldFocus = false) => {
    tabs.forEach((tab) => {
      const selected = tab === targetTab;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });

    panels.forEach((panel) => {
      const match = panel.getAttribute('aria-labelledby') === targetTab.id;
      if (match) {
        panel.removeAttribute('hidden');
        panel.tabIndex = 0;
      } else {
        panel.hidden = 'until-found';
        panel.removeAttribute('tabindex');
      }
    });

    if (shouldFocus) {
      targetTab.focus();
      targetTab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  };

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activateTab(tab));

    tab.addEventListener('keydown', (e) => {
      let nextIndex = null;
      if (e.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') nextIndex = 0;
      else if (e.key === 'End') nextIndex = tabs.length - 1;

      if (nextIndex !== null) {
        e.preventDefault();
        activateTab(tabs[nextIndex], true);
      }
    });
  });

  // Sincroniza a aba quando o navegador revela conteúdo via Find-in-Page (Ctrl+F)
  panels.forEach((panel) => {
    panel.addEventListener('beforematch', () => {
      const ownerTab = document.getElementById(panel.getAttribute('aria-labelledby'));
      if (ownerTab) activateTab(ownerTab);
    });
  });

  // Playground de Expressões
  const pgNome = document.getElementById('pg-nome');
  const pgUrgencia = document.getElementById('pg-urgencia');
  const pgResult = document.getElementById('pg-result');

  const updatePlayground = () => {
    const nome = (pgNome.value || 'Visitante').trim().toUpperCase();
    const sla = pgUrgencia.value === 'alta' ? '2 horas' : '8 horas';
    pgResult.textContent = `Olá ${nome}, seu SLA é de ${sla}.`;
  };

  pgNome.addEventListener('input', updatePlayground);
  pgUrgencia.addEventListener('change', updatePlayground);
  updatePlayground();
})();

/* ==========================================================================
   6. Nível Básico: Checklist Persistente da Atividade
   ========================================================================== */
(() => {
  const STORAGE_KEY = 'n8n_lab_checklist_v1';
  const checkboxes = Array.from(document.querySelectorAll('#class-checklist input[type="checkbox"]'));
  let savedState = {};

  try {
    savedState = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    savedState = {};
  }

  checkboxes.forEach((chk) => {
    if (savedState[chk.id]) chk.checked = true;
    chk.addEventListener('change', () => {
      savedState[chk.id] = chk.checked;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedState));
    });
  });
})();
