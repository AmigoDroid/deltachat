import { H, PORT, supportSecret } from './config/env.mjs';
import { createApp } from './app.mjs';
import { startMaintenance } from './workers/maintenance.mjs';
const server = createApp();
startMaintenance();
server.listen(PORT, H, () => {
    console.log(`DeltaChat ${H}:${PORT}`);
    console.log(supportSecret ? 'Suporte Revenda Pro: ligado' : 'Suporte Revenda Pro: desligado (SUPPORT_SECRET ausente ou com menos de 32 caracteres)');
});
