export function createSnackbar(element) {
    let timer;
    return text => {
        element.textContent = text;
        element.hidden = false;
        clearTimeout(timer);
        timer = setTimeout(() => { element.hidden = true; }, 3300);
    };
}
