import { deleteUserSessions } from '../models/session.model.mjs';
import { accountConflict, insertUser, findByLogin, currentPassword, markVerified, updatePassword, publicUser } from '../models/user.model.mjs';
import { body, json } from '../utils/http.mjs';
import { clean, fail, now, uid, emailOK, passOK } from '../utils/common.mjs';
import { clients } from '../realtime/clients.mjs';
import { rate } from '../middlewares/rate-limit.mjs';
import { setSession } from '../services/session.service.mjs';
import { password, checkPassword } from '../services/password.service.mjs';
import { sendCode, verifyCode } from '../services/email.service.mjs';
export async function authController({ req, res, url, path, method, ip, u, id }) {
    if (method === 'POST' && path === '/api/register') {
        rate('register:' + ip, 8, 3600000);
        const b = await body(req), username = clean(b.username, 40).toLowerCase(), email = clean(b.email, 254).toLowerCase(), name = clean(b.name, 60) || username;
        if (!/^[a-z0-9_.]{3,30}$/.test(username) || username.startsWith('sup_') || !emailOK(email) || !passOK(b.password))
            fail(400, 'Usuário de 3–30 caracteres, e-mail válido e senha de 8–128 caracteres');
        if (accountConflict(username, email))
            fail(409, 'Usuário ou e-mail já cadastrado');
        const u = { id: uid(), username, email };
        const pw = await password(b.password);
        try {
            insertUser(u.id, username, email, pw, name, now());
        }
        catch {
            fail(409, 'Usuário ou e-mail já cadastrado');
        }
        await sendCode(u, 'verify');
        return json(res, 201, { ok: true });
    }
    if (method === 'POST' && ['/api/verify', '/api/resend', '/api/reset/request', '/api/reset/confirm', '/api/login'].includes(path)) {
        rate('auth:' + ip, 35, 60000);
        const b = await body(req), login = clean(b.login, 254).toLowerCase(), u = findByLogin(login, login);
        if (path === '/api/resend' || path === '/api/reset/request') {
            if (u && ((path.endsWith('resend') && !u.verified) || (path.includes('reset') && u.verified)))
                await sendCode(u, path.endsWith('resend') ? 'verify' : 'reset');
            return json(res, 200, { ok: true });
        }
        if (!u)
            fail(400, 'Credenciais ou código inválidos');
        if (path === '/api/login') {
            if (!await checkPassword(b.password, u.password))
                fail(401, 'Usuário ou senha incorretos');
            if (currentPassword(u.id)?.password !== u.password)
                fail(401, 'Usuário ou senha incorretos');
            if (!u.verified)
                fail(403, 'Confirme seu e-mail antes de entrar');
            setSession(res, u);
            return json(res, 200, { user: publicUser(u) });
        }
        if (path === '/api/verify') {
            if (u.verified)
                fail(400, 'E-mail já confirmado');
            verifyCode(u, 'verify', b.code);
            markVerified(u.id);
            setSession(res, u);
            return json(res, 200, { user: publicUser(u) });
        }
        if (!u.verified || !passOK(b.password))
            fail(400, 'Senha inválida');
        const newPassword = await password(b.password);
        verifyCode(u, 'reset', b.code);
        updatePassword(newPassword, u.id);
        deleteUserSessions(u.id);
        for (const stream of clients.get(u.id) || [])
            stream.end();
        return json(res, 200, { ok: true });
    }
    return false;
}
