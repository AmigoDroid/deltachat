// Pilha de páginas: mantém DOM e handlers quando se volta a uma tela.
export function createRouter() {
    const pages = [];
    return {
        push(page) { pages.push(page); },
        pop() { return pages.pop(); },
        peek() { return pages[pages.length - 1]; },
        clear() { pages.length = 0; },
        get depth() { return pages.length; }
    };
}
