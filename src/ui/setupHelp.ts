import './setupHelp.css';

/** Native modal keeps the choices behind the guide inert. Caller owns removal. */
export function setupHelp(
  tips: readonly (readonly [string, string])[],
  read?: (tip: string) => void,
  titleText = 'Game setup',
  focusAction = false
): HTMLDialogElement {
  const dialog = document.createElement('dialog');
  dialog.className = 'setup-guide';
  dialog.setAttribute('aria-labelledby', 'setup-guide-title');
  const title = document.createElement('h2');
  title.id = 'setup-guide-title';
  title.textContent = titleText;
  const list = document.createElement('div');
  list.className = 'setup-guide-list';
  if (!focusAction) list.tabIndex = 0;
  else list.classList.add('setup-guide-focus');
  // During play show one action. Other topics are short, tappable names
  // that replace the current instruction and read it aloud.
  const topics = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = 'More tips';
  const choices = document.createElement('div');
  choices.className = 'setup-guide-choices';
  topics.append(summary, choices);
  // Stack the tips in one grid cell. The tallest tip sets the height,
  // so switching to a longer explanation cannot move the buttons.
  const cards = document.createElement('div');
  cards.className = 'setup-guide-cards';
  cards.setAttribute('aria-live', 'polite');
  if (focusAction) list.append(cards);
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
    if (focusAction) {
      const first = !cards.childElementCount;
      if (!first) card.style.visibility = 'hidden';
      cards.append(card);
      const topic = document.createElement('button');
      topic.textContent = label;
      topic.setAttribute('aria-pressed', String(first));
      topic.addEventListener('click', () => {
        for (const other of cards.querySelectorAll<HTMLElement>('.setup-guide-tip')) {
          other.style.visibility = other === card ? 'visible' : 'hidden';
        }
        for (const button of choices.querySelectorAll('button')) {
          button.setAttribute('aria-pressed', String(button === topic));
        }
        cards.scrollTop = 0;
        read?.(label + '. ' + tip);
      });
      choices.append(topic);
    } else list.append(card);
  }
  if (focusAction && tips.length > 1) list.append(topics);
  const done = document.createElement('button');
  done.className = 'interactive setup-guide-close';
  done.textContent = 'Got it!';
  done.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { list.scrollTop = 0; });
  dialog.append(title, list, done);
  return dialog;
}
