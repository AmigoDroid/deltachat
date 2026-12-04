// SQL compartilhado: m = mensagem, p = participação do usuário.
// A mesma regra protege histórico, busca, mídia, favoritos e notificações.
export const visibleMessage = (m = 'm', p = 'p') => `
    ${m}.seq > ${p}.joined_seq
    AND (${m}.expires_at IS NULL OR ${m}.expires_at > CAST(unixepoch('subsec')*1000 AS INTEGER))
    AND NOT EXISTS (SELECT 1 FROM hidden_messages h WHERE h.message_id=${m}.id AND h.user_id=${p}.user_id)
    AND (NOT EXISTS (SELECT 1 FROM chats vc WHERE vc.id=${m}.chat_id AND vc.kind='group')
      OR NOT EXISTS (SELECT 1 FROM blocks vb WHERE (vb.owner=${p}.user_id AND vb.target=${m}.sender) OR (vb.owner=${m}.sender AND vb.target=${p}.user_id)))`;
