const actions = ['click', 'input', 'change'];
const interactive = 'button,a[href],input,select,textarea,[contenteditable]:not([contenteditable="false"]),[role="button"],[role="tab"],[role="menuitem"]';
const controls = interactive + ',[data-guide-id],[data-testid]';
const privateNodes = 'input[type=password i],input[type=hidden i],input[type=file i],[autocomplete*="password" i],[autocomplete="one-time-code" i],[data-guide-ignore],[data-aigent]';
const editable = 'input,select,textarea,[contenteditable]:not([contenteditable="false"])';
const clean = text => (text || '').replace(/\s+/g, ' ').trim();
const matching = (selector) => Array.from(document.querySelectorAll(selector));
const own = e => e.composedPath().some(node => node.hasAttribute?.('data-aigent'));

// Read only control names. Never inspect value, clipboard, keystrokes, query strings or HTML.
function labelOf(node, explicitOnly = false) {
  const staticText = el => {
    // A label linked by "for" may be outside the control's subtree.
    if (!el || el.matches(editable) || el.closest(privateNodes)) return '';
    return [...el.childNodes].map(child => child.nodeType === 3 ? child.nodeValue :
      child.nodeType === 1 && !child.matches(editable + ',[aria-hidden=true],script,style,svg,[data-guide-ignore]')
        ? staticText(child) : '').join(' ');
  };
  const name = clean(node.getAttribute('data-guide-label') || (!explicitOnly && (node.getAttribute('aria-label') ||
    staticText(node.labels?.[0]) || node.getAttribute('placeholder') ||
    node.getAttribute('title') || staticText(node))));
  return /https?:|[?&]\S+=|\S+@\S+|\d{7}|[A-Za-z0-9_-]{32,}/i.test(name) ? '' : name.slice(0, 72);
}

function actionOf(el) {
  if (el.matches('select,input:is([type=checkbox i],[type=radio i],[type=color i],[type=range i],[type=date i],[type=time i])')) return 'change';
  return el.matches('textarea,input:not([type=button i],[type=submit i],[type=reset i],[type=image i])') ||
    el.isContentEditable ? 'input' : 'click';
}

// Only bare tags recorded without a stronger locator may use an exact
// control name to disambiguate. Duplicate IDs or custom CSS must still stop.
function candidates(step) {
  const nodes = matching(step.selector);
  if (step.tag === step.selector && step.signature) {
    return nodes.filter(node => !node.closest(privateNodes) && labelOf(node) === step.signature);
  }
  return nodes;
}

function correct(node, step) {
  return !node.closest(privateNodes) && (!step.tag || (step.tag === node.localName && step.action === actionOf(node))) &&
    (!step.signature || labelOf(node) === step.signature);
}

export { actions, controls, interactive, privateNodes, matching, own, labelOf, actionOf, candidates, correct };
