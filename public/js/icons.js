// Ícones escolhidos explicitamente pelo nome; nenhum reconhecimento de glifos.
export function icon(name) {
    if (!/^[a-z][a-z0-9-]*$/.test(name)) return '';
    return `<svg class="dc-icon" aria-hidden="true" viewBox="0 0 24 24"><use href="#dc-${name}"></use></svg>`;
}
