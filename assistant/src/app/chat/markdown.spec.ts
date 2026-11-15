import { renderMarkdown } from './markdown';

const container = (html: string) => {
  const div = document.createElement('div');
  div.innerHTML = html;
  return div;
};

describe('renderMarkdown', () => {
  it('renders ordinary formatting', () => {
    const html = renderMarkdown('**bold**, *em*, `code`\n\n- one\n- two');
    const el = container(html);
    expect(el.querySelector('strong')?.textContent).toBe('bold');
    expect(el.querySelector('em')?.textContent).toBe('em');
    expect(el.querySelector('code')?.textContent).toBe('code');
    expect(el.querySelectorAll('li').length).toBe(2);
  });

  it('shows raw HTML from the model as text, never as elements', () => {
    const el = container(renderMarkdown('Hi <script>alert(1)</script> <b onclick="x()">there</b>'));
    expect(el.querySelector('script, b')).toBeNull();
    expect(el.textContent).toContain('<script>alert(1)</script>');
  });

  it('drops images, including ones with handlers', () => {
    const el = container(renderMarkdown('![x](https://example.com/a.png)\n\n<img src=x onerror="alert(1)">'));
    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('[onerror]')).toBeNull();
  });

  it('keeps http(s) links, opening safely, and strips every other scheme', () => {
    const el = container(
      renderMarkdown('[ok](https://fountain.io) [js](javascript:alert(1)) [data](data:text/html,x) [rel](/admin)'),
    );
    const links = [...el.querySelectorAll('a')];
    expect(links.map(a => a.getAttribute('href'))).toEqual(['https://fountain.io', null, null, null]);
    expect(links[0].getAttribute('rel')).toBe('noopener noreferrer');
    expect(links[0].getAttribute('target')).toBe('_blank');
  });

  it('makes code blocks focusable, since they scroll sideways', () => {
    const el = container(renderMarkdown('```\nINT. BAR\n```'));
    expect(el.querySelector('pre')?.getAttribute('tabindex')).toBe('0');
  });

  it('removes h1 and h2, which belong to the page outline, and keeps their text', () => {
    const el = container(renderMarkdown('# Big\n\n### Small'));
    expect(el.querySelector('h1')).toBeNull();
    expect(el.textContent).toContain('Big');
    expect(el.querySelector('h3')?.textContent).toBe('Small');
  });
});
