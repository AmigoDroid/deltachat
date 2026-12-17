# Chat do suporte (DeltaChat + Revenda Pro)

Já vem ligado no código. Não precisa criar chave nem mexer em `.env`.
Os dois têm de estar na mesma VPS, com o DeltaChat na porta 8091.

    cd /var/www/deltachat
    unzip -o /root/deltachat-suporte.zip
    pm2 restart deltachat

    cd /var/www
    unzip -o /root/backend-deltaTV-revenda-pro.zip
    cd backend-deltaTV
    npm run db:migrate
    pm2 restart DeltaTV-Server

Conferir: `node scripts/testar-chat-suporte.mjs` (na pasta do backend) responde `OK`.

A chave fica no código (`config/env.mjs` no DeltaChat e `src/config/env.js` no backend). O DeltaChat só aceita
essa chamada vinda da própria VPS; não publique esses arquivos em repositório aberto.
