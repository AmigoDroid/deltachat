import { H, PORT } from './config/env.mjs';
import { createApp } from './app.mjs';
import { startMaintenance } from './workers/maintenance.mjs';
const server = createApp();
startMaintenance();
server.listen(PORT, H, () => console.log(`DeltaChat ${H}:${PORT}`));
