import { randomBytes } from 'node:crypto';
import { rate } from '../middlewares/rate-limit.mjs';
import { chatUsers, blocked } from '../models/chat.model.mjs';
import { publicUser, verifiedUser } from '../models/user.model.mjs';
import { addMember } from '../models/membership.model.mjs';
import { transaction, groupMember, inviteInfo, makeInvite, revokeInvite, lookupInvite, requestJoin, joinRequests, hasRequest, clearRequest, contacts, saveContact, removeContact, createReport } from '../models/product.model.mjs';
import { body, json } from '../utils/http.mjs';
import { clean, fail, hash, now, uid } from '../utils/common.mjs';
import { member } from '../models/membership.model.mjs';
import { getMessage, messageRow } from '../models/message.model.mjs';
import { hideMessage, pinMessage, setDisappearing, vote, searchMessages, listSessions, revokeSession } from '../models/product.model.mjs';
import { broadcastChat } from '../realtime/events.mjs';
import { clients, push } from '../realtime/clients.mjs';
import { cookie } from '../services/session.service.mjs';
export async function productController({req,res,url,path,method,id}) {
    const invite=/^\/api\/chats\/([a-f0-9-]+)\/(invite|join-requests)$/.exec(path);
    if(invite) {
        const [,cid,action]=invite,b=method==='POST'?await body(req):null,c=member(cid,id);
        if(c.kind!=='group'||c.role!=='admin')fail(403,'Somente administradores');
        if(action==='invite'&&method==='GET')return json(res,200,inviteInfo(cid)||null);
        if(action==='invite'&&method==='POST') {
            const token=randomBytes(24).toString('hex');
            makeInvite(cid,hash(token),b.approval===false?0:1,now()+7*86400000);
            return json(res,201,{code:token,expiry:now()+7*86400000});
        }
        if(action==='invite'&&method==='DELETE'){transaction(()=>revokeInvite(cid));return json(res,200,{ok:true});}
        if(action==='join-requests'&&method==='GET')return json(res,200,joinRequests(cid));
        if(action==='join-requests'&&method==='POST') {
            if(typeof b.user_id!=='string'||!hasRequest(cid,b.user_id)||typeof b.approve!=='boolean')fail(404,'Solicitação não encontrada');
            if(b.approve&&(chatUsers(cid).length>=50||!verifiedUser(b.user_id)||blocked(id,b.user_id)||blocked(c.owner,b.user_id)))fail(400,'Participante indisponível');
            transaction(()=>{if(b.approve)addMember(cid,b.user_id);clearRequest(cid,b.user_id);});
            if(b.approve)broadcastChat(cid,'refresh');
            return json(res,200,{ok:true});
        }
    }
    if(path==='/api/group-join'&&method==='POST') {
        rate('group-join:'+id,20,3600000);
        const b=await body(req);if(typeof b.code!=='string'||!(/^[a-f0-9]{48}$/).test(b.code))fail(400,'Código inválido');
        const invite=lookupInvite(hash(b.code));if(!invite||blocked(invite.owner,id))fail(404,'Convite indisponível');
        const cid=invite.chat_id;
        if(groupMember(cid,id))return json(res,200,{id:cid,pending:false});
        if(chatUsers(cid).length>=50)fail(400,'Grupo lotado');
        if(invite.approval){requestJoin(cid,id);broadcastChat(cid,'refresh');return json(res,202,{pending:true});}
        addMember(cid,id);broadcastChat(cid,'refresh');return json(res,200,{id:cid,pending:false});
    }
    if(path==='/api/contacts'&&method==='GET')return json(res,200,contacts(id).filter(u=>!blocked(id,u.id)).map(u=>({...publicUser(u),favorite:!!u.favorite})));
    if(path==='/api/contacts'&&method==='POST') {
        const b=await body(req);if(typeof b.target!=='string'||b.target===id||!verifiedUser(b.target))fail(400,'Contato inválido');
        if(b.enabled===false)removeContact(id,b.target);else {if(blocked(id,b.target))fail(403,'Contato indisponível');saveContact(id,b.target,b.favorite===true);}
        return json(res,200,{ok:true});
    }
    if(path==='/api/reports'&&method==='POST') {
        rate('report:'+id,10,3600000);const b=await body(req),reason=clean(b.reason,500);
        const m=b.message_id&&typeof b.message_id==='string'?getMessage(b.message_id,id):null;
        const target=m?m.sender:b.target;
        if(!reason||typeof target!=='string'||target===id||!verifiedUser(target))fail(400,'Denúncia inválida');
        createReport(uid(),id,target,m?.id||null,reason);return json(res,201,{ok:true});
    }
    if (method==='GET'  && path==='/api/search/messages') {
        rate('message-search:'+id,60,60000);
        const q=clean(url.searchParams.get('q'),100), chat=url.searchParams.get('chat');
        if(chat) member(chat,id);
        return json(res,200,q.length<2 ? [] : searchMessages(id,q,chat).map(m=>messageRow(m,id)));
    }
    const message=/^\/api\/messages\/([a-f0-9-]+)\/(hide|vote)$/.exec(path);
    if(message && method==='POST') {
        const [,mid,action]=message, b=await body(req), m=getMessage(mid,id);
        if(action==='hide') { hideMessage(id,mid); push(id,'refresh',{chat_id:m.chat_id}); }
        else {
            if(m.deleted || m.kind!=='poll' || (b.option!==null && !Number.isInteger(b.option)) || !vote(mid,id,b.option)) fail(400,'Voto inválido');
            broadcastChat(m.chat_id,'message',{message_id:mid});
        }
        return json(res,200,{ok:true});
    }
    const chat=/^\/api\/chats\/([a-f0-9-]+)\/(pin-message|disappearing)$/.exec(path);
    if(chat && method==='PATCH') {
        const [,cid,action]=chat,b=await body(req),c=member(cid,id);
        if(c.kind==='group' && c.role!=='admin') fail(403,'Somente administradores');
        if(action==='pin-message') {
            if(b.message_id!==null) {
                if(typeof b.message_id!=='string') fail(400,'Mensagem inválida');
                const m=getMessage(b.message_id,id);
                if(m.chat_id!==cid || m.deleted) fail(400,'Mensagem inválida');
            }
            pinMessage(cid,b.message_id);
        } else {
            if(![0,86400,604800,7776000].includes(b.seconds)) fail(400,'Duração inválida');
            setDisappearing(cid,b.seconds);
        }
        broadcastChat(cid,'refresh');
        return json(res,200,{ok:true});
    }
    if(path==='/api/sessions' && method==='GET') {
        const current=hash(cookie(req));
        return json(res,200,listSessions(id).map(s=>({...s,current:s.id===current})));
    }
    const session=/^\/api\/sessions\/([a-f0-9]{64})$/.exec(path);
    if(session && method==='DELETE') {
        if(session[1]===hash(cookie(req))) fail(400,'Use sair para encerrar esta sessão');
        if(!revokeSession(id,session[1])) fail(404,'Sessão não encontrada');
        for(const stream of clients.get(id)||[]) if(stream.dcSession===session[1]) stream.end();
        return json(res,200,{ok:true});
    }
    return false;
}
