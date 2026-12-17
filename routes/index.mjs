import { authController } from '../controllers/auth.controller.mjs';
import { sessionController } from '../controllers/session.controller.mjs';
import { userController } from '../controllers/user.controller.mjs';
import { chatController } from '../controllers/chat.controller.mjs';
import { messageController } from '../controllers/message.controller.mjs';
import { mediaController } from '../controllers/media.controller.mjs';
import { statusController } from '../controllers/status.controller.mjs';
import { callController } from '../controllers/call.controller.mjs';
import { supportController } from '../controllers/support.controller.mjs';
import { supportGuard } from '../middlewares/support-guard.mjs';
import { authenticate } from '../middlewares/auth.mjs';
import { fail } from '../utils/common.mjs';
import { productController } from '../controllers/product.controller.mjs';
const authenticated = [productController, sessionController, userController, chatController, messageController, mediaController, statusController, callController];
export async function route(ctx) {
    if (await supportController(ctx) !== false)
        return;
    if (await authController(ctx) !== false)
        return;
    const u = authenticate(ctx.req);
    supportGuard(u, ctx.method, ctx.path);
    const privateContext = { ...ctx, u, id: u.id };
    for (const controller of authenticated)
        if (await controller(privateContext) !== false)
            return;
    fail(404, 'Rota não encontrada');
}
