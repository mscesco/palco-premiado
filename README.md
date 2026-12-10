# Palco Premiado · UniFECAF Day 2026

Sorteador do UniFECAF Day. Duas telas que andam juntas no mesmo computador:

- **Controle** (`index.html`): você cadastra bases e prêmios e conduz o sorteio.
- **Telão** (`telao.html`): vai no projetor, com a identidade do evento, a rolagem de nomes e o ganhador.

Os nomes vêm **direto do Sympla** na hora (via Apps Script) ou de uma **lista colada**. Prêmios, bases e o histórico de ganhadores ficam numa **planilha do Google**. Nada disso exige mexer em código.

---

## 1. Publicar o site (GitHub Pages) · ~5 min

1. Crie um repositório no GitHub (ex.: `palco-premiado`). Para o Pages gratuito, ele precisa ser **público**. Não há nenhum segredo nos arquivos: o token do Sympla fica só no Apps Script.
2. Envie todos os arquivos desta pasta (**Add file › Upload files**), exceto a pasta `.claude`.
3. Vá em **Settings › Pages**, em *Source* escolha **Deploy from a branch**, depois a branch `main`, pasta `/ (root)`, e clique em **Save**.
4. Em 1 ou 2 minutos o site fica no ar em `https://SEU-USUARIO.github.io/palco-premiado/`.

> O site funciona sozinho em "modo local" (dados só no navegador). Para usar o Sympla e salvar na planilha, siga o passo 2.

## 2. Planilha + Apps Script · ~10 min

1. Crie uma **planilha nova** no Google Sheets (ex.: *Palco Premiado · UniFECAF Day*).
2. **Extensões › Apps Script**. Apague o que estiver lá e cole todo o conteúdo de [`apps-script/Code.gs`](apps-script/Code.gs). Salve.
3. No topo, selecione a função **`setup`** e clique em **Executar**. Autorize com a sua conta (em "app não verificado", vá em *Avançado › Acessar*).
   Isso cria as abas `Bases`, `Listas`, `Premios` e `Sorteios`.
4. Volte para a planilha e **recarregue a página**. Aparece o menu **Palco Premiado**:
   - **Configurar token do Sympla**: cole o token (Sympla › Minha Conta › Integrações; é o mesmo que a automação do n8n usa).
   - **Testar conexão com o Sympla**: deve listar os eventos, entre eles o **3595133**.
   - **Ver chave de acesso do site**: copie a chave.
5. No Apps Script, clique em **Implantar › Nova implantação**, tipo **App da Web**:
   - *Executar como*: **Eu**
   - *Quem pode acessar*: **Qualquer pessoa**
   - Clique em **Implantar** e copie a **URL do app da Web** (termina em `/exec`).

> Se alterar o código do Apps Script depois, use **Implantar › Gerenciar implantações › Editar › Nova versão**. A URL continua a mesma.

## 3. Configurar o site

1. Abra o site e vá em **Configurações**. Cole a **URL** e a **chave** e clique em **Salvar e testar**.
2. Em **Bases**, clique em **Nova base**, escolha **Sympla** e informe o evento `3595133` (ou use **Listar eventos**). Depois:
   - **Carregar participantes** mostra quantos estão aprovados e quantos fizeram check-in.
   - Marque **tipos de ingresso** só se quiser restringir (ex.: só Colaboradores). Nenhum marcado significa todos.
   - **Só quem fez check-in** fica desmarcado (recomendado): sorteia entre todos os inscritos aprovados.
3. Em **Prêmios**, use **Carregar os 13 prêmios do roteiro** e ajuste nomes e ordem. A ordem da lista é a ordem do sorteio.
4. Em **Configurações**, clique em **Baixar backup**.

Outras bases (lista de alunos, sorteio de estande etc.) usam **Lista própria**: copie as colunas *Nome* e *Polo* da planilha e cole. Também aceita CSV ou um nome por linha.

## 4. No dia

**Montagem:** notebook ligado no projetor em **tela estendida**.

1. Abra o **Controle** no notebook e clique em **Abrir telão**.
2. Arraste a janela do telão para o projetor e aperte **F** (tela cheia).
3. Confira no controle o selo **Planilha conectada** e o número de concorrentes da base.

**Durante o sorteio** (atalhos valem no controle e no telão):

| Tecla | Ação |
|---|---|
| **Espaço** | Sortear o prêmio da vez |
| **A** | Ganhador ausente: registra e sorteia de novo o mesmo prêmio |
| **Esc** | Limpar a tela (mostra o próximo prêmio ou, no fim, todos os ganhadores) |
| **Z** | Desfazer o último sorteio (só no controle; pede confirmação) |
| **F** | Tela cheia (no telão) · **H** mostra a ajuda |

