import './setupHelp.css';

/** Native modal keeps the choices behind the guide inert. Caller owns removal. */
export function setupHelp(tips: readonly (readonly [string, string])[], read?: (tip: string) => void, titleText = 'Game setup'): HTMLDialogElement {
  const dialog = document.createElement('dialog');
  dialog.className = 'setup-guide';
  dialog.setAttribute('aria-labelledby', 'setup-guide-title');
  const title = document.createElement('h2');
  title.id = 'setup-guide-title';
  title.textContent = titleText;
  const list = document.createElement('div');
  list.className = 'setup-guide-list';
  list.tabIndex = 0;
  for (const [label, tip] of tips) {
    const card = document.createElement(read ? 'button' : 'div');
    card.className = 'setup-guide-tip';
    const name = document.createElement('strong');
    name.textContent = label;
    card.append(name, tip);
    if (read) {
      card.addEventListener('click', () => read(label + '. ' + tip));
      name.append('  🔊');
    }
    list.append(card);
  }
  const done = document.createElement('button');
  done.className = 'interactive setup-guide-close';
  done.textContent = 'Got it!';
  done.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { list.scrollTop = 0; });
  dialog.append(title, list, done);
  return dialog;
}
