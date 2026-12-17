# DeltaChat: suporte do Revenda Pro

Este pacote traz só os arquivos alterados ou novos. Não toca em `.env`, `data/` nem no nginx.

## 1. DeltaChat (/var/www/deltachat)

    cd /var/www/deltachat
    tar czf /root/deltachat-antes-suporte.tgz --exclude=data .
    unzip -o /caminho/deltachat-suporte.zip -d /var/www/deltachat
    openssl rand -hex 32        # copie o resultado

Acrescente no `.env` do DeltaChat:

    SUPPORT_SECRET=resultado_copiado

Depois:

    npm run check && pm2 restart deltachat --update-env

Não há migração de banco.

## 2. Backend do DeltaTV

Acrescente no `.env`:

    DELTACHAT_URL=https://deltachat.deltatv.com.br
    DELTACHAT_SECRET=o_mesmo_resultado

Instale o backend novo, rode `npm run db:migrate` e reinicie com `--update-env`.
Depois publique o painel Revenda Pro e o painel de admin novos.

## 3. Conferir

Na pasta do backend:

    node scripts/testar-chat-suporte.mjs

Tem de responder `OK`. Se falhar, ele diz o motivo. No log do DeltaChat (`pm2 logs deltachat --lines 20 --nostream`) deve aparecer `Suporte Revenda Pro: ligado`.
Se aparecer `desligado` mesmo com a chave no `.env`, o seu PM2 não lê esse arquivo: coloque `SUPPORT_SECRET` no mesmo lugar onde está `BREVO_API_KEY` (ecosystem) e reinicie com `--update-env`.

## Como funciona

- Cada chamado vira um grupo "Chamado #N". Revenda e atendente entram por um link de uso único (vale 60 segundos).
- As contas criadas para o suporte não têm senha, não procuram pessoas, não criam conversas e enviam arquivos de até 20 MB.
- Chamado resolvido: a revenda lê a conversa, mas não escreve mais.
- Ao abrir o chat, o navegador passa para a conta do suporte. Se você usa o seu DeltaChat pessoal, atenda em outro navegador ou numa janela anônima.
- Sem `SUPPORT_SECRET`/`DELTACHAT_SECRET`, os chamados funcionam, só sem o botão de conversa.