Para sortear um prêmio fora da ordem, clique nele na **Fila de prêmios**.

**Regras:**
- Quem ganha fica **fora dos próximos sorteios da mesma base**.
- Ausentes também ficam fora (pode mudar em *Configurações › Ausentes voltam para a base*).
- Erro de status? Corrija na aba **Histórico**. *Cancelado* devolve o prêmio à fila.
- **Liberar todos** (aba Bases) apaga o histórico daquela base e todos voltam a concorrer.

### Telão em outro computador (telão remoto)

Use quando o projetor está ligado em outro computador. O Controle publica o palco no Apps Script e o telão consulta a cada segundo.

1. No computador do telão, abra `telao.html?remoto` (ex.: `https://mscesco.github.io/palco-premiado/telao.html?remoto`). Na primeira vez ele pede a **URL** do App da Web e a **chave** (as mesmas das Configurações do Controle) e guarda neste navegador.
2. Aperte **F** para tela cheia.
3. Conduza tudo pelo Controle no seu computador. No telão remoto, Espaço, A e Esc não fazem nada.

- **Deixe só um Controle aberto** com a planilha conectada: cada Controle publica o próprio palco, e dois brigariam pelo telão.

- A roleta começa no telão de 1 a 3 segundos depois do Espaço, e o ganhador aparece no Controle um pouco antes do que no telão.
- Precisa de internet nos dois computadores. Sem conexão, o telão continua na última tela e mostra um pontinho vermelho no canto inferior direito.
- Plano B: um computador só, com o telão na tela estendida, funciona sem internet.

> Depois de atualizar o `Code.gs`, publique em **Implantar › Gerenciar implantações › Editar › Nova versão** (a URL continua a mesma).

## 5. Planos B

| Problema | O que acontece / o que fazer |
|---|---|
| Internet caiu | O sorteio continua com a última lista carregada. Os resultados ficam guardados e sobem para a planilha quando a conexão voltar (o selo mostra "N pendentes"). |
| Sympla fora do ar | Crie uma base **Lista própria** e cole os nomes da planilha *[UniFECAF Day] Participantes Sympla* (colunas nome e polo). |
| Navegador fechou | Reabra o site: tudo fica salvo no navegador e na planilha. |
| Trocar de computador | Restaure o backup (Configurações) ou conecte a planilha: bases, prêmios e histórico voltam. |

> O telão e o controle precisam estar **no mesmo computador e no mesmo navegador**. Eles conversam pelo armazenamento local, sem internet.

## Servidor próprio (VPS Hostinger)

O site também roda em **https://palco.srv1186064.hstgr.cloud**, num container nginx atrás do Traefik (arquivos em [`deploy/`](deploy/)). Não usa banco: os dados continuam na planilha.

**Primeira vez** (na VPS, como root):
```bash
git clone https://github.com/mscesco/palco-premiado.git /root/palco-premiado
cd /root/palco-premiado
docker compose -f deploy/docker-compose.prod.yml config --quiet && echo "compose OK"
docker compose -f deploy/docker-compose.prod.yml up -d --build
docker ps --filter name=palco-premiado --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'   # healthy, sem 0.0.0.0
curl -sI https://palco.srv1186064.hstgr.cloud | head -1                                      # 200
curl -sI http://palco.srv1186064.hstgr.cloud | head -3                                       # redireciona para https
```

**Atualizar** depois de cada push:
```bash
cd /root/palco-premiado && git pull && docker compose -f deploy/docker-compose.prod.yml up -d --build
```

> Cada endereço tem o próprio armazenamento no navegador. No endereço novo, cole de novo a **URL** e a **chave** em Configurações: bases, prêmios e histórico voltam da planilha.

## Como funciona por dentro

- **Sorteio:** `crypto.getRandomValues` (aleatoriedade criptográfica, sem viés). Cada resultado é registrado com horário na aba `Sorteios`.
- **Privacidade:** do Sympla chegam ao navegador só o nome, o polo, o tipo de ingresso e o check-in. E-mail e telefone não saem do Apps Script. O token nunca chega ao site, e toda chamada exige a chave de acesso.
- **Teste:** `node tests/store.test.js` confere as regras do sorteio e da sincronização (rode depois de mexer no `store.js`).
- **Arquivos:** `js/store.js` (estado, regras e sincronização), `js/controle.js`, `js/telao.js`, `apps-script/Code.gs` (ponte com Sympla e planilha), `assets/` (logos e grafismo do KV).
