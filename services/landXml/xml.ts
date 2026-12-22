/**
 * Small namespace-aware XML tokenizer/parser used by the LandXML module.
 *
 * It handles declarations, comments, CDATA, doctypes, entities, attributes
 * (single or double quoted) and self-closing tags. Element and attribute names
 * are exposed by local name (prefix stripped) so `lxml:LandXML` and
 * `LandXML` (default namespace) are treated the same.
 */

export class LandXmlParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LandXmlParseError';
  }
}

export interface XmlElement {
  /** Local name (namespace prefix stripped). */
  name: string;
  rawName: string;
  attrs: Record<string, string>;
  children: XmlElement[];
  text: string;
}

export function decodeXmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (match, entity: string) => {
    switch (entity) {
      case 'amp':
        return '&';
      case 'lt':
        return '<';
      case 'gt':
        return '>';
      case 'quot':
        return '"';
      case 'apos':
        return "'";
      default:
        if (entity.startsWith('#x') || entity.startsWith('#X')) {
          const code = parseInt(entity.slice(2), 16);
          return Number.isFinite(code) ? String.fromCodePoint(code) : match;
        }
        if (entity.startsWith('#')) {
          const code = parseInt(entity.slice(1), 10);
          return Number.isFinite(code) ? String.fromCodePoint(code) : match;
        }
        return match;
    }
  });
}

function localName(raw: string): string {
  const idx = raw.indexOf(':');
  return idx >= 0 ? raw.slice(idx + 1) : raw;
}

function parseAttributes(source: string, context: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source)) !== null) {
    const rawKey = m[1];
    const value = decodeXmlEntities(m[2] !== undefined ? m[2] : m[3] ?? '');
    attrs[rawKey] = value;
    const local = localName(rawKey);
    if (!(local in attrs)) attrs[local] = value;
  }
  if (/^\s*[^<\s]/.test(source.replace(re, ''))) {
    throw new LandXmlParseError(`Malformed attributes in ${context}`);
  }
  return attrs;
}

export function parseXmlDocument(xml: string): { root: XmlElement; comments: string[] } {
  if (typeof xml !== 'string' || xml.trim().length === 0) {
    throw new LandXmlParseError('Empty XML document.');
  }
  const source = xml.charCodeAt(0) === 0xfeff ? xml.slice(1) : xml;
  const len = source.length;
  let pos = 0;
  const comments: string[] = [];
  const stack: XmlElement[] = [];
  let root: XmlElement | null = null;

  const appendText = (raw: string) => {
    if (stack.length === 0) return;
    if (raw.length === 0) return;
    stack[stack.length - 1].text += decodeXmlEntities(raw);
  };

  while (pos < len) {
    const lt = source.indexOf('<', pos);
    if (lt < 0) {
      appendText(source.slice(pos));
      break;
    }
    if (lt > pos) appendText(source.slice(pos, lt));

    if (source.startsWith('<!--', lt)) {
      const end = source.indexOf('-->', lt + 4);
      if (end < 0) throw new LandXmlParseError('Unterminated XML comment.');
      comments.push(source.slice(lt + 4, end));
      pos = end + 3;
      continue;
    }
    if (source.startsWith('<![CDATA[', lt)) {
      const end = source.indexOf(']]>', lt + 9);
      if (end < 0) throw new LandXmlParseError('Unterminated CDATA section.');
      if (stack.length > 0) stack[stack.length - 1].text += source.slice(lt + 9, end);
      pos = end + 3;
      continue;
    }
    if (source.startsWith('<?', lt)) {
      const end = source.indexOf('?>', lt + 2);
      if (end < 0) throw new LandXmlParseError('Unterminated processing instruction.');
      pos = end + 2;
      continue;
    }
    if (source.startsWith('<!', lt)) {
      // DOCTYPE (possibly with an internal subset in brackets).
      let i = lt + 2;
      let depth = 0;
      while (i < len) {
        const ch = source[i];
        if (ch === '[') depth += 1;
        else if (ch === ']') depth -= 1;
        else if (ch === '>' && depth <= 0) break;
        i += 1;
      }
      if (i >= len) throw new LandXmlParseError('Unterminated declaration.');
      pos = i + 1;
      continue;
    }

    // Find the closing '>' while respecting quoted attribute values.
    let i = lt + 1;
    let quote: string | null = null;
    while (i < len) {
      const ch = source[i];
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        break;
      }
      i += 1;
    }
    if (i >= len) throw new LandXmlParseError('Unterminated tag.');
    const inner = source.slice(lt + 1, i);
    pos = i + 1;

    if (inner.startsWith('/')) {
      const closingRaw = inner.slice(1).trim();
      const closingName = localName(closingRaw);
      const open = stack.pop();
      if (!open) {
        throw new LandXmlParseError(`Unexpected closing tag </${closingRaw}>.`);
      }
      if (open.name !== closingName) {
        throw new LandXmlParseError(
          `Mismatched closing tag </${closingRaw}>; expected </${open.rawName}>.`,
        );
      }
      continue;
    }

    const selfClosing = /\/\s*$/.test(inner);
    const body = selfClosing ? inner.replace(/\/\s*$/, '') : inner;
    const nameMatch = /^\s*([^\s/>]+)/.exec(body);
    if (!nameMatch) throw new LandXmlParseError('Tag has no element name.');
    const rawName = nameMatch[1];
    const attrSource = body.slice(nameMatch[0].length);
    const attrs = parseAttributes(attrSource, `<${rawName}>`);
    const el: XmlElement = {
      name: localName(rawName),
      rawName,
      attrs,
      children: [],
      text: '',
    };

    if (stack.length > 0) {
      stack[stack.length - 1].children.push(el);
    } else if (root) {
      throw new LandXmlParseError('XML document has more than one root element.');
    } else {
      root = el;
    }
    if (!selfClosing) stack.push(el);
  }

  if (stack.length > 0) {
    throw new LandXmlParseError(`Unclosed element <${stack[stack.length - 1].rawName}>.`);
  }
  if (!root) throw new LandXmlParseError('XML document has no root element.');
  return { root, comments };
}

export function childElements(el: XmlElement, name?: string): XmlElement[] {
  if (!name) return el.children;
  return el.children.filter((c) => c.name === name);
}

export function firstChild(el: XmlElement, name: string): XmlElement | undefined {
  return el.children.find((c) => c.name === name);
}

/** Case-insensitive attribute lookup that prefers the exact key. */
export function attr(el: XmlElement, key: string): string | undefined {
  if (key in el.attrs) return el.attrs[key];
  const lower = key.toLowerCase();
  for (const k of Object.keys(el.attrs)) {
    if (k.toLowerCase() === lower) return el.attrs[k];
  }
  return undefined;
}
