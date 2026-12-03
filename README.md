# n8n Lab — Atividade Prática (Do Avançado ao Básico)

Projeto didático para aula prática de automação com **n8n**, estruturado na metodologia **Top-Down (Engenharia Reversa)**: o aluno primeiro testa a aplicação completa funcionando e depois desmonta os conceitos do nível avançado até os fundamentos básicos.

## Arquivos do Projeto

- `index.html` — Aplicação web interativa (formulário de triagem + simulador + guia didático + curadoria de sites e canais do YouTube).
- `styles.css` — Estilos responsivos, acessíveis e com suporte a modo claro/escuro.
- `app.js` — Lógica do simulador, integração real via `fetch()` com Webhook do n8n, inspetor de nós, playground de expressões e checklist persistente.
- `workflow-triagem-n8n.json` — Workflow real e importável diretamente no n8n (com *Sticky Notes* em português e CORS liberado para testes em aula).

## Como usar na aula

### 1. Abrir o site (modo rápido ou servidor local)
- **Mais simples:** Abra o arquivo `index.html` diretamente no navegador (o **Simulador didático** funciona 100% offline).
- **Recomendado (para habilitar também o botão "Copiar JSON"):** Suba um servidor estático na pasta do projeto:
  ```bash
  npx serve .
  ```
  ou com Python:
  ```bash
  python -m http.server 8080
  ```

### 2. Conectar ao n8n real (opcional / parte prática)
1. Suba o n8n localmente:
   ```bash
   npx n8n
   ```
   *(ou via Docker: `docker run -it --rm --name n8n -p 5678:5678 -v n8n_data:/home/node/.n8n n8nio/n8n`)*
2. Acesse `http://localhost:5678`.
3. Crie um novo workflow → menu `...` → **Import from File** → escolha `workflow-triagem-n8n.json`.
4. Abra o nó **Webhook - Receber Chamado**, copie a **Test URL** (ex.: `http://localhost:5678/webhook-test/triagem-aula`) e clique em **Listen for test event**.
5. No site, selecione **Webhook real do meu n8n**, cole a URL e envie o formulário!
