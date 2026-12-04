# DeltaChat backend Build 03 — patch de notificações próprias

Este ZIP é um patch com caminhos relativos à raiz real do repositório na VPS (`/var/www/deltachat`, onde está `server.mjs`). Base: Backend Build 02. Não contém `.env`, banco, mídias, ecosystem ou Nginx; preserva os existentes. Não exige npm install, migração de esquema ou Redis. Rotas de login/cadastro/Brevo mantidas. A versão do package.json permanece a da base porque não há mudança de dependência.

## Aplicação
Extraia sobre uma cópia do seu repositório local, faça commit dos arquivos do patch (não do .env/data), envie ao GitHub e rode na VPS:

```sh
cd /var/www/deltachat
git pull --ff-only
npm run check && npm test
pm2 restart deltachat --update-env
pm2 logs deltachat --lines 30 --nostream
curl https://deltachat.deltatv.com.br/health
```

Não reinicie os outros serviços. Mantenha uma única instância do PM2. A rota SSE existente `/api/events` usa a configuração Nginx já instalada com `proxy_buffering off`, `proxy_read_timeout 75s` (query string não muda o location). Não sobrescreva o Nginx/SSL atual. O novo Android precisa deste backend.

## Coturn — STUN/TURN próprio, sem Google STUN
A versão deixa de usar o STUN público do Google como fallback: sem `STUN_URLS` e `TURN_URLS` configurados, WebRTC terá apenas candidatos locais e poderá falhar fora da rede local. Configure o Coturn para ligações entre redes diferentes. A instalação precisa ser feita na VPS; não foi executada aqui. Verifique primeiro se já há Coturn ou serviço usando 3478; preserve configurações existentes e firewall de SSH/Nginx/DeltaTV.

1. Crie no Cloudflare `turn.deltatv.com.br` tipo A apontando para o IPv4 público da VPS, **somente DNS**, sem proxy laranja. Se não quiser outro subdomínio, use o IPv4 público nos URLs e ajuste o realm. Verifique DNS e portas antes de seguir.
2. Em Debian/Ubuntu, `sudo apt install coturn`. Gere um segredo local `openssl rand -hex 32`. Nunca publique o segredo.
3. Se não existir outro serviço TURN configurado, copie/adapte `deploy/turnserver.conf.example` para `/etc/turnserver.conf`; substitua `REPLACE_WITH_RANDOM_SECRET` pelo segredo. Se houver NAT, ajuste `external-ip=IP_PUBLICO/IP_PRIVADO`; se não houver, deixe comentado. Não copie por cima de instalação existente sem revisar. Restrinja leitura do arquivo ao administrador e serviço coturn, de acordo com o usuário/grupo da distribuição. O exemplo limita alocações a 100 e bloqueia redes privadas; avalie regras IPv6, IPs internos e públicos da própria VPS para evitar retransmissão indevida.
4. Autorize TCP/UDP 3478 e UDP 49160–49260 no firewall existente e no firewall do provedor (se UFW ativo: `sudo ufw allow 3478/tcp`, `sudo ufw allow 3478/udp`, `sudo ufw allow 49160:49260/udp`). Não habilite firewall novo sem revisar o SSH. `sudo systemctl enable --now coturn`; `sudo systemctl restart coturn`; `sudo systemctl status coturn --no-pager`; `sudo journalctl -u coturn -n 50 --no-pager`. Confirme que o serviço leu o arquivo correto.
5. No `.env` existente, mantenha Brevo e outras chaves; adicione/substitua apenas estas variáveis:

```dotenv
STUN_URLS=stun:turn.deltatv.com.br:3478
TURN_URLS=turn:turn.deltatv.com.br:3478?transport=udp,turn:turn.deltatv.com.br:3478?transport=tcp
TURN_SECRET=O_MESMO_SEGREDO_DO_COTURN
```

`chmod 600 .env; pm2 restart deltachat --update-env`. O endpoint autenticado `/api/ice` gera credenciais HMAC temporárias (1 hora) do TURN. Não use senha fixa no APK. Não há configuração de TURN sobre TLS/443 neste patch; redes que bloqueiam 3478 podem exigir essa etapa adicional. O fluxo de mídia WebRTC é criptografado pelo próprio protocolo, mas isso não implica E2EE de mensagens do DeltaChat.

## Comportamento e testes
- `/api/events?native=1&after=<seq>` usa a sessão existente; não é rota pública e não envia SDP/ICE à conexão de notificações. Mensagens são armazenadas como antes; para nova conexão, recupera até 100 últimas mensagens não lidas, não bloqueadas, não apagadas e não silenciadas após o cursor. Só avisa mensagem criada, não edição/reação. A UI conserva toda a sincronização anterior.
- Ofertas/ICE de chamadas tocando são retidos em memória até 45 s; entrega ao reabrir a UI. Reinício do Node encerra chamadas em andamento conforme comportamento anterior; nenhum sinal antigo é restaurado. O backend exige um destinatário com SSE ativo para iniciar chamada.
- Heartbeat de 15 s, uma conexão nativa por instalação e a conexão existente da UI; 5 streams por conta (limite existente). Presença significa alcançável (serviço em background também), não necessariamente tela aberta. Não há polling de mensagens. SQLite permanece sem nova tabela. Sem FCM.
- Testes de integração incluem mensagens ao stream nativo, replay após desconexão, silêncio, exclusão de usuários não autorizados, ausência de duplicação em edição, oferta/ICE ao reabrir a UI, fim de aviso, logout e credenciais TURN. `npm run check && npm test` executados na cópia de desenvolvimento. Não houve teste em Android real, VPS real ou coturn instalado.
- VPS pequena: monitore memória, banda e número de alocações TURN; vídeo retransmitido consome banda nos dois sentidos. A instalação não garante disponibilidade em redes móveis/Doze, após force stop/reboot, ou em redes que bloqueiam TURN.
