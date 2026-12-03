// Just enough of the DOM for DomRenderer under node --test: elements, classes,
// text, and the selectors the renderer queries with.
class FakeClassList {
  constructor(el) { this.el = el; }
  _set() { return new Set(this.el.className.split(' ').filter(Boolean)); }
  add(name) { const s = this._set(); s.add(name); this.el.className = [...s].join(' '); }
  remove(name) { const s = this._set(); s.delete(name); this.el.className = [...s].join(' '); }
  contains(name) { return this._set().has(name); }
}

export class FakeElement {
  constructor(tagName) {
    this.tagName = tagName.toUpperCase();
    this.className = '';
    this.style = {};
    this.dataset = {};
    this._attrs = {};
    this.children = [];
    this.parentElement = null;
    this._text = '';
  }
  get classList() { return new FakeClassList(this); }
  get childNodes() { return this.children; }
  addEventListener() {}
  insertBefore(child, before) {
    const i = before ? this.children.indexOf(before) : -1;
    child.parentElement = this;
    if (i < 0) this.children.push(child); else this.children.splice(i, 0, child);
    return child;
  }
  setAttribute(name, value) { this._attrs[name] = value; }
  getAttribute(name) { return this._attrs[name]; }
  appendChild(child) { child.parentElement = this; this.children.push(child); return child; }
  replaceChildren(...nodes) {
    this.children = [];
    this._text = '';
    nodes.forEach(n => this.appendChild(n));
  }
  remove() {
    if (!this.parentElement) return;
    const i = this.parentElement.children.indexOf(this);
    if (i >= 0) this.parentElement.children.splice(i, 1);
    this.parentElement = null;
  }
  set textContent(v) { this._text = v; this.children = []; }
  get textContent() { return this._text; }
  _matches(selector) {
    const [tag, ...classes] = selector.split('.');
    if (tag && this.tagName !== tag.toUpperCase()) return false;
    return classes.every(c => this.classList.contains(c));
  }
  querySelector(selector) {
    for (const child of this.children) {
      if (child._matches(selector)) return child;
      const found = child.querySelector(selector);
      if (found) return found;
    }
    return null;
  }
  querySelectorAll(selector) {
    const out = [];
    for (const child of this.children) {
      if (child._matches(selector)) out.push(child);
      out.push(...child.querySelectorAll(selector));
    }
    return out;
  }
}

export function installFakeDom() {
  const head = new FakeElement('head');
  global.document = {
    createElement: (tag) => new FakeElement(tag),
    createTextNode: (text) => Object.assign(new FakeElement('#text'), { _text: text }),
    head,
  };
  global.requestAnimationFrame = (fn) => fn();
}

export function teardownFakeDom() {
  delete global.document;
  delete global.requestAnimationFrame;
}
